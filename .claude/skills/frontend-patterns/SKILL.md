---
name: frontend-patterns
description: Frontend conventions of the ovh-dyndns-client dashboard — plain HTML, CSS and JS in src/static (no framework, no build step), the API client, rendering and escaping, CSP-safe events, modals, design tokens, icons, accessibility and E2E tests. Use when writing or reviewing dashboard code.
---

# Frontend Patterns

## Stack

Plain HTML, CSS and JavaScript served by FastAPI from `src/static/` (`/static/...`). No framework, no
bundler, no npm dependencies, no build step: what is in the repository is what the browser loads.

| File | Role |
|------|------|
| `index.html` | Every page and section, plus the modals, in one document |
| `js/app.js` | All behaviour: API client, navigation, rendering, forms, modals |
| `css/style.css` | All styles; design tokens in `:root` |
| `icons.svg` | Icon sprite (Lucide, ISC), one `<symbol id="i-…">` per icon |
| `icons/` | Favicon, PWA icons, `manifest.json` |

Before writing HTML, CSS or client-side JS, search the `modern-web-guidance` skill for the pattern (dialog,
table, form…). For new screens or visual changes, follow the `frontend-design` process within the visual
system below.

## Content-Security-Policy (hard rule)

Every page except the API docs carries a strict CSP (`'self'` only, see `src/api/main.py`):

- No inline `<script>`, no inline `<style>`, no `style="…"`, no `onclick=` or other inline handlers.
- No third-party scripts, styles, fonts or images (no CDN).
- Buttons in rendered rows carry `data-action="…"`; one delegated listener per table maps the action to a
  handler (`rowActions` in `app.js`). Add new row actions there.
- `e2e/tests/csp.spec.js` fails on any violation.

## Navigation

- Pages (`.page`: login, change password, dashboard) switch with `showPage(id)`.
- Dashboard sections (`.section`: status, hosts, history, settings) switch with `showSection(name)`, from
  nav links with `data-section`; each section loads its data when shown (`load<Section>()`).
- Hiding uses the `.hidden` class, never inline styles.

## API

- Always through `API.get/post/put/delete(url, data)` (`API.request`): JSON body, `Authorization: Bearer`
  from the token, and on 401 it clears the session and returns to the login page. Never call `fetch`
  directly, except for the endpoints that need no token (`/api/auth/login`, `/api/version`).
- The token lives in `localStorage` (`token`, plus `mustChangePassword`). That is why the CSP matters:
  any XSS could read it.
- Errors: show the API's `detail` when present, otherwise a fixed message ("Connection error" for network
  failures), in the form's error element via `textContent`.

## Rendering and escaping

- Tables render with template strings into `tbody.innerHTML`. **Every API value goes through
  `escapeHtml()`**, including values inside attributes (it escapes quotes too). `e2e/tests/xss.spec.js`
  checks this.
- Single values go in with `textContent`, never `innerHTML`.
- Each renderer keeps its rows in a cache (`statusRows`, `hostsRows`, `historyRows`) and tags each `<tr>`
  with `data-idx`; the row-click handler reads the row from the cache, not from the DOM.
- Clicking a row opens the shared details modal (`rowDetailHandlers`: title and `{ label, value }` items;
  `html: true` only for markup built by the app itself, never for API values).
- Dates: `<time datetime="…">` with the relative time as text (`formatRelativeTime`) and the full local
  time in `title` (`formatFullTime`).

## Modals

- Current pattern: `div.modal.hidden` > `.modal-content`, a `.close-modal` element, actions in
  `.modal-actions` (primary first, then Cancel). Opening removes `.hidden`.
- Known gaps of that pattern: it is not a native `<dialog>`, so there is no focus trap, no Escape to close
  and no focus return; the close control is a `<span>`, not a button. New dialogs, or reworks of these,
  use `<dialog>` with `showModal()` and a real `<button>` to close (check `modern-web-guidance` first).

## Visual system

All values are CSS custom properties in `:root` of `style.css` (light scheme only; there is no dark mode).
Use the tokens, never raw colours.

| Token | Value | Use |
|-------|-------|-----|
| `--c-primary` / `--c-primary-hover` | `#454961` / `#5a5f7d` | Actions, active nav, focus ring (`--c-ring`) |
| `--c-bg` / `--c-surface` | `#fafafa` / `#ffffff` | Page / cards, modals, inputs |
| `--c-ink`, `--c-text`, `--c-text-2`, `--c-text-3` | `#0a0a0a`, `#454961`, `#6c7188`, `#a1a1aa` | Headings, body, secondary, placeholder |
| `--c-border`, `--c-border-inner` | `#e4e4e7`, `#f4f4f5` | Card borders, table rows |
| `--c-success`, `--c-warning`, `--c-danger` | `#22c55e`, `#ca8a04`, `#ef4444` | Status |
| `--c-brand` / `--c-brand-text` | `#fcd34d` / `#78350f` | The brand mark only |
| `--c-shared` | `#4a56a1` | Only for external links to OVH (`.link-external`) |

- **Shape**: `--radius-sm` to `--radius-xxl` (4–12 px); shadows `--shadow-xs` to `--shadow-lg`, the large
  ones only on floating layers (modals).
- **Type**: the system font stack; sentence case for buttons and labels.
- **Responsive**: breakpoints at 768 px and 640 px; secondary table columns use `.col-secondary` and
  hide on small screens.
- **Icons**: `<svg class="icon"><use href="/static/icons.svg#i-name"/></svg>`; stroke and size come from
  `.icon` (`.icon-sm`, `.icon-lg`). A new icon is a new `<symbol>` from Lucide, with no inline stroke or
  fill. Decorative icons get `aria-hidden="true"`.
- Check text contrast (4.5:1) and control contrast (3:1) when you add a colour pair:
  `--c-text-3` and the status colours are below 4.5:1 on white, so they are not for body text.

## Accessibility

- Every control has an accessible name: a `<label>` for inputs, `aria-label` for icon-only buttons and nav
  links. New icon buttons name their target ("Edit home.example.com"), not just the verb.
- Form errors say what to do. Known gap: no error element is announced today (no `role="alert"` or
  `aria-live`); new or reworked forms add `role="alert"` to their error element.
- Keyboard: everything reachable and visible on focus. Inputs and selects replace the outline with the
  `--shadow-focus` ring; buttons and links keep the browser's outline. Never remove an outline without a
  replacement.
- Respect `prefers-reduced-motion` for any new animation.

## Tests

- There are no unit tests for the JS. Behaviour is covered by Playwright in `e2e/` (Docker, against the dev
  app; see `dev-workflow`). Add or update a spec in `e2e/tests/` for every UI change.
- Specs share `helpers.js` (`openDashboard`, `goToSection`); the session comes from `global-setup.js`.
- Prefer role and name locators (`getByRole('button', { name: … })`) in new specs; the existing ones use
  ids, which is fine to keep.
- Never let a spec trigger a real OVH update: mock `/api/status/trigger` with `page.route` (see
  `MEMORY.md`).
- Screenshots for the README come from `e2e/screenshots.mjs`.
