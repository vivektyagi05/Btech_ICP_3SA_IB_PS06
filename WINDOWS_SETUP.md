# PulseJam — Windows 10/11 Setup Guide

This guide walks you step-by-step through installing and running **PulseJam** on a **Windows 10 or Windows 11** computer using **Windows PowerShell** (or the included `.bat` helper scripts).

---

## 1. Required Software Installations

You need:
1. **Node.js (v20 LTS or newer)** — includes `npm`.
2. **Git for Windows** *(required if cloning from GitHub; optional if you extracted a ZIP file)*.
3. **A free MongoDB Atlas account** (cloud database) and a modern browser (Edge, Chrome, or Firefox).

---

## 2. How to Install Node.js

1. Go to [https://nodejs.org/](https://nodejs.org/) and download the **LTS** installer for Windows (`.msi`, 64-bit).
2. Run the installer and keep **"Add to PATH"** enabled (checked by default).
3. Open **Windows PowerShell** (Press `Win + X` → **Terminal** or **Windows PowerShell**) and verify:
   ```powershell
   node -v
   npm -v
   ```
   You should see `v20.x.x` (or `v22.x.x` / `v24.x.x`) and `10.x.x` or newer.

---

## 3. How to Install Git (If Cloning from GitHub)

1. Download **Git for Windows** from [https://git-scm.com/download/win](https://git-scm.com/download/win).
2. Run the installer with default options.
3. Verify in PowerShell:
   ```powershell
   git --version
   ```

---

## 4. Download or Clone the Project

### Option A: Clone from GitHub
```powershell
cd $HOME\Desktop
git clone <REPOSITORY_URL>
cd jam-app
```

### Option B: From a ZIP Archive
1. Right-click the ZIP file → **Extract All...** (avoid deeply nested paths; e.g., extract to `C:\Projects\jam-app`).
2. Open PowerShell and navigate into the extracted folder:
   ```powershell
   cd C:\Projects\jam-app
   ```
   *(Make sure you are inside the folder containing `package.json`, `client`, and `server`.)*

---

## 5. Create the MongoDB Atlas Database

1. Sign up or log in at [https://www.mongodb.com/atlas](https://www.mongodb.com/atlas) and create a free **M0** cluster.
2. **Create a Database User**:
   - In the left sidebar, go to **Database Access** → **Add New Database User**.
   - Choose **Password** authentication, create a username and password (avoid special characters like `@`, `:`, `/`, `#`, `%`, or URL-encode them), and grant **Read and write to any database**.
3. **Allow Network Access**:
   - Go to **Network Access** → **Add IP Address**.
   - Click **Add Current IP Address** (or **Allow Access from Anywhere** `0.0.0.0/0` for easy testing across networks).
4. **Copy the Connection String**:
   - Go to **Database** → click **Connect** on your cluster → **Drivers** → **Node.js**.
   - Copy the connection string. It looks like:
     ```text
     mongodb+srv://<username>:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
     ```
   - Insert `/spotifyJam` right before the `?` and replace `<username>` and `<password>`:
     ```text
     mongodb+srv://myuser:mypassword@cluster0.xxxxx.mongodb.net/spotifyJam?retryWrites=true&w=majority&appName=Cluster0
     ```

---

## 6. Configure `server\.env`

1. In PowerShell (from inside `jam-app`), copy the template file:
   ```powershell
   Copy-Item server\.env.example server\.env
   ```
2. Open `server\.env` in Notepad or VS Code:
   ```powershell
   notepad server\.env
   ```
3. Fill in at least these values and save:
   ```env
   PORT=5001
   MONGO_URI=mongodb+srv://myuser:mypassword@cluster0.xxxxx.mongodb.net/spotifyJam?retryWrites=true&w=majority&appName=PulseJam
   JWT_SECRET=replace_with_a_long_random_string_at_least_32_chars
   STREAM_SECRET=replace_with_another_long_random_string_32_chars
   CLIENT_URL=http://localhost:5173
   STREAM_URL_TTL_SEC=3600
   NODE_ENV=development
   ```
   > **Note:** Never commit or share `server\.env`. It is already ignored by `.gitignore`.

---

## 7. Install Dependencies & Seed the Database

### Option A: Using Windows PowerShell
From the `jam-app` root folder:
```powershell
npm install --prefix server
npm install --prefix client
```
*(Or simply run `npm run install:all` from `jam-app`.)*

Then seed the 45 licensed tracks, 5 demo accounts, and public demo room `PULSE1` into MongoDB Atlas (only needed once):
```powershell
npm run seed --prefix server
```

### Option B: Using the Double-Click Installer
Double-click `install-windows.bat` in the `jam-app` folder (it installs both `server` and `client` dependencies and creates `server\.env` if missing). After editing `server\.env` with your Atlas URI, run `npm run seed --prefix server` in PowerShell.

---

## 8. Start the Backend Server

### Option A: PowerShell (Terminal 1)
```powershell
npm run dev --prefix server
```
### Option B: Batch Script
Double-click `start-server-windows.bat`.

Wait until you see:
```text
MongoDB connected (db=spotifyJam, host=...)
PulseJam server listening on http://localhost:5001
```
You can verify the health endpoint in PowerShell or browser:
```powershell
Invoke-RestMethod http://localhost:5001/api/v1/health
```

---

## 9. Start the Frontend Client

Open a **second** PowerShell window inside `jam-app`:

### Option A: PowerShell (Terminal 2)
```powershell
npm run dev --prefix client
```
### Option B: Batch Script
Double-click `start-client-windows.bat`.

Wait until Vite prints:
```text
VITE v6.x.x  ready
➜  Local:   http://localhost:5173/
```

---

## 10. Open PulseJam in Your Browser

1. Open [http://localhost:5173](http://localhost:5173) in Chrome, Edge, or Firefox.
2. Click **Log in** and use one of the quick demo accounts:
   - **Host:** `ishaan@demo.com` / `Demo@123`
   - **DJ:** `tanya@demo.com` / `Demo@123`
   - **Listener:** `dev@demo.com` / `Demo@123`
   - **Admin:** `admin@demo.com` / `Admin@123`
3. Join room `PULSE1` (**Midnight Lo-fi & Chill**) or create a new room!
4. To test synchronized playback locally, open a second browser profile or InPrivate/Incognito window to `http://localhost:5173/room/PULSE1` and join as a guest or second user.

### Optional: Run Tests, Linting & Production Build on Windows
```powershell
npm test --prefix server
npm run lint --prefix server
npm test --prefix client
npm run lint --prefix client
npm run build --prefix client
```

---

## 11. Troubleshooting Common Windows Errors

| Issue | Cause & Fix |
|---|---|
| `'node' is not recognized as an internal or external command` | Node.js is not in your Windows `PATH`. Install Node.js LTS from `nodejs.org` and restart PowerShell. |
| `npm.ps1 cannot be loaded because running scripts is disabled on this system` | PowerShell execution policy blocked `npm.ps1`. Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` in PowerShell, or use Command Prompt (`cmd`) / the `.bat` scripts. |
| `MongooseServerSelectionError` / `MongoDB connection failed` | Check your internet connection, confirm your IP is allowed in MongoDB Atlas **Network Access** (`0.0.0.0/0` for testing), and verify `MONGO_URI` in `server\.env`. |
| `bad auth : authentication failed` | Wrong Atlas username/password in `server\.env`. If your password has special characters (`@`, `:`, `/`, `#`, `?`, `%`), URL-encode them or use an alphanumeric password. |
| `Port 5001 is already in use` | Another backend instance is already running. Find and stop it in PowerShell:<br>`Get-NetTCPConnection -LocalPort 5001` then `Stop-Process -Id <PID> -Force`<br>Or change `PORT=5002` in `server\.env` and update `client\vite.config.js`. |
| `Windows Defender Firewall` popup on Node.js | Click **Allow access** for Private networks so Vite, Socket.IO, and LAN devices can connect. |
| Audio does not auto-start when joining a playing room | Browser autoplay policy requires a user gesture: click the **"Tap to start listening"** button overlay on the player. |
| `server\uploads` track plays locally but fails after redeploying | Local disk uploads are stored in `server\uploads\`. Set `CLOUDINARY_URL` in `server\.env` for cloud media persistence. |
