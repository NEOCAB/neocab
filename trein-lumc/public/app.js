import {
  DEFAULT_SETTINGS, defaultDate, sanitizeSettings, isValidPostcode, todayInAmsterdam, zonedToEpoch,
  formatTime, formatDuration, formatCountdown, normalizeResponses, evaluate, pickMain,
  windowOptions, queryTimes,
} from './logic.js';

const REFRESH_MS = 60_000;
const SETTINGS_KEY = 'treinLumc.settings.v1';
const CACHE_PREFIX = 'treinLumc.cache.v1:';

const $ = (id) => document.getElementById(id);
const els = {
  route: $('route'), date: $('date'), today: $('today'), target: $('target'), banners: $('banners'),
  main: $('main'), windowTitle: $('windowTitle'), options: $('options'), updated: $('updated'),
  refresh: $('refresh'), dialog: $('settings'), form: $('settingsForm'), openSettings: $('openSettings'),
  cancelSettings: $('cancelSettings'), resetSettings: $('resetSettings'), settingsError: $('settingsError'),
  stationList: $('stationList'), keyHint: $('keyHint'),
};

const urlDemo = new URLSearchParams(location.search).get('demo') === '1';

const initialSettings = loadSettings();
const state = {
  settings: initialSettings,
  date: defaultDate(initialSettings),
  dateTouched: false,
  trips: null,        // genormaliseerde reisadviezen
  fetchedAt: null,    // ms van laatste geslaagde ophaalactie
  fromCache: false,
  error: null,        // { code, message }
  loading: false,
  serverConfig: { serverKey: false, demo: false },
  main: null,
};

// ---------- Opslag (alles in try/catch: privévensters kunnen opslag blokkeren) ----------

function loadSettings() {
  try { return sanitizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null')); }
  catch { return sanitizeSettings(null); }
}
function saveSettings(s) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); return true; } catch { return false; }
}
const cacheKey = () => `${CACHE_PREFIX}${state.settings.fromStation}>${state.settings.toStation}@${state.date}`;
function writeCache(trips, at) {
  try { localStorage.setItem(cacheKey(), JSON.stringify({ trips, at })); } catch { /* vol of geblokkeerd */ }
}
function readCache() {
  try {
    const c = JSON.parse(localStorage.getItem(cacheKey()) || 'null');
    return c && Array.isArray(c.trips) ? c : null;
  } catch { return null; }
}

const isDemo = () => urlDemo || state.serverConfig.demo || !!state.settings.demo;

// ---------- Ophalen ----------

let inflight = null;

async function fetchTrips() {
  if (inflight) inflight.abort();
  const ctrl = new AbortController();
  inflight = ctrl;
  const s = state.settings;
  state.loading = true;
  renderStatus();

  if (!navigator.onLine) {
    useCacheAfterFailure({ code: 'offline', message: 'Geen internetverbinding.' });
    state.loading = false;
    return render();
  }

  try {
    const headers = {};
    if (s.apiKey && !state.serverConfig.serverKey) headers['X-NS-Key'] = s.apiKey;
    const responses = await Promise.all(queryTimes(s, state.date).map(async (dt) => {
      const p = new URLSearchParams({
        from: s.fromStation, to: s.toStation, dateTime: dt, arrival: 'true',
        fromName: s.fromName || s.fromStation, toName: s.toName || s.toStation,
      });
      if (isDemo()) p.set('demo', '1');
      const r = await fetch(`api/trips?${p}`, { headers, signal: ctrl.signal });
      let body = null;
      try { body = await r.json(); } catch { /* geen JSON */ }
      if (!r.ok) {
        const err = new Error(body?.error?.message || `Status ${r.status}`);
        err.code = body?.error?.code || 'http';
        throw err;
      }
      return body;
    }));
    if (ctrl.signal.aborted) return;
    state.trips = normalizeResponses(responses);
    state.fetchedAt = Date.now();
    state.fromCache = false;
    state.error = null;
    writeCache(state.trips, state.fetchedAt);
  } catch (e) {
    if (e.name === 'AbortError') return;
    const code = e.code || (e instanceof TypeError ? (navigator.onLine ? 'server_unreachable' : 'offline') : 'unknown');
    useCacheAfterFailure({ code, message: e.message });
  } finally {
    if (inflight === ctrl) { inflight = null; state.loading = false; }
  }
  render();
}

