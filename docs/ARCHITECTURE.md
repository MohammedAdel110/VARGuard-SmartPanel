# VARGuard Smart Panel — System Architecture

> **Project:** Smart Power Factor Correction (Capacitor Bank & Detuned Reactor) Panel Monitoring, Access Control & Fire Safety System  
> **Default Brand Name:** `VARGuard Smart Panel` (centrally configurable via `config/panel.config.json`)

---

## 1. High-Level System Overview

VoltGuard decouples physical electrical hardware from software intelligence via an explicit **Hardware-to-Software Data Contract**. The Raspberry Pi (or the built-in simulator during hardware assembly) communicates with the FastAPI backend over HTTP/REST (and optionally WebSocket). The backend validates all sensor payloads, persists authoritative state in SQLite (SQLAlchemy 2.0 async), evaluates component degradation in an isolated pure-Python math module (`health_engine.py`), runs safety-critical watchdogs, and broadcasts sub-second updates to the front-mounted Kiosk HMI and Engineers' Mobile PWA.

```mermaid
flowchart LR
    subgraph HardwareLayer["Edge / Hardware Layer (Swappable)"]
        RPI["Raspberry Pi (rpi-edge)\nGPIO + Biometric + ADC/Modbus"]
        SIM["Web / CLI Hardware Simulator\n(Zero-Hardware Testing & Demo)"]
    end

    subgraph Backend["Core Backend (FastAPI + SQLAlchemy 2.0 Async)"]
        API["REST API + Strict Pydantic v2\n/api/v1/hardware/* & /api/v1/*"]
        HE["Isolated Health Engine\nhealth_engine.py (Pure Python)"]
        AC["Access Control State Machine\n3s Debounce + Door-Ajar Watchdog"]
        FA["Fire Alarm Safety Protocol\nPersisted Latch + Ack/Reset"]
        MS["Maintenance Scheduler\nTime + Health Thresholds"]
        WD["Background Watchdog\nHeartbeat (>10s Offline) + Door-Ajar"]
        NS["NotificationService\nWS + Web Push + FCM Hook"]
        DB[("SQLite DB\n(PostgreSQL-Swappable)")]
    end

    subgraph Clients["Unified Frontend (React 19 + TS + Tailwind + PWA)"]
        KIOSK["/kiosk — Embedded Panel HMI\nCover Screen + Live Gauges + Fire Takeover"]
        MOBILE["/mobile — Engineer PWA\nAlerts, Profiles, Datasheets, Logbook"]
        WEB_SIM["/simulator — Demo Control Center\nEvents, Stress & Time-Lapse Aging"]
    end

    RPI -->|JSON REST Contract| API
    SIM -->|Same JSON Contract| API
    API --> HE
    API --> AC
    API --> FA
    API --> MS
    API --> DB
    WD --> DB
    WD --> NS
    AC --> NS
    FA --> NS
    HE --> NS
    MS --> NS
    NS -->|WebSocket / Web Push / FCM| KIOSK
    NS -->|WebSocket / Web Push / FCM| MOBILE
    WEB_SIM -->|REST API| API
```

---

## 2. Monorepo Structure

```text
voltguard-smart-panel/
├── config/
│   └── panel.config.json          # Central brand name, panel ID, safety thresholds & timeouts
├── docs/
│   ├── ARCHITECTURE.md            # System architecture, state machines, RPi swap-in guide
│   └── HARDWARE_CONTRACT.md       # REST endpoints, strict schemas, validation ceilings
├── backend/                       # FastAPI + SQLAlchemy 2.0 (async) + Pytest
│   ├── app/
│   │   ├── main.py                # FastAPI entrypoint, lifespan, watchdogs, validation logging
│   │   ├── config.py              # Loads config/panel.config.json + .env overrides
│   │   ├── database.py            # Async SQLAlchemy engine & session management
│   │   ├── models.py              # Normalized ORM models (UTF-8 Arabic/English safe)
│   │   ├── schemas.py             # Pydantic v2 strict validation & physical bounds
│   │   ├── health_engine.py       # Pure Python SoH / RUL physics & datasheet degradation math
│   │   ├── seed.py                # Idempotent database seeder + SVG engineer avatars
│   │   ├── ws/manager.py          # Realtime WebSocket hub with initial snapshot push
│   │   ├── services/              # access_control, fire_alarm, maintenance, telemetry, notifications, watchdog, storage
│   │   └── routers/               # hardware, dashboard, components, engineers, access, fire, maintenance, notifications, simulator
│   ├── alembic/                   # Alembic migration scaffold
│   ├── tests/                     # Unit & integration test suite (Pytest)
│   └── uploads/                   # Validated engineer profile photos & generated SVG avatars
├── frontend/                      # Unified React 19 + Vite + Tailwind + PWA (Milestones 2–4)
└── rpi-edge/                      # Raspberry Pi Adapter Package (Milestone 4)
```

---

## 3. Core Safety & Domain State Machines

### 3.1 Access Control State Machine
Handles biometric unlocks, physical reed-switch bounce filtering (3-second debounce window), open duration calculation, door-ajar watchdog alerts, and unauthorized attempt alarms.

