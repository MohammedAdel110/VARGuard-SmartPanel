# VARGuard Smart Panel — Hardware-to-Software Data Contract

This document defines the exact HTTP REST & WebSocket contract between the edge hardware controller (**Raspberry Pi** or **Hardware Simulator**) and the **VARGuard Smart Panel Backend** (`/api/v1/hardware/*`).

All payloads use **UTF-8 JSON** (`Content-Type: application/json`). Optional device timestamps use **ISO-8601 UTC**; the backend's server clock is authoritative for heartbeat watchdogs, debouncing, and door-ajar timing (protecting against Raspberry Pi RTC drift), and formats human-readable notification timestamps in the configured facility timezone (`Africa/Cairo` by default).

---

## 1. Authentication & Validation Contract

### 1.1 Lightweight API Key Guards (Optional Enforcement via `.env`)
- **Hardware Ingestion Endpoints (`POST /api/v1/hardware/heartbeat`, `/telemetry`, `/access`, `/fire-alarm`):** Send header `X-Hardware-Key: <HARDWARE_API_KEY>`. When `HARDWARE_API_KEY` is configured in `.env`, missing or invalid keys are rejected with **HTTP `401 Unauthorized`** using constant-time HMAC verification.
- **Administrative, Audit & Control Endpoints** (Engineer create/update/photo/delete, Component create/datasheet/replace/delete, Fire Alarm Reset, Hardware Anomalies audit log `GET /api/v1/hardware/anomalies`, Maintenance writes `PATCH /api/v1/maintenance/schedule` & `POST /api/v1/maintenance/complete`, and Simulator controls `PATCH /api/v1/simulator/settings` & `POST /api/v1/simulator/trigger-maintenance-due`): Send header `X-Admin-Key: <ADMIN_API_KEY>` when `ADMIN_API_KEY` is configured in `.env`. Frontend/admin callers never need `HARDWARE_API_KEY` to read anomaly logs.

### 1.2 Strict Validation & Anomaly Logging
Every hardware endpoint enforces strict **Pydantic v2** validation:
- `NaN`, `Infinity`, and `-Infinity` are rejected everywhere.
- Negative voltages, negative currents, or values exceeding physical panel ceilings are rejected.
- Invalid payloads return **HTTP `422 Unprocessable Content`** with structured field errors **and** are safely logged to the `telemetry_anomalies` audit table without crashing the server.

### Physical Validation Ceilings (Low-Voltage PFC Panel)

| Metric | Field | Valid Range | Unit |
| :--- | :--- | :--- | :--- |
| Line / Phase Voltage | `voltage_v` | `0.0` – `1500.0` | V (RMS) |
| Component / Phase Current | `current_a` | `0.0` – `2000.0` | A (RMS) |
| Ambient / Cabinet Temp | `temperature_c` | `-40.0` – `200.0` | °C |
| Grid Frequency | `frequency_hz` | `40.0` – `70.0` | Hz |
| Power Factor | `power_factor` | `0.0` – `1.0` | cos φ |
| Voltage THD | `thd_voltage_pct` | `0.0` – `100.0` | % |

---

## 2. REST Endpoints (Edge → Backend)

### 2.1 Heartbeat Keepalive
**`POST /api/v1/hardware/heartbeat`**  
Sent every `3–5` seconds by the Raspberry Pi. If silent for `> 10` seconds (configurable), the watchdog flags `HARDWARE OFFLINE / STALE DATA`.

**Request Body:**
```json
{
  "panel_id": "PANEL-01",
  "source": "rpi-edge",
  "firmware_version": "1.0.0",
  "uptime_seconds": 86412,
  "cpu_temp_c": 48.2,
  "timestamp": "2026-12-19T10:14:00Z"
}
```

**Response (`200 OK`):**
```json
{
  "status": "ok",
  "hardware_online": true,
  "server_time": "2026-12-19T10:14:00.123456+00:00",
  "heartbeat_timeout_seconds": 10
}
```

---

### 2.2 Electrical Telemetry Stream
**`POST /api/v1/hardware/telemetry`**  
Streams panel-level and per-component $V$, $I$, temperature, and power quality readings (recommended cadence: `1–2 Hz`). Automatically refreshes the server-clock hardware heartbeat watchdog and runs `health_engine.py` for each matched component. Any unrecognized `component_code` is logged as a warning and returned in `unmatched_components`.

**Request Body:**
```json
{
  "panel_id": "PANEL-01",
  "source": "rpi-edge",
  "timestamp": "2026-12-19T10:15:02Z",
  "sample_interval_seconds": 1.0,
  "panel_voltage_v": 402.4,
  "panel_current_a": 94.8,
  "frequency_hz": 50.01,
  "power_factor": 0.98,
  "ambient_temp_c": 38.5,
  "thd_voltage_pct": 2.4,
  "components": [
    {
      "component_code": "CAP-01",
      "voltage_v": 402.4,
      "current_a": 31.6,
      "temperature_c": 41.2,
      "thd_voltage_pct": 2.4,
      "is_energized": true
    },
    {
      "component_code": "CAP-02",
      "voltage_v": 402.1,
      "current_a": 31.4,
      "temperature_c": 40.9,
      "thd_voltage_pct": 2.4,
      "is_energized": true
    },
    {
      "component_code": "REACTOR-01",
      "voltage_v": 402.4,
      "current_a": 94.8,
      "temperature_c": 52.0,
      "thd_voltage_pct": 2.4,
      "is_energized": true
    }
  ]
}
```

