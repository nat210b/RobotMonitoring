# Robot Monitoring: วิธีอัปเดตแอปบนเครื่อง server

โฟลเดอร์นี้คือแอปที่ build เสร็จแล้ว เครื่อง server ต้องมี **Node.js** เท่านั้น (ไม่ต้อง `npm install`)

> ไฟล์ `.env` มีรหัสผ่าน database อย่าแจกโฟลเดอร์นี้ให้คนอื่น

## ก่อนเริ่ม

ค่าที่ `update.ps1` ใช้อยู่ (ถ้าเครื่องคุณไม่ตรง ดูหัวข้อ "ถ้าโฟลเดอร์ไม่ตรงกับค่าเริ่มต้น" ด้านล่าง)

| อะไร | ค่าเริ่มต้น |
| --- | --- |
| โฟลเดอร์แอปที่รันอยู่ | `D:\apps\robot-monitoring` |
| Windows service | `C:\services\RobotMonitoring\RobotMonitoring.exe` |
| โฟลเดอร์ backup | `D:\apps\robot-monitoring-backups` (เก็บ 5 ชุดล่าสุด) |

## ขั้นตอนอัปเดต

### ขั้นที่ 1: Build บนเครื่องพัฒนา

```bash
npm run deploy
```

จะได้โฟลเดอร์ `deploy` ใหม่ (รวมไฟล์นี้ด้วย)

### ขั้นที่ 2: คัดลอกโฟลเดอร์ไปที่ server

คัดลอกโฟลเดอร์ `deploy` ไปไว้ที่ **ที่อื่นที่ไม่ใช่โฟลเดอร์แอปที่รันอยู่** เช่น

```text
D:\apps\robot-monitoring-new
```

> ห้ามวางทับโฟลเดอร์แอปเดิม สคริปต์จะไม่ยอมรัน

### ขั้นที่ 3: เปิด PowerShell แบบ Administrator

คลิกขวาที่ PowerShell แล้วเลือก **Run as administrator**

### ขั้นที่ 4: ไปที่โฟลเดอร์ใหม่แล้วรันสคริปต์

```powershell
cd D:\apps\robot-monitoring-new
powershell -ExecutionPolicy Bypass -File .\update.ps1
```

สคริปต์จะทำให้เองทั้งหมดตามลำดับนี้

1. หยุด service
2. backup แอปเดิมไว้ที่ `D:\apps\robot-monitoring-backups\backup-<วันที่>-<เวลา>`
3. คัดลอกของใหม่เข้าไป (**`.env` ของเครื่อง server จะไม่ถูกทับ**)
4. เริ่ม service แล้วรอสูงสุด 60 วินาทีให้แอปตอบ
5. ถ้าแอปไม่ตอบ จะ **ย้อนกลับเป็นเวอร์ชันเดิมให้อัตโนมัติ**
6. ลบ backup เก่า เหลือ 5 ชุดล่าสุด

### ขั้นที่ 5: ตรวจว่าอัปเดตสำเร็จ

1. เปิด `http://<ip ของ server>:<PORT>/api/v1/health` ต้องเห็น `{"ok":true,...}`
   (ถ้าเห็น `"ok":false` แปลว่าต่อ MongoDB ไม่ได้ ให้ตรวจ `.env`)
2. เปิดแอป กดไอคอนเฟืองที่มุมขวาบน ดูด้านล่างของ Settings ว่า **Version** และ **Build ID** เป็นของใหม่
3. จอที่เปิดค้างอยู่ให้กด `Ctrl+F5` ครั้งเดียว ไม่เช่นนั้นจะยังเห็นหน้าเก่า

เสร็จแล้ว

## ถ้าโฟลเดอร์ไม่ตรงกับค่าเริ่มต้น

ใส่พารามิเตอร์เพิ่ม

```powershell
powershell -ExecutionPolicy Bypass -File .\update.ps1 `
  -AppDir "D:\apps\robot-monitoring" `
  -ServiceExe "C:\services\RobotMonitoring\RobotMonitoring.exe" `
  -BackupRoot "D:\apps\robot-monitoring-backups" `
  -Keep 5 -WaitSeconds 60
```

## ถ้าอัปเดตแล้วอยากย้อนกลับเวอร์ชันเก่าเอง

เปิด PowerShell แบบ Administrator แล้วรัน (แก้ `<วันที่>-<เวลา>` เป็นชื่อโฟลเดอร์ backup ที่ต้องการ)

```powershell
& "C:\services\RobotMonitoring\RobotMonitoring.exe" stop
robocopy "D:\apps\robot-monitoring-backups\backup-<วันที่>-<เวลา>" "D:\apps\robot-monitoring" /MIR
& "C:\services\RobotMonitoring\RobotMonitoring.exe" start
```

## ติดตั้งครั้งแรก หรือลองรันเร็ว ๆ โดยไม่ใช้ service

เปิด terminal ในโฟลเดอร์นี้แล้วรัน

```powershell
npm start
```

จะแสดงที่อยู่ที่ใช้เปิดแอป (Local และ LAN) หยุดด้วย `Ctrl+C`
ถ้าไม่มีไฟล์ `.env` ให้คัดลอก `.env.example` เป็น `.env` แล้วแก้ค่า MongoDB และ `PORT` ก่อน

## หมายเหตุ

Log จำลองที่สร้างจากปุ่ม "Generate logs" เก็บในเบราว์เซอร์ของแต่ละจอ ไม่ได้เก็บบน server
หลังอัปเดตข้อมูลนี้ยังอยู่ ถ้าอยากเริ่มใหม่ ให้กด "Clear logs" ในหน้า Generate logs

## ถ้าเจอปัญหา

| ข้อความ | วิธีแก้ |
| --- | --- |
| `Run this script as Administrator` | เปิด PowerShell ด้วย Run as administrator |
| `update.ps1 is running from the app folder itself` | ย้ายโฟลเดอร์นี้ไปไว้ที่อื่น แล้วรันจากที่นั่น |
| `Service wrapper not found` | ใส่ `-ServiceExe` ให้ตรงกับ path จริงของ service |
| แอปไม่ตอบแล้วสคริปต์ย้อนกลับเอง | ดู log ของ service (อยู่ข้าง `RobotMonitoring.exe`) ตรวจ `.env` และลิงก์ `/api/v1/health` แล้วลองใหม่ |
