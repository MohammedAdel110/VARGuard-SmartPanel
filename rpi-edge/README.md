# VARGuard Smart Panel — Raspberry Pi Edge Hardware Bridge (`rpi-edge/`)

Decoupled, production-ready Python edge service connecting physical Low-Voltage Power Factor Correction (PFC) cabinet sensors to the **VARGuard Smart Panel Backend** (`/api/v1/hardware/*`).

Runs out-of-the-box in `--mock` mode on **Windows / Linux / macOS** (zero GPIO dependencies) and is wiring-ready in `--hardware` mode on **Raspberry Pi OS (Bookworm+)**.

---

## Architecture

```text
rpi-edge/
├── main.py                      # CLI entrypoint (--mock | --hardware | --once | --interval)
├── requirements.txt             # Cross-platform core deps (RPi GPIO/Modbus optional)
├── .env.example                 # Documented environment & GPIO pinout config
├── edge/
│   ├── config.py                # Pydantic Settings configuration (VARGUARD_* env prefix)
│   ├── client.py                # Async httpx client + strict Pydantic schemas + retry/backoff
│   ├── bridge.py                # Independent telemetry/heartbeat/GPIO loops + EdgeDebouncer
│   └── sensors/
│       ├── base.py              # Abstract sensor contracts (Meter, Thermal, Reed, Biometric, Fire)
│       ├── mock_sensors.py      # Realistic 3-Cap + Detuned Reactor simulated sensors
│       └── rpi_gpio.py          # Raspberry Pi GPIO, Modbus RTU, 1-Wire DS18B20 & UART drivers
├── systemd/
│   └── varguard-edge.service    # Ready-to-install systemd unit for Raspberry Pi OS
└── tests/
    └── test_edge_bridge.py      # Contract, debounce, retry, and mock-cycle pytest suite
```

---

## Quick Start (Mock Mode — Windows / Linux / macOS)

### 1. Install Dependencies
Using the backend virtual environment or a dedicated venv:
```bash
cd rpi-edge
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# Linux / macOS:
# source .venv/bin/activate

pip install -r requirements.txt
cp .env.example .env
```

### 2. Run a Single Test Cycle (`--mock --once`)
With the VARGuard FastAPI backend running on `http://127.0.0.1:8000`:
```bash
python main.py --mock --once
```

### 3. Stream Continuously (`--mock --interval 2.0`)
```bash
python main.py --mock --interval 2.0 --backend-url http://127.0.0.1:8000
```
Press `Ctrl+C` for graceful shutdown.

### 4. Run Automated Edge Tests
```bash
python -m pytest -v
```

---

## Raspberry Pi GPIO & Bus Wiring Pinout

> **Safety Warning:** Never connect 230V/400V AC panel lines directly to Raspberry Pi GPIO pins! Use galvanically isolated dry-contact relays, isolated RS-485 USB/HAT transceivers, and 3.3V logic conditioning.

| Subsystem | Interface | Default Pin / Port | Physical Header Pin | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Fire Alarm Relay / Smoke Pin** | Digital Input (`gpiozero`) | `BCM GPIO 17` | Pin `11` | Dry-contact NO/NC fire relay (`VARGUARD_GPIO_FIRE_ACTIVE_HIGH=true`). Software debounced (`0.5s`). |
| **Cabinet Door Reed Switch** | Digital Input (`gpiozero`) | `BCM GPIO 27` | Pin `13` | Magnetic cabinet reed switch (`VARGUARD_GPIO_DOOR_OPEN_HIGH=true`). Software debounced (`1.0s`). |
| **1-Wire Thermal Probes (DS18B20)** | 1-Wire Bus | `BCM GPIO 4` | Pin `7` | Enable `dtoverlay=w1-gpio` in `/boot/firmware/config.txt` with `4.7 kΩ` pull-up to `3.3V` (Pin 1). |
| **3-Phase Power Analyzer** | RS-485 Modbus RTU | `/dev/ttyUSB0` | USB / RS-485 | `9600 8N1`, Slave ID `1` (`VARGUARD_MODBUS_PORT`, `VARGUARD_MODBUS_SLAVE_ID`). |
| **Biometric / RFID Controller** | UART Serial | `/dev/ttyAMA0` | Pins `8 (TX)` / `10 (RX)` | Line protocol: `FINGERPRINT:BIO-1001` at `57600` baud (`VARGUARD_BIOMETRIC_PORT`). |
| **Ground Reference** | Logic GND | `GND` | Pins `6, 9, 14` | Common isolated 3.3V sensor return. |

---

## Production Deployment on Raspberry Pi OS

1. Install Raspberry Pi hardware extras inside `/opt/varguard/rpi-edge/.venv`:
   ```bash
   pip install -r requirements.txt gpiozero lgpio pymodbus pyserial
   ```
2. Configure `/opt/varguard/rpi-edge/.env`:
   - Set `VARGUARD_MODE=hardware`
   - Set `VARGUARD_BACKEND_URL=http://<panel-server-ip>:8000`
   - Set `VARGUARD_HARDWARE_KEY=<matching backend HARDWARE_API_KEY>`
3. Install and enable the systemd service:
   ```bash
   sudo cp systemd/varguard-edge.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now varguard-edge.service
   sudo journalctl -u varguard-edge.service -f
   ```
