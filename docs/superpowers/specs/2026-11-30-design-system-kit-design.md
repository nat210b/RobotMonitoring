# เอกสารออกแบบ: ชุด Design System สำหรับใช้ซ้ำ

วันที่: 2026-11-30 · สถานะ: รออนุมัติ

รายการที่มีป้าย **[เสนอ]** คือสิ่งที่ผู้เขียนตัดสินใจแทน ยังเปลี่ยนได้

## 1. ความต้องการและเหตุผล

นำหน้าตาและ component ที่ออกแบบไว้ใน Robot Monitoring ไปใช้กับโปรเจกต์อื่น โดยอ้างอิงจาก component จริง

ขอบเขตที่ขอ: dropdown, dropdown content, toggle, div, button และสีตาม state

## 2. เป้าหมาย

- มีโฟลเดอร์ `design-system/` ที่คัดลอกทั้งโฟลเดอร์ไปโปรเจกต์อื่นแล้วใช้ได้ โดยไม่ต้องพึ่งไฟล์อื่นของ repo นี้
- component ในโฟลเดอร์ตรงกับต้นฉบับในแอปนี้
- รายการที่เปิดจาก dropdown ใช้หน้าตาของเราตามภาพอ้างอิง รองรับ Dark และ Light
- มีเอกสารบอกวิธีใช้และสีของแต่ละ state

## 3. สิ่งที่ไม่ทำ

- ไม่ทำ npm package และไม่มีระบบอัปเดตโปรเจกต์ที่คัดลอกไปแล้ว
- ไม่สร้าง component `Dropdown` ใหม่
- ไม่รวม component อื่น (Modal, Sidebar, DataTable, กราฟ ฯลฯ)
- ไม่ออกแบบหน้าแอปใหม่
- ไม่รองรับ framework อื่นนอกจาก React

## 4. สิ่งที่ถือว่าล้มเหลว

- ต้องแก้ Button หรือ Toggle สองที่ให้ตรงกันด้วยมือ
- คัดลอกไปแล้วสีหรือ HUD class หาย
- แอปเดิมหน้าตาเปลี่ยนนอกเหนือจากรายการใน dropdown
- dropdown ใช้ keyboard ไม่ได้

## 5. ข้อจำกัด

- โปรเจกต์ปลายทางใช้ React 19, TypeScript และ Tailwind v4 **[เสนอ]**
- dependency ปลายทางมีเพิ่มเพียง `lucide-react` (ลูกศรใน `Select`) และไม่เพิ่ม dependency ให้ repo นี้
- `appearance: base-select` รองรับ Chrome 135+, Edge 135+ และ Safari 27 ส่วน Firefox ยังไม่รองรับ และจะแสดงรายการแบบเดิมของ browser
- บนมือถือที่รองรับ `base-select` จะไม่ใช้ตัวเลือกแบบเดิมของระบบ (เช่น วงล้อบน iOS) อีกต่อไป

## 6. ทางเลือกที่พิจารณา

### 6.1 รูปแบบของชุดใช้ซ้ำ

| ทางเลือก | ข้อดี | ข้อเสีย |
| --- | --- | --- |
| A. คู่มืออย่างเดียว | ใช้ได้กับทุก framework | ต้องเขียน component ใหม่ หน้าตาอาจเพี้ยน |
| **B. ชุดคัดลอก (เลือก)** | ได้โค้ดจริง ไม่ต้องดูแลระบบ package | ต้องรัน script หลังแก้ต้นฉบับ |
| C. package กลาง | อัปเดตตาม version | ต้องแก้ import และดูแลการ publish |

เหตุผลที่เลือก B: ได้ component ที่ออกแบบไว้ไปใช้ต่อทันที และยังขยับไปเป็น C ได้ภายหลัง

### 6.2 วิธีทำ dropdown

| ทางเลือก | ข้อดี | ข้อเสีย |
| --- | --- | --- |
| **1. ตกแต่ง `Select` เดิมด้วย `base-select` (เลือก)** | โค้ดน้อย, browser จัดการ keyboard / screen reader / ตำแหน่ง, โค้ดที่เรียกใช้ไม่ต้องแก้ | Firefox และ browser รุ่นเก่าแสดงรายการแบบเดิม |
| 2. สร้าง `Dropdown` + `DropdownContent` | หน้าตาเหมือนกันหลาย browser กว่า | ต้องเขียนและทดสอบ keyboard กับการจัดตำแหน่งเอง |

