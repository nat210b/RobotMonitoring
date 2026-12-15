# CP ROBOTIC PROCESS AUTOMATION ROOM Dashboard

A web dashboard project for monitoring robots and product workflows in a shared
operating room. The planned experience includes a Three.js 3D room model with
isometric and free-view camera modes, plus robot and product-flow information
from MongoDB.

## Project status

The current app is an early UI design-system prototype, not yet the complete
robot-monitoring dashboard. It includes reusable dashboard components and
sample fleet records. The 3D room visualization, live robot workflows, and
MongoDB integration are planned and are not implemented yet.

## Current UI prototype

The prototype demonstrates:

- Dashboard colors, typography, and surface styles
- Reusable buttons, badges, cards, form controls, and responsive grid
- A sortable robot-fleet table and pagination
- Example robot status and summary data (static sample data)

## Tech stack

- [Next.js](https://nextjs.org/) 16 with the App Router
- [React](https://react.dev/) 19 and [TypeScript](https://www.typescriptlang.org/)
- [Tailwind CSS](https://tailwindcss.com/) 4
- [Three.js](https://threejs.org/) is a project dependency for the planned 3D
  visualization; no room scene is implemented yet.

## Getting started

### Requirements

- Node.js and npm

### Install and run

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.
To use a different port, set `PORT` in `.env` (for example, `PORT=3001`). The
`dev` and `start` scripts load `.env` before starting Next.js so the setting
takes effect.

## Available scripts

```bash
npm run dev    # Start the local development server
npm run lint   # Run ESLint
npm run build  # Create a production build
npm run start  # Start the production server
npm run deploy # Build and pack a self-contained copy into ./deploy for hosting (see below)
```

## Setup on Windows Server (MongoDB + Windows service)

These steps host the dashboard on a Windows Server machine so every PC on the LAN can open it, and
keep it running as a Windows service that starts with the server. The app needs a MongoDB database;
it can run on the same server or on another machine.

### 1. Install the requirements

On the **host server**:

- **Node.js 20.9 or newer** (the current LTS is recommended): install with the Windows installer from
  [nodejs.org](https://nodejs.org/). Check with `node -v`.
- **MongoDB Community Server** (if the database runs on this server): install the Windows MSI from
  [mongodb.com](https://www.mongodb.com/try/download/community) and keep **"Install MongoD as a
  Service"** ticked. Also install **mongosh** (MongoDB Shell) to run the commands below.
- **WinSW** (Windows Service Wrapper), used to run Node.js as a service: download `WinSW-x64.exe`
  (v2.12.0) from the [WinSW releases page](https://github.com/winsw/winsw/releases). Step 7 sets it up.

On the **build machine** (your development PC): Node.js and npm, plus this repository.

### 2. Prepare MongoDB

The app creates its collections (`robots`, `robotStatus`, `sectionOrders`, the `machineVideos` GridFS bucket)
and indexes on first use, so you only need a database user.

1. Open `mongosh` on the database server and create a user that can read and write the app database:

   ```js
   use admin
   db.createUser({
     user: "robot_app",
     pwd: "change-this-password",
     roles: [{ role: "readWrite", db: "robot_monitoring" }],
   })
   ```

2. Turn on authentication. Edit `C:\Program Files\MongoDB\Server\<version>\bin\mongod.cfg` and add:

   ```yaml
   security:
     authorization: enabled
   ```

3. **Only if the app runs on a different machine from MongoDB**: in the same file, let MongoDB listen on
   the network (`net:` → `bindIp: 0.0.0.0`, or the server's own IP), and open port 27017 to the app
   server only:

   ```powershell
   New-NetFirewallRule -DisplayName "MongoDB" -Direction Inbound -Protocol TCP -LocalPort 27017 -RemoteAddress <app-server-ip> -Action Allow
   ```

4. Restart MongoDB (PowerShell as Administrator): `Restart-Service MongoDB`

### 3. Configure `.env`

On the build machine, copy `.env.example` to `.env` and fill it in:

```dotenv
# Same server: 127.0.0.1. Other server: its IP. URL-encode special characters in the password.
MONGODB_URI=mongodb://robot_app:change-this-password@127.0.0.1:27017/?authSource=admin
MONGODB_DB=robot_monitoring
# Port the dashboard listens on
PORT=3333
```

`npm run deploy` copies the settings from this file into `deploy\package\.env` and the zip (only the keys listed in
`.env.example`; other secrets in your `.env` are left out). On the server, `update.ps1` copies it only when the
app folder has no `.env` yet, so an update never overwrites the server's own. You can edit `.env` in the app
folder on the server later; restart the service afterwards.

### 4. Build the package

On the build machine:

```bash
npm install
npm run deploy
```

This builds the app and writes `deploy\`:

| Path | What it is |
| --- | --- |
| `deploy\package\` | The build: standalone server, `node_modules`, static files, `start.mjs`, and `.env` |
| `deploy\update.ps1` | The update script (backup, copy, restart, rollback) |
| `deploy\update-robot-monitoring-<yyyy-mm-dd>.zip` | `update.ps1` + `package\` (including `.env`): this is what you copy to the server |

The zip holds only the build, the script and `.env`: no service XML, no README. The host does not need
`npm install`. The `.env` contains the database password, so send the zip only to the servers and delete it
afterwards.

### 5. First install: copy to the server and test

1. Copy the zip to the server and extract it, for example into `D:\apps\robot-monitoring-setup\`.
2. Create the app folder (for example `D:\apps\robot-monitoring`) and copy **the contents of `package\`**
   into it, so `server.js`, `start.mjs` and `.next` sit directly in the app folder.
3. The `.env` is already inside `package\`, so it is copied with the rest. Check its `MONGODB_URI` fits
   this server (`127.0.0.1` only if MongoDB runs on the same machine), or edit it.
4. Open a terminal in the app folder and run `npm start`. It prints the addresses to use:

   ```text
   Robot Monitoring starting on port 3333
     Local: http://localhost:3333
     LAN:   http://192.168.1.20:3333
   ```

5. Open `http://localhost:3333/api/v1/health`. It should answer `{"ok":true,"database":"robot_monitoring",...}`.
   An `"ok":false` answer shows the MongoDB error (wrong password, MongoDB not running, blocked port).
6. Stop it with `Ctrl+C`.

### 6. Allow LAN access through the firewall

PowerShell as Administrator (use your `PORT`):

```powershell
New-NetFirewallRule -DisplayName "Robot Monitoring" -Direction Inbound -Protocol TCP -LocalPort 3333 -Action Allow
```

### 7. Run it as a Windows service (WinSW)

Keep the service wrapper in its own folder, apart from the app, so an update can replace the whole app
folder without touching the service.

1. Create `C:\services\RobotMonitoring` and copy `WinSW-x64.exe` into it, renamed to
   `RobotMonitoring.exe`. WinSW v2 reads the XML file with the same name next to the exe.
2. In the same folder, create `RobotMonitoring.xml`. Adjust the paths if you used other folders:

   ```xml
   <service>
     <id>RobotMonitoring</id>
     <name>Robot Monitoring Dashboard</name>
     <description>CP-Innovation AI Team robot monitoring dashboard (Next.js, LAN).</description>
     <executable>C:\Program Files\nodejs\node.exe</executable>
     <arguments>start.mjs</arguments>
     <!-- The app folder: start.mjs reads .env from here -->
     <workingdirectory>D:\apps\robot-monitoring</workingdirectory>
     <startmode>Automatic</startmode>
     <!-- Only when MongoDB runs on this same server: start the dashboard after it. Remove otherwise. -->
     <depend>MongoDB</depend>
     <onfailure action="restart" delay="10 sec"/>
     <onfailure action="restart" delay="30 sec"/>
     <resetfailure>1 hour</resetfailure>
     <!-- %BASE% is this folder; logs go to C:\services\RobotMonitoring\logs -->
     <logpath>%BASE%\logs</logpath>
     <log mode="roll-by-size">
       <sizeThreshold>10240</sizeThreshold> <!-- KB -->
       <keepFiles>8</keepFiles>
     </log>
   </service>
   ```

3. Install and start it (PowerShell as Administrator):

   ```powershell
   cd C:\services\RobotMonitoring
   .\RobotMonitoring.exe install
   .\RobotMonitoring.exe start
   .\RobotMonitoring.exe status   # should print "Started"
   ```

The wrapper and the app can be on different drives: every path in the XML is absolute, so for example
WinSW can stay in `C:\services\RobotMonitoring` with `<workingdirectory>D:\apps\robot-monitoring</workingdirectory>`.
The app drive must be a local disk of the server, not a mapped network drive: the service runs as
LocalSystem, which does not see drive letters mapped by a user.

The service starts with Windows, reads `.env` from the app folder, listens on every network interface,
and restarts if the app crashes. If the page does not open, read `RobotMonitoring.out.log` and
`RobotMonitoring.err.log` in `C:\services\RobotMonitoring\logs`.

Other commands (run in the same folder): `.\RobotMonitoring.exe restart`, `.\RobotMonitoring.exe stop`,
and `.\RobotMonitoring.exe uninstall` (stop it first). After changing the XML, run `stop`, `uninstall`,
`install` and `start` again so the change takes effect. You can also manage it in `services.msc`.

### Updating to a new version (with backup)

An update is only the zip: `update.ps1` and the `package\` build. It never touches the service
XML, the WinSW `.exe`, `logs\`, `releases\` or the server's own `.env` (the `.env` in the zip is used only
when the app folder has none). It does this:

1. finds its paths (see below) and shows them;
2. stops the service;
3. backs up the files and folders it is about to replace, to `<root>_backups\backup-<date>-<time>`;
4. copies the new build in (only what is in `package\`; folders are mirrored, so files the new version no
   longer has are removed);
5. starts the service and waits up to 60 s for the app to answer;
6. if it does not answer, restores the backup and starts the previous version again;
7. keeps the 5 newest backups.

#### Update steps

1. On the build machine: `npm run deploy`, then copy `deploy\update-robot-monitoring-<yyyy-mm-dd>.zip`
   to the server.
2. Extract the **whole zip** into one folder, so `update.ps1` sits next to `package\`. Where that folder
   goes decides how the script finds the app:

   | Server layout | Extract into |
   | --- | --- |
   | Has a `releases\` folder (robot room PC) | `<project>\releases\<release name>\` |
   | No `releases\` folder (Server 35) | `<project>\update-robot-monitoring-<yyyy-mm-dd>\` (the name must start with `update-`) |

   `<project>` is the folder that holds the service files, for example `D:\Robotroom_F9` on Server 35.
3. Open PowerShell as Administrator **in the folder you extracted into**.
4. Check first. This changes nothing:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\update.ps1 -CheckOnly
   ```

   Read the `Root`, `App folder`, `Service`, `Port` and `Installed` lines, and make sure there is no
   `PROBLEM` line. `Installed` / `New` show the running and the new version.
5. Update:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\update.ps1
   ```

   `-ExecutionPolicy Bypass` lets this one script run without changing the server's execution policy.
6. Check the result: `http://localhost:<port>/api/v1/health` answers `"ok":true`, then open the app from
   another PC with `Ctrl+F5` and look at **Version** and **Build ID** in the settings (gear) drawer.

#### How the script finds its paths

- **Root** is the folder above `releases\`, or the folder above `update-*\`.
- **Service XML** is the one `.xml` containing `<service>` under Root (`releases`, `node_modules`, `logs`
  and `.next` are skipped). The service `.exe` is the file with the same name.
- **App folder** is the XML's `<workingdirectory>`, **Port** is the XML's `PORT` (else `.env`), and
  **backups** go to `<Root>_backups`.

If a path is wrong, give only the one that is wrong and try `-CheckOnly` again:

```powershell
powershell -ExecutionPolicy Bypass -File .\update.ps1 -CheckOnly `
  -Root "D:\Robotroom_F9" -AppDir "D:\Robotroom_F9" -ServiceExe "D:\Robotroom_F9\RobotMonitoring.exe"
```

Other parameters: `-BackupRoot <folder>`, `-Keep <n>` (backups to keep, default 5), `-WaitSeconds <n>`.

#### If something goes wrong

| Message | Fix |
| --- | --- |
| `No package\server.js next to update.ps1` | Extract the zip again into one folder; do not nest the folders |
| `not under <root>\releases\<release>\ or <root>\update-*\` | Move the folder there, or pass `-Root` |
| `No server.js in the app folder` | Pass `-AppDir`. For a first install use "First install" above, since the script only updates |
| `Service wrapper not found` / `More than one service XML` | Pass `-ServiceExe` |
| `Run this script as Administrator` | Open PowerShell with Run as administrator |
| The script rolled back | Read the service logs and check `.env`; the previous version is running again |

To go back to an earlier version by hand: stop the service, copy the files from
`<Root>_backups\backup-<date>-<time>` back into the app folder with `robocopy "<backup>" "<app folder>" /E`
(use `/E`, never `/MIR`), then start the service.

### Without WinSW (Task Scheduler)

If you cannot use WinSW, start the app at boot with a scheduled task instead (PowerShell as
Administrator). The settings remove the default 3-day run limit (which would stop the app) and retry if it
fails to start; unlike the service, it writes no log file:

```powershell
$app = "D:\apps\robot-monitoring"
$action = New-ScheduledTaskAction -Execute "C:\Program Files\nodejs\node.exe" -Argument "start.mjs" -WorkingDirectory $app
$trigger = New-ScheduledTaskTrigger -AtStartup
$settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName "RobotMonitoring" -Action $action -Trigger $trigger -Settings $settings -User "SYSTEM" -RunLevel Highest
Start-ScheduledTask -TaskName "RobotMonitoring"
```

## Project structure

```text
app/
  component/
    ui/          Reusable UI components
    machine/     Store machine component
  globals.css    Global styles and design tokens
  layout.tsx     Root layout and page metadata
  page.tsx       Current design-system prototype
public/          Static assets
```

## Database (MongoDB)

Connection comes from `MONGODB_URI` / `MONGODB_DB` in `.env` (see `.env.example`). Check it with
`GET /api/v1/health`.

### `robots` collection — robot details

One document per machine in the room. Shared type: `Robot` in `app/lib/robots.ts`.

```jsonc
{
  "_id": { "$oid": "6af56028977f688977ade929" },
  "machineID": "LTA-02",            // machine in the 3D room (ROOM_LAYOUT id); unique
  "desc": "TEST",
  "robotID": "1",                   // unique; referenced by robotStatus.robot_id
  "robotName": "TEST",
  "robotStatus": "FAIL",            // "FAIL" | "PASS" | "MAINTAIN" — shown as the badge over the machine
  "runningNo": 1,
  "updatedAt": { "$date": "2026-11-12T06:43:52.756Z" },
  "viedoURL": ""                    // (sic) legacy field; videos are now uploaded per machine type
}
```

API: `GET /api/v1/robots`, `PUT /api/v1/robots/:machineId` (create or update from the side bar).

### `robotStatus` collection — log of each robot

One document per inspection result (a log, newest last). Shared type: `app/lib/robotStatus.ts`.

```jsonc
{
  "_id": { "$oid": "6af569c439203ae78e8ebf25" },
  "robot_id": "1",                  // must match robots.robotID
  "status": "FAIL",                 // "FAIL" | "PASS"
  "failDetail": "missing part",     // why it failed; empty for a PASS
  "datetime": { "$date": "2026-11-12T07:24:52.514Z" }
}
```

API: `POST /api/v1/robot-status` with `{ robot_id, status, failDetail?, datetime? }` (datetime defaults to
now). It answers 422 when `robot_id` matches no robot in `robots`.

### `sectionOrders` collection — machine order in each section

One document per room section whose order has been edited (the machine No. 1, 2, ... shown in the section
side bar and edited there or in the machine's edit form). Sections without a document use the floor-plan order (`ROOM_SECTIONS` in
`app/component/room/floorPlan.ts`). Shared type: `SectionOrder` in `app/lib/sectionOrder.ts`.

```jsonc
{
  "_id": { "$oid": "6b0a1c2d3e4f5a6b7c8d9e0f" },
  "sectionId": "upg",                          // ROOM_SECTIONS id; unique index
  "machineIds": ["UPG-03", "UPG-01", "UPG-02"], // every machine of the section exactly once, No. 1 first (shortened here)
  "updatedAt": { "$date": "2026-11-25T08:00:00.000Z" }
}
```

On read, ids no longer in the section are dropped and machines added to the floor plan later are appended,
so the list always matches the room. API: `GET /api/v1/section-orders`, `PUT /api/v1/section-orders/:sectionId`
with `{ machineIds }` (400 unless it lists each machine of the section exactly once).

### Machine videos (GridFS bucket `machineVideos`)

One video per machine **type**, shared by every machine of that type, stored in
`machineVideos.files` / `machineVideos.chunks` (file metadata carries the machine type).
API: `GET /api/v1/machine-videos`, and `GET` / `PUT` / `DELETE /api/v1/machine-videos/:type`.

## Planned direction

The intended dashboard will bring together:

- A combined-room 3D view of robots and work areas
- Isometric and free camera views of the room
- Robot activity and product workflow status
- Robot and workflow data received from MongoDB

The room view already reads and writes robot records in MongoDB (see Database above); the
remaining items are goals for future development.


if 5 machine in section that have 5 or nor than five  is have log as fail the section will display orange section and have warning 

FACTORY 9 

performance 
output hrs bar

ตอนที่คลิกรายการเครื่องใน section ให้ซูมกล้องไปที่เครื่องนั้น แต่ไม่ต้องเข้าหน้าฟอร์มการแก้ไข้ข้อมูล
เพิ่มกรอบของเครื่อง machine ที่ถูกเลือกใน canvas
ให้หน้า log รูปเครื่องขยับได้ด้วย
เพิ่ม yeild ของ section ของแต่ละเครื่อง
เพิ่ม 360 ในแต่ละส่วน
เพิ่มหมายเลขของแต่ละเครื่องใน section

เพิ่มรูปให้เป็นแบบวน step 