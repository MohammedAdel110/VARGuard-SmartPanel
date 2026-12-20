"""CLI entrypoint for VARGuard Smart Panel Raspberry Pi Edge Bridge.

Examples:
    python main.py --mock --once
    python main.py --mock --interval 2.0
    python main.py --hardware
"""

from __future__ import annotations

import argparse
import asyncio
import logging
import signal
import sys
from typing import Sequence

from edge.bridge import VARGuardEdgeBridge
from edge.client import VARGuardEdgeClient
from edge.config import EdgeSettings
from edge.sensors.mock_sensors import create_mock_sensor_bundle
from edge.sensors.rpi_gpio import HardwareDriverUnavailableError, create_hardware_sensor_bundle


def parse_args(argv: Sequence[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="varguard-edge",
        description="VARGuard Smart Panel — Raspberry Pi Edge Hardware Bridge",
    )
    mode_group = parser.add_mutually_exclusive_group()
    mode_group.add_argument(
        "--mock",
        action="store_true",
        help="Run with cross-platform simulated capacitor bank & GPIO sensors.",
    )
    mode_group.add_argument(
        "--hardware",
        action="store_true",
        help="Run with physical Raspberry Pi GPIO, Modbus RTU, 1-Wire & UART drivers.",
    )
    parser.add_argument(
        "--once",
        action="store_true",
        help="Send a single heartbeat + telemetry + GPIO poll cycle and exit.",
    )
    parser.add_argument(
        "--interval",
        type=float,
        default=None,
        help="Override telemetry publish interval in seconds (e.g. 2.0).",
    )
    parser.add_argument(
        "--heartbeat-interval",
        type=float,
        default=None,
        help="Override heartbeat interval in seconds (e.g. 5.0).",
    )
    parser.add_argument(
        "--backend-url",
        type=str,
        default=None,
        help="Override VARGuard backend base URL (e.g. http://127.0.0.1:8000).",
    )
    parser.add_argument(
        "--panel-id",
        type=str,
        default=None,
        help="Override panel identifier (e.g. PANEL-01).",
    )
    parser.add_argument(
        "--log-level",
        choices=["DEBUG", "INFO", "WARNING", "ERROR"],
        default=None,
        help="Override console logging verbosity.",
    )
    return parser.parse_args(argv)


def build_settings_from_args(args: argparse.Namespace) -> EdgeSettings:
    overrides: dict[str, object] = {}
    if args.mock:
        overrides["mode"] = "mock"
    elif args.hardware:
        overrides["mode"] = "hardware"
    if args.interval is not None:
        overrides["telemetry_interval_seconds"] = args.interval
    if args.heartbeat_interval is not None:
        overrides["heartbeat_interval_seconds"] = args.heartbeat_interval
    if args.backend_url is not None:
        overrides["backend_url"] = args.backend_url
    if args.panel_id is not None:
        overrides["panel_id"] = args.panel_id
    if args.log_level is not None:
        overrides["log_level"] = args.log_level

    return EdgeSettings(**overrides)  # type: ignore[arg-type]


async def _run_async(settings: EdgeSettings, run_once: bool) -> int:
    try:
        if settings.mode == "hardware":
            sensors = create_hardware_sensor_bundle(settings)
        else:
            sensors = create_mock_sensor_bundle(settings)
    except HardwareDriverUnavailableError as exc:
        logging.getLogger("varguard.edge").error("%s", exc)
        return 2

    try:
        async with VARGuardEdgeClient(settings) as client:
            bridge = VARGuardEdgeBridge(settings=settings, sensors=sensors, client=client)

            if run_once:
                result = await bridge.run_once()
                ok = result["heartbeat"] is not None and result["telemetry"] is not None
                logging.getLogger("varguard.edge").info(
                    "Single cycle complete | heartbeat=%s telemetry=%s events=%d",
                    "OK" if result["heartbeat"] else "FAILED",
                    "OK" if result["telemetry"] else "FAILED",
                    len(result["events"]),
                )
                return 0 if ok else 1

            loop = asyncio.get_running_loop()

            def _request_shutdown() -> None:
                logging.getLogger("varguard.edge").info("Shutdown signal received; stopping edge bridge...")
                bridge.stop()

            for sig in (signal.SIGINT, signal.SIGTERM):
                try:
                    loop.add_signal_handler(sig, _request_shutdown)
                except NotImplementedError:
                    # Windows ProactorEventLoop fallback
                    signal.signal(sig, lambda _s, _f: _request_shutdown())

            await bridge.run_forever()
            return 0
    finally:
        sensors.close()


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(argv)
    settings = build_settings_from_args(args)

    logging.basicConfig(
        level=getattr(logging, settings.log_level),
        format="%(asctime)s | %(levelname)-7s | %(name)s | %(message)s",
    )

    try:
        return asyncio.run(_run_async(settings, run_once=args.once))
    except KeyboardInterrupt:
        return 0


if __name__ == "__main__":
    sys.exit(main())
