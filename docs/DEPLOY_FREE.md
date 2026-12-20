# คู่มือ Deploy Koban ขึ้น Cloud ฟรี 100% (ใช้งานจากมือถือได้ทุกที่)

คู่มือนี้ใช้สถาปัตยกรรม **All-in-One Docker (Frontend + FastAPI + Tesseract OCR ไทย/อังกฤษ)** เชื่อมกับ **Neon PostgreSQL (ฟรี)**
ข้อดีคือทุกอย่างอยู่บน **โดเมน HTTPS เดียวกัน** จึงไม่มีปัญหา iPhone Safari บล็อก Cookie ข้ามโดเมน และเพิ่มลงหน้าจอโฮม (PWA) ได้ทันที

---

## ขั้นที่ 1: สร้างฐานข้อมูลฟรีบน Neon PostgreSQL (ใช้เวลา ~2 นาที)

ข้อมูลรายรับ–รายจ่าย, หมวดหมู่, งบประมาณ, บิลประจำ และกระปุกออมเงินทั้งหมดจะถูกเก็บถาวรที่นี่ (ไม่หายเมื่อเซิร์ฟเวอร์รีสตาร์ท)

1. เข้าไปที่ https://neon.tech แล้วสมัคร/ล็อกอินด้วย GitHub (ฟรี ไม่ต้องผูกบัตร)
2. กด **Create project** → ตั้งชื่อ `koban` → เลือก Region เป็น **AWS Asia Pacific (Singapore)** เพื่อความเร็วในไทย
3. กดปุ่ม **Connect** แล้วคัดลอก **Connection string** ที่ขึ้นต้นด้วย:
   ```text
   postgresql://neondb_owner:xxxx@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```
   *(เก็บลิงก์นี้ไว้ใช้เป็นค่า `DATABASE_URL` ในขั้นถัดไป — โค้ด Koban จะแปลงเป็น `postgresql+asyncpg://` และเปิด SSL ให้อัตโนมัติ)*

---

## ขั้นที่ 2: เลือกโฮสต์ฟรี 1 จาก 2 ทาง

### ทางเลือก A: Hugging Face Spaces (แนะนำที่สุด — ฟรี RAM 16 GB, ไม่หลับทุก 15 นาที)

เหมาะกับ OCR ที่สุด เพราะให้ **2 vCPU + 16 GB RAM ฟรี** สแกนสลิปเร็วมาก และไม่ติดข้อจำกัดไฟล์ 4.5 MB

1. สมัคร/ล็อกอินที่ https://huggingface.co (ฟรี)
2. กด **New Space** → ตั้งค่าดังนี้:
   - **Space name:** `koban`
   - **SDK:** เลือก **Docker** (Blank)
   - **Visibility:** เลือก **Public** หรือ **Private** (ถ้าใช้คนเดียวแนะนำ **Private** หรือ **Public** ก็ได้เพราะมีระบบล็อกอินบัญชีอยู่แล้ว)
   - **Hardware:** `CPU basic · 2 vCPU · 16 GB` **(Free)**
3. ไปที่แท็บ **Settings** ของ Space → ส่วน **Variables and secrets** → กด **New secret** เพิ่ม 2 ตัว:
   - `DATABASE_URL` = วาง Connection string จาก Neon (ขั้นที่ 1)
   - `SECRET_KEY` = สุ่มรหัสยาวอย่างน้อย 32 ตัวอักษร (เช่นรัน `python -c "import secrets; print(secrets.token_hex(32))"` หรือพิมพ์อักขระสุ่มยาวๆ)
4. Push โค้ดจากเครื่องนี้ขึ้น Space (หรือใช้ GitHub Actions sync ก็ได้):
   ```bash
   git remote add hf https://huggingface.co/spaces/<HF_USERNAME>/koban
   git push hf main
   ```
   > **หมายเหตุสำหรับ Hugging Face Spaces:** สร้างไฟล์ `README.md` metadata header ใน Space (หรือเพิ่ม YAML frontmatter ด้านบนสุดของ README เมื่อ push ไป `hf`) ที่มี `sdk: docker` และ `app_port: 7860` เพื่อให้ HF รู้ว่าแอปฟังอยู่ที่พอร์ต `7860`
5. รอ Build ประมาณ 2–3 นาที เสร็จแล้วเปิดใช้งานตรงผ่านลิงก์:
   ```text
   https://<HF_USERNAME>-koban.hf.space
   ```

---

### ทางเลือก B: Render Blueprint (เชื่อม GitHub คลิกเดียว — Auto-deploy ทุกครั้งที่ push)

ง่ายที่สุด ไม่ต้อง push แยก แค่กดเชื่อม GitHub repo นี้โดยตรง (ข้อควรรู้: แพ็กเกจฟรีของ Render จะพักเครื่องหลังไม่มีคนเข้า 15 นาที และใช้เวลาตื่น ~30–50 วินาทีในครั้งแรกที่เปิด)

1. เข้า https://render.com แล้วล็อกอินด้วย GitHub
2. กด **New +** → เลือก **Blueprint**
3. เลือก GitHub repo **`DomeGitHub101/receipt-dashboard`** (Render จะอ่านไฟล์ `render.yaml` ให้อัตโนมัติ)
4. กรอกค่า `DATABASE_URL` ด้วย Connection string จาก Neon (ขั้นที่ 1) แล้วกด **Apply**
   *(ค่า `SECRET_KEY`, `PORT=10000`, `COOKIE_SECURE=true` ถูกตั้งให้อัตโนมัติใน `render.yaml` แล้ว)*
5. รอ Build ~3–4 นาที เสร็จแล้วเปิดลิงก์ `https://koban-xxxx.onrender.com` ได้เลย!

---

## ขั้นที่ 3: ติดตั้งเป็นแอปบน iPhone (PWA)

1. เปิด **Safari** บน iPhone แล้วเข้าลิงก์ HTTPS ของคุณ (จาก Hugging Face หรือ Render)
2. สมัครบัญชีส่วนตัวของคุณเองบนหน้าเว็บ
3. กดปุ่ม **Share (แชร์)** ด้านล่าง → เลือก **เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)** → กด **เพิ่ม**
4. เปิดจากไอคอน **Koban** บนหน้าจอโฮมเพื่อใช้งานเต็มจอจากที่ไหนก็ได้ 24 ชั่วโมง!

---

## ข้อควรทราบเรื่องข้อมูลบน Free Tier

- **ข้อมูลบัญชีทั้งหมด** (รายรับ–รายจ่าย, ชื่อร้าน, ยอดเงิน, วันที่, รหัสอ้างอิงสลิป, หมวดหมู่, งบประมาณ, บิลประจำ, กระปุกออมเงิน) ถูกบันทึกถาวรใน **Neon PostgreSQL** ไม่หายเมื่อเซิร์ฟเวอร์รีสตาร์ทหรือ redeploy
- **ไฟล์รูปภาพสลิปต้นฉบับ (`.jpg`)** ถูกเก็บชั่วคราวบนดิสก์ของ Container ซึ่งจะรีเซ็ตเมื่อมีการ redeploy ใหม่ (แต่รายการธุรกรรมและรหัสอ้างอิงที่สแกนไว้แล้วจะยังอยู่ครบใน Neon เหมือนเดิม)