function useCacheAfterFailure(error) {
  state.error = error;
  if (!state.trips) {
    const c = readCache();
    if (c) { state.trips = c.trips; state.fetchedAt = c.at; state.fromCache = true; }
  } else {
    state.fromCache = true;
  }
}

// ---------- Weergave ----------

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const ERROR_TEXT = {
  offline: ['Geen internetverbinding', 'Controleer je verbinding. We proberen het automatisch opnieuw.'],
  no_key: ['Geen NS API-sleutel', 'Vul je sleutel van de NS Developer Portal in bij Instellingen, of bekijk de demomodus.'],
  bad_key: ['API-sleutel geweigerd', 'De NS API accepteert de sleutel niet. Controleer hem bij Instellingen.'],
  rate_limit: ['Te veel verzoeken', 'De NS API beperkt het aantal verzoeken. Over een minuut proberen we het opnieuw.'],
  ns_error: ['NS API geeft een fout', 'De reisinformatie is tijdelijk niet beschikbaar.'],
  ns_unreachable: ['NS API niet bereikbaar', 'De reisinformatie is tijdelijk niet bereikbaar.'],
  server_unreachable: ['Server niet bereikbaar', 'De app-server reageert niet. Draait `node server.js`?'],
};

function renderBanners() {
  const out = [];
  if (isDemo()) {
    out.push(`<div class="banner info"><div><strong>Demomodus</strong>Fictieve treinen, geen echte reisinformatie.</div></div>`);
  }
  if (state.error) {
    const [title, body] = ERROR_TEXT[state.error.code] || ['Er ging iets mis', state.error.message || 'Onbekende fout.'];
    const stale = state.fromCache && state.fetchedAt
      ? ` Je ziet de laatst bekende gegevens van ${formatTime(state.fetchedAt)}${state.fetchedAt < Date.now() - 12 * 3600e3 ? ' (verouderd)' : ''}; vertragingen kunnen afwijken.`
      : '';
    const cls = state.fromCache ? 'warn' : 'error';
    const action = state.error.code === 'no_key' || state.error.code === 'bad_key'
      ? `<span class="banner-actions"><button type="button" class="chip-btn" data-action="settings">Instellingen</button>${state.error.code === 'no_key' ? '<button type="button" class="chip-btn" data-action="demo">Demo bekijken</button>' : ''}</span>` : '';
    out.push(`<div class="banner ${cls}" role="alert"><div><strong>${esc(title)}</strong>${esc(body)}${esc(stale)}</div>${action}</div>`);
  }
  els.banners.innerHTML = out.join('');
}

function delayBadges(t) {
  const b = [];
  if (t.cancelled) b.push(`<span class="badge red">${t.status === 'NOT_POSSIBLE' || t.status === 'CHANGE_NOT_POSSIBLE' ? 'Overstap niet mogelijk' : 'Geannuleerd'}</span>`);
  else {
    if (t.depDelay > 0) b.push(`<span class="badge ${t.depDelay >= 5 ? 'red' : 'orange'}">Vertrek +${t.depDelay} min</span>`);
    if (t.arrDelay > 0 && t.arrDelay !== t.depDelay) b.push(`<span class="badge ${t.arrDelay >= 5 ? 'red' : 'orange'}">Aankomst +${t.arrDelay} min</span>`);
    if (t.partCancelled) b.push(`<span class="badge orange">Deels geannuleerd</span>`);
    if (t.depTrackChanged) b.push(`<span class="badge orange">Spoorwijziging</span>`);
  }
  return b.join('');
}

