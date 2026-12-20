# คู่มือ Deploy Koban ขึ้น Cloud ฟรี 100% (ใช้งานจากมือถือได้ทุกที่)

คู่มือนี้ใช้สถาปัตยกรรม **All-in-One Docker (Frontend + FastAPI + Tesseract OCR ไทย/อังกฤษ)** บน **Render (Free)** เชื่อมกับ **Neon PostgreSQL (Free)**
ทุกอย่างทำงานบน **โดเมน HTTPS เดียวกัน** จึงไม่มีปัญหา iPhone Safari บล็อก Cookie ข้ามโดเมน และเพิ่มลงหน้าจอโฮม (PWA) ได้ทันที

---

## ขั้นที่ 1: สร้างฐานข้อมูลฟรีบน Neon PostgreSQL (~2 นาที)

ข้อมูลรายรับ–รายจ่าย, ชื่อร้าน, หมวดหมู่, งบประมาณ, บิลประจำ และกระปุกออมเงินทั้งหมดจะถูกเก็บถาวรใน Neon ไม่หายเมื่อเซิร์ฟเวอร์รีสตาร์ท

1. เข้า https://neon.tech แล้วล็อกอินด้วย GitHub (ฟรี ไม่ต้องผูกบัตร)
2. กด **Create project** → ตั้งชื่อ `koban` → เลือก Region เป็น **AWS Asia Pacific (Singapore)** เพื่อความเร็วในไทย
3. กด **Go to project** → กดปุ่ม **Connect** แล้วคัดลอก **Connection string** ที่ขึ้นต้นด้วย:
   ```text
   postgresql://neondb_owner:xxxx@ep-xxxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```
   *(โค้ด Koban รองรับทั้ง Direct URL และ `-pooler` URL อัตโนมัติ โดยแปลงเป็น `postgresql+asyncpg://`, เปิด SSL และปิด prepared-statement cache สำหรับ PgBouncer ให้เอง)*

---

## ขั้นที่ 2: Deploy ฟรีด้วย Render Blueprint (~3–4 นาที)

1. เข้า https://render.com แล้วล็อกอินด้วย **GitHub** (ฟรี ไม่ต้องผูกบัตร)
2. กดปุ่ม **`+ New`** มุมขวาบน → เลือก **`Blueprint`**
3. เลือก GitHub Repo **`DomeGitHub101/receipt-dashboard`** *(Render จะอ่านไฟล์ `render.yaml` ให้อัตโนมัติ)*
4. กรอก **Blueprint Name** เช่น `koban` และวางลิงก์จาก Neon ลงในช่อง **`DATABASE_URL`**
   *(ค่า `SECRET_KEY`, `PORT=10000`, `COOKIE_SECURE=true` และ `OMP_THREAD_LIMIT=1` ถูกตั้งให้อัตโนมัติแล้ว)*
5. กด **`Deploy Blueprint`** แล้วรอ Build ประมาณ 3–4 นาที
6. เมื่อขึ้นสถานะสีเขียว **`Live`** สามารถเปิดใช้งานผ่านลิงก์ `https://koban-xxxx.onrender.com` ได้ทันที!

> **หมายเหตุเรื่อง Free Tier ของ Render:**
> - เซิร์ฟเวอร์จะพักหลังไม่มีผู้ใช้งาน 15 นาที (การเปิดครั้งแรกหลังพักจะรอตื่นประมาณ 30–50 วินาที จากนั้นจะเร็วปกติ)
> - หากต้องการให้เปิดติดทันทีตลอดวัน สามารถใช้บริการฟรีอย่าง https://cron-job.org ตั้งยิง `GET` ไปที่ `https://<your-app>.onrender.com/api/health` ทุก 10–14 นาที

---

## ขั้นที่ 3: ติดตั้งเป็นแอปบน iPhone (PWA)

1. เปิด **Safari** บน iPhone แล้วเข้าลิงก์ HTTPS ของคุณ
2. กด **สมัครสมาชิก** เพื่อสร้างบัญชีส่วนตัวของคุณเอง
3. กดปุ่ม **Share (แชร์)** ด้านล่างของ Safari → เลือก **เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)** → กด **เพิ่ม**
4. เปิดจากไอคอน **Koban** บนหน้าจอโฮมเพื่อใช้งานเต็มจอจากที่ไหนก็ได้ 24 ชั่วโมง

---

## ข้อควรทราบเรื่องข้อมูลบน Free Tier

- **ข้อมูลบัญชีทั้งหมด** (รายรับ–รายจ่าย, ยอดเงิน, วันที่, ชื่อร้าน, รหัสอ้างอิงสลิป, หมวดหมู่, งบประมาณ, บิลประจำ, กระปุกออมเงิน) เก็บถาวรใน **Neon PostgreSQL** ไม่หายเมื่อเซิร์ฟเวอร์รีสตาร์ทหรือ redeploy
- **ไฟล์รูปสลิปต้นฉบับ (`.jpg`)** เก็บบนดิสก์ชั่วคราวของ Container ซึ่งจะรีเซ็ตเมื่อมีการ redeploy ใหม่ (แต่ตัวเลขและรายละเอียดธุรกรรมทั้งหมดยังอยู่ครบถ้วนใน Neon ตลอดไป)