เหตุผลที่เลือก 1: โค้ดน้อยกว่ามากและย้ายไปโปรเจกต์อื่นง่าย

## 7. โครงสร้างโฟลเดอร์

```
design-system/
  README.md            เขียนมือ: ติดตั้งในโปรเจกต์ใหม่
  tokens.css           สร้างโดย script
  components/          สร้างโดย script
    index.ts
    cn.ts
    Field.tsx
    Button.tsx
    Toggle.tsx
    Select.tsx
    Card.tsx
    Badge.tsx
  docs/                เขียนมือ
    state-colors.md
    button.md
    toggle.md
    dropdown.md
    panel.md
```

| คำที่ขอ | component |
| --- | --- |
| dropdown, dropdown content | `Select` (ช่อง และรายการที่เปิดออกมา) |
| toggle | `Toggle` |
| div | `Card` และ class `.hud` **[เสนอ]** |
| button | `Button` |
| สีตาม state | token สถานะ และ `Badge` **[เสนอ]** ให้รวม `Badge` |

เอกสารใน `design-system/` เขียนเป็นภาษาอังกฤษเหมือน `DESIGN-SYSTEM.md` เดิม **[เสนอ]**

## 8. แหล่งต้นฉบับและการสร้างสำเนา

- ต้นฉบับ component ยังอยู่ที่ `app/component/ui/`
- ย้ายส่วนกลางของ `app/globals.css` ไป `app/styles/tokens.css` แล้วให้ `globals.css` import ต่อจาก `tailwindcss` **[เสนอ]**
  - ย้าย: token สี / รูปทรง / motion ทั้ง Light และ Dark, `@theme inline`, `:focus-visible`, `.hud`, `.hud-danger`, `.hud-success`, `.hud-title`, `.hud-cut`, `.hud-bar`, scrollbar, reduced motion และสไตล์ของ `Select`
  - คงไว้ใน `globals.css`: พื้นหลังตาราง, `.ui-grid`, `.hud-glass`, `.range-selector`, `StatusIcon`, splash และกฎของ `SortableList`
  - ต้องคงลำดับ CSS ให้ `.hud-glass` อยู่หลัง `.hud`, `.hud-danger`, `.hud-success` และ `::before` / `::after` ของ `.hud`
  - `tokens.css` ต้องกำหนดสีพื้นและสีตัวอักษรของ `body` ให้ด้วย เพื่อให้ใช้ได้ในโปรเจกต์ใหม่
  - font ต้องมี fallback เมื่อปลายทางไม่มี `--font-geist-sans` / `--font-geist-mono`
- `scripts/export-design-system.mjs` ใช้ Node ล้วน
  - คัดลอก `tokens.css` และ component ตามรายชื่อในข้อ 7 พร้อมสร้าง `components/index.ts`
  - ใส่หัวไฟล์ว่าเป็นไฟล์ที่สร้างอัตโนมัติ ห้ามแก้ตรง ๆ โดย `"use client"` ยังต้องเป็น directive แรกของไฟล์
  - ถ้า component ที่ export import ไฟล์นอกรายชื่อ ให้ script แจ้ง error
- คำสั่ง: `npm run design-system:export` และ `npm run design-system:check` (ไม่เขียนไฟล์ และ fail เมื่อสำเนาไม่ตรงต้นฉบับ) **[เสนอ]**

## 9. หน้าตาของ dropdown

ภาพอ้างอิง: ช่อง "Robot status" ใน Dark theme ที่รายการเปิดอยู่ แถวที่เลือกเป็นแถบน้ำเงินทึบ

