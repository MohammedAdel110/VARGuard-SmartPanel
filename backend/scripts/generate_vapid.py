#!/usr/bin/env python3
"""Generate a fresh URL-safe Base64 VAPID keypair for VARGuard Web Push.

Prints ready-to-paste `.env` lines for `backend/.env`:
    WEB_PUSH_ENABLED=true
    VAPID_PUBLIC_KEY=...
    VAPID_PRIVATE_KEY=...
    VAPID_SUBJECT=mailto:admin@varguard.app

Never commit your private VAPID key to version control.
"""

from __future__ import annotations

import base64
import sys

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def generate_vapid_keypair() -> tuple[str, str]:
    """Return `(public_key_b64url, private_key_b64url)` for ECDSA P-256 (prime256v1)."""
    private_key = ec.generate_private_key(ec.SECP256R1())
    private_bytes = private_key.private_numbers().private_value.to_bytes(32, byteorder="big")
    public_bytes = private_key.public_key().public_bytes(
        encoding=serialization.Encoding.X962,
        format=serialization.PublicFormat.UncompressedPoint,
    )

    public_b64 = base64.urlsafe_b64encode(public_bytes).decode("ascii").rstrip("=")
    private_b64 = base64.urlsafe_b64encode(private_bytes).decode("ascii").rstrip("=")
    return public_b64, private_b64


def main() -> int:
    subject = sys.argv[1].strip() if len(sys.argv) > 1 and sys.argv[1].strip() else "mailto:admin@varguard.app"
    public_key, private_key = generate_vapid_keypair()

    print("# Paste into backend/.env (keep VAPID_PRIVATE_KEY secret; do not commit)")
    print("WEB_PUSH_ENABLED=true")
    print(f"VAPID_PUBLIC_KEY={public_key}")
    print(f"VAPID_PRIVATE_KEY={private_key}")
    print(f"VAPID_SUBJECT={subject}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
