"""Central configuration loader for VARGuard Smart Panel.

Reads default panel/brand parameters from `config/panel.config.json` and merges
environment variable overrides via Pydantic Settings.
"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_PANEL_CONFIG_PATH = REPO_ROOT / "config" / "panel.config.json"
DEFAULT_UPLOADS_DIR = BACKEND_DIR / "uploads"


CAPACITOR_CORS_ORIGINS: tuple[str, ...] = (
    "https://localhost",
    "http://localhost",
    "capacitor://localhost",
)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = Field(
        default=f"sqlite+aiosqlite:///{(BACKEND_DIR / 'voltguard.db').as_posix()}"
    )
    panel_config_path: str = Field(default=str(DEFAULT_PANEL_CONFIG_PATH))
    uploads_dir: str = Field(default=str(DEFAULT_UPLOADS_DIR))
    cors_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173,https://localhost,http://localhost,capacitor://localhost"
    )
    watchdog_poll_interval_seconds: float = Field(default=1.0, ge=0.1, le=30.0)
    telemetry_max_rows: int = Field(default=10000, ge=100, le=1_000_000)
    disable_background_watchdog: bool = Field(default=False)

    # Lightweight API key guard for edge hardware ingestion (enforced whenever non-empty)
    hardware_api_key: str = Field(default="")

    # JWT RBAC authentication configuration
    jwt_secret_key: str = Field(
        default="varguard-dev-jwt-secret-change-in-production-2026",
        min_length=16,
    )
    jwt_algorithm: str = Field(default="HS256")
    jwt_expire_hours: int = Field(default=720, ge=1, le=8760)

    # Optional overrides for central panel config
    brand_name: str | None = Field(default=None)
    panel_id: str | None = Field(default=None)

    # Notification providers
    web_push_enabled: bool = Field(default=False)
    vapid_public_key: str = Field(default="")
    vapid_private_key: str = Field(default="")
    vapid_subject: str = Field(default="mailto:admin@varguard.app")

    fcm_enabled: bool = Field(default=False)
    fcm_project_id: str = Field(default="")
    fcm_credentials_path: str = Field(default="")

    # Loaded central panel config dictionary
    panel_config: dict[str, Any] = Field(default_factory=dict)

    def load_panel_config(self) -> dict[str, Any]:
        defaults: dict[str, Any] = {
            "brandName": "VARGuard Smart Panel",
            "brandSubtitle": "Smart Capacitor Bank Monitoring & Protection System",
            "panelId": "PANEL-01",
            "panelLocation": "Main LV Switchroom — Bay B2",
            "facilityName": "Industrial Power Distribution Lab",
            "timezone": "Africa/Cairo",
            "nominalSystemVoltageV": 400.0,
            "nominalFrequencyHz": 50.0,
            "kioskIdleTimeoutSeconds": 45,
            "hardwareHeartbeatTimeoutSeconds": 10,
            "accessDebounceWindowSeconds": 3.0,
            "doorAjarThresholdSeconds": 300,
            "healthAlertThresholds": [70, 50, 30],
            "maintenanceDefaultIntervalDays": 90,
            "maintenanceDefaultIntervalHours": 2160,
            "supportedLocales": ["en", "ar"],
        }
        cfg_path = Path(self.panel_config_path)
        if not cfg_path.is_absolute():
            cfg_path = (BACKEND_DIR / cfg_path).resolve()

        if cfg_path.exists():
            try:
                loaded = json.loads(cfg_path.read_text(encoding="utf-8"))
                if isinstance(loaded, dict):
                    defaults.update(loaded)
            except Exception:
                pass

        if self.brand_name:
            defaults["brandName"] = self.brand_name
        if self.panel_id:
            defaults["panelId"] = self.panel_id

        self.panel_config = defaults
        return defaults

    @property
    def cors_origins_list(self) -> list[str]:
        if self.cors_origins.strip() == "*":
            return ["*"]
        configured = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        for origin in CAPACITOR_CORS_ORIGINS:
            if origin not in configured:
                configured.append(origin)
        return configured

    @property
    def uploads_path(self) -> Path:
        p = Path(self.uploads_dir)
        p.mkdir(parents=True, exist_ok=True)
        return p


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    settings = Settings()
    settings.load_panel_config()
    return settings
