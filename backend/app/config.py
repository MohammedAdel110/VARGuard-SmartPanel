"""Central configuration loader for VARGuard Smart Panel.

Reads default panel/brand parameters from `config/panel.config.json` and merges
environment variable overrides via Pydantic Settings.
"""

from __future__ import annotations

import json
import logging
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

logger = logging.getLogger("voltguard.config")

BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_PANEL_CONFIG_PATH = REPO_ROOT / "config" / "panel.config.json"
DEFAULT_UPLOADS_DIR = BACKEND_DIR / "uploads"

DEFAULT_JWT_SECRET_KEY = "varguard-dev-jwt-secret-change-in-production-2026"
MIN_PRODUCTION_JWT_SECRET_LENGTH = 32
MIN_PRODUCTION_HARDWARE_KEY_LENGTH = 16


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

    # Deployment environment ("development" | "production")
    app_env: Literal["development", "production"] = Field(default="development")
    # Optional override for demo seeding (defaults to True in development, False in production)
    seed_demo_data: bool | None = Field(default=None)

    # Optional production bootstrap credentials for initial SUPER_ADMIN when demo seeding is disabled
    initial_superadmin_password: str = Field(default="")
    initial_superadmin_email: str = Field(default="superadmin@varguard.local")
    initial_superadmin_biometric_id: str = Field(default="BIO-0001")
    initial_superadmin_name: str = Field(default="System Super Administrator")

    # Optional strict WebSocket auth (default False for /kiosk sanitized public access)
    ws_require_auth: bool = Field(default=False)

    # Login rate limiter defaults (per client IP sliding window)
    login_rate_limit_max_attempts: int = Field(default=10, ge=1, le=1000)
    login_rate_limit_window_seconds: int = Field(default=60, ge=5, le=3600)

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

    # Hardware API key guard for edge hardware ingestion (required & >=16 chars in production)
    hardware_api_key: str = Field(default="")

    # JWT RBAC authentication configuration
    jwt_secret_key: str = Field(
        default=DEFAULT_JWT_SECRET_KEY,
        min_length=16,
    )
    jwt_algorithm: str = Field(default="HS256")
    jwt_expire_hours: int = Field(default=720, ge=1, le=8760)

    @field_validator("app_env", mode="before")
    @classmethod
    def normalize_app_env(cls, value: Any) -> Any:
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def should_seed_demo_data(self) -> bool:
        if self.seed_demo_data is not None:
            return bool(self.seed_demo_data)
        return not self.is_production

    def validate_runtime_security(self) -> None:
        """Enforce fail-closed startup guards when running with APP_ENV=production."""
        if not self.is_production:
            return

        jwt_key = self.jwt_secret_key.strip()
        if jwt_key == DEFAULT_JWT_SECRET_KEY or len(jwt_key) < MIN_PRODUCTION_JWT_SECRET_LENGTH:
            raise RuntimeError(
                "Refusing to start in production (APP_ENV=production): "
                f"JWT_SECRET_KEY must be replaced with a non-default secret of at least "
                f"{MIN_PRODUCTION_JWT_SECRET_LENGTH} characters."
            )

        hw_key = self.hardware_api_key.strip()
        if len(hw_key) < MIN_PRODUCTION_HARDWARE_KEY_LENGTH:
            raise RuntimeError(
                "Refusing to start in production (APP_ENV=production): "
                f"HARDWARE_API_KEY must be set and at least {MIN_PRODUCTION_HARDWARE_KEY_LENGTH} characters."
            )

        if self.should_seed_demo_data:
            logger.warning(
                "SECURITY WARNING: SEED_DEMO_DATA=true is explicitly enabled while APP_ENV=production! "
                "Hardcoded demo credentials will be seeded. Disable SEED_DEMO_DATA for real deployments."
            )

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