- เปิดใช้ `appearance: base-select` ภายใน `@supports` ทั้งที่ `select` และ `::picker(select)` ผ่าน class เฉพาะของ `Select`
- ช่อง dropdown ต้องหน้าตาเหมือนเดิม ใช้ลูกศร `ChevronDown` เดิม และซ่อน `::picker-icon`
- รายการ: พื้น `--surface`, เส้นขอบ `--border`, มุมเหลี่ยม, กว้างอย่างน้อยเท่าช่อง, สูงจำกัดและเลื่อนภายในได้, ไม่ล้นจอ
- แถวที่เลือก: พื้น `--brand-active` ตัวอักษรขาว ต้องได้ contrast อย่างน้อย 4.5:1 ถ้าไม่ถึงให้ปรับพื้นเข้มลง **[เสนอ]**
- แถวที่ hover หรือ focus: พื้น `--surface-3` และต้องเห็น focus จาก keyboard ชัดเจน รวมถึงตอนอยู่บนแถวที่เลือก
- แถวที่ disabled: จางลงและเลือกไม่ได้
- ซ่อน `option::checkmark` ให้ตรงกับภาพ **[เสนอ]**
- ความสูงแถวอย่างน้อย 40px สำหรับจอสัมผัส **[เสนอ]**
- API ของ `Select` ไม่เปลี่ยน

## 10. สีตาม state

| State | สี | Token | การใช้ |
| --- | --- | --- | --- |
| PASS | เขียว | `--success` | `Badge tone="success"` |
| FAIL | แดง | `--danger` | `Badge tone="danger"` |
| WARNING | เหลืองอำพัน | `--warning` | `Badge tone="warning"` |
| INFO | น้ำเงิน / ฟ้า | `--info` | `Badge tone="info"` |
| IDLE | เทา | `--idle` (ใหม่) | `Badge tone="idle"` (ใหม่) |

- เพิ่ม `--idle` และ tone `idle` โดยค่าเริ่มต้นประมาณ `oklch(62% 0.015 255)` ต้องอ่านออกทั้งสอง theme **[เสนอ]**
- สีต้องมาคู่กับข้อความหรือ icon เสมอ
- **รอตัดสินใจ:** `--info` ปัจจุบันคือ `oklch(58.54% 0.204 277.1)` ออกน้ำเงินอมม่วง ขณะที่ AGENTS.md ระบุ Blue / Cyan ค่าเริ่มต้นคือ **คงค่าเดิม** **[เสนอ]**
- `state-colors.md` ต้องรวมสี hover / active / disabled / focus ของ control ด้วย

## 11. เอกสารและตัวอย่างในแอป

- อัปเดต `docs/agent/DESIGN-SYSTEM.md`: ที่อยู่ token ใหม่, dropdown, IDLE และคำสั่ง export
- อัปเดตหน้า `/design`: แสดง IDLE คู่กับ state อื่น
- `README.md` ของชุด: dependency, การ import `tokens.css`, การตั้ง theme ด้วย `data-theme`, ตัวอย่างใช้งาน และข้อจำกัดของ browser
- เอกสาร component แต่ละไฟล์: ตัวอย่างโค้ด, props, state และข้อควรระวัง

## 12. การตรวจรับ

1. `npm run lint`, `npx tsc --noEmit` และ `npm run build` ผ่าน
2. `npm run design-system:check` ผ่านหลัง export และ fail เมื่อลองแก้สำเนา
3. สร้างโปรเจกต์ React + Tailwind v4 ชั่วคราวนอก repo ใช้เพียงโฟลเดอร์ `design-system/` แล้ว build ได้ และสีกับ HUD class แสดงครบ
4. Chrome หรือ Edge: ตรวจ dropdown ทั้ง Dark / Light, ใช้ keyboard (ลูกศร, Enter, Escape), ใน Modal และใกล้ขอบจอล่าง
5. Firefox (ถ้ามีในเครื่อง): เลือกค่าได้ตามปกติ ถ้าไม่มีให้รายงานว่ายังไม่ได้ทดสอบ
6. หน้าแอปเดิมไม่เปลี่ยน นอกจากรายการใน dropdown และตัวอย่าง IDLE

## 13. สิ่งที่คนลงมือทำตัดสินใจเองได้

ชื่อ class ภายใน, ค่าระยะห่างและ animation ของรายการ (ใช้ motion token เดิม), รายละเอียดภายใน script และการจัดหน้าของเอกสาร