```mermaid
stateDiagram-v2
    [*] --> CLOSED
    CLOSED --> OPEN : Authorized Biometric Unlock\n(Log open + Notify w/ Photo)
    CLOSED --> CLOSED : Duplicate CLOSE within 3s\n(Debounced / Ignored)
    CLOSED --> CLOSED : Unrecognized Biometric ID\n(Log Security Alert + Notify)
    OPEN --> OPEN : Duplicate OPEN within 3s\n(Debounced / Ignored)
    OPEN --> DOOR_AJAR : Open Duration >= Threshold\n(Default 5m / Demo 15s -> Alert)
    OPEN --> CLOSED : Reed Switch Closed\n(Log Close + Duration + Notify)
    DOOR_AJAR --> CLOSED : Reed Switch Closed\n(Clear Ajar + Log Duration + Notify)
```

### 3.2 Fire Alarm Safety-Critical State Machine
Persisted in SQLite (`fire_alarm_state` + `fire_alarm_events`) so an active or acknowledged emergency survives server restarts and client refreshes. Cannot be accidentally cleared.

```mermaid
stateDiagram-v2
    [*] --> NORMAL
    NORMAL --> ACTIVE : Fire Pin = HIGH\n(Override Kiosk + Siren + Critical Push)
    ACTIVE --> ACKNOWLEDGED : Authorized Engineer Acknowledges\n(Log Engineer + Timestamp; Latch Retained)
    ACKNOWLEDGED --> ACTIVE : Rising Edge Fire Pin (SAFE -> HIGH)\n(Re-Alarm Safety Override)
    ACKNOWLEDGED --> NORMAL : Fire Pin = SAFE AND\nAuthorized Engineer Confirms Reset
```

> **Safety Rule:** Direct transition from `ACTIVE` → `NORMAL` is rejected (`HTTP 409`). Resetting from `ACKNOWLEDGED` → `NORMAL` while the physical fire sensor pin is still `HIGH` (`sensor_triggered = true`) is also rejected (`HTTP 409`).

### 3.3 Hardware Watchdog & Stale Data Protection
- Every incoming heartbeat (`POST /api/v1/hardware/heartbeat`) or valid telemetry frame (`POST /api/v1/hardware/telemetry`) updates `last_heartbeat_at`.
- A 1-second background asyncio watchdog compares `now - last_heartbeat_at` against `hardwareHeartbeatTimeoutSeconds` (default `10s`).
- If elapsed > 10s, the backend sets `hardware_online = false`, marks data stale, and immediately broadcasts a `hardware_status` WebSocket event so `/kiosk` and `/mobile` display `"HARDWARE OFFLINE / STALE DATA"`.

---

## 4. Isolated Health Engine (`backend/app/health_engine.py`)

`health_engine.py` has **zero** framework or database imports. The Electrical Engineering team can review, calibrate, or replace the exact datasheet aging equations in one file:

- **Capacitor Model (IEC 60831-1 Inverse Power Law + Arrhenius):**
  - Voltage stress factor: $AF_V = (V / V_n)^{k_v}$ (default $k_v = 7.0$ for metallized polypropylene film capacitors)
  - Current overload factor: $AF_I = \max(1.0, (I / I_n)^{k_i})$ (default $k_i = 2.0$)
  - Thermal acceleration: $AF_T = 2^{(T - T_n) / \Delta T_{1/2}}$ (default $\Delta T_{1/2} = 10^\circ\text{C}$)
  - Harmonic distortion penalty: $AF_H = 1 + 0.08 \cdot \max(0, \text{THD}_V - \text{THD}_{\text{limit}})$
- **Detuned Reactor Model (IEEE C57.91 / Montsinger Thermal-Current Law):**
  - Driven primarily by winding Joule heating $(I / I_n)^2$, temperature rise, and harmonic current loading relative to its detuning factor (e.g., 7% or 14%).
- **Monotonic Safety Invariant:**
  - `SoH_new` is strictly clamped to `[0.0, SoH_prev]`. Health can **never** jump upward due to noise or sensor dips. Only an explicit **"Component Replaced"** audit action resets SoH to `100.0%`.
- **Demo Time-Lapse Support:**
  - A configurable `time_lapse_multiplier` (default `1.0x`, adjustable in `/simulator` up to `500,000x` for graduation defense demos) scales $\Delta t$ cleanly without altering the underlying electrical equations.

---

## 5. Swapping In the Physical Raspberry Pi (Zero App Changes)

Because both the built-in Simulator and the real Raspberry Pi speak the exact same REST API defined in `docs/HARDWARE_CONTRACT.md`:

1. During software development & demo, run `rpi-edge` with `MockHardwareAdapter` or use the `/simulator` web UI.
2. When panel wiring is finished, configure `rpi-edge` on the Raspberry Pi with `RPiGPIOAdapter`:
   - **Fire Alarm Relay Dry Contact** → Raspberry Pi GPIO input pin (pull-up/pull-down) → calls `POST /api/v1/hardware/fire-alarm`.
   - **Door Magnetic Reed Switch + Biometric Terminal (ZKTeco / Serial / TCP)** → calls `POST /api/v1/hardware/access`.
   - **Voltage / Current Transducers (Modbus RTU / ADS1115 ADC / Smart Meter)** → calls `POST /api/v1/hardware/telemetry`.
   - **Periodic Keepalive** → calls `POST /api/v1/hardware/heartbeat` every 3–5 seconds.
3. Point `VOLTGUARD_API_URL` on the Pi to the backend host. **Zero lines of backend or frontend code need to change.**
