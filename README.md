# DynDNS Client for OVH

<!-- hub:skip: lines up to hub:end are left out on Docker Hub, which stacks inline images -->
<p align="center">
  <a href="https://hub.docker.com/r/cibrandocampo/ovh-dyndns-client"><img src="https://img.shields.io/docker/pulls/cibrandocampo/ovh-dyndns-client?logo=docker&label=Docker%20Hub&color=blue" alt="Docker Hub pulls"/></a>
  <a href="https://github.com/cibrandocampo/ovh-dyndns-client"><img src="https://img.shields.io/badge/Source-GitHub-181717?logo=github&logoColor=white" alt="Source on GitHub"/></a>
  <a href="https://github.com/cibrandocampo/ovh-dyndns-client/releases"><img src="https://img.shields.io/github/v/release/cibrandocampo/ovh-dyndns-client?label=Last%20release" alt="Last release"/></a>
  <a href="https://codecov.io/gh/cibrandocampo/ovh-dyndns-client"><img src="https://codecov.io/gh/cibrandocampo/ovh-dyndns-client/graph/badge.svg" alt="codecov"/></a>
  <a href="https://github.com/cibrandocampo/ovh-dyndns-client/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License MIT"/></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.14-3776AB?logo=python&logoColor=white" alt="Python 3.14"/>
  <img src="https://img.shields.io/badge/FastAPI-0.165-009688?logo=fastapi&logoColor=white" alt="FastAPI 0.165"/>
  <img src="https://img.shields.io/badge/SQLite-3-003B57?logo=sqlite&logoColor=white" alt="SQLite 3"/>
  <img src="https://img.shields.io/badge/Docker-amd64%20%7C%20arm64%20%7C%20arm%2Fv7-2496ED?logo=docker&logoColor=white" alt="Docker images for amd64, arm64 and arm/v7"/>
</p>
<!-- hub:end -->

<p align="center">
  <!-- hub:skip -->
  <img src="https://raw.githubusercontent.com/cibrandocampo/ovh-dyndns-client/main/src/static/icons/pwa-512x512.png" width="96" alt="OVH DynDNS Client icon"/>
  <br/><br/>
  <!-- hub:end -->
  <i>Your IP changes. Your domains shouldn't.</i>
  <br/>
  Point your OVH domains to a dynamic IP and forget about it. One container, no external dependencies. Your server, your rules.
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/cibrandocampo/ovh-dyndns-client/main/docs/dashboard-status.png" width="720" alt="Dashboard status page with the current IP, the next check and the result of each host's last update"/>
</p>

<p align="center">
  <a href="https://ovh-dyndns.cibran.es/"><strong>See the project site →</strong></a>
  <br/>
  <sub>Product tour, features and screenshots. This README is the technical side.</sub>
</p>

---