function slackText(t) {
  if (t.slackMin >= 0) return `${t.slackMin} min marge`;
  return `${-t.slackMin} min na doeltijd`;
}

function renderMain() {
  const s = state.settings;
  els.main.setAttribute('aria-busy', String(state.loading && !state.trips));
  els.main.className = 'card main-card';
  if (!state.trips) {
    els.main.innerHTML = `<p class="eyebrow">Neem deze trein</p><div class="skeleton">${state.error ? 'Geen gegevens beschikbaar.' : 'Reisadviezen laden…'}</div>`;
    state.main = null;
    return;
  }
  const evaluated = evaluate(state.trips, s, state.date);
  const pick = pickMain(evaluated, s);
  state.main = pick;
  state.evaluated = evaluated;

  if (!pick) {
    const anyFuture = evaluated.some((t) => !t.departed && !t.cancelled);
    const isPast = zonedToEpoch(state.date, s.targetTime) < Date.now();
    els.main.classList.add('red');
    els.main.innerHTML = `<p class="eyebrow">Neem deze trein</p>
      <div class="empty"><strong>${evaluated.length === 0 ? 'Geen verbindingen gevonden' : isPast ? `${s.targetTime} is al voorbij` : `Niet meer haalbaar vóór ${s.targetTime}`}</strong>
      ${evaluated.length === 0
        ? `NS geeft geen reisadviezen van ${esc(s.fromName || s.fromStation)} naar ${esc(s.toName || s.toStation)} rond deze tijd.`
        : anyFuture ? 'Bekijk hieronder de eerstvolgende opties.' : 'Kies een andere datum.'}</div>`;
    return;
  }

  const t = pick.trip;
  const tone = pick.tight ? 'orange' : t.tone;
  els.main.classList.add(tone);
  const leaveBy = t.depActual - s.homeToStationMin * 60_000;
  const delayed = t.depDelay > 0;
  els.main.innerHTML = `
    <p class="eyebrow">Neem deze trein</p>
    <div class="hero">
      <span class="hero-time">${formatTime(t.depActual)}</span>
      ${delayed ? `<span class="planned-strike" aria-label="gepland">${formatTime(t.depPlanned)}</span>` : ''}
      <span class="hero-meta">
        <span>${esc(s.fromName || s.fromStation)} · <span class="track${t.depTrackChanged ? ' changed' : ''}">spoor ${esc(t.depTrack ?? '?')}</span></span>
        <span>${esc(t.products.join(' + ') || 'Trein')}</span>
      </span>
    </div>
    <div class="countdown ${tone}">
      <span class="cd-label">${s.homeToStationMin > 0 ? `Van huis vertrekken uiterlijk ${formatTime(leaveBy)}` : `Vertrek uiterlijk ${formatTime(leaveBy)}`}</span>
      <span class="cd-value" id="countdown" data-at="${leaveBy}">${countdownText(leaveBy)}</span>
    </div>
    <dl class="facts">
      <div><dt>Aankomst ${esc(s.toName || s.toStation)}</dt><dd>${formatTime(t.arrActual)}${t.arrTrack ? ` <small>spoor ${esc(t.arrTrack)}</small>` : ''}</dd></div>
      <div><dt>Aankomst LUMC</dt><dd>${formatTime(t.lumcArr)}</dd></div>
      <div><dt>Marge tot ${esc(s.targetTime)}</dt><dd>${t.slackMin} min</dd></div>
      <div><dt>Overstappen</dt><dd>${t.transfers === 0 ? 'Geen' : t.transfers}</dd></div>
      <div><dt>Reistijd trein</dt><dd>${formatDuration(t.actualDuration)}</dd></div>
      <div><dt>Deur tot deur</dt><dd>${formatDuration((t.lumcArr - leaveBy) / 60000)}</dd></div>
    </dl>
    <div class="badges">${delayBadges(t) || '<span class="badge green">Op tijd</span>'}</div>
    ${pick.tight ? `<p class="note">Geen trein met ${s.marginMin} min veiligheidsmarge meer; dit is de laatste die nog op tijd is.</p>` : ''}
    ${t.message ? `<p class="note">${esc(t.message)}</p>` : ''}`;
}

