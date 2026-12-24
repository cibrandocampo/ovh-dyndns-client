# Configuration

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PROJECT_NAME` | `ovh-dyndns-client` | Container name |
| `DOCKER_OVH_VERSION` | `stable` | Docker image version |
| `API_PORT` | `8000` | API server port |
| `DATA_PATH` | `./data` | Path for the data volume on the host |
| `DATA_DIR` | `/app/data` | Directory inside the container that holds SQLite, JWT secret and encryption key. Override only for tests or non-standard deployments. |
| `DATABASE_PATH` | `/app/data/dyndns.db` | Database file path inside the container |
| `JWT_SECRET` | auto-generated and persisted at `data/.jwt_secret` | Secret used to sign JWT tokens. If unset on first start, a 32-byte URL-safe random string is generated and saved with mode `0600`. Override only when you need a fixed value across deployments. |
| `JWT_EXPIRATION_HOURS` | `24` | Token expiration time in hours |
| `ENCRYPTION_KEY` | auto-generated and persisted at `data/.encryption_key` | Fernet key (44-byte base64) used to encrypt OVH host passwords at rest. Auto-generated on first start. **Losing this file with encrypted hosts in the database makes those credentials unrecoverable.** |
| `ADMIN_USERNAME` | `admin` | Default admin username |
| `ADMIN_PASSWORD` | `admin` | Default admin password (must be changed on first login) |
| `FORWARDED_ALLOW_IPS` | `127.0.0.1,::1` | Reverse proxy addresses (IPs or CIDR ranges, comma-separated) trusted to send `X-Forwarded-For`. Needed for per-client rate limits behind a proxy; see [Behind a reverse proxy](#behind-a-reverse-proxy). |
| `LOGGER_NAME` | `ovh-dyndns` | Logger name |
| `LOGGER_LEVEL` | `INFO` | Initial log level |
| `IP_PROVIDER` | `ipify` | Public IP lookup service: `ipify`, `ifconfig_me`, `icanhazip`, `ipinfo`, `checkip`, `ipify_v6`, or `icanhazip_v6`. Read once at startup; an unknown value stops the app with an error listing the valid names. |
| `ENABLE_API_DOCS` | unset (off) | **Development and pre-production only: never set it in production.** `1` serves Swagger UI (`/docs`), ReDoc (`/redoc`) and the OpenAPI schema (`/openapi.json`), which need no login and expose the whole API; any other value keeps them off. The dev compose sets it to `1`. The production image strips docstrings to save memory, so endpoints appear there without their long descriptions. |

### Public IP provider

| Value | Endpoint |
|-------|----------|
| `ipify` (default) | `https://api.ipify.org` |
| `ifconfig_me` | `https://ifconfig.me/ip` |
| `icanhazip` | `https://icanhazip.com` |
| `ipinfo` | `https://ipinfo.io/ip` |
| `checkip` | `https://checkip.amazonaws.com` |
| `ipify_v6` | `https://api6.ipify.org` |
| `icanhazip_v6` | `https://ipv6.icanhazip.com` |

`ifconfig_me` and `icanhazip` may return an IPv6 address on dual-stack hosts;
pick a provider whose endpoint returns the address family you need.

The application sends whichever address family the provider returns, and OVH
updates the matching DynHost record. For an AAAA-only setup, create only an
AAAA DynHost record (TTL 60) and select `ipify_v6` or `icanhazip_v6`; these
IPv6-only endpoints require IPv6 connectivity.

## Settings (Configurable via UI)

These settings can be changed through the web interface or API without restarting the container:

| Setting | Default | Range | Description |
|---------|---------|-------|-------------|
| Update Interval | `300` | 60-86400 | How often to check for IP changes (seconds) |

## Persisted secrets and `data/` directory

The `data/` volume contains three files that the runtime may auto-generate
on first start:

| File | Purpose | Auto-generated if missing |
|------|---------|--------------------------|
| `dyndns.db` | SQLite database (hosts, users, history, settings) | Yes |
| `.jwt_secret` | 32-byte URL-safe random string used to sign JWT tokens | Yes |
| `.encryption_key` | Fernet key (44-byte base64) used to encrypt host passwords at rest | Yes (only if no encrypted hosts already exist) |

**Critical**: protect this directory.

- File permissions of `.jwt_secret` and `.encryption_key` are set to `0600`.
- Keep regular backups of the entire `data/` volume — losing `.encryption_key`
  with encrypted hosts in `dyndns.db` makes those credentials unrecoverable.
- Never share these files. Never commit them to a repository.

If the container starts with `.encryption_key` missing **and** the database
contains encrypted hosts (rows with `password` prefixed by `enc:v1:`),
the runtime refuses to boot and logs a clear remediation message. Restore
the missing key file or set the `ENCRYPTION_KEY` env var to the previous
value to recover.