> [!IMPORTANT]
> Coming from v4.x.x or earlier? Read this before upgrading.
>
> v5.0.0 makes `./data` load-bearing: a new `data/.encryption_key`
> (auto-generated on first boot) protects every OVH password stored in
> the database. **If you lose this file, those credentials become
> permanently unrecoverable.** Back up `./data` immediately after the
> first restart on v5.0.0, and on a regular schedule after that.
>
> The upgrade itself is zero-touch — `docker compose pull && up -d` is
> enough. Other new behaviours to be aware of: the default `admin/admin`
> password change is now server-enforced, and `/api/auth/*` is
> rate-limited per IP.
>
> → **[Full upgrade guide](https://github.com/cibrandocampo/ovh-dyndns-client/blob/main/docs/CONFIGURATION.md#migrating-from-a-previous-release)**

---

## A closer look — How it works?

### Hosts — one entry per domain record

<img src="https://raw.githubusercontent.com/cibrandocampo/ovh-dyndns-client/main/docs/dashboard-hosts.png" align="left" width="380" alt="Hosts management screen with a list of configured OVH DynHost entries and their credentials"/>

Each host corresponds to a DynHost entry in your OVH control panel. Add as many as you need — subdomains, multiple domains, different zones — each with its own OVH credentials. The client updates them all on every IP change.

Creating a host takes seconds: hostname, OVH username, and password. That is all the client needs to keep the record in sync. Hosts can be edited or removed at any time without restarting the service.

<br clear="left"/>

---

### Settings — tune the behaviour without touching a config file

<img src="https://raw.githubusercontent.com/cibrandocampo/ovh-dyndns-client/main/docs/dashboard-settings.png" align="right" width="380" alt="Settings screen with update interval selector"/>

The check interval can be adjusted from the web interface at any time — no restart, no editing environment variables. Lower the interval if your IP changes frequently; raise it if you want to reduce external API calls.

Log verbosity is controlled by the `LOGGER_LEVEL` environment variable (`DEBUG`, `INFO`, `WARNING`, `ERROR`, `CRITICAL`; default `INFO`).

<br clear="right"/>

---

## Features

- **Web Interface** — Manage hosts, view status and history from a browser; responsive, with light and dark themes, and usable by keyboard and screen reader
- **REST API** — Full-featured API with JWT authentication
- **SQLite Database** — Persistent storage, no external dependencies
- **Auto-updates** — Detects IP changes and updates DNS records automatically
- **Auto-retry** — Failed updates are retried on the next cycle
- **Docker-ready** — Multi-architecture support (amd64, arm64, arm/v7)

---

## Before you start: DynHost in OVH

The client updates DynHost records that already exist in OVH; it does not create them. The domain must use OVH's nameservers and DNS zone. In the OVHcloud console, open the domain's **DynHost** tab and follow OVH's [DynHost guide](https://docs.ovhcloud.com/en/guides/web-cloud/domains/dns-dynhost):

1. **[Create a login](https://docs.ovhcloud.com/en/guides/web-cloud/domains/dns-dynhost#1---create-a-dynhost-username)** (`Logins` → `Add a login`). Its full name is `domain.tld-suffix`. Set its sub-domain to the one it will update, or to `*` to use the same login for all of them.
2. **[Create the record](https://docs.ovhcloud.com/en/guides/web-cloud/domains/dns-dynhost#2---create-the-dynamic-dns-record-dynhost)** (`Records` → `Add a record`) with your current IP. Use `@` for the domain itself. The subdomain must not already have an `A` or `AAAA` record in the zone.
3. **Add the host in the client**, once it is running: the full hostname (`home.example.com`, or `example.com` for `@`), the login's full name and its password. The client then does [OVH's third step](https://docs.ovhcloud.com/en/guides/web-cloud/domains/dns-dynhost#3---automate-the-dynhost-update), the automatic updates.

> **Wildcards are not supported**: OVH does not allow a DynHost record for `*`, so the client rejects hostnames such as `*.example.com`. The `*` of step 1 is only for the login. To make other names follow the same IP, add ordinary `CNAME` records in the DNS zone (`*` or a single subdomain) that point to a host the client updates, such as `home.example.com`.

## Quick Start

1. **Create `docker-compose.yaml`:**

   ```yaml
   services:
     ovh-dyndns-client:
       image: cibrandocampo/ovh-dyndns-client:${DOCKER_OVH_VERSION:-stable}
       container_name: "${PROJECT_NAME:-ovh-dyndns-client}"
       init: true
       restart: unless-stopped
       env_file:
         - .env
       ports:
         - "${API_PORT:-8000}:${API_PORT:-8000}"
       volumes:
         - ovh-dyndns-data:/app/data
       healthcheck:
         test: ["CMD", "wget", "--quiet", "--tries=1", "--spider", "http://127.0.0.1:${API_PORT:-8000}/health"]
         interval: 30s
         timeout: 10s
         retries: 3
         start_period: 40s

   volumes:
     ovh-dyndns-data:
       driver: local
       driver_opts:
         type: "none"
         o: "bind"
         device: "${DATA_PATH:-./data}"
   ```

2. **Create `.env` and data directory:**

   ```bash
   touch .env
   mkdir -p data
   ```

   All variables have defaults — `.env` can stay empty or be used to override them (see [docs/CONFIGURATION.md](https://github.com/cibrandocampo/ovh-dyndns-client/blob/main/docs/CONFIGURATION.md)).

3. **Run:**

   ```bash
   docker compose up -d
   ```

4. **Access:** Open http://localhost:8000

   Default credentials: `admin` / `admin` (password change required on first login)

### Installation recommendations

The client only needs outbound access (to the public IP service and OVH). The web UI serves plain HTTP, so keep it off the internet unless it sits behind HTTPS:

- **Keep it on your LAN.** If you do not need remote access, do not forward the port on your router. To accept connections only from the host itself (for example, when a reverse proxy runs there), publish the port on localhost: `"127.0.0.1:${API_PORT:-8000}:${API_PORT:-8000}"`.
- **Use a reverse proxy with a TLS certificate for remote access.** Put Caddy, Traefik or nginx (with Let's Encrypt) in front of the container and expose only the HTTPS port. Over plain HTTP the login password and the session token travel unencrypted. A minimal Caddyfile:

  ```
  dyndns.example.com {
      reverse_proxy localhost:8000
  }
  ```

- **Set your own admin password before the first start.** The `admin` / `admin` default is replaced on first login, but whoever logs in first chooses the new password. Set `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env` before running `docker compose up` for the first time; they are only read when the admin user is created.
- **Tell the app which proxy to trust.** Login rate limits are per client IP. Behind a reverse proxy every request comes from the proxy's IP, so all clients share the limit of 5 logins per minute unless you set `FORWARDED_ALLOW_IPS` to the proxy's address (see [Behind a reverse proxy](https://github.com/cibrandocampo/ovh-dyndns-client/blob/main/docs/CONFIGURATION.md#behind-a-reverse-proxy)).
- **Back up the data directory.** It holds the database and the generated keys (`.jwt_secret`, `.encryption_key`). Without `.encryption_key` the stored OVH passwords cannot be decrypted.

---

## Quality

Every change goes through a CI pipeline (GitHub Actions) with no shortcuts:

- **Lint**: ruff check — enforces code style and catches common errors
- **Format**: ruff format — consistent formatting across the codebase
- **Tests**: pytest with a minimum **90% coverage** gate enforced in CI

The Codecov badge at the top of this page reflects the current state.

---

## Docker images

Pre-built multi-arch images (linux/amd64, linux/arm64, linux/arm/v7) are published to Docker Hub automatically.

| Tag | When |
|-----|------|
| `latest` | Every push to `main` |
| `stable` + `vX.Y.Z` | On GitHub release |

Images are also rebuilt weekly to pick up base-image security patches. Python dependencies are pinned and updated through a monthly Dependabot PR.

---

## Advanced configuration

For most self-hosted deployments the defaults are fine — skip this section unless you have a specific need.

On first boot the container auto-generates two secrets and persists them under `data/` with mode `0600`:

| File | Purpose |
|------|---------|
| `data/.jwt_secret` | Signs JWT access tokens |
| `data/.encryption_key` | Fernet key that encrypts OVH passwords at rest |

Because the database and its secrets live in the same `data/` volume, migrating or backing up the deployment means copying that directory — the secrets travel with the data automatically.

You can pin either secret via environment variable if you need to:

```env
# Fix the JWT signing key — useful when running multiple replicas or
# when you want an explicit key backup outside the data directory.
JWT_SECRET=<your-32-byte-url-safe-string>

# Fix the encryption key — CRITICAL: if you set this, keep a copy.
# Losing the key with encrypted hosts in the database makes those
# credentials permanently unrecoverable.
ENCRYPTION_KEY=<your-44-byte-base64-fernet-key>
```

The env var always takes precedence over the persisted file.

---

## Documentation

- [API Reference](https://github.com/cibrandocampo/ovh-dyndns-client/blob/main/docs/API.md) — REST API endpoints and examples
- [Configuration](https://github.com/cibrandocampo/ovh-dyndns-client/blob/main/docs/CONFIGURATION.md) — Environment variables and settings
- [Development](https://github.com/cibrandocampo/ovh-dyndns-client/blob/main/docs/DEVELOPMENT.md) — Architecture, dev setup, and Claude Code workflow

## Development

The development environment runs entirely inside Docker — no Python on the host. See [docs/DEVELOPMENT.md](https://github.com/cibrandocampo/ovh-dyndns-client/blob/main/docs/DEVELOPMENT.md) for the full setup, including how to run tests, linters, and install the pre-commit hook.

## Built with Claude Code

This project is developed with [Claude Code](https://claude.ai/code), Anthropic's AI coding assistant. Custom skills, commands and agents are provided in `.claude/` to maintain project conventions and support a structured dev workflow. See [docs/DEVELOPMENT.md](https://github.com/cibrandocampo/ovh-dyndns-client/blob/main/docs/DEVELOPMENT.md#claude-code) for details.

Claude writes most of the code, tests and documentation; the maintainer sets the direction, takes the decisions, and reviews and merges every pull request. Commits do not carry per-commit co-author lines: this section is the attribution for the whole repository.

## Links

- [Project website](https://ovh-dyndns.cibran.es/) — Marketing landing with screenshots and self-host walkthrough
- [GitHub Repository](https://github.com/cibrandocampo/ovh-dyndns-client)
- [Docker Hub](https://hub.docker.com/r/cibrandocampo/ovh-dyndns-client)
- [OVH DynHost guide](https://docs.ovhcloud.com/en/guides/web-cloud/domains/dns-dynhost)

## Support

- **Issues**: [GitHub Issues](https://github.com/cibrandocampo/ovh-dyndns-client/issues)
- **Email**: [hello@cibran.es](mailto:hello@cibran.es)

## License

Released under the [MIT License](https://github.com/cibrandocampo/ovh-dyndns-client/blob/main/LICENSE) © 2022 Cibrán Docampo Piñeiro.

You are free to **use**, **modify**, **distribute**, and **self-host** this software — personally or commercially — as long as the original copyright notice is preserved. No warranty is provided.