function countdownText(at) {
  const diff = at - Date.now();
  if (diff <= 0) return 'Nu vertrekken!';
  return `nog ${formatCountdown(diff)}`;
}

function tickCountdown() {
  const el = document.getElementById('countdown');
  if (el) el.textContent = countdownText(Number(el.dataset.at));
}

function renderOptions() {
  const s = state.settings;
  const end = formatTime(zonedToEpoch(state.date, s.targetTime) + s.windowMin * 60_000);
  els.windowTitle.textContent = `Opties ${s.targetTime}–${end}`;
  if (!state.trips) { els.options.innerHTML = ''; return; }
  const rows = windowOptions(state.evaluated ?? evaluate(state.trips, s, state.date), s, state.date);
  if (!rows.length) {
    els.options.innerHTML = `<li class="list-empty">Geen verbindingen die tussen ${s.targetTime} en ${end} aankomen.</li>`;
    return;
  }
  const mainKey = state.main?.trip.key;
  els.options.innerHTML = rows.map((t) => {
    const status = t.reason
      ? `<span class="badge red">${esc(t.reason)}</span>`
      : `<span class="badge ${t.tone === 'late' ? '' : t.tone}">${esc(slackText(t))}</span>`;
    return `<li class="opt ${t.tone}${t.key === mainKey ? ' is-main' : ''}">
      <span class="opt-times">${formatTime(t.depActual)}<span class="arrow"> → </span>${formatTime(t.arrActual)}</span>
      <span class="opt-status">${status}</span>
      <span class="opt-sub">
        <span class="opt-lumc">LUMC ${formatTime(t.lumcArr)}</span>
        <span>${t.transfers === 0 ? 'Geen overstap' : t.transfers === 1 ? '1 overstap' : `${t.transfers} overstappen`}</span>
        <span>${formatDuration(t.actualDuration)}</span>
        ${t.depTrack ? `<span>spoor ${esc(t.depTrack)}</span>` : ''}
        ${t.cancelled ? '' : t.depDelay > 0 ? `<span>vertrek +${t.depDelay} min</span>` : ''}
        ${!t.cancelled && t.arrDelay > 0 ? `<span>aankomst +${t.arrDelay} min</span>` : ''}
        ${t.key === mainKey ? '<span><strong>Aanbevolen</strong></span>' : ''}
      </span>
    </li>`;
  }).join('');
}

function renderStatus() {
  els.refresh.disabled = state.loading;
  els.refresh.textContent = state.loading ? 'Bezig…' : 'Vernieuwen';
  els.updated.textContent = state.fetchedAt
    ? `Bijgewerkt om ${formatTime(state.fetchedAt)}${state.fromCache ? ' (laatst bekend)' : ''}`
    : state.loading ? 'Bezig met ophalen…' : 'Nog niet bijgewerkt';
}

function renderHeader() {
  const s = state.settings;
  els.route.textContent = `${s.fromName || s.fromStation} → ${s.toName || s.toStation} · LUMC vóór ${s.targetTime}`;
  const home = [s.postcode, s.huisnummer].filter(Boolean).join(' ');
  els.target.textContent = `${home ? `Thuis ${home} · ` : ''}marge ${s.marginMin} min · station→LUMC ${s.lastLegMin} min`;
  els.date.value = state.date;
  const today = todayInAmsterdam();
  const auto = defaultDate(s);
  els.today.textContent = auto === today ? 'Vandaag' : 'Morgen';
  els.today.disabled = state.date === auto;
}

