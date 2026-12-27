const byId = (id) => document.getElementById(id);

// API Client
const API = {
    token: localStorage.getItem('token'),

    setToken(token) {
        this.token = token;
        localStorage.setItem('token', token);
    },

    clearToken() {
        this.token = null;
        localStorage.removeItem('token');
        localStorage.removeItem('mustChangePassword');
    },

    async request(url, options = {}) {
        const headers = {
            'Content-Type': 'application/json',
            ...options.headers
        };

        if (this.token) {
            headers['Authorization'] = `Bearer ${this.token}`;
        }

        const response = await fetch(url, { ...options, headers });

        if (response.status === 401) {
            this.clearToken();
            showPage('login-page');
            throw new Error('Session expired');
        }

        return response;
    },

    // Read and parse a resource; any error status throws.
    async get(url) {
        const response = await this.request(url);
        if (!response.ok) throw new Error(await errorText(response, `HTTP ${response.status}`));
        return response.json();
    },

    async post(url, data) {
        return this.request(url, {
            method: 'POST',
            body: JSON.stringify(data)
        });
    },

    async put(url, data) {
        return this.request(url, {
            method: 'PUT',
            body: JSON.stringify(data)
        });
    },

    async delete(url) {
        return this.request(url, { method: 'DELETE' });
    }
};

const CONNECTION_ERROR = 'Could not reach the server. Check the connection and try again.';

// Message for a failed response. FastAPI sends `detail` as a string, or as a
// list of validation errors on 422; the rate limiter (429) sends no `detail`.
async function errorText(response, fallback) {
    if (response.status === 429) return 'Too many attempts. Wait a minute and try again.';
    const body = await response.json().catch(() => ({}));
    if (Array.isArray(body.detail)) {
        return body.detail.map(e => e.msg.replace(/^Value error, /, '')).join('. ');
    }
    return body.detail || fallback;
}

// Mark a control as disabled but keep it focusable, so keyboard focus is not lost.
function setDisabled(btn, disabled) {
    if (disabled) btn.setAttribute('aria-disabled', 'true');
    else btn.removeAttribute('aria-disabled');
}

const isDisabled = (btn) => btn.getAttribute('aria-disabled') === 'true';

// Run an action with its button disabled, ignoring clicks while it runs.
async function whileBusy(btn, action) {
    if (isDisabled(btn)) return;
    setDisabled(btn, true);
    try {
        await action();
    } finally {
        setDisabled(btn, false);
    }
}

// Submit handler for the API forms: `action` returns an error message, if any.
function onSubmit(formId, messageId, action) {
    const messageEl = byId(messageId);
    byId(formId).addEventListener('submit', (e) => {
        e.preventDefault();
        whileBusy(e.target.querySelector('button[type="submit"]'), async () => {
            messageEl.textContent = '';
            try {
                await action(messageEl);
            } catch (error) {
                messageEl.classList.replace('success-message', 'error-message');
                messageEl.textContent = CONNECTION_ERROR;
            }
        });
    });
}

// Pages
function showPage(pageId) {
    // An open modal dialog would keep the new page inert.
    document.querySelectorAll('dialog[open]').forEach(d => d.close());
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('hidden', p.id !== pageId));

    if (pageId === 'dashboard') {
        showSection(sectionFromHash() ?? 'status');
    } else {
        document.title = 'OVH DynDNS Client';
    }
}

// Focus the start of a page shown in response to a user action.
function focusPage(pageId) {
    byId(pageId).querySelector(pageId === 'login-page' ? 'input' : '.section:not(.hidden) h1, .login-container h1').focus();
}

// Sections. The URL hash holds the current one, so Back, reload and links work.
const sectionLoaders = {
    status: loadStatus,
    hosts: loadHosts,
    history: () => {
        loadFailingHosts();
        loadHistoryHostnames();
        loadHistory();
    },
    settings: loadSettings,
};

function sectionFromHash() {
    const name = location.hash.slice(1);
    return Object.hasOwn(sectionLoaders, name) ? name : null;
}

