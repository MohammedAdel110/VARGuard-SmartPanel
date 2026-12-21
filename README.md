<div align="center">

<img src="frontend/Logo.jpeg" alt="VARGuard — Power Factor Correction Smart Panel Logo" width="360" />

# VARGuard Smart Panel

### Smart Power Factor Correction (PFC) Panel Monitoring, Biometric Access Control & Fire Safety System

[![Python](https://img.shields.io/badge/Python-3.11%2B-3776AB?style=for-the-badge&logo=python&logoColor=white)](backend/requirements.txt)
[![FastAPI](https://img.shields.io/badge/FastAPI-0.115%2B-009688?style=for-the-badge&logo=fastapi&logoColor=white)](backend/app/main.py)
[![React 19](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=0B1120)](frontend/package.json)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](frontend/tsconfig.json)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.1-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](frontend/package.json)
[![Capacitor 6](https://img.shields.io/badge/Capacitor_6-Android_APK-119EFF?style=for-the-badge&logo=capacitor&logoColor=white)](frontend/capacitor.config.ts)
[![SQLite / SQLAlchemy](https://img.shields.io/badge/SQLite-SQLAlchemy_2.0-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](backend/app/database.py)
[![Backend Tests](https://img.shields.io/badge/Backend_Tests-42_passing-10B981?style=for-the-badge&logo=pytest&logoColor=white)](backend/tests/)

</div>

---

## Executive Summary

**VARGuard** is an industrial monitoring, predictive asset health, biometric cabinet access control, and fire safety platform purpose-built for **Low-Voltage Power Factor Correction (PFC) panels** housing capacitor banks and detuned filter reactors.

Industrial capacitor banks degrade rapidly under overvoltage, harmonic distortion (THD), and elevated cabinet temperatures—creating costly power-factor penalties, premature bank failures, and severe thermal/fire hazards. VARGuard unifies real-time electrical telemetry, physics-based State of Health (SoH) and Remaining Useful Life (RUL) modeling, debounced biometric door monitoring, and a latched two-step fire emergency protocol into a single, cohesive stack spanning an embedded Kiosk HMI, an Engineer Mobile PWA, a Native Android App with a lock-screen siren, and a Raspberry Pi edge bridge.

### Why Edge-First & On-Premise?

VARGuard intentionally runs **Edge-First / On-Premise** on the local switchroom host or Raspberry Pi rather than relying on cloud-hosted control loops:

- **Safety-Critical Offline Resilience:** Cabinet biometric interlocks, door-ajar watchdogs, and latched fire alarms keep operating deterministically even if facility WAN/internet connectivity drops completely.
- **Zero Cloud Dependency:** Electrical telemetry, SoH aging calculations, and persisted fire alarm state live locally in async SQLite (`voltguard.db`, swappable to PostgreSQL via `DATABASE_URL`) with zero external SaaS lock-in.
- **Sub-Second LAN Response:** Direct local WebSocket (`/ws/live`) and REST (`/api/v1/*`) delivery on a single port (`0.0.0.0:8000`) gives instant response on the front-mounted Kiosk HMI and on-site engineering phones, with optional one-command remote HTTPS exposure via Cloudflare Quick Tunnel (`cloudflared`).

---

## System Architecture

```mermaid
flowchart LR
    subgraph EdgeLayer["Edge & Simulation Layer"]
        RPI["rpi-edge Bridge\nGPIO / Modbus RTU / DS18B20 / UART\nor --mock Sensor Mode"]
        SIM["/simulator Web Console\nFault Injection & Time-Lapse Aging"]
    end

    subgraph BackendCore["On-Premise FastAPI Backend (Port 8000)"]
        API["REST API + Pydantic v2\n/api/v1/hardware/* & /api/v1/*\nJWT RBAC + X-Hardware-Key"]
        SOH["SOH Health Engine\nhealth_engine.py\nIEC 60831-1 & IEEE C57.91"]
        SAFETY["Safety State Machines\nLatched Fire Protocol\nBiometric Access + Watchdogs"]
        DB[("Async SQLite\nvoltguard.db\nSQLAlchemy 2.0")]
        WS["Realtime WebSocket Hub\n/ws/live + Web Push"]
    end

    subgraph Network["Local LAN / Optional Cloudflare Tunnel (HTTPS)"]
        KIOSK["/kiosk\nPanel Touchscreen HMI\nCover Screen + Fire Takeover"]
        MOBILE["/mobile\nBilingual Engineer PWA\nEN / AR (RTL)"]
        APK["Native Android APK\ncom.varguard.smartpanel\nFireMonitorService + Lock-Screen Siren"]
    end

    RPI -->|"POST /api/v1/hardware/*"| API
    SIM -->|"POST /api/v1/hardware/*"| API
    API --> SOH
    API --> SAFETY
    SOH --> DB
    SAFETY --> DB
    API --> DB
    SAFETY --> WS
    SOH --> WS
    WS -->|"WebSocket /ws/live"| KIOSK
    WS -->|"WebSocket + REST + Push"| MOBILE
    WS -->|"Persistent WS + 3s /fire/state Fallback"| APK
```

> Deep-dive engineering docs: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/HARDWARE_CONTRACT.md](docs/HARDWARE_CONTRACT.md).

---

## Core Capabilities

### 1. Electrical Telemetry & Isolated SOH Health Engine
- **Live Panel & Stage Telemetry:** Ingests line voltage (V), phase/stage current (A), grid frequency (Hz), power factor (cos φ), cabinet temperature (°C), and voltage harmonic distortion (THD-V %) at `1–2 Hz`.
- **Physics-Based State of Health (`backend/app/health_engine.py`):** Zero-dependency pure-Python engine evaluating:
  - **Power Capacitors (`CAP-01`, `CAP-02`, `CAP-03`):** IEC 60831-1 inverse power law voltage stress + I²R current stress + Arrhenius 10 °C thermal doubling + excess THD harmonic penalty.
  - **7% Detuned Filter Reactor (`REACTOR-01`):** IEEE C57.91 / Montsinger copper winding thermal-current aging + harmonic eddy-loss modeling.
  - **Strict Monotonicity:** SoH is clamped to `[0.0%, 100.0%]` and can never drift upward during telemetry—only an explicit Admin **Component Replaced** workflow resets SoH to `100.0%` and logs a replacement audit entry.
- **Strict Validation & Anomaly Auditing:** Every hardware payload is validated against physical LV panel bounds (`0–1500 V`, `0–2000 A`, `-40–200 °C`, `40–70 Hz`, `0–1.0 PF`, `0–100% THD`; `NaN`/`Inf` rejected with `HTTP 422`) and persisted to `telemetry_anomalies`.
- **Preventive Maintenance & Threshold Alerts:** Automated health alerts at `70%`, `50%`, and `30%` SoH plus calendar-day (`90 d`) and operating-hour (`2160 h`) maintenance tracking with signed completion checklists.

### 2. Two-Step Fire Safety Protocol & Native Android Siren
VARGuard persists fire alarm state in SQLite (`fire_alarm_state` + `fire_alarm_events`) so active emergencies survive server restarts and browser refreshes:

1. **Active Fire Latch (`NORMAL` → `ACTIVE`):** Triggered when the fire relay / smoke pin goes `HIGH`. Overrides `/kiosk` with a full-screen red emergency takeover, broadcasts `fire_alarm_update` over `/ws/live`, and dispatches critical notifications.
2. **Step 1 — Acknowledgement (`ACTIVE` → `ACKNOWLEDGED`):** Any authenticated user (`SUPER_ADMIN`, `ADMIN`, or `ENGINEER`) can acknowledge via `POST /api/v1/fire/acknowledge`. The backend automatically attributes the logged-in user's name and biometric ID, silences the active siren latch, and keeps the emergency latched. If the physical sensor transitions `SAFE → HIGH` again (rising edge), the alarm **re-triggers** back to `ACTIVE`.
3. **Step 2 — Safe Reset (`ACKNOWLEDGED` → `NORMAL`):** Restricted exclusively to `ADMIN` and `SUPER_ADMIN` (`POST /api/v1/fire/reset` with `confirm_safe: true`). Premature resets while still `ACTIVE` or while `sensor_triggered = true` are strictly rejected (`HTTP 409`).
4. **Native Android Lock-Screen Siren (`com.varguard.smartpanel`):**
   - `FireMonitorService.kt` runs as a persistent Android `ForegroundService` (`foregroundServiceType="dataSync"`), monitoring `/ws/live` with an automatic 3-second `/api/v1/fire/state` REST fallback.
   - On `ACTIVE` fire state, it triggers a high-priority notification using `USE_FULL_SCREEN_INTENT` on the dedicated `varguard_fire_alarm_v1` alarm channel, loops `res/raw/siren.wav`, wakes the lock screen (`showWhenLocked` + `turnScreenOn`), and opens `MainActivity` directly onto `/mobile?tab=safety`.
   - Automatically cancels the emergency notification and siren as soon as the alarm transitions to `ACKNOWLEDGED` or `NORMAL`.

### 3. Biometric Cabinet Access Control
- **Debounced Verification:** Server-clock-authoritative `3.0 s` reed-switch bounce filtering prevents duplicate `DOOR_OPEN` / `DOOR_CLOSED` noise while preserving instant detection of unauthorized attempts.
- **Door-Ajar Watchdog:** A 1-second background asyncio watchdog transitions open doors to `DOOR_AJAR` once elapsed time exceeds `doorAjarThresholdSeconds` (default `300 s` / 5 minutes) and dispatches photo-attributed warnings.
- **Hardware Heartbeat Watchdog:** Flags `HARDWARE OFFLINE / STALE DATA` across all clients if no heartbeat or telemetry arrives within `hardwareHeartbeatTimeoutSeconds` (default `10 s`).
- **Audit Trail:** Logs every authorized unlock, door close (with exact open duration), door-ajar warning, and unrecognized/deactivated biometric attempt (`SECURITY / CRITICAL`).

### 4. Unified Auth & 3-Tier RBAC
- **Unified Credential Login:** Sign in via email (case-insensitive) or `biometric_id` + password (`POST /api/v1/auth/login`), backed by 12-round `bcrypt` hashing.
- **Configurable Long-Lived JWT:** HS256 access tokens default to `JWT_EXPIRE_HOURS=720` (30 days) so the Android background `FireMonitorService` stays authenticated continuously.
- **Per-Request `is_active` Enforcement:** `get_current_user` re-verifies the user record in SQLite on every authenticated request; deactivated accounts are immediately blocked with `HTTP 403`.
- **Team-Scoped Isolation & Hierarchy Guardrails:** `ENGINEER` users only see teammates within their own `team`, `ADMIN` users can only manage `ENGINEER` accounts, and the last active `SUPER_ADMIN` cannot be demoted, deactivated, or deleted (`HTTP 409`).

#### Role Permissions Matrix

| Capability / Resource | `SUPER_ADMIN` | `ADMIN` | `ENGINEER` |
| :--- | :---: | :---: | :---: |
| Sign in (`/login`), view `/mobile`, live telemetry & logs | ✅ | ✅ | ✅ |
| Self-service password change, phone edit (`PATCH /profile/me`), & own photo upload | ✅ | ✅ | ✅ |
| Fire Safety **Step 1: Acknowledge Alarm** (auto-attributed) | ✅ | ✅ | ✅ |
| Fire Safety **Step 2: Safe Reset** (`POST /api/v1/fire/reset`) | ✅ | ✅ | ❌ (`403`) |
| View Engineers directory (`GET /api/v1/engineers`) | All teams | All teams | Own team only |
| Create / Edit / Photo / Delete **`ENGINEER`** accounts | ✅ | ✅ | ❌ (`403`) |
| Create / Edit / Promote / Delete **`ADMIN`** or **`SUPER_ADMIN`** accounts | ✅ (protects last active) | ❌ (`403`) | ❌ (`403`) |
| Components & Datasheets CRUD + Explicit **Component Replace** (SoH → 100%) | ✅ | ✅ | ❌ (`403`) |
| Maintenance Schedule edits & Completion logbook writes | ✅ | ✅ | ❌ (`403`) |
| Simulator Settings & Trigger Maintenance Due + Hardware Anomalies log | ✅ | ✅ | ❌ (`403`) |

### 5. Bilingual Interfaces (English LTR & Arabic RTL)
All four frontend surfaces share a unified React 19 + Tailwind CSS 4 design system with instant **EN / AR (RTL)** switching and **Light / Dark** themes:

| Route | Surface | Purpose |
| :--- | :--- | :--- |
| `/kiosk` | **Embedded Panel HMI** | Front-of-cabinet touchscreen interface with idle cover screensaver, live voltage/current/PF gauges, capacitor/reactor SoH cards, active door-access banner, hardware watchdog banner, and full-screen fire alarm takeover. |
| `/mobile` | **Engineer PWA & Android UI** | Authenticated mobile command center (`Overview`, `Assets & Datasheets`, `Safety & Maintenance`, `Alerts & Access`, and `Engineers / Team` tabs) plus Service Worker notifications. |
| `/login` | **Unified Auth Portal** | Email or Biometric ID sign-in with language/theme toggles and the **Server Connection (⚙️)** modal for Native Android APK endpoint setup. |
| `/simulator` | **Hardware-Free Demo Console** | Inject live telemetry, overvoltage/thermal stress, time-lapse aging multipliers, biometric door open/close events, and fire alarm triggers without physical hardware. |

---

## Repository Structure

```text
voltguard-smart-panel/
├── .github/
│   └── workflows/
│       ├── ci.yml                       # Automated CI: Backend & Edge pytest, Alembic check, Frontend typecheck/build
│       └── build-android-apk.yml        # CI/CD: Typecheck, Vite build, Capacitor 6 sync & Android Debug APK
├── config/
│   └── panel.config.json               # Central brand, panel ID, timezone, watchdogs & SoH thresholds
├── docs/
│   ├── ARCHITECTURE.md                 # Architecture, state machines & RPi swap-in reference
│   └── HARDWARE_CONTRACT.md            # Edge REST contract, schemas & physical validation bounds
├── start-demo.ps1                      # One-command Windows single-port production build & runner
├── backend/
│   ├── .env.example                    # Documented backend environment template
│   ├── requirements.txt                # FastAPI, SQLAlchemy 2.0 async, aiosqlite, bcrypt, PyJWT, pytest
│   ├── alembic/                        # Alembic database migration scaffold
│   ├── scripts/
│   │   └── generate_vapid.py           # Optional Web Push VAPID keypair generator
│   ├── app/
│   │   ├── main.py                     # FastAPI app factory, lifespan, /ws/live, single-port SPA hosting
│   │   ├── config.py                   # Pydantic Settings + config/panel.config.json loader
│   │   ├── database.py                 # Async SQLAlchemy engine & session factory
│   │   ├── models.py                   # ORM models (Engineers, Components, Telemetry, Access, Fire, Maintenance)
│   │   ├── schemas.py                  # Strict Pydantic v2 request/response & hardware schemas
│   │   ├── security.py                 # bcrypt hashing, HS256 JWT, RBAC guards & X-Hardware-Key check
│   │   ├── health_engine.py            # Pure-Python IEC 60831-1 & IEEE C57.91 SoH / RUL engine
│   │   ├── seed.py                     # Idempotent demo seeder (5 RBAC users, 3 capacitors, 1 reactor)
│   │   ├── ws/manager.py               # Live WebSocket connection hub & snapshot broadcaster
│   │   ├── routers/                    # auth, hardware, dashboard, components, engineers, access, fire, maintenance, notifications, simulator
│   │   └── services/                   # access_control, fire_alarm, maintenance, notifications, storage, telemetry, watchdog
│   └── tests/                          # 10 pytest modules covering auth/RBAC, SoH, fire, access, push, SPA & watchdogs
├── frontend/
│   ├── package.json                    # React 19, Vite 6, TypeScript 5.8, Tailwind 4, Capacitor 6
│   ├── capacitor.config.ts             # Android appId (com.varguard.smartpanel) & Splash/StatusBar config
│   ├── Logo.jpeg                       # Official VARGuard full brand logo
│   ├── public/                         # PWA manifest.json, sw.js, icon-192.png, icon-512.png, varguard-icon.svg
│   ├── src/
│   │   ├── App.tsx                     # Routes (/kiosk, /mobile, /login, /simulator) & NativeAppLifecycle
│   │   ├── api/panelApi.ts             # Typed REST & WebSocket client with custom server URL support
│   │   ├── context/                    # AuthContext, LanguageContext (EN/AR), ThemeContext
│   │   ├── pages/                      # KioskPage, MobilePage, LoginPage, SimulatorPage
│   │   ├── components/                 # kiosk/, mobile/, simulator/, ServerConnectionModal, VARGuardLogo
│   │   └── utils/                      # serverUrl.ts, nativeFireMonitor.ts, alarmSound.ts, etc.
│   └── android/                        # Capacitor 6 Android project (Gradle 8.2.1, SDK 34)
│       └── app/src/main/
│           ├── AndroidManifest.xml     # FOREGROUND_SERVICE_DATA_SYNC, USE_FULL_SCREEN_INTENT, WAKE_LOCK
│           ├── res/raw/siren.wav       # Dedicated emergency fire alarm siren audio
│           └── java/com/varguard/smartpanel/
│               ├── MainActivity.kt     # Lock-screen wake-up flags & deep-link routing
│               ├── FireMonitorService.kt # Persistent WS + 3s REST fire monitor foreground service
│               └── FireMonitorPlugin.kt  # Capacitor bridge for JS <-> native fire service control
└── rpi-edge/
    ├── main.py                         # Edge CLI (--mock | --hardware | --once | --interval)
    ├── .env.example                    # Edge URL, hardware key & GPIO/Modbus/UART config
    ├── requirements.txt                # Cross-platform core edge dependencies
    ├── edge/
    │   ├── config.py                   # VARGUARD_* Pydantic Settings
    │   ├── client.py                   # Async httpx client with retry/backoff
    │   ├── bridge.py                   # Independent telemetry/heartbeat/GPIO loops & debouncer
    │   └── sensors/                    # base.py, mock_sensors.py, rpi_gpio.py
    ├── systemd/
    │   └── varguard-edge.service       # Hardened systemd service unit for Raspberry Pi OS
    └── tests/
        └── test_edge_bridge.py         # Edge contract, debounce, retry & critical spool tests (9 passing)
```

---

## Getting Started & Configuration

### Prerequisites
- **Python 3.11+** (tested with 3.11 / 3.12 / 3.13)
- **Node.js 20+** and `npm`
- *(Optional, for local Android APK builds only)* **JDK 17 (Temurin)** and **Android SDK (API 34)**

### 1. Environment Configuration
Copy the documented environment template and customize secrets for your deployment (never commit `backend/.env`):

```bash
cp backend/.env.example backend/.env
```

Key settings in [`backend/.env.example`](backend/.env.example):

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `APP_ENV` | `development` | Deployment mode (`development` or `production`). In `production`, startup enforces fail-closed secret validation, requires `X-Hardware-Key`, and disables demo seeding. |
| `SEED_DEMO_DATA` | `true` in dev / `false` in prod | Controls whether hardcoded demo accounts and sample history are seeded on boot. |
| `INITIAL_SUPERADMIN_PASSWORD` | *(empty)* | Optional first-boot password (`>= 8` chars) to bootstrap an initial `SUPER_ADMIN` in production without demo accounts. |
| `WS_REQUIRE_AUTH` | `false` | When `false`, `/ws/live` serves sanitized non-PII snapshots to `/kiosk` and full streams to `?token=<jwt>` clients; set `true` to require JWT on all WebSocket connections. |
| `DATABASE_URL` | `sqlite+aiosqlite:///./voltguard.db` | Async database URL (swap to `postgresql+asyncpg://...` for PostgreSQL). |
| `PANEL_CONFIG_PATH` | `../config/panel.config.json` | Central panel identity, timezone (`Africa/Cairo`), and watchdog defaults. |
| `CORS_ORIGINS` | `http://localhost:5173,...` | Explicit allowed origins (Capacitor APK origins are included automatically). |
| `HARDWARE_API_KEY` | *(empty in dev; required `>= 16` chars in prod)* | Shared key enforced via `X-Hardware-Key` on `/api/v1/hardware/*` (fail-closed in `production`). |
| `JWT_SECRET_KEY` | *(dev placeholder — required `>= 32` chars in prod)* | HS256 signing key for Bearer access tokens. |
| `JWT_EXPIRE_HOURS` | `720` | Token lifetime in hours (`720h` = 30 days for Android background monitoring). |
| `WEB_PUSH_ENABLED` | `false` | Optional VAPID Web Push (`python backend/scripts/generate_vapid.py`). |

#### Production Security Requirements (`APP_ENV=production`)
- **Fail-Closed Startup Guards:** The backend refuses to boot if `JWT_SECRET_KEY` is still the default dev placeholder or shorter than 32 characters, or if `HARDWARE_API_KEY` is empty or shorter than 16 characters.
- **No Hardcoded Demo Accounts:** Demo account seeding is disabled automatically in `production` (use `INITIAL_SUPERADMIN_PASSWORD` on first boot to provision an initial `SUPER_ADMIN`).
- **Authenticated Operational APIs & Sanitized Kiosk Streams:** Sensitive GET endpoints (`/api/v1/access/*`, `/api/v1/maintenance/logs`, `/api/v1/notifications`, `/api/v1/fire/events`, `/api/v1/engineers`) require a valid Bearer JWT. Public `/kiosk` endpoints (`/api/v1/system/snapshot`, `/api/v1/fire/state`, unauthenticated `/ws/live`) strictly strip personal names, photos, emails, biometric IDs, and detailed logs.
- **Brute-Force Protection:** `POST /api/v1/auth/login` enforces a per-IP sliding-window rate limit (default 10 failed attempts / 60 s → `HTTP 429` with `Retry-After`).
- **Automated CI:** [`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs pinned backend + `rpi-edge` `pytest` suites, verifies the Alembic baseline migration (`alembic upgrade head`), and executes frontend `npm run typecheck` + `npm run build` on every push and pull request to `main`.

### 2. One-Command Local Demo (Windows PowerShell)
`start-demo.ps1` builds `frontend/dist` (when missing or when `-Rebuild` is passed) and starts FastAPI serving the REST API, WebSockets, Kiosk HMI, Mobile PWA, and Simulator on a **single port (`0.0.0.0:8000`)**:

```powershell
# Start immediately using existing frontend/dist (or build automatically if missing)
.\start-demo.ps1

# Force a fresh frontend production build or choose a custom port
.\start-demo.ps1 -Rebuild -Port 8000
```

Once running, open:
- **Kiosk HMI:** `http://127.0.0.1:8000/kiosk`
- **Mobile PWA:** `http://127.0.0.1:8000/mobile`
- **Simulator Console:** `http://127.0.0.1:8000/simulator`
- **OpenAPI / Swagger Docs:** `http://127.0.0.1:8000/docs`

To expose the single-port server remotely over HTTPS (for mobile PWA or Native Android APK testing off-LAN):

```bash
cloudflared tunnel --url http://127.0.0.1:8000
```

### 3. Manual Setup (Backend + Frontend Dev Servers)

**Backend (Terminal 1):**
```bash
cd backend
python -m venv .venv

# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

**Frontend (Terminal 2):**
```bash
cd frontend
npm ci
npm run dev
# Vite dev server runs at http://localhost:5173 (proxying API/WS to :8000)
```

### Demo / Seeded Accounts (Local Development & Demo Only)

> **Security Notice:** On first boot with an empty database, `backend/app/seed.py` seeds the accounts below for **local development and demo evaluation only**. Rotate all passwords or deactivate demo accounts before any production or network-exposed deployment.

| Role | Name | Email | Biometric ID | Team | Demo Password |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` | Eng. Khaled Al-Mansoor | `superadmin@varguard.local` | `BIO-0001` | Core Operations | `SuperAdmin@2026!` |
| `ADMIN` | Eng. Ahmed Hassan | `admin@varguard.local` | `BIO-1001` | Team A | `Admin@2026!` |
| `ENGINEER` | Eng. Sara Al-Mansoor | `sara.mansoor@varguard.local` | `BIO-1002` | Team A | `Engineer@2026!` |
| `ENGINEER` | م. عمر خالد | `omar.khaled@varguard.local` | `BIO-1003` | Team A | `Engineer@2026!` |
| `ENGINEER` | Eng. Youssef Tarek | `youssef.tarek@varguard.local` | `BIO-1004` | Team B | `Engineer@2026!` |

---

## Native Android APK (`VARGuard-Android.apk`)

VARGuard packages the mobile interface with **Capacitor 6** (`com.varguard.smartpanel`) plus native Kotlin components (`FireMonitorService.kt`, `FireMonitorPlugin.kt`, `MainActivity.kt`) for persistent background fire monitoring and lock-screen siren wake-up.

### Option A: Automated GitHub Actions Build (Recommended)
The workflow in [`.github/workflows/build-android-apk.yml`](.github/workflows/build-android-apk.yml) automatically builds and packages the APK on every push to `main` (and via manual **Run workflow** dispatch):
1. Open the repository's **Actions** tab → **Build VARGuard Android APK**.
2. Select the latest successful run.
3. Download **`VARGuard-Android.apk`** from the **Artifacts** section (retained for 30 days) and install it on your Android device.

### Option B: Local Gradle Build
Requires **Node.js 20+**, **JDK 17**, and **Android SDK (API 34)**:

```bash
cd frontend
npm ci
npm run typecheck
npm run build
npx cap sync android

cd android
chmod +x gradlew
./gradlew assembleDebug --no-daemon
# Windows PowerShell: .\gradlew.bat assembleDebug --no-daemon
```

The built APK is written to:
```text
frontend/android/app/build/outputs/apk/debug/app-debug.apk
```

### First-Launch Setup on Android
1. **Configure the Server Connection (⚙️):**
   - Launch **VARGuard** and tap the **Server Connection (⚙️)** button on the login screen (or mobile header).
   - Enter either your local LAN backend URL (e.g., `http://192.168.1.50:8000`) or an active Cloudflare Tunnel URL (e.g., `https://your-panel.trycloudflare.com`).
   - Tap **Test Connection** (verifies `/api/v1/health` and latency), then tap **Save Server**.
2. **Sign In:** Log in with any active account; `FireMonitorService` starts automatically in the background once authenticated.
3. **Enable Android 13–15 Alarm & Full-Screen Permissions:**
   - Approve the **Notifications (`POST_NOTIFICATIONS`)** prompt on startup.
   - On **Android 14 / 15+**, open the **Server Connection (⚙️)** modal and tap **Grant Full-Screen / Alarm Notifications** (or navigate to **Android Settings → Apps → VARGuard → Notifications / Full-screen notifications → Allow**) so `FireMonitorService` can wake the display and sound `siren.wav` directly over the lock screen during an active fire emergency.

---

## Raspberry Pi Edge Deployment (`rpi-edge/`)

`rpi-edge/` is a standalone, decoupled Python edge daemon that bridges physical PFC cabinet sensors to `/api/v1/hardware/*` with independent telemetry, heartbeat, and debounced GPIO event loops plus automatic retry/backoff.

### Mock Mode (Windows / Linux / macOS — Zero Hardware Needed)
```bash
cd rpi-edge
python -m venv .venv
pip install -r requirements.txt
cp .env.example .env

# Send one test cycle (heartbeat + telemetry) to the local backend
python main.py --mock --once

# Stream continuously every 2 seconds
python main.py --mock --interval 2.0 --backend-url http://127.0.0.1:8000
```

### Production Hardware Mode on Raspberry Pi OS (Bookworm+)

> **High-Voltage Safety Warning:** Never wire 230V/400V AC panel circuits directly to Raspberry Pi GPIO pins. Always use galvanically isolated dry-contact relays, isolated RS-485 transceivers, and 3.3V logic conditioning.

| Subsystem | Interface | Default Pin / Device |
| :--- | :--- | :--- |
| **Fire Alarm Relay / Smoke Pin** | Digital Input (`gpiozero`) | `BCM GPIO 17` (Header Pin 11) |
| **Cabinet Door Reed Switch** | Digital Input (`gpiozero`) | `BCM GPIO 27` (Header Pin 13) |
| **DS18B20 Thermal Probes** | 1-Wire (`dtoverlay=w1-gpio`) | `BCM GPIO 4` (Header Pin 7) |
| **3-Phase Power Analyzer** | RS-485 Modbus RTU (`9600 8N1`) | `/dev/ttyUSB0` (Slave ID `1`) |
| **Biometric / RFID Controller** | UART Serial (`57600` baud) | `/dev/ttyAMA0` (Header Pins 8/10) |

Install hardware extras and enable the hardened `systemd` unit ([`rpi-edge/systemd/varguard-edge.service`](rpi-edge/systemd/varguard-edge.service)):

```bash
# Inside /opt/varguard/rpi-edge/.venv
pip install -r requirements.txt gpiozero lgpio pymodbus pyserial

# Set VARGUARD_MODE=hardware, VARGUARD_BACKEND_URL, and VARGUARD_HARDWARE_KEY in /opt/varguard/rpi-edge/.env
sudo cp systemd/varguard-edge.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now varguard-edge.service
sudo journalctl -u varguard-edge.service -f
```

See [`rpi-edge/README.md`](rpi-edge/README.md) for the full wiring reference and CLI flags.

---

## API Overview & Verification

### Key REST & WebSocket Endpoints

| Endpoint | Method | Auth / Role | Description |
| :--- | :--- | :--- | :--- |
| `/api/v1/health` (`/health`) | `GET` | Public | Health check returning brand, `panel_id`, and active WebSocket count. |
| `/ws/live` | `WS` | Live stream | Pushes initial system snapshot + real-time telemetry, access, fire, component, and watchdog events (`ping` → `pong`). |
| `/api/v1/system/snapshot` | `GET` | Public | Complete aggregated panel state (config, hardware, access, fire, maintenance, components, latest telemetry). |
| `/api/v1/auth/login` | `POST` | Public | Authenticate via email or `biometric_id` + password; returns Bearer JWT + user profile. |
| `/api/v1/auth/me`, `/auth/change-password` | `GET`, `POST` | Any logged-in | Inspect current active user or update own password. |
| `/api/v1/profile/me`, `/profile/me/photo` | `PATCH`, `POST` | Any logged-in | Self-service `phone` update (restricted fields return `403`) and validated avatar upload. |
| `/api/v1/engineers`, `/engineers/{id}` | `GET` | Any logged-in | Team-scoped directory (`ENGINEER` sees own team; `ADMIN`/`SUPER_ADMIN` see all teams). |
| `/api/v1/engineers` (`POST`, `PATCH`, `DELETE`, `/{id}/photo`) | `POST`, `PATCH`, `DELETE` | `ADMIN` / `SUPER_ADMIN` | User lifecycle & RBAC management (`ADMIN` restricted to `ENGINEER` targets). |
| `/api/v1/fire/state`, `/fire/events` | `GET` | Public | Current latched fire alarm state and historical fire event timeline. |
| `/api/v1/fire/acknowledge` | `POST` | Any logged-in | Step 1 fire alarm acknowledgement (auto-attributed; silences active siren latch). |
| `/api/v1/fire/reset` | `POST` | `ADMIN` / `SUPER_ADMIN` | Step 2 safe reset (`confirm_safe=true`, requires `ACKNOWLEDGED` + sensor pin `SAFE`). |
| `/api/v1/hardware/heartbeat`, `/telemetry`, `/access`, `/fire-alarm` | `POST` | `X-Hardware-Key` *(optional)* | Edge ingestion contract for Raspberry Pi or Simulator payloads. |
| `/api/v1/hardware/anomalies` | `GET` | `ADMIN` / `SUPER_ADMIN` | Audit log of rejected invalid/out-of-bounds hardware payloads (`HTTP 422`). |
| `/api/v1/components/*`, `/maintenance/*`, `/access/*`, `/notifications/*`, `/simulator/*` | Various | Read / Role-guarded writes | Datasheets & explicit replacement, maintenance logbook, access logs, Web Push, and demo controls. |

### Verification Commands

Run the full automated verification suite across backend, edge bridge, and frontend:

```bash
# 1. Backend test suite (42 tests)
cd backend
python -m pytest -v

# 2. Raspberry Pi Edge bridge tests (9 tests)
cd ../rpi-edge
python -m pytest -v

# 3. Frontend strict TypeScript check & production build
cd ../frontend
npm run typecheck
npm run build
```
