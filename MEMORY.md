# MEMORY — ovh-dyndns-client

> See `.claude/skills/memory-conventions/SKILL.md` for guidelines on what to record here.
> Keep entries short (one paragraph max). Remove entries that are no longer true.

## Architecture Decisions

- **Decision**: hexagonal architecture (ports & adapters) with strict layer separation: `domain`, `application`, `api`, `infrastructure`. **Why**: the project connects to external services (OVH API and the selected public IP provider), which need to be swappable without touching business logic. **Date**: 2024-01.

- **Decision**: the public IP service is selected with the `IP_PROVIDER` env var (`ipify` default; `ifconfig_me`, `icanhazip`, `ipinfo`, `checkip`; IPv6-only `ipify_v6`, `icanhazip_v6`). `HttpIpProvider` is one plain-text URL client; there is no class per service. **Why**: every supported service answers a GET with a plain-text IP, so only the URL differs. Read once at startup. **Date**: 2026-12.

- **Decision**: SQLite over a client-server database. **Why**: single-process, single-user tool that runs in one Docker container. Operational simplicity outweighs the scalability limitations. **Date**: 2024-01.

- **Decision**: APScheduler for the DNS update loop instead of a cron job. **Why**: allows the update interval to be configured at runtime via the UI without restarting the container. **Date**: 2024-01.

- **Decision**: JWTs carry a `pwd` claim (short SHA-256 of the user's bcrypt hash), checked on every request. **Why**: revoke all tokens on password change without a DB schema change (the project has no migration tool, only `create_all`). bcrypt re-salts on every change, so even re-setting the same password revokes old tokens. **Date**: 2026-11.

- **Decision**: every response except Swagger UI/ReDoc carries a strict `Content-Security-Policy` (`'self'` only, see `src/api/main.py`). **Why**: limits the damage of any future XSS, since the JWT lives in `localStorage`. **How to apply**: the dashboard must not use inline `<script>`, `<style>`, `style="..."` or `onclick`-style attributes, nor `innerHTML` (the CSP also requires Trusted Types and allows no policy: rows are cloned from `<template>`s); row buttons use `data-action` handled by a delegated listener in `app.js`. `e2e/tests/csp.spec.js` fails on any violation. **Date**: 2026-11.

- **Decision**: Swagger UI, ReDoc and `/openapi.json` are only served with `ENABLE_API_DOCS=1` (set in the dev compose). **Why**: they need no login, and they are the only pages exempt from the strict CSP. **How to apply**: never enable them in production, only in dev or pre; tests that hit them must set the variable before `create_app()`; tests of the default must clear it, since the dev container sets it. **Date**: 2026-12.

- **Decision**: the production image runs with `PYTHONOPTIMIZE=2` and precompiled bytecode. **Why**: saves about 5 MB of RSS (99 to 94 MB, December 2026). Without the precompiled `.pyc` files it uses more memory than before, because each start compiles everything. `PYTHONNODEBUGRANGES` was measured and saves nothing. **Date**: 2026-12.

## Gotchas

- **Dev compose file extension**: the dev stack uses `.yaml` (not `.yml`): `dev/docker-compose.yaml`. Commands that use `.yml` will fail silently or fall back to the prod compose.

- **Service name in dev**: the Docker service name is `ovh-dyndns-dev` (hyphen), but the container name is `ovh_dyndns_dev` (underscore). Use the service name with `docker compose exec`; the container name is only for `docker exec`. Always add `-w /app` to `exec` to avoid ruff scanning the Python stdlib instead of the project.

- **Source bind mount**: `dev/docker-compose.yaml` mounts `src/` into the container. Changes to files outside `src/` (e.g., `test/`, root config) are not reflected without a container restart.

- **DISABLE_SCHEDULER**: set `DISABLE_SCHEDULER=1` when running the app in test mode to prevent the background scheduler from interfering with API tests.

- **Password change flow**: the first login always triggers a `must_change_password` redirect, handled by the E2E `login()` helper. A password change revokes every earlier token (see Architecture Decisions), so any client must switch to the `access_token` that `change-password` returns.

- **E2E vs login rate limit**: `/api/auth/login` allows 5 requests/minute per IP, and E2E requests all come from one IP. The suite logs in once in `e2e/global-setup.js` and every test reuses the saved session (`storageState`); only `auth.spec.js` logs in for real. New tests must use `openDashboard(page)`, never `login(page)`. Back-to-back full runs need ~1 minute between them (3 logins each).

- **Restarting the dev app**: never `sh -c 'pkill -f "python main.py"; ...'` — the pattern matches the `sh -c` itself and kills it. Kill the process, then start it with `docker compose -f dev/docker-compose.yaml exec -d -w /app ovh-dyndns-dev python main.py`.

- **Site build on old CPUs**: Astro 7 compiles `.astro` files with a native Rust binary (`@astrojs/compiler-binding-linux-x64-gnu`) that dies with `Illegal instruction` on pre-AVX2 CPUs (e.g. Ivy Bridge). CI runners are fine. Locally, build in a throwaway copy with the WASM binding instead: remove that package, unpack `@astrojs/compiler-binding-wasm32-wasi` (same version) into `node_modules`, and set `NAPI_RS_FORCE_WASI=1`. Never commit the WASM binding to the lockfile.

- **Site whitespace**: `site/astro.config.mjs` sets `compressHTML: true`. Astro 7's default (`'jsx'`) drops the space between inline elements written on separate lines (e.g. `reference: <a>` renders as `reference:<a>`).

- **E2E image bakes in the tests**: `e2e/Dockerfile` copies `e2e/` at build time, so rebuild `ovh-dyndns-e2e` after changing any spec, or the run uses stale tests.

- **E2E hosts accumulate**: specs create hosts with fake credentials and do not delete them, and every pending host is sent to the real OVH on each update. Never let an E2E test trigger a real update (mock `/api/status/trigger` with `page.route`); a real one takes from seconds to minutes.

## Environment

- **Dev credentials**: `admin` / `admin123` (set in `dev/docker-compose.yaml` env block).
- **Dev port**: the app runs on `8000` in both dev and prod containers. No port prefix convention needed (single service).
- **Coverage threshold**: minimum 90% enforced in CI (`--cov-fail-under=90`).

## Recurring Patterns

- **Date.now() in E2E hostnames**: always use `Date.now()` as a suffix when creating hosts in E2E tests to avoid duplicate-key failures across test runs.
- **networkidle before row counts**: always `waitForLoadState('networkidle')` before counting table rows in E2E; the table is loaded asynchronously.
- **Evidence via tee**: all QA command output is saved with `2>&1 | tee docs/tasks/evidence/$TASK_ID/<file>.txt` so it exists both in the terminal and on disk.

## Current Context

<!-- Current project phase, priorities, or constraints affecting ongoing work. -->
