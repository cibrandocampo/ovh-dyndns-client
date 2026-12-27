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
| `index.html` | Every page and section, the dialogs and the row `<template>`s, in one document |
| `js/app.js` | All behaviour: API client, navigation, rendering, forms, dialogs |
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
- No `innerHTML`, `outerHTML`, `insertAdjacentHTML` or similar: Trusted Types are required and no policy is
  allowed, so they throw.
- Buttons in rendered rows carry `data-action="…"`; one delegated listener per table maps the action to a
  handler (`rowActions` in `app.js`). Add new row actions there.
- `e2e/tests/csp.spec.js` fails on any violation.

## Navigation

- Pages (`.page`: login, change password, dashboard) switch with `showPage(id)`.
- Dashboard sections (`.section`: status, hosts, history, settings) are the URL hash (`#hosts`), so links,
  Back and reload work. `showSection(name)` shows one, marks its nav link with `aria-current="page"`, sets
  the document title and loads its data (`sectionLoaders`).
- The sections' links are a bar fixed to the bottom at every width, shared design with nudge and
  fastapi-react-template: the current tab is a pill with icon and label, the others show only the icon (the
  label stays in the DOM as their name). `slidePill()` moves the pill in step with the labels' 200 ms
  transitions in `style.css`: change both together. Anything fixed or at the end of a page clears the bar
  with `--nav-h` plus the bottom safe area.
  The bar is sized in px so that every tab fits with large text.
- The header has Log out and the notice of failed hosts. Read the status only with `fetchStatus()`, which updates
  the notice and drops late responses; a section that does not show the status calls `loadFailingHosts()`.
- After a page change caused by the user, `focusPage(id)` moves the focus to the new page.
- Hiding uses the `.hidden` class, never inline styles.

## API

- Always through `API.get/post/put/delete(url, data)` (`API.request`): JSON body, `Authorization: Bearer`
  from the token, and on 401 it clears the session and returns to the login page. Never call `fetch`
  directly, except for the endpoints that need no token (`/api/auth/login`, `/api/version`).
- The token lives in `localStorage` (`token`, plus `mustChangePassword`). That is why the CSP matters:
  any XSS could read it.
- Reads use `API.get(url)`, which returns the parsed body and throws on any error status. Writes return the
  response: check `response.ok`.
- Errors: `errorText(response, fallback)` gives the API's `detail` (a string, or a list on 422) or the
  fallback; network failures show `CONNECTION_ERROR`. Never fail silently: load errors go to
  `showLoadError`, action results to `showMessage`, form errors to the form's own error element.
- Forms: `onSubmit(formId, messageId, action)`. Buttons that start a request use `whileBusy(btn, action)`,
  which sets `aria-disabled` (not `disabled`, which would drop the keyboard focus).

## Rendering

- `renderTable(tableId, templateId, rows, fields, name)` clones the row `<template>` once per row and fills
  each `[data-field]` with `textContent`. API values are never parsed as HTML; `e2e/tests/xss.spec.js`
  checks this.
- It keeps the rows in `tableRows` and tags each `<tr>` with `data-idx`; the click handler reads the row from
  there, not from the DOM. It also restores the keyboard focus after replacing the rows, and swaps an empty
  table for the `.empty-text` paragraph that must follow it.
- Clicking a row, or its first cell's `.btn-row` button from the keyboard, opens the shared details dialog
  (`rowDetails`: title and label/value pairs).
- Dates: `<time datetime="…">` with the relative time as text (`formatRelativeTime`) and the full local
  time in `title` (`formatFullTime`).

## Dialogs

- `<dialog class="modal" aria-labelledby="…">` opened with `showModal()`. The browser handles the focus,
  Escape and the inert page: add no `role`, `aria-modal`, focus trap or key handler.
- Close with a real `<button>` in a `<form method="dialog">`. Actions go in `.modal-actions`, primary first,
  then Cancel. `autofocus` on the first field; on Cancel when the action is destructive.