// Slides the pill of the bottom bar from one tab to another. The tabs move while their
// labels fold and unfold, so the end is measured with those transitions jumped to their
// end and then restarted: both run the same 200 ms ease (style.css) and stay together.
function slidePill(from, to) {
    if (!from || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const list = to.closest('ul');
    const boxOf = (link) => {
        const { left, width } = link.getBoundingClientRect();
        return { left: `${left - list.getBoundingClientRect().left}px`, width: `${width}px`, right: 'auto' };
    };
    const start = boxOf(from);
    const transitions = list.getAnimations({ subtree: true });
    transitions.forEach(t => { t.currentTime = t.effect.getComputedTiming().endTime; });
    const end = boxOf(to);
    transitions.forEach(t => {
        t.currentTime = 0;
        t.play(); // WebKit leaves it paused otherwise
    });
    list.animate([start, end], { duration: 200, easing: 'ease', pseudoElement: '::before' });
}

function showSection(name) {
    const previousLink = document.querySelector('.nav-link[aria-current]');
    document.querySelectorAll('.section').forEach(s => s.classList.toggle('hidden', s.id !== `${name}-section`));
    document.querySelectorAll('.nav-link[data-section]').forEach(link => {
        if (link.dataset.section === name) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });
    slidePill(previousLink, document.querySelector('.nav-link[aria-current]'));
    window.scrollTo(0, 0); // the bar is reachable from anywhere in a long section
    document.title = `${byId(`${name}-section`).querySelector('h1').textContent} | OVH DynDNS Client`;
    showMessage('');
    sectionLoaders[name]();
}

window.addEventListener('hashchange', () => {
    if (byId('dashboard').classList.contains('hidden')) return;
    showSection(sectionFromHash() ?? 'status');
});

// Clicking the current section reloads its data (the hash does not change).
document.querySelectorAll('a[data-section]').forEach(link => {
    link.addEventListener('click', () => {
        if (link.hash === location.hash) showSection(link.dataset.section);
    });
});

// The hash is taken by the sections, so move the focus without following the link.
byId('skip-link').addEventListener('click', (e) => {
    e.preventDefault();
    focusPage('dashboard');
});

// Login
onSubmit('login-form', 'login-error', async (errorEl) => {
    const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: byId('username').value, password: byId('password').value })
    });

    if (!response.ok) {
        errorEl.textContent = await errorText(response, 'Could not log in. Try again.');
        return;
    }

    const data = await response.json();
    API.setToken(data.access_token);
    resetForm('login-form');

    if (data.must_change_password) {
        localStorage.setItem('mustChangePassword', 'true');
        showPage('change-password-page');
        focusPage('change-password-page');
    } else {
        localStorage.removeItem('mustChangePassword');
        showPage('dashboard');
        focusPage('dashboard');
    }
});

// Change Password
function checkPasswordsMatch() {
    const matches = byId('new-password').value === byId('confirm-password').value;
    byId('confirm-password').setCustomValidity(matches ? '' : 'The passwords do not match. Type the new password again.');
}
byId('new-password').addEventListener('input', checkPasswordsMatch);
byId('confirm-password').addEventListener('input', checkPasswordsMatch);

onSubmit('change-password-form', 'change-password-error', async (errorEl) => {
    const response = await API.post('/api/auth/change-password', {
        current_password: byId('current-password').value,
        new_password: byId('new-password').value
    });

    if (!response.ok) {
        errorEl.textContent = await errorText(response, 'Could not change the password. Try again.');
        return;
    }

    // The password change revokes the old token; keep the one it returned.
    API.setToken((await response.json()).access_token);
    localStorage.removeItem('mustChangePassword');
    resetForm('change-password-form');
    showPage('dashboard');
    focusPage('dashboard');
});

// Logout
byId('logout-link').addEventListener('click', () => {
    API.clearToken();
    history.replaceState(null, '', location.pathname);
    showPage('login-page');
    focusPage('login-page');
});

// Show/hide the passwords of a form
function setPasswordsVisible(form, visible) {
    form.querySelectorAll('[autocomplete$="-password"]').forEach(input => {
        input.type = visible ? 'text' : 'password';
    });
    form.querySelector('[data-toggle-passwords]').setAttribute('aria-pressed', String(visible));
}

document.querySelectorAll('[data-toggle-passwords]').forEach(btn => {
    btn.addEventListener('click', () => {
        setPasswordsVisible(btn.form, btn.getAttribute('aria-pressed') !== 'true');
    });
});

function resetForm(formId) {
    const form = byId(formId);
    form.reset();
    setPasswordsVisible(form, false);
}

// Expose the native validation state (:user-invalid) to assistive technology.
for (const type of ['blur', 'change', 'input', 'invalid', 'reset']) {
    document.addEventListener(type, (e) => {
        const fields = type === 'reset' ? [...e.target.elements] : [e.target];
        // The browser updates :user-invalid after dispatching the event.
        setTimeout(() => fields.forEach(el => {
            if (el.matches?.('input, select')) el.setAttribute('aria-invalid', String(el.matches(':user-invalid')));
        }));
    }, true);
}

