export type User = { id: string; name: string; email: string }
export type Category = { id: string; name: string; color: string }
export type LineItem = { name: string; amount: string | number }
export type Entry = {
  id: string
  merchant: string
  date: string
  amount: string | number
  kind: 'income' | 'expense'
  category_id: string
  receipt_id: string | null
  notes: string
  line_items: LineItem[]
  source: 'manual' | 'receipt' | 'bank_transfer'
  reference_code: string | null
}
export type EntryInput = Omit<Entry, 'id'>
export type Scan = {
  receipt_id: string
  merchant: string
  /** Extracted recipient / merchant name from the slip (e.g. "ร้านถุงเงิน (ลุงโล่)"). */
  recipient?: string | null
  suggested_category?: string | null
  suggested_category_id?: string | null
  suggested_category_name?: string | null
  /** Sending bank or app detected from the slip QR or text, e.g. "KBank (MAKE)". */
  bank: string | null
  date: string | null
  amount: string | number | null
  reference_code: string | null
  reference_source: 'qr' | 'ocr' | null
  source: 'bank_transfer'
  kind: 'expense'
  line_items: LineItem[]
  raw_text: string
  warning: string
}
export type TrendPoint = {
  month: string
  label: string
  income: number
  expense: number
  balance: number
}
export type Insights = {
  savings_rate: number | null
  expense_change_pct: number | null
  income_change_pct: number | null
  no_spend_days: number
  elapsed_days: number
  weekend_share: number | null
  top_category: { name: string; amount: number; share: number } | null
  top_merchant: { name: string; amount: number; count: number } | null
  biggest_category_increase: { name: string; delta: number; pct: number | null } | null
}
export type Summary = {
  income: number
  expense: number
  balance: number
  count: number
  receipts: number
  categories: {
    name: string
    color: string
    amount: number
    prev_amount?: number
    delta_pct?: number | null
  }[]
  daily: { day: number; income: number; expense: number }[]
  previous?: {
    month: string
    income: number
    expense: number
    balance: number
  }
  trend?: TrendPoint[]
  insights?: Insights
}
export type BudgetCategory = {
  category_id: string
  name: string
  color: string
  amount: number
  spent: number
  remaining: number
}
export type Budget = {
  month: string
  amount: number
  spent: number
  remaining: number
  categories: BudgetCategory[]
}
export type SavingsGoal = {
  id: string
  name: string
  target_amount: number | string
  current_amount: number | string
  target_date: string | null
  color: string
  notes: string
}
export type SavingsGoalInput = Omit<SavingsGoal, 'id'>
export type RecurringBill = {
  id: string
  name: string
  amount: number | string
  kind: 'income' | 'expense'
  category_id: string
  day_of_month: number
  notes: string
  active: boolean
  last_logged_month: string | null
}
export type RecurringBillInput = Omit<RecurringBill, 'id' | 'last_logged_month'>