## Migrating from a previous release

Upgrading from a release that stored OVH host passwords as plaintext is
**zero-touch**: pull the new image and restart. The runtime takes care
of generating the missing secrets and re-encrypting existing data on
first boot.

What happens, in order:

1. `init_db()` — idempotent; existing tables and rows survive.
2. `JWT_SECRET` resolution. If the env var is set, the same value is
   reused (active tokens stay valid). Otherwise, a 32-byte random
   string is generated and persisted at `data/.jwt_secret`; existing
   tokens become invalid and users will need to log in again.
3. Consistency check. If the database has rows with the `enc:v1:`
   prefix but no key is available, the container refuses to boot
   (see "Persisted secrets and `data/` directory" above). On a
   fresh upgrade there are no such rows, so this is a no-op.
4. `ENCRYPTION_KEY` resolution. Same precedence as `JWT_SECRET`: env
   var, then persisted file, then auto-generation into
   `data/.encryption_key` (mode `0600`).
5. **Boot-time password migration**. Every host whose `password` does
   not start with `enc:v1:` is encrypted in place with the key from
   step 4. The runtime logs a single line:

   ```
   Encrypted N legacy plaintext host password(s)
   ```

   On every subsequent boot the migration is a no-op (count `0`) and
   the line is suppressed.
6. Admin user check, scheduler thread, FastAPI server — unchanged.

After the first restart:

- No legible OVH password remains in `data/dyndns.db`.
- `data/.jwt_secret` and `data/.encryption_key` both exist (mode `0600`).
- Login flow now enforces `must_change_password`: an admin who never
  rotated the default `admin/admin` will get `403 Password change
  required` from every endpoint other than `/api/auth/change-password`
  until the password is changed.
- `/api/auth/login` is rate-limited (5/min/IP); `/api/auth/change-password`
  is rate-limited (10/min/IP).

### Operator action items

- **Back up `data/` immediately** after the upgrade and on a regular
  schedule. Losing `.encryption_key` while encrypted hosts exist makes
  those credentials unrecoverable.
- If the previous deployment used a weak hard-coded `JWT_SECRET` in
  `docker-compose.yaml`, this is a good moment to remove it and let
  the runtime auto-generate a strong one under `data/`.
- Behind a reverse proxy, rate-limit accuracy depends on
  `X-Forwarded-For` propagation. See "Rate limiting" below.

### Edge case: env-var key without a persisted file

If you start with `ENCRYPTION_KEY` set as an env var, the runtime uses
it and never writes `data/.encryption_key`. If you later remove the env
var without writing the file by hand, the next boot will detect
encrypted hosts but no key and fail-fast. Two safe options:

- Keep the env var permanently set, **or**
- Persist the same value to disk before removing the env var:

  ```bash
  echo -n "$ENCRYPTION_KEY" > data/.encryption_key && chmod 600 data/.encryption_key
  ```

## Example `.env` File

```ini
# OVH DynDNS Client — Environment Variables
# Copy this file to .env and fill in your values.

# ── Required ─────────────────────────────────────────────────────────────────

# Project
PROJECT_NAME=ovh-dyndns-client
DOCKER_OVH_VERSION=stable

# API port exposed on the host
API_PORT=8000

# Host path for the data volume (SQLite database + auto-generated secrets).
# Everything the service needs to persist lives here — back it up regularly.
DATA_PATH=./data

# Admin username for the web interface
ADMIN_USERNAME=admin

# Logging level: DEBUG | INFO | WARNING | ERROR | CRITICAL
LOGGER_LEVEL=INFO

# ── Optional ─────────────────────────────────────────────────────────────────

# Public IP lookup service: ipify | ifconfig_me | icanhazip | ipinfo | checkip |
#   ipify_v6 | icanhazip_v6
# Default: ipify. Use ipify_v6 or icanhazip_v6 for an AAAA-only setup (IPv6-only
# endpoints; requires IPv6 connectivity). ifconfig_me and icanhazip may return
# either family on dual-stack hosts.
# IP_PROVIDER=ipify

# Serve the interactive API docs (Swagger UI at /docs, ReDoc at /redoc) and the
# OpenAPI schema (/openapi.json). Off by default: these pages need no login.
# Development and pre-production only (the dev compose sets it): never enable them
# in production.
# ENABLE_API_DOCS=1

# Initial admin password.
# If not set, the default is 'admin' and the service will require a password
# change on first login. Set this only if you want a different password for
# the very first boot (e.g. automated deployments).
# ADMIN_PASSWORD=

# JWT signing key and encryption key for OVH passwords at rest.
# Both are auto-generated on first boot and persisted under DATA_PATH with
# mode 0600 — for a standard single-container deployment you do not need to
# set these here.
# Use explicit values when you need the keys to be fixed and portable: e.g.
# migrating to a new host without copying the data directory, running multiple
# replicas, or injecting secrets via Docker Swarm / Kubernetes.
# WARNING: losing ENCRYPTION_KEY with encrypted hosts in the database makes
# those OVH credentials permanently unrecoverable.
# JWT_SECRET=
# ENCRYPTION_KEY=
```

