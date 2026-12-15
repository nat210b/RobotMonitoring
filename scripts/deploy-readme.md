# Robot Monitoring: อัปเดต

ต้องมี **Node.js** บน server (ไม่ต้อง `npm install`)

## ก่อนเริ่ม

- [ ] เปิด PowerShell แบบ **Run as administrator**
- [ ] ไม่ต้องแก้ `.env` เดิมบน server (สคริปต์ไม่เขียนทับ)

## ขั้นตอน

1. แตก zip ทั้งก้อนไว้ที่ `<โฟลเดอร์โปรเจกต์>\releases\<ชื่อ release>\`
   - `update.ps1` ต้องอยู่ข้าง `package\`
2. เปิด PowerShell ในโฟลเดอร์ release นั้น

   ```powershell
   cd <โฟลเดอร์ release>
   ```

3. เช็ค path ก่อน (ไม่เปลี่ยนอะไร)

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\update.ps1 -CheckOnly
   ```

   - โฟลเดอร์แอป, service, พอร์ต ถูกต้อง
   - ไม่มีบรรทัด `PROBLEM`
4. อัปเดตจริง

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\update.ps1
   ```

   - สคริปต์จะ backup, หยุด service, คัดลอกของใหม่, เริ่ม service
   - ถ้าแอปไม่ตอบ จะย้อนกลับเอง
5. ทดสอบ
   - เปิด `http://localhost:<พอร์ต>/api/v1/health` ต้องเห็น `"ok":true`
   - เปิดแอปจากเครื่องอื่น กด `Ctrl+F5`
   - กดไอคอนเฟือง ดู **Version** และ **Build ID** ว่าเป็นของใหม่

## สิ่งที่สคริปต์ทำ / ไม่ทำ

- แทนที่เฉพาะไฟล์และโฟลเดอร์ที่มีใน `package\`
- ไม่แตะ `releases\`, `logs\`, ไฟล์ service และ `.env`
- Backup ที่ `<โฟลเดอร์โปรเจกต์>_backups` (เก็บ 5 ชุดล่าสุด)

## ถ้า path ไม่ถูก

ใส่เฉพาะตัวที่ผิด แล้วลอง `-CheckOnly` ก่อน

```powershell
powershell -ExecutionPolicy Bypass -File .\update.ps1 -CheckOnly `
  -Root "<โฟลเดอร์โปรเจกต์>" -AppDir "<โฟลเดอร์แอป>" -ServiceExe "<service .exe>"
```

## ถ้าเจอปัญหา

| ข้อความ | วิธีแก้ |
| --- | --- |
| `No package\server.js next to update.ps1` | แตก zip ใหม่ อย่าให้โฟลเดอร์ซ้อน |
| `not under <root>\releases\<release>\` | ย้ายไปไว้ใต้ `releases\` หรือใส่ `-Root` |
| `No server.js in the app folder` | ใส่ `-AppDir` |
| `Service wrapper not found` / `More than one service XML` | ใส่ `-ServiceExe` |
| `Run this script as Administrator` | เปิด PowerShell ด้วย Run as administrator |
| ย้อนกลับเอง | ดู log ของ service และตรวจ `.env` |

## ย้อนเวอร์ชันเอง

```powershell
& "<service .exe>" stop
robocopy "<backup>\backup-<วันที่>-<เวลา>" "<โฟลเดอร์แอป>" /E
& "<service .exe>" start
```

> ใช้ `/E` เท่านั้น ห้ามใช้ `/MIR`