// Page message: result of an action or a load error. Successes go away on
// their own; errors stay until the next message or section change.
let messageTimer;
function showMessage(message, type = 'info') {
    const messageEl = byId('status-message');
    clearTimeout(messageTimer);
    messageEl.textContent = message;
    messageEl.className = `message ${type}`;
    if (type === 'success') messageTimer = setTimeout(() => showMessage(''), 5000);
}

function showLoadError(what, error) {
    console.error(`Failed to load ${what}:`, error);
    if (API.token) showMessage(`Could not load ${what}. Reload the page to try again.`, 'error');
}

// Tables. Rows are cloned from the <template>s in index.html and filled with
// textContent, so API values are never parsed as HTML.
const tableRows = {};

function renderTable(tableId, templateId, rows, fields, name) {
    const table = byId(tableId);
    const tbody = table.tBodies[0];

    // The rows are replaced, so remember which control had the focus.
    const focused = tbody.contains(document.activeElement) ? document.activeElement : null;
    const focusedIdx = Number(focused?.closest('tr').dataset.idx);

    tableRows[tableId] = rows;
    tbody.replaceChildren(...rows.map((row, i) => {
        const tr = byId(templateId).content.firstElementChild.cloneNode(true);
        tr.dataset.idx = i;
        tr.querySelectorAll('[data-field]').forEach(el => fields[el.dataset.field](el, row));
        tr.querySelectorAll('[data-label]').forEach(btn => {
            btn.setAttribute('aria-label', `${btn.dataset.label} ${row[name]}`);
        });
        return tr;
    }));
    table.classList.toggle('hidden', rows.length === 0);
    table.nextElementSibling.classList.toggle('hidden', rows.length > 0);

    if (focused) {
        const tr = tbody.rows[Math.min(focusedIdx, rows.length - 1)];
        const target = tr?.querySelector(`[data-action="${focused.dataset.action}"]`);
        (target ?? table.closest('.section').querySelector('h1')).focus();
    }
}

// Field that shows a plain value
const text = (key) => (el, row) => {
    el.textContent = row[key] || '-';
};

// <time> field; `format` gives the visible text
const time = (key, format) => (el, row) => {
    if (row[key]) el.dateTime = row[key];
    el.title = formatFullTime(row[key]);
    el.textContent = format(row[key]);
};

function statusBadge(status) {
    const [klass, icon, label] = status === true ? ['status-success', 'i-check-circle', 'Success']
        : status === false ? ['status-error', 'i-x-circle', 'Failed']
        : ['status-pending', 'i-clock', 'Pending'];
    const badge = byId('status-badge').content.firstElementChild.cloneNode(true);
    badge.classList.add(klass);
    badge.querySelector('use').setAttribute('href', `/static/icons.svg#${icon}`);
    badge.querySelector('.status-label').textContent = label;
    return badge;
}

// Header notice with the number of hosts whose last update failed
function showFailingHosts(hosts) {
    const notice = byId('failing-hosts');
    const count = hosts.filter(h => h.last_status === false).length;
    byId('failing-count').textContent = count;
    notice.setAttribute('aria-label', `${count} failing ${count === 1 ? 'host' : 'hosts'}`);
    // Hiding the focused link would drop the keyboard focus.
    if (count === 0 && document.activeElement === notice) focusPage('dashboard');
    notice.classList.toggle('hidden', count === 0);
}

let lastStatusRequest = 0;

// Read the status and update the header notice. Several sections ask for it, so a response
// that arrives after a newer request is dropped (null).
async function fetchStatus() {
    const request = ++lastStatusRequest;
    try {
        const data = await API.get('/api/status/');
        if (request !== lastStatusRequest) return null;
        showFailingHosts(data.hosts);
        return data;
    } catch (error) {
        if (request !== lastStatusRequest) return null;
        showFailingHosts([]);
        throw error;
    }
}

// For the sections that do not show the status themselves
async function loadFailingHosts() {
    try {
        await fetchStatus();
    } catch (error) {
        showLoadError('the status', error);
    }
}

// Status
async function loadStatus() {
    try {
        const data = await fetchStatus();
        if (!data) return;

        byId('current-ip').textContent = data.current_ip || 'Unknown';
        byId('last-check').textContent = formatFullTime(data.last_check);
        byId('next-check').textContent = data.next_check ? formatFullTime(data.next_check) : '-';

        renderTable('host-status-table', 'status-row', data.hosts, {
            hostname: text('hostname'),
            updated: time('last_update', formatRelativeTime),
            status: (el, host) => el.replaceChildren(statusBadge(host.last_status)),
            error: text('last_error'),
        }, 'hostname');
    } catch (error) {
        showLoadError('the status', error);
    }
}