## Docker Compose

```yaml
services:
  ovh-dyndns-client:
    image: cibrandocampo/ovh-dyndns-client:${DOCKER_OVH_VERSION:-stable}
    container_name: "${PROJECT_NAME:-ovh-dyndns-client}"
    restart: always
    init: true
    env_file:
      - .env
    ports:
      - "${API_PORT:-8000}:8000"
    volumes:
      - ${DATA_PATH:-./data}:/app/data
```

## Rate limiting

Authentication endpoints are rate-limited per client IP to mitigate brute-force
attempts:

| Endpoint | Limit |
|----------|-------|
| `POST /api/auth/login` | 5 requests per minute |
| `POST /api/auth/change-password` | 10 requests per minute |

Exceeding the limit returns `429 Too Many Requests`. Counters reset after
each minute window.

The implementation uses `slowapi` with in-memory storage. Counters also
reset whenever the container restarts.

### Behind a reverse proxy

Limits are counted per client IP. Behind a reverse proxy every connection
comes from the proxy, so by default all clients share one bucket and a
single client failing logins can lock everyone out for a minute.

To limit each client separately, set `FORWARDED_ALLOW_IPS` in `.env` to the
address the proxy connects from (comma-separated IPs or CIDR ranges). The
server then takes the client IP from the `X-Forwarded-For` header, but only
for requests coming from those addresses:

| Proxy setup | Requests arrive from | Example value |
|-------------|----------------------|---------------|
| Proxy on the Docker host, port published on `127.0.0.1` | the gateway of the container's Docker network | `172.18.0.1` |
| Proxy in a container on the same Docker network | the proxy container | `172.18.0.0/16` (the network's subnet) |

Find the gateway and subnet with
`docker network inspect <network> --format '{{json .IPAM.Config}}'`.

- The proxy must send `X-Forwarded-For`. Caddy and Traefik do it by
  default; nginx needs
  `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`.
- Trust only the proxy. Any client that can reach the port directly from a
  trusted address can set its own `X-Forwarded-For` and bypass the limit.
  Avoid `*` unless the port is reachable by the proxy alone.
- The default, `127.0.0.1,::1`, only matters when the proxy shares the
  container's network namespace (e.g. `network_mode: host`).

## Security Recommendations

1. **Change default password** — default `admin/admin` is required to be
   changed on first login. The backend enforces this: any API call other
   than `POST /api/auth/change-password` returns `403 Password change
   required` until the password is rotated.
2. **Protect `data/`** — contains the SQLite database, JWT secret and
   encryption key. Loss or leak of these files is critical. Set strict
   filesystem permissions, exclude from non-encrypted backups, and never
   commit them.
3. **Use HTTPS** — put the service behind a reverse proxy (nginx, Traefik)
   with TLS. JWT tokens travel in the `Authorization` header; without TLS
   they are exposed to network sniffing.
4. **Restrict access** — limit network access to trusted IPs when possible.
5. **Rotate secrets** — to rotate `JWT_SECRET`, delete `data/.jwt_secret`
   and restart the container; all active tokens become invalid (users
   must log in again). To rotate `ENCRYPTION_KEY`, **first export the
   plaintext passwords** (e.g. via the API), replace the key, then re-create
   the hosts. There is no automatic re-encryption flow.

## Monitoring and Logs

### View Logs

```bash
docker logs -f ovh-dyndns-client
```

### Normal Operation

```
2025-10-24T12:01:32+0000 (ovh-dydns) INFO | Executing DNS update controller
2025-10-24T12:01:32+0000 (ovh-dydns) INFO | Starting DNS update process
2025-10-24T12:01:32+0000 (ovh-dydns) INFO | Retrieved public IP: 83.34.148.172
2025-10-24T12:01:32+0000 (ovh-dydns) INFO | IP unchanged, skipping update
2025-10-24T12:01:35+0000 (ovh-dydns) INFO | DNS update completed successfully
```

### IP Change

```
2025-10-24T12:01:32+0000 (ovh-dydns) INFO | IP changed, updating hosts
2025-10-24T12:01:33+0000 (ovh-dydns) INFO | example.es | Update response: 200 good 83.34.148.173
```