function render() {
  renderHeader();
  renderBanners();
  renderMain();
  renderOptions();
  renderStatus();
}

// ---------- Instellingen ----------

function stationLabel(code, name) {
  return name && name !== code ? `${name} (${code})` : code;
}

function openSettings() {
  const s = state.settings;
  const f = els.form.elements;
  f.postcode.value = s.postcode;
  f.huisnummer.value = s.huisnummer;
  f.homeToStationMin.value = s.homeToStationMin;
  f.fromStation.value = stationLabel(s.fromStation, s.fromName);
  f.toStation.value = stationLabel(s.toStation, s.toName);
  f.targetTime.value = s.targetTime;
  f.marginMin.value = s.marginMin;
  f.lastLegMin.value = s.lastLegMin;
  f.apiKey.value = s.apiKey;
  f.demo.checked = !!s.demo;
  els.keyHint.textContent = state.serverConfig.serverKey
    ? 'De server heeft al een sleutel; dit veld wordt dan niet gebruikt.'
    : 'De sleutel wordt alleen in deze browser bewaard en via je eigen server naar NS gestuurd.';
  els.settingsError.textContent = '';
  els.dialog.showModal();
}

const stationCache = new Map();
async function searchStations(q) {
  if (q.length < 2) return [];
  if (stationCache.has(q)) return stationCache.get(q);
  const headers = {};
  if (state.settings.apiKey && !state.serverConfig.serverKey) headers['X-NS-Key'] = state.settings.apiKey;
  try {
    const r = await fetch(`api/stations?q=${encodeURIComponent(q)}${isDemo() ? '&demo=1' : ''}`, { headers });
    const list = r.ok ? (await r.json()).stations ?? [] : [];
    stationCache.set(q, list);
    return list;
  } catch { return []; }
}

let stationTimer;
function onStationInput(e) {
  const q = e.target.value.replace(/\s*\([^)]*\)\s*$/, '').trim();
  clearTimeout(stationTimer);
  stationTimer = setTimeout(async () => {
    const list = await searchStations(q);
    els.stationList.innerHTML = list.map((st) => `<option value="${esc(stationLabel(st.code, st.name))}"></option>`).join('');
  }, 250);
}

/** 'Leiden Centraal (LEDN)' → code; 'LEDN' → code; 'Leiden' → eerste zoekresultaat. */
async function resolveStation(input, current) {
  const v = input.trim();
  if (!v) return null;
  const m = v.match(/^(.*)\(([A-Za-z0-9]{2,6})\)\s*$/);
  if (m) return { code: m[2].toUpperCase(), name: m[1].trim() || m[2].toUpperCase() };
  if (v.toUpperCase() === current.code) return current;
  const list = await searchStations(v);
  const exact = list.find((st) => st.name.toLowerCase() === v.toLowerCase() || st.code.toLowerCase() === v.toLowerCase());
  if (exact || list[0]) return exact || list[0];
  if (/^[A-Za-z]{2,5}$/.test(v)) return { code: v.toUpperCase(), name: v.toUpperCase() };
  return null;
}

