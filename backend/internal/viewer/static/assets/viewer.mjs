// The trip viewer page (docs/architecture.md section 6, share and viewer LLD).
// Reads the view token from the address, polls GET /v1/view every 10 s and renders with
// textContent only (docs/security.md 3.2): nothing from the server is ever parsed as HTML.

import { estimatePosition, isTripView, leaveHomeAt, minutesUntil } from './estimate.mjs';
import { t } from './strings.mjs';

const POLL_MS = 10_000;
const RETRY_MS = [10_000, 20_000, 30_000];
const RATE_LIMITED_MS = 30_000;
const REQUEST_TIMEOUT_MS = 8_000;
const TICK_MS = 15_000;
const TOKEN_PATH = /^\/t\/([A-Za-z0-9_-]{43})\/?$/;
const PREF = { lang: 'agla.viewer.lang', theme: 'agla.viewer.theme', leave: 'agla.viewer.leave' };

/** @type {{ lang: 'en' | 'hi', theme: 'light' | 'dark' | 'system', leaveMins: number,
 *   pack: any, view: import('./estimate.mjs').TripView | null, etag: string | null,
 *   ended: boolean, offline: boolean, failures: number, timer: number | undefined }} */
const state = {
  lang: initialLang(),
  theme: readPref(PREF.theme, ['light', 'dark', 'system']) ?? 'light',
  leaveMins: initialLeaveMins(),
  pack: null,
  view: null,
  etag: null,
  ended: false,
  offline: false,
  failures: 0,
  timer: undefined,
};

const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

// ---------- preferences (per-viewer conveniences; the page works without them) ----------

function readPref(key, allowed) {
  try {
    const v = window.localStorage.getItem(key);
    return v !== null && allowed.includes(v) ? v : null;
  } catch {
    return null; // storage blocked (private mode): fall back to defaults
  }
}

function writePref(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // storage blocked: the choice still applies for this visit
  }
}

function initialLang() {
  const saved = readPref(PREF.lang, ['en', 'hi']);
  if (saved) return saved;
  return (navigator.language || '').toLowerCase().startsWith('hi') ? 'hi' : 'en';
}

function initialLeaveMins() {
  try {
    const n = Number.parseInt(window.localStorage.getItem(PREF.leave) ?? '', 10);
    return Number.isInteger(n) && n >= 0 && n <= 180 ? n : 15;
  } catch {
    return 15;
  }
}

// ---------- formatting ----------

function clock(ms) {
  // Western digits in Hindi too (product rule), and the rider's city time zone.
  return new Intl.DateTimeFormat(state.lang === 'hi' ? 'hi-IN-u-nu-latn' : 'en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(ms));
}

function stationName(id) {
  const s = state.pack?.stations?.[id];
  const name = s?.name?.[state.lang] ?? s?.name?.en;
  return typeof name === 'string' ? name : '';
}

/** Line of each station id, built once from the pack. */
let lineOfStation = new Map();
function indexLines(pack) {
  lineOfStation = new Map();
  for (const line of pack.lines ?? []) {
    for (const id of line.stations ?? []) {
      if (!lineOfStation.has(id)) lineOfStation.set(id, line);
    }
  }
}

function lineColor(id) {
  const c = lineOfStation.get(id)?.color;
  return typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c) ? c : '';
}

function lineName(id) {
  const line = lineOfStation.get(id);
  return line?.name?.[state.lang] ?? line?.name?.en ?? '';
}

// ---------- rendering ----------

function setText(id, text) {
  $(id).textContent = text;
}

function show(which) {
  $('state-loading').hidden = which !== 'loading';
  $('state-ended').hidden = which !== 'ended';
  $('state-trip').hidden = which !== 'trip';
}

function renderStatic() {
  document.documentElement.lang = state.lang;
  document.title = t(state.lang, 'title');
  for (const el of document.querySelectorAll('[data-t]')) {
    el.textContent = t(state.lang, /** @type {any} */ (el.getAttribute('data-t')));
  }
  const toggle = $('lang-toggle');
  toggle.textContent = t(state.lang, 'langSwitch');
  toggle.setAttribute('aria-label', t(state.lang, 'langSwitchLabel'));
  toggle.lang = state.lang === 'en' ? 'hi' : 'en';
  $('theme-group').setAttribute('aria-label', t(state.lang, 'themeLabel'));
  for (const btn of document.querySelectorAll('[data-theme-choice]')) {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-theme-choice') === state.theme));
  }
  $('leave-less').setAttribute('aria-label', t(state.lang, 'leaveLess'));
  $('leave-more').setAttribute('aria-label', t(state.lang, 'leaveMore'));
}