**Response (`200 OK`):**
```json
{
  "status": "accepted",
  "recorded_at": "2026-12-19T10:15:02.045000+00:00",
  "time_lapse_multiplier": 1.0,
  "components": [
    {
      "component_id": 1,
      "component_code": "CAP-01",
      "name": "Bank Step 1 — 25 kVAR Power Capacitor",
      "component_type": "CAPACITOR",
      "voltage_v": 402.4,
      "current_a": 31.6,
      "temperature_c": 41.2,
      "thd_voltage_pct": 2.4,
      "is_energized": true,
      "soh_percent": 98.4,
      "remaining_useful_life_hours": 127920.0,
      "remaining_useful_life_days": 5330.0,
      "stress_status": "NOMINAL",
      "acceleration_factor": 0.89
    }
  ],
  "unmatched_components": []
}
```

---

### 2.3 Biometric Access Control & Door Reed Switch Events
**`POST /api/v1/hardware/access`**  
Reports panel door unlock (with biometric identity), door closure, or unrecognized biometric attempts. Duplicate events for the same door state within **3 seconds** are safely debounced (`status: "debounced"`). Redundant `DOOR_CLOSED` polls when already `CLOSED` return `status: "ignored_already_closed"` without generating duplicate notifications.

**Request Body — Authorized Open:**
```json
{
  "panel_id": "PANEL-01",
  "event_type": "DOOR_OPEN",
  "biometric_id": "BIO-1001",
  "auth_method": "FINGERPRINT",
  "timestamp": "2026-12-19T10:14:08Z"
}
```

**Request Body — Door Closed:**
```json
{
  "panel_id": "PANEL-01",
  "event_type": "DOOR_CLOSED",
  "timestamp": "2026-12-19T10:32:19Z"
}
```

**Request Body — Unauthorized Attempt:**
```json
{
  "panel_id": "PANEL-01",
  "event_type": "UNAUTHORIZED_ATTEMPT",
  "biometric_id": "BIO-UNKNOWN-99",
  "auth_method": "FACE",
  "timestamp": "2026-12-19T11:05:44Z"
}
```
> **Note:** If `event_type` is `"DOOR_OPEN"` with an unrecognized or inactive `biometric_id`, the backend automatically classifies it as an `UNAUTHORIZED_ATTEMPT` security alert and does not mark an authorized entry.

**Response (`200 OK`):**
```json
{
  "status": "processed",
  "debounced": false,
  "door_state": "OPEN",
  "event_type": "AUTHORIZED_OPEN",
  "engineer_name": "Eng. Ahmed Hassan",
  "open_duration_seconds": null,
  "message": "Eng. Ahmed Hassan opened the panel at 12:14:08 PM"
}
```

---

### 2.4 Fire Alarm Signal Pin
**`POST /api/v1/hardware/fire-alarm`**  
Reports the digital state of the panel's Fire Alarm relay/signal pin (`sensor_triggered: true` = smoke/fire detected; `false` = relay returned to normal).

**Request Body:**
```json
{
  "panel_id": "PANEL-01",
  "sensor_triggered": true,
  "zone": "Main Capacitor Compartment",
  "smoke_level_ppm": 410.0,
  "source": "rpi-gpio-pin-17",
  "timestamp": "2026-12-19T14:47:03Z"
}
```

**Response (`200 OK`):**
```json
{
  "status": "alarm_active",
  "fire_state": "ACTIVE",
  "state": "ACTIVE",
  "sensor_triggered": true,
  "is_emergency": true,
  "requires_siren": true,
  "can_acknowledge": true,
  "can_reset": false,
  "zone": "Main Capacitor Compartment",
  "smoke_level_ppm": 410.0,
  "source": "rpi-gpio-pin-17",
  "triggered_at": "2026-12-19T14:47:03+00:00",
  "acknowledged_at": null,
  "acknowledged_by_engineer_id": null,
  "acknowledged_by_name": null,
  "last_reset_at": null,
  "last_reset_by_name": null
}
```

> **Safety Notes:**
> 1. Polling with `sensor_triggered: true` while the alarm is already `ACKNOWLEDGED` (continuous HIGH) updates readings without falsely re-triggering the siren. A **rising edge** (`false` → `true`) while `ACKNOWLEDGED` safely re-triggers `ACTIVE` (`RE_TRIGGERED`).
> 2. Sending `sensor_triggered: false` updates the hardware sensor reading to safe (`can_reset: true` once acknowledged), **but never clears an active fire emergency automatically**. An authorized engineer must explicitly call `POST /api/v1/fire/acknowledge` and then `POST /api/v1/fire/reset` (with `X-Admin-Key` if configured).

---

## 3. Realtime WebSocket Broadcast Contract

**Endpoint:** `WS /ws/live`

On connect, the server immediately sends a `snapshot` message containing full current system state with top-level keys:
`server_time`, `system_status`, `config`, `hardware`, `access`, `fire_alarm`, `maintenance`, `components`, `latest_telemetry`, `unread_notifications`, and `recent_access_logs`.

Subsequent real-time broadcast envelopes share a consistent schema (delivered concurrently post-commit with per-client timeout protection):
```json
{
  "event": "telemetry_update | access_event | fire_alarm_update | hardware_status | notification | maintenance_update | component_update | config_update",
  "timestamp": "2026-12-19T14:47:03.112000+00:00",
  "data": { }
}
```