async function onSaveSettings(e) {
  e.preventDefault();
  const f = els.form.elements;
  const err = (msg) => { els.settingsError.textContent = msg; };
  const pc = f.postcode.value.trim().toUpperCase().replace(/^(\d{4})\s*([A-Z]{2})$/, '$1 $2');
  if (pc && !isValidPostcode(pc)) return err('Vul een geldige postcode in, bijvoorbeeld 1814 DR.');
  if (!/^\d{2}:\d{2}$/.test(f.targetTime.value)) return err('Vul een geldige doelaankomst in.');
  const s = state.settings;
  const from = await resolveStation(f.fromStation.value, { code: s.fromStation, name: s.fromName });
  if (!from) return err('Vertrekstation niet gevonden. Kies een station uit de lijst.');
  const to = await resolveStation(f.toStation.value, { code: s.toStation, name: s.toName });
  if (!to) return err('Eindstation niet gevonden. Kies een station uit de lijst.');
  if (from.code === to.code) return err('Vertrek- en eindstation zijn hetzelfde.');

  const next = sanitizeSettings({
    ...s,
    postcode: pc, huisnummer: f.huisnummer.value,
    homeToStationMin: f.homeToStationMin.value,
    fromStation: from.code, fromName: from.name, toStation: to.code, toName: to.name,
    targetTime: f.targetTime.value, marginMin: f.marginMin.value, lastLegMin: f.lastLegMin.value,
    apiKey: f.apiKey.value, demo: f.demo.checked,
  });
  const stored = saveSettings(next);
  const routeChanged = next.fromStation !== s.fromStation || next.toStation !== s.toStation;
  state.settings = next;
  if (routeChanged) { state.trips = null; state.fetchedAt = null; }
  els.dialog.close();
  if (!stored) {
    state.error = { code: 'storage', message: 'Instellingen konden niet worden bewaard (privévenster?). Ze gelden alleen tot je de pagina sluit.' };
  }
  render();
  fetchTrips();
}

// ---------- Gebeurtenissen ----------

els.openSettings.addEventListener('click', openSettings);
els.cancelSettings.addEventListener('click', () => els.dialog.close());
els.resetSettings.addEventListener('click', () => {
  state.settings = sanitizeSettings({ ...DEFAULT_SETTINGS, apiKey: state.settings.apiKey });
  openSettings();
});
els.form.addEventListener('submit', onSaveSettings);
els.form.elements.fromStation.addEventListener('input', onStationInput);
els.form.elements.toStation.addEventListener('input', onStationInput);
els.banners.addEventListener('click', (e) => {
  if (e.target.closest('[data-action="settings"]')) openSettings();
  if (e.target.closest('[data-action="demo"]')) {
    state.settings = sanitizeSettings({ ...state.settings, demo: true });
    saveSettings(state.settings);
    state.error = null;
    fetchTrips();
  }
});

els.date.addEventListener('change', () => {
  if (!els.date.value) return;
  state.date = els.date.value;
  state.dateTouched = state.date !== defaultDate(state.settings);
  state.trips = null; state.fetchedAt = null; state.error = null;
  render();
  fetchTrips();
});
els.today.addEventListener('click', () => {
  state.date = defaultDate(state.settings);
  state.dateTouched = false;
  state.trips = null; state.fetchedAt = null;
  render();
  fetchTrips();
});
els.refresh.addEventListener('click', () => fetchTrips());

window.addEventListener('online', () => fetchTrips());
window.addEventListener('offline', () => { state.error = { code: 'offline' }; state.fromCache = !!state.trips; render(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (!state.fetchedAt || Date.now() - state.fetchedAt > REFRESH_MS / 2)) fetchTrips();
});

setInterval(() => {
  // Na middernacht automatisch naar de nieuwe dag, tenzij de gebruiker zelf een datum koos.
  if (!state.dateTouched && state.date !== defaultDate(state.settings)) {
    state.date = defaultDate(state.settings); state.trips = null; state.fetchedAt = null;
  }
  if (document.visibilityState === 'visible') fetchTrips();
}, REFRESH_MS);
setInterval(tickCountdown, 1000);
// Elke 20 s opnieuw beoordelen (vertrokken treinen, kleuren) zonder te hoeven ophalen.
setInterval(() => { if (state.trips) { renderMain(); renderOptions(); } }, 20_000);

// ---------- Start ----------

(async function init() {
  const c = readCache();
  if (c) { state.trips = c.trips; state.fetchedAt = c.at; state.fromCache = true; }
  render();
  try {
    const r = await fetch('api/config');
    if (r.ok) state.serverConfig = await r.json();
  } catch { /* server niet bereikbaar: fetchTrips meldt dat */ }
  fetchTrips();
})();