function render() {
  renderStatic();
  if (state.ended) {
    show('ended');
    return;
  }
  if (!state.view || !state.pack) {
    show('loading');
    return;
  }
  show('trip');
  const view = state.view;
  const now = Date.now();
  const est = estimatePosition(view, now);
  const route = view.route;
  const last = route.length - 1;
  const dest = stationName(route[last]);

  $('offline').hidden = !state.offline;
  setText('trip-to', t(state.lang, 'tripTo', { station: dest }));

  const kindKey = {
    live: 'kindLive',
    estimated: 'kindEstimated',
    waiting: 'kindWaiting',
    arrived: 'kindArrived',
  }[est.kind];
  $('kind').dataset.kind = est.kind;
  setText('kind-text', t(state.lang, /** @type {any} */ (kindKey)));
  setText('station-now', stationName(route[est.stopIndex]));

  const nextId = est.kind === 'arrived' ? null : route[est.stopIndex + 1];
  setText('next', nextId ? t(state.lang, 'next', { station: stationName(nextId) }) : '');
  $('next').hidden = !nextId;

  const ringing = view.status?.state === 'alarm' && est.kind !== 'arrived';
  $('alarm-ringing').hidden = !ringing;
  if (ringing) {
    setText('alarm-ringing', t(state.lang, 'alarmRinging', { station: dest }));
  }

  if (est.kind === 'arrived' || est.kind === 'live') {
    // Live already says where the rider is; a "last confirmed" line would repeat it.
    setText('confirmed', '');
  } else if (est.confirmedIndex !== null && est.confirmedAtMs !== null) {
    setText(
      'confirmed',
      t(state.lang, 'lastConfirmed', {
        time: clock(est.confirmedAtMs),
        station: stationName(route[est.confirmedIndex]),
      }),
    );
  } else {
    setText('confirmed', t(state.lang, 'noConfirmYet'));
  }

  renderArrival(est, now, dest, last);
  renderLeave(est, now, dest);
  renderStops(view, est);
}

function renderArrival(est, now, dest, last) {
  $('arrive').dataset.arrived = String(est.kind === 'arrived');
  if (est.kind === 'arrived' && est.arriveAtMs !== null) {
    setText('arrive-time', t(state.lang, 'arrivedAt', { station: dest, time: clock(est.arriveAtMs) }));
    setText('arrive-in', '');
    setText('stops-left', '');
    return;
  }
  if (est.arriveAtMs === null) {
    setText('arrive-time', t(state.lang, 'arrivalUnknown'));
    setText('arrive-in', '');
  } else {
    setText('arrive-time', t(state.lang, 'arrivesAt', { time: clock(est.arriveAtMs) }));
    const mins = minutesUntil(est.arriveAtMs, now);
    setText(
      'arrive-in',
      est.late || mins === 0 ? t(state.lang, 'arrivesSoon') : t(state.lang, 'arrivesIn', { mins }),
    );
  }
  const left = rideStopsBetween(est.stopIndex, last);
  setText('stops-left', left === 1 ? t(state.lang, 'oneStopLeft') : t(state.lang, 'stopsLeft', { n: left }));
}

/** Stops still to ride, not counting walking changes (two ids, same station name). */
function rideStopsBetween(from, to) {
  const route = state.view?.route ?? [];
  let n = 0;
  for (let i = from + 1; i <= to; i += 1) {
    if (!isChange(route, i)) n += 1;
  }
  return n;
}

function isChange(route, i) {
  return i > 0 && stationName(route[i]) !== '' && stationName(route[i]) === stationName(route[i - 1]);
}

function renderLeave(est, now, dest) {
  const section = $('leave');
  section.hidden = est.kind === 'arrived' || est.arriveAtMs === null;
  if (section.hidden) return;
  setText('leave-label', t(state.lang, 'leaveLabel', { station: dest }));
  const input = /** @type {HTMLInputElement} */ ($('leave-mins'));
  if (document.activeElement !== input) input.value = String(state.leaveMins);
  const leave = leaveHomeAt(est.arriveAtMs, state.leaveMins, now);
  const out = $('leave-at');
  out.dataset.now = String(Boolean(leave?.now));
  out.textContent = !leave ? '' : leave.now ? t(state.lang, 'leaveNow') : t(state.lang, 'leaveAt', { time: clock(leave.leaveAtMs) });
}

function renderStops(view, est) {
  const list = $('stops');
  const items = [];
  view.route.forEach((id, i) => {
    const li = document.createElement('li');
    li.className = 'stop';
    const color = lineColor(id);
    if (color) li.style.setProperty('--line', color);
    let position = 'ahead';
    if (i < est.stopIndex) position = 'done';
    else if (i === est.stopIndex) position = 'here';
    li.dataset.position = position;
    if (i === 0) li.dataset.end = 'first';
    if (i === view.route.length - 1) li.dataset.end = 'last';

    const rail = document.createElement('span');
    rail.className = 'rail';
    rail.setAttribute('aria-hidden', 'true');
    const dot = document.createElement('span');
    dot.className = 'dot';
    rail.append(dot);

    const label = document.createElement('span');
    label.className = 'stop-name';
    if (isChange(view.route, i)) {
      li.dataset.change = 'true';
      label.textContent = t(state.lang, 'changeTo', { line: lineName(id) });
    } else {
      label.textContent = stationName(id);
    }
    li.append(rail, label);

    if (i === view.alarmAt && est.kind !== 'arrived') {
      const tag = document.createElement('span');
      tag.className = 'alarm-tag';
      tag.append(bellIcon(), document.createTextNode(t(state.lang, 'alarmSet')));
      li.append(tag);
    }
    if (position === 'here') li.setAttribute('aria-current', 'step');
    items.push(li);
  });
  list.replaceChildren(...items);
}

function bellIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute(
    'd',
    'M12 3a6 6 0 0 0-6 6v3.5L4.5 15v1.5h15V15L18 12.5V9a6 6 0 0 0-6-6Zm-2 15.5a2 2 0 0 0 4 0',
  );
  svg.append(path);
  return svg;
}

// ---------- theme ----------

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function applyTheme() {
  const dark = state.theme === 'dark' || (state.theme === 'system' && darkQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111315' : '#FFFFFF');
}

// ---------- network ----------

async function getJSON(url, etag) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const headers = { Accept: 'application/json' };
    if (etag) headers['If-None-Match'] = etag;
    return await fetch(url, {
      headers,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function loadPack() {
  const res = await getJSON('/t/assets/pack.json', null);
  if (!res.ok) throw new Error(`pack ${res.status}`);
  const pack = await res.json();
  if (!pack || typeof pack !== 'object' || !pack.stations || !Array.isArray(pack.lines)) {
    throw new Error('pack shape');
  }
  state.pack = pack;
  indexLines(pack);
}

/** One poll. Returns the delay before the next one, or null to stop. */
async function poll(token) {
  try {
    if (!state.pack) await loadPack();
    const res = await getJSON(`/v1/view/${token}`, state.etag);
    if (res.status === 404) {
      state.ended = true;
      return null;
    }
    if (res.status === 429) {
      return RATE_LIMITED_MS;
    }
    if (res.status === 200) {
      const data = await res.json();
      if (!isTripView(data)) throw new Error('view shape');
      state.view = data;
      state.etag = res.headers.get('ETag');
    } else if (res.status !== 304) {
      throw new Error(`view ${res.status}`);
    }
    state.offline = false;
    state.failures = 0;
    return POLL_MS;
  } catch {
    // Offline, timed out, or an unexpected answer: keep the last view and try again.
    state.offline = state.view !== null;
    const delay = RETRY_MS[Math.min(state.failures, RETRY_MS.length - 1)];
    state.failures += 1;
    return delay;
  } finally {
    render();
  }
}

function schedule(token, delay) {
  clearTimeout(state.timer);
  if (delay === null || document.hidden) return;
  state.timer = window.setTimeout(async () => schedule(token, await poll(token)), delay);
}

// ---------- start ----------

/** @param {string | null} token null when the address has no valid token (ended page). */
function bindControls(token) {
  $('lang-toggle').addEventListener('click', () => {
    state.lang = state.lang === 'en' ? 'hi' : 'en';
    writePref(PREF.lang, state.lang);
    render();
  });
  for (const btn of document.querySelectorAll('[data-theme-choice]')) {
    btn.addEventListener('click', () => {
      state.theme = /** @type {any} */ (btn.getAttribute('data-theme-choice'));
      writePref(PREF.theme, state.theme);
      applyTheme();
      renderStatic();
    });
  }
  darkQuery.addEventListener('change', applyTheme);

  const setLeave = (n) => {
    if (!Number.isFinite(n)) return;
    state.leaveMins = Math.min(180, Math.max(0, Math.round(n)));
    writePref(PREF.leave, String(state.leaveMins));
    render();
  };
  const input = /** @type {HTMLInputElement} */ ($('leave-mins'));
  $('leave-less').addEventListener('click', () => {
    setLeave(state.leaveMins - 1);
    input.value = String(state.leaveMins);
  });
  $('leave-more').addEventListener('click', () => {
    setLeave(state.leaveMins + 1);
    input.value = String(state.leaveMins);
  });
  input.addEventListener('input', () => setLeave(Number.parseInt(input.value, 10)));
  input.addEventListener('blur', () => {
    input.value = String(state.leaveMins);
  });

  // Polling pauses while the tab is hidden and catches up at once when it comes back.
  document.addEventListener('visibilitychange', () => {
    if (token && !document.hidden && !state.ended) schedule(token, 0);
  });
  // Estimates move with time even when nothing new arrives.
  window.setInterval(() => {
    if (!document.hidden && state.view) render();
  }, TICK_MS);
}

function start() {
  applyTheme();
  const match = TOKEN_PATH.exec(window.location.pathname);
  const token = match ? match[1] : null;
  bindControls(token);
  if (!token) {
    state.ended = true;
    render();
    return;
  }
  render();
  schedule(token, 0);
}

start();
