import calendar
import csv
import io
from pathlib import Path
import re
from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4
import bcrypt
from fastapi import FastAPI, Depends, HTTPException, Request, Response, UploadFile, File, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from starlette.concurrency import run_in_threadpool
from sqlalchemy import select, delete, func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from openpyxl import Workbook
from .config import settings
from .db import get_db
from .models import User, Category, Transaction, Receipt, RefreshSession, MonthlyBudget, CategoryBudget, ActionToken, SavingsGoal, RecurringBill
from .schemas import Register, Credentials, GoogleCredential, CategoryInput, TransactionInput, BudgetInput, SavingsGoalInput, SavingsGoalAdjust, RecurringBillInput, RecurringLogInput
from .security import current_user, issue_session, decode, check_origin
from .ocr import read_receipt
from .parser import parse_receipt
from .account_security import throttle, verify_password, verify_factor, verify_google
from .account import router as account_router
from .account_data import router as account_data_router

app = FastAPI(title='Koban API', version='1.0.0')
app.include_router(account_router)
app.include_router(account_data_router)

@app.middleware('http')
async def privacy_headers(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith('/api/') or request.url.path == '/':
        response.headers['Cache-Control'] = 'no-store'
    elif request.url.path.startswith('/assets/'):
        response.headers.setdefault('Cache-Control', 'public, max-age=31536000, immutable')
    else:
        response.headers.setdefault('Cache-Control', 'no-store')
    response.headers['Referrer-Policy'] = 'no-referrer'
    response.headers['X-Content-Type-Options'] = 'nosniff'
    return response
_cors_origins = list(dict.fromkeys([
    settings.allowed_origin.rstrip('/'),
    'http://127.0.0.1:5173',
    *(o.rstrip('/') for o in settings.additional_origins),
    *([settings.public_url.rstrip('/')] if settings.public_url else []),
]))
app.add_middleware(CORSMiddleware, allow_origins=_cors_origins,
                   allow_credentials=True, allow_methods=['GET', 'POST', 'PUT', 'DELETE'], allow_headers=['Authorization', 'Content-Type'])
DEFAULTS = [('Food & drinks', '#ff8fb1'), ('Transport', '#7cc8f5'), ('Shopping', '#b79cff'),
            ('Bills & utilities', '#ffb86b'), ('Health', '#7ed9a6'), ('Entertainment', '#ffd166'), ('Salary', '#5fc6b8'), ('Other', '#b8b8c8')]

@app.get('/api/health')
async def health():
    return {'status': 'ok'}

@app.post('/api/auth/register', status_code=201)
async def register(data: Register, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    await throttle(db, 'register:' + request.client.host, 20)
    user = User(email=str(data.email).lower(), name=data.name.strip() or 'Friend',
                password_hash=(await run_in_threadpool(bcrypt.hashpw, data.password.encode(), bcrypt.gensalt())).decode())
    db.add(user)
    try:
        await db.flush()
        db.add_all([Category(user_id=user.id, name=name, color=color) for name, color in DEFAULTS])
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, 'An account with this email already exists.')
    if settings.require_verified_email:
        raise HTTPException(403, 'Account created. Request a verification link below before signing in.')
    return await issue_session(user, db, response)

@app.post('/api/auth/login')
async def login(data: Credentials, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    await throttle(db, 'login-ip:' + request.client.host, 50)
    await throttle(db, 'login-email:' + str(data.email).lower(), 10)
    user = await db.scalar(select(User).where(User.email == str(data.email).lower()))
    if user and not user.has_password:
        raise HTTPException(401, 'This account uses Google sign-in. Continue with Google, then set a password in Settings if you want one.')
    await verify_password(user, data.password)
    await verify_factor(db, user, data.code)
    if settings.require_verified_email and not user.email_verified:
        raise HTTPException(403, 'Verify your email before signing in. Use the verification link option on this page.')
    return await issue_session(user, db, response)

async def unusable_password():
    return (await run_in_threadpool(bcrypt.hashpw, uuid4().hex.encode(), bcrypt.gensalt())).decode()

@app.post('/api/auth/google')
async def google_login(data: GoogleCredential, request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    await throttle(db, 'google-ip:' + request.client.host, 50)
    claims = await verify_google(data.credential)
    email = claims['email'].lower()
    user = await db.scalar(select(User).where(User.google_sub == claims['sub']))
    if not user:
        user = await db.scalar(select(User).where(User.email == email))
        if user and user.google_sub:
            raise HTTPException(409, 'This email is linked to a different Google account.')
        if user:
            if not user.email_verified:
                # Google proved who owns this address; a password set by someone else must not survive.
                user.password_hash, user.has_password = await unusable_password(), False
                await db.execute(delete(RefreshSession).where(RefreshSession.user_id == user.id))
                await db.execute(delete(ActionToken).where(ActionToken.user_id == user.id))
            user.google_sub, user.email_verified = claims['sub'], True
        else:
            user = User(email=email, name=(claims.get('name') or '').strip()[:80] or 'Friend', email_verified=True,
                        google_sub=claims['sub'], has_password=False, password_hash=await unusable_password())
            db.add(user)
        try:
            if user in db.new:
                await db.flush()
                db.add_all([Category(user_id=user.id, name=name, color=color) for name, color in DEFAULTS])
            await db.commit()
        except IntegrityError:
            await db.rollback()
            raise HTTPException(409, 'Could not finish Google sign-in. Please try again.')
    if user.totp_secret and not data.code:
        raise HTTPException(401, 'Enter your authenticator or recovery code to finish signing in.', headers={'X-Two-Factor': 'required'})
    await verify_factor(db, user, data.code)
    return await issue_session(user, db, response)

@app.post('/api/auth/refresh', dependencies=[Depends(check_origin)])
async def refresh(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    claims = decode(request.cookies.get('slipsnap_refresh', ''), 'refresh')
    # Atomic consumption prevents two requests from reusing one refresh token.
    result = await db.execute(delete(RefreshSession).where(RefreshSession.id == claims['sid'],
                             RefreshSession.user_id == claims['sub'], RefreshSession.expires_at > datetime.now(timezone.utc).replace(tzinfo=None)).returning(RefreshSession.user_id))
    user_id = result.scalar_one_or_none()
    if not user_id:
        raise HTTPException(401, 'Session expired. Please sign in again.')
    user = await db.get(User, user_id)
    return await issue_session(user, db, response)

@app.post('/api/auth/logout', dependencies=[Depends(check_origin)])
async def logout(request: Request, response: Response, db: AsyncSession = Depends(get_db)):
    try:
        claims = decode(request.cookies.get('slipsnap_refresh', ''), 'refresh')
        await db.execute(delete(RefreshSession).where(RefreshSession.id == claims['sid']))
        await db.commit()
    except HTTPException:
        pass
    response.delete_cookie('slipsnap_refresh', path='/api/auth', secure=settings.cookie_secure, httponly=True, samesite='strict')
    return {'ok': True}

@app.get('/api/auth/me')
async def me(user: User = Depends(current_user)):
    return {'id': user.id, 'name': user.name, 'email': user.email}

async def owned(db, model, row_id, user):
    row = await db.get(model, row_id)
    if not row or row.user_id != user.id:
        raise HTTPException(404, 'Record not found.')
    return row

@app.get('/api/categories')
async def categories(user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    return (await db.scalars(select(Category).where(Category.user_id == user.id).order_by(Category.name))).all()

@app.post('/api/categories', status_code=201)
async def add_category(data: CategoryInput, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    category = Category(user_id=user.id, **data.model_dump())
    db.add(category)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, 'This category already exists.')
    return category

@app.put('/api/categories/{category_id}')
async def edit_category(category_id: str, data: CategoryInput, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    category = await owned(db, Category, category_id, user)
    category.name, category.color = data.name, data.color
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, 'This category already exists.')
    return category

@app.delete('/api/categories/{category_id}', status_code=204)
async def remove_category(category_id: str, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    category = await owned(db, Category, category_id, user)
    if await db.scalar(select(func.count()).select_from(Transaction).where(Transaction.category_id == category_id)):
        raise HTTPException(409, 'Move transactions to another category before deleting this one.')
    if await db.scalar(select(func.count()).select_from(CategoryBudget).where(CategoryBudget.category_id == category_id)):
        raise HTTPException(409, 'Remove this category from your budgets before deleting it.')
    await db.delete(category)
    await db.commit()

def month_range(month: str):
    try:
        first = date.fromisoformat(month + '-01')
    except ValueError:
        raise HTTPException(422, 'Invalid month.')
    return first, first.replace(day=calendar.monthrange(first.year, first.month)[1])

async def budget_response(month, user, db):
    first, end = month_range(month)
    budget = await db.scalar(select(MonthlyBudget).where(MonthlyBudget.user_id == user.id, MonthlyBudget.month == month))
    categories = (await db.scalars(select(Category).where(Category.user_id == user.id).order_by(Category.name))).all()
    spent_rows = (await db.execute(
        select(Transaction.category_id, func.coalesce(func.sum(Transaction.amount), 0))
        .where(Transaction.user_id == user.id, Transaction.kind == 'expense', Transaction.date >= first, Transaction.date <= end)
        .group_by(Transaction.category_id)
    )).all()
    spent = {category_id: amount for category_id, amount in spent_rows}
    allocations = {}
    if budget:
        allocations = {row.category_id: row.amount for row in (await db.scalars(
            select(CategoryBudget).where(CategoryBudget.monthly_budget_id == budget.id)
        )).all()}
    total_spent = sum(spent.values(), Decimal(0))
    amount = budget.amount if budget else Decimal(0)
    return {
        'month': month, 'amount': amount, 'spent': total_spent, 'remaining': amount - total_spent,
        'categories': [
            {'category_id': category.id, 'name': category.name, 'color': category.color,
             'amount': allocations.get(category.id, Decimal(0)), 'spent': spent.get(category.id, Decimal(0)),
             'remaining': allocations.get(category.id, Decimal(0)) - spent.get(category.id, Decimal(0))}
            for category in categories
        ],
    }

@app.get('/api/budgets/{month}')
async def get_budget(month: str, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    return await budget_response(month, user, db)

@app.put('/api/budgets/{month}')
async def save_budget(month: str, data: BudgetInput, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    month_range(month)
    owned_categories = set((await db.scalars(select(Category.id).where(Category.user_id == user.id))).all())
    if any(item.category_id not in owned_categories for item in data.categories):
        raise HTTPException(404, 'Category not found.')
    budget = await db.scalar(select(MonthlyBudget).where(MonthlyBudget.user_id == user.id, MonthlyBudget.month == month))
    if not budget:
        budget = MonthlyBudget(user_id=user.id, month=month, amount=data.amount)
        db.add(budget)
        await db.flush()
    else:
        budget.amount = data.amount
        await db.execute(delete(CategoryBudget).where(CategoryBudget.monthly_budget_id == budget.id))
    db.add_all([CategoryBudget(monthly_budget_id=budget.id, category_id=item.category_id, amount=item.amount) for item in data.categories])
    await db.commit()
    return await budget_response(month, user, db)

def filters(query, user, start=None, end=None, category_id=None, merchant=None, minimum=None, maximum=None, kind=None):
    query = query.where(Transaction.user_id == user.id)
    if start: query = query.where(Transaction.date >= start)
    if end: query = query.where(Transaction.date <= end)
    if category_id: query = query.where(Transaction.category_id == category_id)
    if merchant: query = query.where(or_(Transaction.merchant.icontains(merchant, autoescape=True), Transaction.reference_code.icontains(merchant, autoescape=True)))
    if minimum is not None: query = query.where(Transaction.amount >= minimum)
    if maximum is not None: query = query.where(Transaction.amount <= maximum)
    if kind: query = query.where(Transaction.kind == kind)
    return query

@app.get('/api/transactions')
async def transactions(start: date | None = None, end: date | None = None, category_id: str | None = None,
                       merchant: str | None = None, minimum: Decimal | None = Query(None, ge=0), maximum: Decimal | None = Query(None, ge=0),
                       kind: str | None = Query(None, pattern='^(income|expense)$'),
                       user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    query = filters(select(Transaction), user, start, end, category_id, merchant, minimum, maximum, kind)
    return (await db.scalars(query.order_by(Transaction.date.desc(), Transaction.id))).all()

async def validate_transaction(data, user, db):
    await owned(db, Category, data.category_id, user)
    if data.receipt_id:
        await owned(db, Receipt, data.receipt_id, user)
    values = data.model_dump()
    values['line_items'] = [{'name': item.name, 'amount': str(item.amount)} for item in data.line_items]
    return values

@app.post('/api/transactions', status_code=201)
async def add_transaction(data: TransactionInput, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = Transaction(user_id=user.id, **await validate_transaction(data, user, db))
    db.add(row)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, 'รหัสอ้างอิงนี้ถูกบันทึกแล้ว กรุณาตรวจรายการเดิมก่อนบันทึกซ้ำ')
    return row

@app.put('/api/transactions/{transaction_id}')
async def edit_transaction(transaction_id: str, data: TransactionInput, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = await owned(db, Transaction, transaction_id, user)
    for key, value in (await validate_transaction(data, user, db)).items():
        setattr(row, key, value)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, 'รหัสอ้างอิงนี้ถูกบันทึกแล้ว กรุณาตรวจรายการเดิมก่อนบันทึกซ้ำ')
    return row

@app.delete('/api/transactions/{transaction_id}', status_code=204)
async def remove_transaction(transaction_id: str, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = await owned(db, Transaction, transaction_id, user)
    await db.delete(row)
    await db.commit()

@app.post('/api/receipts/upload', status_code=201)
async def upload(file: UploadFile = File(...), user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    data = await file.read(10 * 1024 * 1024 + 1)
    await file.close()
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(413, 'Maximum file size is 10 MB.')
    if data.startswith(b'%PDF-'): suffix, mime = '.pdf', 'application/pdf'
    elif data.startswith(b'\x89PNG\r\n\x1a\n'): suffix, mime = '.png', 'image/png'
    elif data.startswith(b'\xff\xd8\xff'): suffix, mime = '.jpg', 'image/jpeg'
    else: raise HTTPException(415, 'Please choose a JPG, PNG or PDF file.')
    storage_name = str(uuid4()) + suffix
    path = settings.upload_dir / storage_name
    path.write_bytes(data)
    try:
        result = await run_in_threadpool(read_receipt, path, suffix == '.pdf')
    except ValueError as error:
        path.unlink(missing_ok=True)
        raise HTTPException(422, str(error))
    except Exception:
        path.unlink(missing_ok=True)
        raise HTTPException(503, 'OCR could not finish. Try a clearer image or add this transaction manually.')
    text = result['text']
    row = Receipt(user_id=user.id, filename=(file.filename or 'bank-slip')[:255], storage_name=storage_name, content_type=mime, raw_text=text)
    db.add(row)
    await db.commit()
    parsed = parse_receipt(text, result['qr_payloads'])
    # Auto-categorize: check user's past transactions for the same merchant first, then keyword match.
    user_cats = (await db.scalars(select(Category).where(Category.user_id == user.id))).all()
    cat_by_id = {c.id: c for c in user_cats}
    cat_by_name = {c.name.lower(): c for c in user_cats}
    suggested_cat = None
    recipient = parsed.get('recipient')
    if recipient:
        needle = recipient.lower()
        past_txs = (await db.scalars(
            select(Transaction).where(Transaction.user_id == user.id, Transaction.kind == 'expense')
            .order_by(Transaction.date.desc()).limit(250)
        )).all()
        for tx in past_txs:
            m = tx.merchant.lower()
            if m == needle or (len(needle) >= 4 and (needle in m or m in needle)):
                if tx.category_id in cat_by_id:
                    suggested_cat = cat_by_id[tx.category_id]
                    break
    if not suggested_cat and parsed.get('suggested_category'):
        suggested_cat = cat_by_name.get(parsed['suggested_category'].lower())
    return {
        'receipt_id': row.id,
        **parsed,
        'suggested_category_id': suggested_cat.id if suggested_cat else None,
        'suggested_category_name': suggested_cat.name if suggested_cat else None,
    }

@app.get('/api/receipts/{receipt_id}/file')
async def receipt_file(receipt_id: str, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = await owned(db, Receipt, receipt_id, user)
    return FileResponse(settings.upload_dir / row.storage_name, media_type=row.content_type, filename=row.filename,
                        headers={'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'})

def shift_month_str(month: str, delta: int) -> str:
    year, m = map(int, month.split('-'))
    idx = year * 12 + (m - 1) + delta
    return f'{idx // 12:04d}-{idx % 12 + 1:02d}'

@app.get('/api/goals')
async def list_goals(user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.scalars(select(SavingsGoal).where(SavingsGoal.user_id == user.id).order_by(SavingsGoal.name))).all()
    return rows

@app.post('/api/goals', status_code=201)
async def add_goal(data: SavingsGoalInput, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = SavingsGoal(user_id=user.id, **data.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return row

@app.put('/api/goals/{goal_id}')
async def edit_goal(goal_id: str, data: SavingsGoalInput, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = await owned(db, SavingsGoal, goal_id, user)
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    await db.commit()
    await db.refresh(row)
    return row

@app.post('/api/goals/{goal_id}/adjust')
async def adjust_goal(goal_id: str, data: SavingsGoalAdjust, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = await owned(db, SavingsGoal, goal_id, user)
    updated = max(Decimal('0.00'), row.current_amount + data.delta)
    row.current_amount = updated
    await db.commit()
    await db.refresh(row)
    return row

@app.delete('/api/goals/{goal_id}', status_code=204)
async def remove_goal(goal_id: str, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = await owned(db, SavingsGoal, goal_id, user)
    await db.delete(row)
    await db.commit()

@app.get('/api/recurring')
async def list_recurring(user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    rows = (await db.scalars(
        select(RecurringBill).where(RecurringBill.user_id == user.id)
        .order_by(RecurringBill.active.desc(), RecurringBill.day_of_month, RecurringBill.name)
    )).all()
    return rows

@app.post('/api/recurring', status_code=201)
async def add_recurring(data: RecurringBillInput, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    await owned(db, Category, data.category_id, user)
    row = RecurringBill(user_id=user.id, **data.model_dump())
    db.add(row)
    await db.commit()
    await db.refresh(row)
    return row

@app.put('/api/recurring/{bill_id}')
async def edit_recurring(bill_id: str, data: RecurringBillInput, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = await owned(db, RecurringBill, bill_id, user)
    await owned(db, Category, data.category_id, user)
    for key, value in data.model_dump().items():
        setattr(row, key, value)
    await db.commit()
    await db.refresh(row)
    return row

@app.post('/api/recurring/{bill_id}/log')
async def log_recurring(bill_id: str, data: RecurringLogInput, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    bill = await owned(db, RecurringBill, bill_id, user)
    year, month_num = map(int, data.month.split('-'))
    last_day = calendar.monthrange(year, month_num)[1]
    tx_date = date(year, month_num, min(bill.day_of_month, last_day))
    tx = Transaction(
        user_id=user.id,
        merchant=bill.name,
        date=tx_date,
        amount=bill.amount,
        kind=bill.kind,
        category_id=bill.category_id,
        notes=bill.notes or 'Recurring bill',
        line_items=[],
        source='manual',
        reference_code=None,
    )
    db.add(tx)
    bill.last_logged_month = data.month
    await db.commit()
    await db.refresh(bill)
    return {'bill': bill, 'transaction_id': tx.id}

@app.delete('/api/recurring/{bill_id}', status_code=204)
async def remove_recurring(bill_id: str, user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    row = await owned(db, RecurringBill, bill_id, user)
    await db.delete(row)
    await db.commit()

@app.get('/api/dashboard/summary')
async def summary(month: str = Query(pattern=r'^\d{4}-\d{2}$'), user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    first, end = month_range(month)
    # Fetch 6 months ending at `month` in one query so we can compute MoM + 6-month trend + local insights cleanly.
    trend_months = [shift_month_str(month, offset) for offset in range(-5, 1)]
    trend_start, _ = month_range(trend_months[0])
    all_rows = (await db.scalars(filters(select(Transaction), user, trend_start, end))).all()
    rows = [r for r in all_rows if first <= r.date <= end]

    prev_month = trend_months[-2]
    prev_first, prev_end = month_range(prev_month)
    prev_rows = [r for r in all_rows if prev_first <= r.date <= prev_end]

    income = sum((r.amount for r in rows if r.kind == 'income'), Decimal(0))
    expense = sum((r.amount for r in rows if r.kind == 'expense'), Decimal(0))
    prev_income = sum((r.amount for r in prev_rows if r.kind == 'income'), Decimal(0))
    prev_expense = sum((r.amount for r in prev_rows if r.kind == 'expense'), Decimal(0))

    cats = {c.id: c for c in (await db.scalars(select(Category).where(Category.user_id == user.id))).all()}
    prev_cat_totals = {}
    for cid, cat in cats.items():
        pt = sum((r.amount for r in prev_rows if r.category_id == cid and r.kind == 'expense'), Decimal(0))
        if pt:
            prev_cat_totals[cat.name] = pt

    breakdown = []
    for cid, cat in cats.items():
        total = sum((r.amount for r in rows if r.category_id == cid and r.kind == 'expense'), Decimal(0))
        if total:
            prev_amt = prev_cat_totals.get(cat.name, Decimal(0))
            delta_pct = round(((total - prev_amt) / prev_amt) * 100) if prev_amt > 0 else None
            breakdown.append({'name': cat.name, 'color': cat.color, 'amount': total, 'prev_amount': prev_amt, 'delta_pct': delta_pct})
    breakdown.sort(key=lambda b: b['amount'], reverse=True)

    daily = [{'day': d, 'income': sum((r.amount for r in rows if r.date.day == d and r.kind == 'income'), Decimal(0)),
              'expense': sum((r.amount for r in rows if r.date.day == d and r.kind == 'expense'), Decimal(0))} for d in range(1, end.day + 1)]

    # 6-month trend
    trend = []
    for tm in trend_months:
        tf, te = month_range(tm)
        t_rows = [r for r in all_rows if tf <= r.date <= te]
        t_inc = sum((r.amount for r in t_rows if r.kind == 'income'), Decimal(0))
        t_exp = sum((r.amount for r in t_rows if r.kind == 'expense'), Decimal(0))
        trend.append({'month': tm, 'label': calendar.month_abbr[tf.month], 'income': t_inc, 'expense': t_exp, 'balance': t_inc - t_exp})

    # Local Smart Insights
    today_date = date.today()
    cur_month = today_date.strftime('%Y-%m')
    elapsed_days = end.day if month < cur_month else (min(today_date.day, end.day) if month == cur_month else 0)
    spend_days = {r.date.day for r in rows if r.kind == 'expense' and r.date.day <= elapsed_days}
    no_spend_days = max(0, elapsed_days - len(spend_days))
    weekend_spend = sum((r.amount for r in rows if r.kind == 'expense' and r.date.weekday() >= 5), Decimal(0))
    weekend_share = round((weekend_spend / expense) * 100) if expense > 0 else None
    savings_rate = round(((income - expense) / income) * 100) if income > 0 else None
    expense_change_pct = round(((expense - prev_expense) / prev_expense) * 100) if prev_expense > 0 else None
    income_change_pct = round(((income - prev_income) / prev_income) * 100) if prev_income > 0 else None

    merchant_totals: dict[str, tuple[Decimal, int]] = {}
    for r in rows:
        if r.kind == 'expense':
            amt, cnt = merchant_totals.get(r.merchant, (Decimal(0), 0))
            merchant_totals[r.merchant] = (amt + r.amount, cnt + 1)
    top_merchant = None
    if merchant_totals:
        m_name, (m_amt, m_cnt) = max(merchant_totals.items(), key=lambda kv: kv[1][0])
        top_merchant = {'name': m_name, 'amount': m_amt, 'count': m_cnt}

    top_category = None
    if breakdown and expense > 0:
        top_category = {'name': breakdown[0]['name'], 'amount': breakdown[0]['amount'], 'share': round((breakdown[0]['amount'] / expense) * 100)}

    biggest_increase = None
    increases = [b for b in breakdown if b['prev_amount'] > 0 and b['amount'] > b['prev_amount']]
    if increases:
        top_inc = max(increases, key=lambda b: b['amount'] - b['prev_amount'])
        biggest_increase = {'name': top_inc['name'], 'delta': top_inc['amount'] - top_inc['prev_amount'], 'pct': top_inc['delta_pct']}

    return {
        'income': income, 'expense': expense, 'balance': income - expense, 'count': len(rows),
        'receipts': sum(1 for r in rows if r.receipt_id), 'categories': breakdown, 'daily': daily,
        'previous': {'month': prev_month, 'income': prev_income, 'expense': prev_expense, 'balance': prev_income - prev_expense},
        'trend': trend,
        'insights': {
            'savings_rate': savings_rate, 'expense_change_pct': expense_change_pct, 'income_change_pct': income_change_pct,
            'no_spend_days': no_spend_days, 'elapsed_days': elapsed_days, 'weekend_share': weekend_share,
            'top_category': top_category, 'top_merchant': top_merchant, 'biggest_category_increase': biggest_increase,
        },
    }

@app.get('/api/transactions/export/{format}')
async def export(format: str, start: date | None = None, end: date | None = None, category_id: str | None = None,
                 merchant: str | None = None, minimum: Decimal | None = None, maximum: Decimal | None = None, kind: str | None = None,
                 user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    if format not in {'csv', 'xlsx'}:
        raise HTTPException(404, 'Use csv or xlsx.')
    rows = (await db.scalars(filters(select(Transaction), user, start, end, category_id, merchant, minimum, maximum, kind).order_by(Transaction.date.desc()))).all()
    cats = {c.id: c.name for c in (await db.scalars(select(Category).where(Category.user_id == user.id))).all()}
    def safe(value):
        return "'" + value if isinstance(value, str) and value.lstrip().startswith(('=', '+', '-', '@', '\t', '\r')) else value
    data = [['Date', 'Description', 'Type', 'Category', 'Amount (THB)', 'Notes', 'Reference code']]
    data.extend([[r.date.isoformat(), safe(r.merchant), r.kind, safe(cats[r.category_id]), float(r.amount), safe(r.notes), safe(r.reference_code or '')] for r in rows])
    if format == 'csv':
        stream = io.StringIO(newline='')
        csv.writer(stream).writerows(data)
        content, mime = stream.getvalue().encode('utf-8-sig'), 'text/csv; charset=utf-8'
    else:
        book = Workbook()
        sheet = book.active
        sheet.title = 'Transactions'
        for row in data: sheet.append(row)
        sheet.freeze_panes = 'A2'
        sheet.auto_filter.ref = sheet.dimensions
        for column in ['A', 'B', 'C', 'D', 'E', 'F', 'G']: sheet.column_dimensions[column].width = 25
        sheet.column_dimensions['G'].width = 38
        for cell in sheet['E'][1:]: cell.number_format = '#,##0.00'
        stream = io.BytesIO()
        book.save(stream)
        content, mime = stream.getvalue(), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    return Response(content, media_type=mime, headers={'Content-Disposition': f'attachment; filename="koban-transactions.{format}"'})


# Optional all-in-one production mode: serve the built Vite SPA directly under the same origin.
if settings.frontend_dist:
    _dist_dir = Path(settings.frontend_dist).resolve()
    if (_dist_dir / 'index.html').is_file():
        @app.get('/{full_path:path}', include_in_schema=False)
        async def serve_spa(full_path: str):
            if full_path.startswith('api/'):
                raise HTTPException(404, 'Not found')
            if full_path:
                candidate = (_dist_dir / full_path).resolve()
                if candidate.is_relative_to(_dist_dir) and candidate.is_file():
                    return FileResponse(candidate)
            return FileResponse(_dist_dir / 'index.html')
