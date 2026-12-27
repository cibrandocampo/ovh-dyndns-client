#!/usr/bin/env python3
"""Seed the dev database with realistic fixtures for screenshots and demo.

Refuses to overwrite an existing dataset unless ``--reset`` is passed,
which wipes hosts/history/state/settings/users in dependency-safe order
before seeding. Persisted secrets under ``data/`` (``.jwt_secret``,
``.encryption_key``) are NOT touched.

Run inside the dev container after the ``../scripts:/scripts:ro`` mount
is in place::

    python /scripts/seed.py --reset
"""

import argparse
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

# When invoked as `python /scripts/seed.py` inside the dev container, /app
# is already on PYTHONPATH (set by the compose env). We insert it again so
# the script also works when imported directly by the unit tests, which do
# not pre-set the variable.
sys.path.insert(0, str(Path("/app")))

from api.auth import hash_password  # noqa: E402
from infrastructure.crypto import encrypt_password  # noqa: E402
from infrastructure.database import SqliteRepository, init_db  # noqa: E402
from infrastructure.database.database import get_db_session  # noqa: E402
from infrastructure.database.models import History, Host, Settings, State, User  # noqa: E402

ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin")
# Addresses from the ranges reserved for documentation (RFC 5737)
FIRST_IP = "203.0.113.42"
SECOND_IP = "198.51.100.7"
PUBLIC_IP = "203.0.113.86"

# (hostname, username, password). Usernames follow OVH's format: domain.tld-suffix.
HOSTS: list[tuple] = [
    ("home.example.com", "example.com-home", "ovh-pass-1"),
    ("vpn.example.com", "example.com-vpn", "ovh-pass-2"),
    ("files.example.com", "example.com-files", "ovh-pass-3"),
    ("nas.example.com", "example.com-nas", "ovh-pass-4"),
    ("media.example.com", "example.com-media", "ovh-pass-5"),
]

DNS_OK = "DNS update successful"
AUTH_ERROR = "Authentication failed - check username/password"
HOUR = 60
DAY = 24 * HOUR
LAST_CHECK = 2  # minutes ago


def _created(age: int, *hostnames: str) -> list[tuple]:
    return [(age, "host_created", name, None, f"Host {name} created") for name in hostnames]


def _updated(age: int, *hostnames: str) -> list[tuple]:
    return [(age, "host_updated", name, None, DNS_OK) for name in hostnames]


def _ip_changed(age: int, old: str | None, new: str) -> list[tuple]:
    return [(age, "ip_changed", None, new, f"IP changed from {old} to {new}")]


# One week of the app's life, oldest first: (minutes ago, action, hostname, ip, details), with the
# texts the app writes. The state of each host is read from here, so both always agree.
TIMELINE: list[tuple] = [
    *_created(7 * DAY, "home.example.com", "vpn.example.com", "nas.example.com", "old-server.example.com"),
    *_ip_changed(7 * DAY - 5, None, FIRST_IP),
    *_updated(7 * DAY - 5, "home.example.com", "vpn.example.com", "nas.example.com", "old-server.example.com"),
    (6 * DAY, "settings_updated", None, None, "Settings updated: interval=300"),
    # A new IP; OVH fails once for a host and the next cycle fixes it.
    *_ip_changed(4 * DAY, FIRST_IP, SECOND_IP),
    (4 * DAY, "host_failed", "home.example.com", None, "OVH service error - try again later"),
    *_updated(4 * DAY, "vpn.example.com", "nas.example.com", "old-server.example.com"),
    *_updated(4 * DAY - 5, "home.example.com"),
    (3 * DAY, "host_deleted", "old-server.example.com", None, "Host old-server.example.com deleted"),
    *_created(2 * DAY, "files.example.com"),
    *_updated(2 * DAY - 3, "files.example.com"),
    *_ip_changed(2 * HOUR, SECOND_IP, PUBLIC_IP),
    *_updated(2 * HOUR, "home.example.com", "vpn.example.com", "nas.example.com", "files.example.com"),
    # Update forced from the dashboard
    *_updated(40, "vpn.example.com"),
    # Edited with a wrong password: it fails on every cycle since then.
    (14, "host_updated", "nas.example.com", None, "Host nas.example.com updated"),
    (LAST_CHECK + 10, "host_failed", "nas.example.com", None, AUTH_ERROR),
    (LAST_CHECK + 5, "host_failed", "nas.example.com", None, AUTH_ERROR),
    (LAST_CHECK, "host_failed", "nas.example.com", None, AUTH_ERROR),
    # Added after the last check, so still pending
    *_created(1, "media.example.com"),
]


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _has_data() -> bool:
    """True when any of hosts/history/state/users already has at least one row."""
    with get_db_session() as db:
        return any(db.query(model).first() is not None for model in (Host, History, State, User))


def _wipe() -> None:
    """Delete every domain row in dependency-safe order. Persisted secrets stay."""
    with get_db_session() as db:
        db.query(History).delete()
        db.query(Host).delete()
        db.query(State).delete()
        db.query(Settings).delete()
        db.query(User).delete()


def _seed_admin() -> None:
    with get_db_session() as db:
        db.add(
            User(
                username=ADMIN_USERNAME,
                password_hash=hash_password(ADMIN_PASSWORD),
                must_change_password=False,
            )
        )


def _seed_timeline(now: datetime) -> None:
    """Write the history and the hosts in the state the history leaves them."""
    with get_db_session() as db:
        hosts = {name: Host(hostname=name, username=user, password=encrypt_password(pw)) for name, user, pw in HOSTS}
        for i, (age, action, hostname, ip, details) in enumerate(TIMELINE):
            # One second apart: events of the same cycle keep their order.
            at = now - timedelta(minutes=age) + timedelta(seconds=i)
            db.add(History(action=action, hostname=hostname, ip=ip, details=details, timestamp=at))

            host = hosts.get(hostname)
            if host is None:
                continue
            if action == "host_created":
                host.created_at = at
            elif action == "host_failed" or details == DNS_OK:
                host.last_update = at
                host.last_status = action == "host_updated"
                host.last_error = None if host.last_status else details
        db.add_all(hosts.values())
        db.add(State(id=1, current_ip=PUBLIC_IP, last_check=now - timedelta(minutes=LAST_CHECK)))


def seed(reset: bool = False) -> None:
    """Populate the database with the demo fixture set."""
    init_db()

    if _has_data():
        if not reset:
            print(
                "Refusing to seed: database already contains data. "
                "Re-run with --reset to wipe and re-seed, or remove "
                "data/dyndns.db first.",
                file=sys.stderr,
            )
            sys.exit(1)
        _wipe()

    _seed_admin()
    SqliteRepository().init_default_settings()
    _seed_timeline(_utcnow())

    print(f"Seeded: 1 admin, {len(HOSTS)} hosts, {len(TIMELINE)} history events, public IP {PUBLIC_IP}.")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Seed the dev database with demo fixtures (5 hosts, mixed health, one week of history)."
    )
    parser.add_argument(
        "--reset",
        action="store_true",
        help="Wipe existing hosts/history/state/settings/users before seeding.",
    )
    seed(reset=parser.parse_args().reset)


if __name__ == "__main__":
    main()