function triggerUpdate(btn, url) {
    return whileBusy(btn, async () => {
        showMessage('Updating DNS records…');
        try {
            const response = await API.post(url, {});
            if (!response.ok) {
                showMessage(await errorText(response, 'Could not update the DNS records. Try again.'), 'error');
                return;
            }
            const data = await response.json();
            await loadStatus();
            showMessage(data.message, data.success ? 'success' : 'error');
        } catch (error) {
            showMessage(CONNECTION_ERROR, 'error');
        }
    });
}

byId('trigger-update').addEventListener('click', (e) => {
    triggerUpdate(e.currentTarget, '/api/status/trigger');
});

// Hosts
async function loadHosts() {
    loadFailingHosts();
    try {
        renderTable('hosts-table', 'host-row', await API.get('/api/hosts/'), {
            hostname: text('hostname'),
            username: text('username'),
            created: time('created_at', formatFullTime),
        }, 'hostname');
    } catch (error) {
        showLoadError('the hosts', error);
    }
}

function openHostDialog(host = null) {
    resetForm('host-form');
    byId('modal-title').textContent = host ? 'Edit host' : 'Add host';
    byId('host-id').value = host?.id ?? '';
    byId('host-hostname').value = host?.hostname ?? '';
    byId('host-username').value = host?.username ?? '';
    byId('host-password').required = !host;
    byId('password-hint').textContent = host ? 'Leave empty to keep the current password' : '';
    byId('host-error').textContent = '';
    byId('host-modal').showModal();
}

byId('add-host-btn').addEventListener('click', () => openHostDialog());

async function editHost(id) {
    try {
        openHostDialog(await API.get(`/api/hosts/${id}`));
    } catch (error) {
        showLoadError('the host', error);
    }
}

onSubmit('host-form', 'host-error', async (errorEl) => {
    const id = byId('host-id').value;
    const data = {
        hostname: byId('host-hostname').value,
        username: byId('host-username').value
    };
    // Empty only when editing: the API keeps the current password.
    if (byId('host-password').value) data.password = byId('host-password').value;

    const response = id ? await API.put(`/api/hosts/${id}`, data) : await API.post('/api/hosts/', data);
    if (!response.ok) {
        errorEl.textContent = await errorText(response, 'Could not save the host. Try again.');
        return;
    }

    byId('host-modal').close();
    loadHosts();
});

let deleteHostId = null;

function confirmDeleteHost(id, hostname) {
    deleteHostId = id;
    byId('delete-hostname').textContent = hostname;
    byId('delete-error').textContent = '';
    byId('delete-modal').showModal();
}

byId('confirm-delete').addEventListener('click', (e) => whileBusy(e.currentTarget, async () => {
    try {
        const response = await API.delete(`/api/hosts/${deleteHostId}`);
        if (!response.ok) {
            byId('delete-error').textContent = await errorText(response, 'Could not delete the host. Try again.');
            return;
        }
        byId('delete-modal').close();
        loadHosts();
    } catch (error) {
        byId('delete-error').textContent = CONNECTION_ERROR;
    }
}));

// Row clicks. A row opens the shared details dialog, unless the click was on
// a button with another `data-action`.
const rowDetails = {
    'host-status-table': (h) => ['Host status', {
        'Hostname': h.hostname,
        'Last update': formatFullTime(h.last_update),
        'Status': statusBadge(h.last_status),
        'Error': h.last_error,
    }],
    'hosts-table': (h) => ['Host', {
        'Hostname': h.hostname,
        'Username': h.username,
        'Created at': formatFullTime(h.created_at),
    }],
    'history-table': (e) => ['History entry', {
        'Timestamp': formatFullTime(e.timestamp),
        'Action': e.action,
        'Hostname': e.hostname,
        'IP': e.ip,
        'Details': e.details,
    }],
};

const rowActions = {
    'force-update': (row, btn) => triggerUpdate(btn, `/api/status/trigger/${encodeURIComponent(row.hostname)}`),
    'edit': (row) => editHost(row.id),
    'delete': (row) => confirmDeleteHost(row.id, row.hostname),
};

Object.entries(rowDetails).forEach(([tableId, details]) => {
    byId(tableId).tBodies[0].addEventListener('click', (e) => {
        const row = tableRows[tableId][e.target.closest('tr').dataset.idx];
        const btn = e.target.closest('button');
        const action = rowActions[btn?.dataset.action];
        if (action) action(row, btn);
        else openDetailsDialog(...details(row));
    });
});

