# ระบบช่างภาพ NASATTA "The Elemental 2027"

เว็บมี 2 หน้า: ปฏิทินว่าใครเข้าวันไหน กับแผนที่ 3D 19 โซน (กดโซนดูรูปลูกค้า แยก "รูปเดี่ยว" / "รูปหมู่")

## โครงสร้าง
- ไฟล์ที่ root ของ repo คือเว็บเวอร์ชันจริง (HTML ไฟล์เดียว + map3d.js + three.js ใน lib/) ต่อกับ Supabase ไม่ต้องล็อกอิน
  - เปิดหน้าแอดมิน: เติม `#admin` ท้ายลิงก์ แล้วใส่ PIN
  - ทดลองในเครื่อง: `python3 -m http.server 8000` แล้วเปิด http://localhost:8000
  - ขึ้นออนไลน์: เปิดผ่าน GitHub Pages ของ repo นี้
- `supabase/` ฐานข้อมูล
  - โปรเจกต์ Supabase: elemental-photographers (ref `aykyqjimcdjanvtlanxr`, ภูมิภาค Singapore)
  - `migrations/` สคีมาทั้งหมด (ในไฟล์ใส่ `YOUR_PIN` แทน PIN จริง)
  - `functions/import-drive/` ฟังก์ชันดึงรูปจากลิงก์ Google Drive สาธารณะเข้าที่เก็บรูป
  - `pending_replace_photos.sql` ยังไม่ได้รัน: ลบรูปชุดเดิม 70 รูป แล้วใส่ชุดใหม่ 130 รูป (เดี่ยว/หมู่)
- `tools/import_folders.sh` สคริปต์เรียกฟังก์ชันดึงรูปทีละหลายโฟลเดอร์

## งานที่ค้าง
1. รัน `supabase/pending_replace_photos.sql` ใน SQL Editor ของ Supabase
2. (เสร็จแล้ว) ขึ้นเว็บด้วย GitHub Pages
3. โซน 1 SIAM, 10 IGNITION, 13 AURA ยังไม่มีรูป; ฉากดอกไม้คริสตัลใส และฉากลูกบอลไฟชมพู ยังไม่รู้ว่าโซนไหน