- `closedby="any"` (close on a click outside) only where nothing can be lost, such as the row details.
- Never set `display` on `.modal`: it would show the closed dialog.

## Visual system

All values are CSS custom properties in `:root` of `style.css`. Colours are `light-dark(light, dark)` pairs that
follow the system theme: a new colour needs both values. Use the tokens, never raw colours.

| Token | Light / dark | Use |
|-------|--------------|-----|
| `--c-primary` / `--c-primary-hover` | `#454961` / `#b9bedb` | Actions, active nav, focus outline |
| `--c-on-primary` | `#ffffff` / `#16171f` | Text on `--c-primary` and `--c-danger` |
| `--c-bg`, `--c-surface` | `#fafafa` / `#14151c`, `#ffffff` / `#1e2029` | Page; cards, dialogs, inputs |
| `--c-ink`, `--c-text`, `--c-text-2` | `#0a0a0a`, `#454961`, `#5f647a` (light) | Headings, body, secondary |
| `--c-border`, `--c-border-inner` | `#e4e4e7`, `#f4f4f5` (light) | Card and row borders; hover and icon button fill |
| `--c-border-control` | `#85899c` / `#7b8096` | Borders of inputs and buttons (3:1) |
| `--c-success`, `--c-warning`, `--c-danger` | `#15803d`, `#925a05`, `#b91c1c` (light) | Status, errors, destructive actions |
| `--c-brand` / `--c-brand-text` | `#fcd34d` / `#78350f` | The brand mark only |
| `--c-shared` | `#4a56a1` / `#b3bcf5` | Only for external links to OVH (`.link-external`) |

- **Shape**: `--radius`, `--radius-lg`, `--radius-xxl` (6–12 px); `--shadow-lg` only on floating layers
  (dialogs, login card). Cards and tables use a border, not a shadow.
- **Type**: the system font stack; sentence case everywhere, no all-caps labels. Fields use at least 1rem (iOS zooms otherwise).
- **Responsive**: breakpoints at 48rem and 40rem, plus 24rem for table padding and a 30rem height for the header; secondary table columns use `.col-secondary` and
  hide on small screens. `@media (pointer: coarse)` enlarges the targets to 44 px.
- **Icons**: `<svg class="icon"><use href="/static/icons.svg#i-name"/></svg>`; stroke and size come from
  `.icon` (`.icon-sm`, `.icon-lg`). A new icon is a new `<symbol>` from Lucide, with no inline stroke or
  fill. Decorative icons get `aria-hidden="true"`.
- Check text contrast (4.5:1) and control contrast (3:1) in both themes when you add a colour pair. Every
  current pair passes.

## Accessibility

- Every control has an accessible name: a `<label>` for inputs, `aria-label` for icon-only buttons and nav
  links. New icon buttons name their target ("Edit home.example.com"), not just the verb.
- Form errors say what to do, in an element with `role="alert"`; results use `role="status"`. These elements
  stay in the page while empty (never `.hidden`), or they are not announced.
- Inputs carry `autocomplete`, and hints are linked with `aria-describedby`.
- Status is never colour alone: icon plus text.
- Keyboard: everything reachable, with the global `:focus-visible` outline. Never remove it.
- Transitions use `--transition`, which `prefers-reduced-motion` sets to 0. Do the same in new animations.

## Tests

- There are no unit tests for the JS. Behaviour is covered by Playwright in `e2e/` (Docker, against the dev
  app; see `dev-workflow`). Add or update a spec in `e2e/tests/` for every UI change.
- Specs share `helpers.js` (`openDashboard`, `goToSection`); the session comes from `global-setup.js`.
- Prefer role and name locators (`getByRole('button', { name: … })`) in new specs; the existing ones use
  ids, which is fine to keep. `accessibility.spec.js` covers dialogs, focus, navigation and error states.
- Never let a spec trigger a real OVH update: mock `/api/status/trigger` with `page.route` (see
  `MEMORY.md`).
- Screenshots for the README come from `e2e/screenshots.mjs`.