// closedby="any" (close on a click outside) for the browsers without it
if (!('closedBy' in HTMLDialogElement.prototype)) {
    byId('details-modal').addEventListener('click', (e) => {
        const box = e.currentTarget.getBoundingClientRect();
        const inside = e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom;
        if (e.target === e.currentTarget && !inside) e.currentTarget.close();
    });
}

// `items` maps each label to a text or an element
function openDetailsDialog(title, items) {
    byId('details-modal-title').textContent = title;
    byId('details-modal-body').replaceChildren(...Object.entries(items).flatMap(([label, value]) => {
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        dt.textContent = label;
        dd.append(value || '-');
        return [dt, dd];
    }));
    byId('details-modal').showModal();
}

// History
let historyPage = 0;
const historyLimit = 20;

async function loadHistoryHostnames() {
    try {
        const list = await API.get('/api/history/hostnames');
        const select = byId('history-filter-hostname');
        const previous = select.value;
        // Keep "All hosts" first, then one option per hostname (alpha-sorted by backend).
        select.replaceChildren(select.options[0], ...list.map(h => new Option(h, h)));
        // Restore the user's choice if it still exists; otherwise "All hosts".
        select.value = list.includes(previous) ? previous : '';
    } catch (error) {
        showLoadError('the host filter', error);
    }
}

async function loadHistory(page = 0) {
    try {
        const params = new URLSearchParams({ limit: historyLimit, offset: page * historyLimit });
        const hostname = byId('history-filter-hostname').value;
        if (hostname) params.set('hostname', hostname);
        const data = await API.get(`/api/history/?${params}`);

        historyPage = page;
        renderTable('history-table', 'history-row', data.entries, {
            timestamp: time('timestamp', formatRelativeTime),
            action: text('action'),
            hostname: text('hostname'),
            ip: text('ip'),
            details: text('details'),
        });

        byId('page-info').textContent = `Page ${page + 1} of ${Math.ceil(data.total / historyLimit) || 1}`;
        setDisabled(byId('prev-page'), page === 0);
        setDisabled(byId('next-page'), (page + 1) * historyLimit >= data.total);
    } catch (error) {
        showLoadError('the history', error);
    }
}

byId('prev-page').addEventListener('click', (e) => {
    if (!isDisabled(e.currentTarget)) loadHistory(historyPage - 1);
});

byId('next-page').addEventListener('click', (e) => {
    if (!isDisabled(e.currentTarget)) loadHistory(historyPage + 1);
});

byId('history-filter-hostname').addEventListener('change', () => loadHistory());

// Settings
async function loadSettings() {
    loadFailingHosts();
    byId('settings-message').textContent = '';
    try {
        byId('update-interval').value = (await API.get('/api/settings/')).update_interval;
    } catch (error) {
        showLoadError('the settings', error);
    }

    // App version is public (no auth) and rendered as small muted text at
    // the bottom of the settings card. Failures are silent — the placeholder
    // 'dev' from index.html stays visible.
    try {
        const response = await fetch('/api/version');
        if (response.ok) {
            byId('app-version').textContent = (await response.json()).version;
        }
    } catch (error) {
        // ignore — keep the static placeholder
    }
}

onSubmit('settings-form', 'settings-message', async (messageEl) => {
    const response = await API.put('/api/settings/', {
        update_interval: byId('update-interval').valueAsNumber
    });
    messageEl.className = response.ok ? 'success-message' : 'error-message';
    messageEl.textContent = response.ok
        ? 'Settings saved.'
        : await errorText(response, 'Could not save the settings. Try again.');
});

// Utility
const relativeTime = new Intl.RelativeTimeFormat('en', { style: 'narrow' });

function formatRelativeTime(iso) {
    if (!iso) return 'Never';
    const seconds = (new Date(iso) - Date.now()) / 1000;
    if (Number.isNaN(seconds)) return '-';
    const abs = Math.abs(seconds);
    if (abs < 60) return 'just now';
    if (abs < 3600) return relativeTime.format(Math.round(seconds / 60), 'minute');
    if (abs < 86400) return relativeTime.format(Math.round(seconds / 3600), 'hour');
    if (abs < 86400 * 7) return relativeTime.format(Math.round(seconds / 86400), 'day');
    return new Date(iso).toLocaleDateString();
}

function formatFullTime(iso) {
    if (!iso) return 'Never';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString();
}

// Initialize
if (!API.token) {
    showPage('login-page');
} else if (localStorage.getItem('mustChangePassword') === 'true') {
    showPage('change-password-page');
} else {
    showPage('dashboard');
}
