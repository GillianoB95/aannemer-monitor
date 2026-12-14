/* Aannemer Monitor - frontend (vanilla JS) */
const TZ = 'America/Paramaribo';
const TZ_OFFSET = '-03:00'; // Suriname kent geen zomertijd
const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');
const modalRoot = $('#modal-root');
let ME = null, CURRENCY = 'SRD', CATEGORIES = [], CAT_RATES = {}, PROJECTS = [], USERS = [], SETTINGS = {};
let timer = null;

// ---------- Hulpfuncties ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = (iso) => iso ? new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '—';
const fmtDate = (ymd) => { if (!ymd) return ''; const [y, m, d] = ymd.split('-'); return `${d}-${m}-${y}`; };
const fmtDateLong = (ymd) => new Intl.DateTimeFormat('nl-NL', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(ymd + 'T12:00:00Z'));
const money = (n) => n == null ? '—' : `${CURRENCY} ${Number(n).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const hrs = (n) => n == null ? '—' : `${Number(n).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} u`;
const mapsLink = (lat, lng, acc) => lat == null ? '<span class="muted">geen GPS</span>' : `<a href="https://www.google.com/maps?q=${lat},${lng}" target="_blank" rel="noopener">kaart</a>${acc ? ` <span class="muted">±${Math.round(acc)}m</span>` : ''}`;
const todayLocal = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
// Lokale datum+tijd (Suriname) <-> ISO
const isoToLocalParts = (iso) => {
  if (!iso) return { date: '', time: '' };
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
};
const localPartsToIso = (date, time) => (date && time) ? new Date(`${date}T${time}:00${TZ_OFFSET}`).toISOString() : null;

function applyCategories(list) { CATEGORIES = list.map(c => c.name); CAT_RATES = Object.fromEntries(list.map(c => [c.name, c.day_rate])); }
async function refreshMe() { const me = await api('GET', '/api/me'); setMe(me); }

async function api(method, url, body) {
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await res.json(); } catch {}
  if (res.status === 401 && !url.endsWith('/login')) { ME = null; renderLogin(); throw new Error(data.error || 'Niet ingelogd'); }
  if (!res.ok) throw new Error(data.error || `Fout ${res.status}`);
  return data;
}
function showMsg(el, text, type = 'error') { if (!el) return; el.className = `msg ${type}`; el.textContent = text; el.classList.remove('hidden'); }
function hideMsg(el) { el && el.classList.add('hidden'); }

function openModal(html) {
  modalRoot.innerHTML = `<div class="modal-bg"><div class="modal">${html}</div></div>`;
  $('.modal-bg').addEventListener('click', (e) => { if (e.target.classList.contains('modal-bg')) closeModal(); });
  return $('.modal');
}
function closeModal() { modalRoot.innerHTML = ''; }

function getGps() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Deze telefoon/browser ondersteunt geen GPS.'));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }),
      (err) => {
        const msgs = { 1: 'GPS is geweigerd. Zet locatie aan voor deze website in de instellingen van je telefoon/browser.', 2: 'Locatie niet beschikbaar. Zet GPS aan en probeer opnieuw.', 3: 'GPS duurde te lang. Ga naar buiten of probeer opnieuw.' };
        reject(new Error(msgs[err.code] || 'GPS-fout: ' + err.message));
      },
      { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 });
  });
}

// ---------- Start ----------
async function boot() {
  try {
    const me = await api('GET', '/api/me');
    setMe(me);
    render();
  } catch { renderLogin(); }
}
function setMe(me) { ME = me.user; CURRENCY = me.currency; applyCategories(me.categories); SETTINGS = me.settings || {}; $('#who').innerHTML = `${esc(ME.name)} <button class="link-btn" id="logout">uitloggen</button>`; $('#logout').onclick = logout; }
async function logout() { await api('POST', '/api/logout'); ME = null; renderLogin(); }
function render() { clearInterval(timer); if (ME.role === 'admin') renderAdmin('overzicht'); else renderClock(); }

// ---------- Inloggen ----------
function renderLogin() {
  clearInterval(timer);
  $('#who').innerHTML = '';
  app.className = 'narrow';
  app.innerHTML = `
    <div class="card" style="margin-top:30px">
      <h2>Inloggen</h2>
      <form id="loginForm">
        <label>Gebruikersnaam</label><input name="username" autocomplete="username" autocapitalize="none" required>
        <label>Pincode</label><input name="pin" type="password" inputmode="numeric" pattern="[0-9]*" autocomplete="current-password" required>
        <div class="msg error hidden" id="loginMsg"></div>
        <button class="btn big" type="submit">Inloggen</button>
      </form>
    </div>`;
  $('#loginForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      await api('POST', '/api/login', { username: f.get('username'), pin: f.get('pin') });
      const me = await api('GET', '/api/me'); setMe(me); render();
    } catch (err) { showMsg($('#loginMsg'), err.message); }
  };
}

// ---------- Klokscherm (werker / aannemer) ----------
async function renderClock() {
  app.className = 'narrow';
  app.innerHTML = `<div class="card"><p class="muted">Laden…</p></div>`;
  const [status, projects] = await Promise.all([api('GET', '/api/status'), api('GET', '/api/projects')]);
  PROJECTS = projects;
  const open = status.open;
  const isWerker = ME.role === 'werker';
  const projName = (id) => (PROJECTS.find(p => p.id === id) || {}).name || (isWerker ? '—' : 'Hele dag');
  const projectOptions = (exclude) => PROJECTS.filter(p => p.id !== exclude).map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('');
  let html = `<div class="card">
    <h2>${esc(ME.name)} <span class="pill">${esc(isWerker ? ME.category || 'Werker' : 'Aannemer')}</span></h2>
    <p class="muted">Vandaag: ${fmtDateLong(status.today)}${status.todayHours ? ` · al ${hrs(status.todayHours)} geklokt` : ''}</p>`;
  if (open) {
    html += `<div class="status-open">
        <div>Gestart om <b>${fmtTime(open.start_at)}</b>${open.work_date !== status.today ? ` op ${fmtDate(open.work_date)}` : ''}</div>
        <div class="time" id="elapsed">00:00</div>
        <div>${esc(projName(open.project_id))}</div>
        <div class="gps">Startlocatie: ${mapsLink(open.start_lat, open.start_lng, open.start_acc)}</div>
      </div>
      <div class="msg error hidden" id="clockMsg"></div>
      <button class="btn big stop" id="stopBtn">■ Stoppen</button>
      <p class="muted" style="text-align:center">Bij het stoppen wordt je GPS-locatie vastgelegd.</p>`;
    if (isWerker) html += `<h3>Naar een ander project?</h3>
      <select id="switchSel"><option value="">— kies project —</option>${projectOptions(open.project_id)}</select>
      <button class="btn secondary" id="switchBtn" style="width:100%;margin-top:8px">⇄ Wissel van project</button>
      <p class="muted">Dit stopt je huidige dienst en start direct een nieuwe op het gekozen project.</p>`;
  } else {
    html += isWerker ? `
      <label>Op welk project ga je nu werken?</label>
      <select id="projectSel"><option value="">— kies project —</option>${projectOptions()}</select>` : `<p class="muted">Druk op Start als je begint en op Stoppen als je klaar bent. Daarna verdeel je je uren over de projecten.</p>`;
    html += `<div class="msg error hidden" id="clockMsg"></div>
      <button class="btn big start" id="startBtn">▶ Start</button>
      <p class="muted" style="text-align:center">Bij het starten wordt je GPS-locatie vastgelegd.${isWerker ? ' Je kunt meerdere keren per dag starten en stoppen, bijvoorbeeld bij een ander project.' : ''}</p>`;
  }
  html += `</div>`;

  if (!isWerker && status.lastDay && status.lastDay.hours > 0) {
    const d = status.lastDay;
    html += `<div class="card">
      <h2>Verdeling ${d.work_date === status.today ? 'vandaag' : fmtDateLong(d.work_date)}</h2>
      ${d.hasSplit ? `<ul class="recent">${d.splits.map(sp => `<li><span>${esc(projName(sp.project_id))}</span><b>${hrs(sp.hours)}</b></li>`).join('')}</ul>`
        : `<div class="msg info">Je hebt ${hrs(d.hours)} gewerkt. Geef aan hoeveel uur je op welk project was.</div>`}
      <button class="btn ${d.hasSplit ? 'secondary' : ''}" id="splitBtn" style="width:100%;margin-top:8px">${d.hasSplit ? 'Verdeling aanpassen' : 'Uren verdelen'}</button>
    </div>`;
  }

  html += `<div class="card"><h2>Laatste diensten</h2>`;
  if (!status.recent.length) html += `<p class="muted">Nog geen diensten geregistreerd.</p>`;
  else html += `<ul class="recent">${status.recent.map(s => `<li><div><b>${fmtDateLong(s.work_date)}</b><div class="sub">${esc(s.project_name || projName(null))}</div></div>
      <div style="text-align:right">${fmtTime(s.start_at)} – ${s.end_at ? fmtTime(s.end_at) : '<span class="pill open">bezig</span>'}<div class="sub">${s.hours != null ? hrs(s.hours) : ''}</div></div></li>`).join('')}</ul>`;
  html += `</div>
    <div class="card"><button class="btn secondary" id="pinBtn">Pincode wijzigen</button></div>`;
  app.innerHTML = html;

  if (open) {
    const tick = () => { const ms = Date.now() - new Date(open.start_at); const h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000); $('#elapsed').textContent = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };
    tick(); timer = setInterval(tick, 15000);
    $('#stopBtn').onclick = stopShift;
    if ($('#switchBtn')) $('#switchBtn').onclick = switchProject;
  } else {
    $('#startBtn').onclick = startShift;
  }
  if ($('#splitBtn')) $('#splitBtn').onclick = () => aannemerSplit(status.lastDay);
  $('#pinBtn').onclick = pinDialog;
}

async function withGps(btn, msg, busyLabel, idleLabel, fn) {
  hideMsg(msg);
  btn.disabled = true; btn.textContent = 'GPS-locatie ophalen…';
  try {
    const gps = await getGps();
    btn.textContent = busyLabel;
    await fn(gps);
  } catch (err) { showMsg(msg, err.message); btn.disabled = false; btn.textContent = idleLabel; }
}

async function startShift() {
  const sel = $('#projectSel');
  if (ME.role === 'werker' && !sel.value) return showMsg($('#clockMsg'), 'Kies eerst een project.');
  await withGps($('#startBtn'), $('#clockMsg'), 'Opslaan…', '▶ Start', async (gps) => {
    await api('POST', '/api/shift/start', { project_id: sel ? sel.value : null, ...gps });
    renderClock();
  });
}

async function switchProject() {
  const sel = $('#switchSel');
  if (!sel.value) return showMsg($('#clockMsg'), 'Kies het project waar je naartoe gaat.');
  await withGps($('#switchBtn'), $('#clockMsg'), 'Opslaan…', '⇄ Wissel van project', async (gps) => {
    await api('POST', '/api/shift/switch', { project_id: sel.value, ...gps });
    renderClock();
  });
}

async function stopShift() {
  await withGps($('#stopBtn'), $('#clockMsg'), 'Opslaan…', '■ Stoppen', async (gps) => {
    await api('POST', '/api/shift/stop', gps);
    if (ME.role === 'aannemer') {
      const status = await api('GET', '/api/status');
      if (status.lastDay && !status.lastDay.hasSplit) { await aannemerSplit(status.lastDay); return; }
    }
    renderClock();
  });
}

// Aannemer: eigen uren van een dag verdelen over de projecten
async function aannemerSplit(day) {
  const rows = PROJECTS.map(p => { const sp = (day.splits || []).find(x => x.project_id === p.id); return { project_id: p.id, name: p.name, hours: sp ? sp.hours : 0 }; });
  const splits = await splitDialog(rows, `Je uren van ${fmtDateLong(day.work_date)}`, day.hours);
  if (splits !== null) {
    try { await api('POST', '/api/shift/splits', { work_date: day.work_date, splits }); }
    catch (err) { openModal(`<h2>Mislukt</h2><p>${esc(err.message)}</p><div class="actions"><button class="btn" onclick="this.closest('.modal-bg').remove()">Sluiten</button></div>`); return; }
  }
  renderClock();
}

// Dialoog: uren van de aannemer per project (telt op tot zijn gewerkte uren)
function splitDialog(rows, title, totalHours) {
  return new Promise((resolve) => {
    const m = openModal(`<h2>${esc(title)}</h2>
      <p class="muted">Gewerkt: <b>${hrs(totalHours)}</b>. Vul per project in hoeveel uur je daar was (kwartieren mogen, bijv. 2,5). Het dagloon wordt naar verhouding van deze uren over de projecten verdeeld.</p>
      <div class="split-row" style="font-weight:600"><span>Project</span><span></span><span style="text-align:right">Uren</span></div>
      ${rows.map(r => `<div class="split-row"><span>${esc(r.name)}</span><span></span><input type="number" min="0" step="0.25" inputmode="decimal" data-pid="${r.project_id}" value="${r.hours || ''}" placeholder="0"></div>`).join('')}
      <div class="split-row"><b>Totaal</b><span></span><b id="splitTotal" style="text-align:right"></b></div>
      <div class="msg error hidden" id="splitMsg"></div>
      <div class="actions"><button class="btn secondary" id="splitCancel">Later</button><button class="btn" id="splitOk">Opslaan</button></div>`);
    const inputs = [...m.querySelectorAll('input[data-pid]')];
    const total = () => inputs.reduce((a, i) => a + (Number(String(i.value).replace(',', '.')) || 0), 0);
    const upd = () => { const t = total(); $('#splitTotal').textContent = `${hrs(t)} van ${hrs(totalHours)}`; $('#splitTotal').style.color = Math.abs(t - totalHours) > 0.26 ? 'var(--red)' : 'var(--green)'; };
    inputs.forEach(i => i.oninput = upd); upd();
    $('#splitCancel').onclick = () => { closeModal(); resolve(null); };
    $('#splitOk').onclick = () => {
      const t = total();
      if (t <= 0) return showMsg($('#splitMsg'), 'Vul bij minstens één project uren in.');
      if (Math.abs(t - totalHours) > 0.26 && !m.dataset.confirmed) { m.dataset.confirmed = '1'; return showMsg($('#splitMsg'), `Het totaal (${hrs(t)}) wijkt af van je gewerkte uren (${hrs(totalHours)}). Druk nogmaals op Opslaan om toch door te gaan; het dagloon wordt dan naar verhouding verdeeld.`); }
      closeModal(); resolve(inputs.map(i => ({ project_id: Number(i.dataset.pid), hours: Number(String(i.value).replace(',', '.')) || 0 })));
    };
  });
}

function pinDialog() {
  const m = openModal(`<h2>Pincode wijzigen</h2>
    <label>Huidige pincode</label><input id="oldPin" type="password" inputmode="numeric">
    <label>Nieuwe pincode (4-8 cijfers)</label><input id="newPin" type="password" inputmode="numeric">
    <div class="msg hidden" id="pinMsg"></div>
    <div class="actions"><button class="btn secondary" id="pinCancel">Sluiten</button><button class="btn" id="pinSave">Opslaan</button></div>`);
  $('#pinCancel').onclick = closeModal;
  $('#pinSave').onclick = async () => {
    try { await api('POST', '/api/me/pin', { oldPin: $('#oldPin').value, newPin: $('#newPin').value }); showMsg($('#pinMsg'), 'Pincode gewijzigd.', 'ok'); setTimeout(closeModal, 900); }
    catch (err) { showMsg($('#pinMsg'), err.message); }
  };
}

// ---------- Admin ----------
const TABS = [['overzicht', 'Overzicht'], ['diensten', 'Diensten'], ['gebruikers', 'Gebruikers'], ['projecten', 'Projecten'], ['instellingen', 'Instellingen']];
const FILTER = { from: todayLocal().slice(0, 8) + '01', to: todayLocal(), project_id: '' };

async function renderAdmin(tab) {
  clearInterval(timer);
  app.className = '';
  app.innerHTML = `<div class="tabs">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'active' : ''}">${l}</button>`).join('')}</div><div id="tabBody"><p class="muted">Laden…</p></div>`;
  app.querySelectorAll('.tabs button').forEach(b => b.onclick = () => renderAdmin(b.dataset.tab));
  const body = $('#tabBody');
  try {
    if (tab === 'overzicht' || tab === 'diensten') await renderReport(body, tab);
    else if (tab === 'gebruikers') await renderUsers(body);
    else if (tab === 'projecten') await renderProjects(body);
    else await renderSettings(body);
  } catch (err) { body.innerHTML = `<div class="msg error">${esc(err.message)}</div>`; }
}

function filterBar(tab) {
  return `<div class="card"><div class="row">
    <div><label>Van</label><input type="date" id="fFrom" value="${FILTER.from}"></div>
    <div><label>Tot en met</label><input type="date" id="fTo" value="${FILTER.to}"></div>
    <div><label>Project</label><select id="fProject"><option value="">Alle projecten</option>${PROJECTS.map(p => `<option value="${p.id}" ${String(p.id) === String(FILTER.project_id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
    <div class="auto"><button class="btn" id="fApply">Toon</button></div>
  </div>
  <div class="inline-actions" style="margin-top:10px">
    <button class="btn small secondary" data-range="month">Deze maand</button>
    <button class="btn small secondary" data-range="prev">Vorige maand</button>
    <button class="btn small secondary" data-range="week">Laatste 7 dagen</button>
    <a class="btn small secondary" id="csvLink" href="#">⬇ CSV export</a>
  </div></div>`;
}
function bindFilter(tab) {
  const apply = () => { FILTER.from = $('#fFrom').value; FILTER.to = $('#fTo').value; FILTER.project_id = $('#fProject').value; renderAdmin(tab); };
  $('#fApply').onclick = apply;
  app.querySelectorAll('[data-range]').forEach(b => b.onclick = () => {
    const t = todayLocal(); const d = new Date(t + 'T12:00:00Z');
    if (b.dataset.range === 'month') { FILTER.from = t.slice(0, 8) + '01'; FILTER.to = t; }
    if (b.dataset.range === 'prev') { const p = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)); const e = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0)); FILTER.from = p.toISOString().slice(0, 10); FILTER.to = e.toISOString().slice(0, 10); }
    if (b.dataset.range === 'week') { const p = new Date(d.getTime() - 6 * 86400000); FILTER.from = p.toISOString().slice(0, 10); FILTER.to = t; }
    renderAdmin(tab);
  });
  $('#csvLink').href = `/api/admin/export.csv?from=${FILTER.from}&to=${FILTER.to}&project_id=${FILTER.project_id}`;
}

async function renderReport(body, tab) {
  [PROJECTS, USERS] = await Promise.all([api('GET', '/api/admin/projects'), api('GET', '/api/admin/users')]);
  const r = await api('GET', `/api/admin/report?from=${FILTER.from}&to=${FILTER.to}&project_id=${FILTER.project_id}`);
  let html = filterBar(tab);
  if (tab === 'overzicht') {
    html += `<div class="kpis">
      <div class="kpi"><div class="v">${hrs(r.totals.worker_paid_hours)}</div><div class="l">Betaalde uren werkers<br><span class="muted">${hrs(r.totals.worker_hours)} geklokt</span></div></div>
      <div class="kpi"><div class="v">${money(r.totals.worker_cost)}</div><div class="l">Kosten werkers</div></div>
      <div class="kpi"><div class="v">${hrs(r.totals.aannemer_hours)}</div><div class="l">Betaalde uren aannemer<br><span class="muted">${r.totals.aannemer_days} dag(en)</span></div></div>
      <div class="kpi"><div class="v">${money(r.totals.aannemer_cost)}</div><div class="l">Kosten aannemer</div></div>
      <div class="kpi"><div class="v">${money(r.totals.total)}</div><div class="l">Totaal</div></div>
      ${r.totals.open_shifts ? `<div class="kpi"><div class="v" style="color:var(--green)">${r.totals.open_shifts}</div><div class="l">Nu bezig</div></div>` : ''}
    </div>
    <div class="card"><h2>Per project</h2><div class="table-wrap"><table>
      <tr><th>Project</th>${r.categories.map(c => `<th class="num">${c}</th>`).join('')}<th class="num">Uren werkers</th><th class="num">Kosten werkers</th><th class="num">Uren aannemer</th><th class="num">Kosten aannemer</th><th class="num">Totaal</th></tr>
      ${r.summary.map(sm => `<tr><td>${esc(sm.project_name)}${sm.open_shifts ? ` <span class="pill open">${sm.open_shifts} bezig</span>` : ''}</td>${r.categories.map(c => `<td class="num">${sm.hours[c] ? hrs(sm.hours[c]) : '<span class="muted">–</span>'}</td>`).join('')}<td class="num">${hrs(sm.worker_paid_hours)}</td><td class="num">${money(sm.worker_cost)}</td><td class="num">${hrs(sm.aannemer_hours)}</td><td class="num">${money(sm.aannemer_cost)}</td><td class="num"><b>${money(sm.total)}</b></td></tr>`).join('')}
      <tr class="total"><td>Totaal</td>${r.categories.map(c => `<td class="num">${hrs(r.summary.reduce((a, sm) => a + (sm.hours[c] || 0), 0))}</td>`).join('')}<td class="num">${hrs(r.totals.worker_paid_hours)}</td><td class="num">${money(r.totals.worker_cost)}</td><td class="num">${hrs(r.totals.aannemer_hours)}</td><td class="num">${money(r.totals.aannemer_cost)}</td><td class="num">${money(r.totals.total)}</td></tr>
    </table></div>
    <p class="muted">Alle uren zijn betaalde uren: geklokte tijd min ${Number(r.rules.breakHours).toLocaleString('nl-NL')} uur pauze per dag (alleen bij meer dan ${Number(r.rules.breakAfter).toLocaleString('nl-NL')} uur geklokt). Kosten = betaalde uren × dagloon ÷ ${r.rules.hoursPerDay}.</p></div>`;
    html += `<div class="card"><h2>Aannemer per dag</h2>
      <p class="muted">De aannemer geeft na het stoppen op hoeveel van zijn uren hij op elk project was. Zijn kosten van die dag worden naar verhouding van die uren verdeeld. Zolang hij dat niet heeft ingevuld, wordt voorlopig de verhouding van de werkersuren op die dag gebruikt (bron “automatisch”).</p>
      ${r.aannemerDays.length ? `<div class="table-wrap"><table><tr><th>Datum</th><th>Aannemer</th><th class="num">Geklokt</th><th class="num">Betaald</th><th class="num">Kosten</th><th>Verdeling</th><th>Bron</th><th></th></tr>
      ${r.aannemerDays.map(d => `<tr><td>${fmtDateLong(d.work_date)}</td><td>${esc(d.user_name)}</td><td class="num">${hrs(d.hours)}</td><td class="num">${hrs(d.paid_hours)}</td><td class="num">${money(d.cost)}</td>
        <td>${d.splits.map(sp => `${esc(sp.project_name)} <b>${hrs(sp.hours)}</b> · ${sp.share}% · ${money(sp.cost)}`).join('<br>')}</td>
        <td><span class="pill ${d.source === 'niet toegewezen' ? 'warn' : ''}">${esc(d.source)}</span></td>
        <td><button class="btn small secondary" data-split="${d.user_id}|${d.work_date}">Aanpassen</button></td></tr>`).join('')}</table></div>` : '<p class="muted">Geen dagen van de aannemer in deze periode.</p>'}
    </div>`;
  } else {
    const flt = r.shifts;
    html += `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Diensten (${flt.length})</h2><div class="auto"><button class="btn small" id="addShift">+ Dienst handmatig toevoegen</button></div></div>
      <div class="table-wrap" style="margin-top:10px"><table>
      <tr><th>Datum</th><th>Naam</th><th>Categorie</th><th>Project</th><th>Start</th><th>Einde</th><th class="num">Geklokt</th><th class="num">Betaald</th><th class="num">Dagloon</th><th class="num">Kosten</th><th>GPS start</th><th>GPS einde</th><th></th></tr>
      ${flt.map(s => `<tr><td>${fmtDate(s.work_date)}</td><td>${esc(s.user_name)}${s.manual ? ' <span class="pill manual">handmatig</span>' : ''}${s.warning ? ` <span class="pill warn">${esc(s.warning)}</span>` : ''}${s.note ? `<div class="muted">${esc(s.note)}</div>` : ''}</td><td>${esc(s.role === 'aannemer' ? 'Aannemer' : s.category || '')}</td><td>${esc(s.project_name || (s.role === 'aannemer' ? 'meerdere' : '—'))}</td>
        <td>${fmtTime(s.start_at)}</td><td>${s.end_at ? fmtTime(s.end_at) : '<span class="pill open">bezig</span>'}</td><td class="num">${hrs(s.hours)}</td><td class="num">${hrs(s.paid_hours)}</td><td class="num">${s.rate != null ? money(s.rate) : '—'}</td><td class="num">${money(s.cost)}</td>
        <td>${mapsLink(s.start_lat, s.start_lng, s.start_acc)}</td><td>${mapsLink(s.end_lat, s.end_lng, s.end_acc)}</td>
        <td class="inline-actions"><button class="btn small secondary" data-edit="${s.id}">Wijzig</button><button class="btn small danger" data-del="${s.id}">✕</button></td></tr>`).join('') || '<tr><td colspan="13" class="muted">Geen diensten in deze periode.</td></tr>'}
      </table></div></div>`;
  }
  body.innerHTML = html;
  bindFilter(tab);
  body.querySelectorAll('[data-split]').forEach(b => b.onclick = async () => {
    const [uid, date] = b.dataset.split.split('|');
    const d = r.aannemerDays.find(x => String(x.user_id) === uid && x.work_date === date);
    const rows = PROJECTS.filter(p => p.active || d.splits.some(sp => sp.project_id === p.id)).map(p => { const sp = d.splits.find(x => x.project_id === p.id); return { project_id: p.id, name: p.name, hours: sp ? sp.clocked_hours : 0 }; });
    const splits = await splitDialog(rows, `Uren van ${d.user_name} op ${fmtDateLong(date)}`, d.hours);
    if (splits === null) return;
    await api('PUT', '/api/admin/splits', { user_id: Number(uid), work_date: date, splits });
    renderAdmin(tab);
  });
  body.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => shiftDialog(r.shifts.find(s => s.id === Number(b.dataset.edit)), tab));
  body.querySelectorAll('[data-del]').forEach(b => b.onclick = () => confirmDialog('Deze dienst verwijderen?', async () => { await api('DELETE', `/api/admin/shifts/${b.dataset.del}`); renderAdmin(tab); }));
  const add = $('#addShift'); if (add) add.onclick = () => shiftDialog(null, tab);
}

function confirmDialog(text, onOk) {
  openModal(`<h2>Bevestigen</h2><p>${esc(text)}</p><div class="actions"><button class="btn secondary" id="cNo">Annuleren</button><button class="btn danger" id="cYes">Ja, doorgaan</button></div>`);
  $('#cNo').onclick = closeModal;
  $('#cYes').onclick = async () => { closeModal(); await onOk(); };
}

function shiftDialog(s, tab) {
  const st = isoToLocalParts(s?.start_at), en = isoToLocalParts(s?.end_at);
  const workers = USERS.filter(u => u.role !== 'admin' && (u.active || (s && u.id === s.user_id)));
  openModal(`<h2>${s ? 'Dienst wijzigen' : 'Dienst handmatig toevoegen'}</h2>
    ${s ? `<p class="muted">${esc(s.user_name)}</p>` : `<label>Persoon</label><select id="shUser">${workers.map(u => `<option value="${u.id}">${esc(u.name)} (${esc(u.role === 'aannemer' ? 'aannemer' : u.category)})</option>`).join('')}</select>`}
    <label>Project ${s?.role === 'aannemer' ? '(optioneel voor aannemer)' : ''}</label><select id="shProject"><option value="">— geen / meerdere —</option>${PROJECTS.map(p => `<option value="${p.id}" ${s && s.project_id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
    <div class="row"><div><label>Startdatum</label><input type="date" id="shSd" value="${st.date || todayLocal()}"></div><div><label>Starttijd</label><input type="time" id="shSt" value="${st.time || '07:00'}"></div></div>
    <div class="row"><div><label>Einddatum</label><input type="date" id="shEd" value="${en.date}"></div><div><label>Eindtijd (leeg = nog bezig)</label><input type="time" id="shEt" value="${en.time}"></div></div>
    ${s ? `<label>Dagloon voor deze dienst (${CURRENCY} per dag van ${SETTINGS.hours_per_day || 8} uur)</label><input type="number" step="0.01" id="shRate" value="${s.rate ?? ''}">` : ''}
    <label>Opmerking</label><input id="shNote" value="${esc(s?.note || '')}" placeholder="bijv. vergeten uit te klokken">
    <p class="muted">Tijden in Surinaamse tijd. Handmatig ingevoerde diensten hebben geen GPS-locatie en krijgen het label “handmatig”.</p>
    <div class="msg error hidden" id="shMsg"></div>
    <div class="actions"><button class="btn secondary" id="shCancel">Annuleren</button><button class="btn" id="shSave">Opslaan</button></div>`);
  $('#shCancel').onclick = closeModal;
  $('#shSave').onclick = async () => {
    try {
      const start_at = localPartsToIso($('#shSd').value, $('#shSt').value);
      const end_at = $('#shEt').value ? localPartsToIso($('#shEd').value || $('#shSd').value, $('#shEt').value) : null;
      if (!start_at) throw new Error('Vul een startdatum en -tijd in');
      const payload = { project_id: $('#shProject').value || null, start_at, end_at, note: $('#shNote').value };
      if (s) { if ($('#shRate').value !== '') payload.rate = Number($('#shRate').value); await api('PUT', `/api/admin/shifts/${s.id}`, payload); }
      else await api('POST', '/api/admin/shifts', { ...payload, user_id: Number($('#shUser').value) });
      closeModal(); renderAdmin(tab);
    } catch (err) { showMsg($('#shMsg'), err.message); }
  };
}

// ---------- Gebruikers ----------
async function renderUsers(body) {
  USERS = await api('GET', '/api/admin/users');
  const roleLabel = { admin: 'Beheerder', aannemer: 'Aannemer', werker: 'Werker' };
  body.innerHTML = `<div class="card"><h2>Gebruikers</h2><div class="table-wrap"><table>
      <tr><th>Naam</th><th>Gebruikersnaam</th><th>Rol</th><th>Categorie</th><th class="num">Dagloon (${SETTINGS.hours_per_day || 8} u)</th><th>Status</th><th></th></tr>
      ${USERS.map(u => `<tr style="${u.active ? '' : 'opacity:.5'}"><td>${esc(u.name)}</td><td>${esc(u.username)}</td><td>${roleLabel[u.role]}</td><td>${esc(u.category || '—')}</td><td class="num">${u.role === 'admin' ? '—' : money(u.day_rate)}</td><td>${u.active ? '<span class="pill open">actief</span>' : '<span class="pill">inactief</span>'}</td><td><button class="btn small secondary" data-user="${u.id}">Wijzig</button></td></tr>`).join('')}
    </table></div></div>
    <div class="card"><h2>Nieuwe gebruiker</h2>
      <form id="userForm">
      <div class="row">
        <div><label>Naam</label><input name="name" required></div>
        <div><label>Gebruikersnaam (om in te loggen)</label><input name="username" required autocapitalize="none" placeholder="bijv. ramon"></div>
        <div><label>Pincode (4-8 cijfers)</label><input name="pin" inputmode="numeric" required></div>
      </div>
      <div class="row">
        <div><label>Rol</label><select name="role" id="uRole"><option value="werker">Werker</option><option value="aannemer">Aannemer</option><option value="admin">Beheerder</option></select></div>
        <div id="uCatWrap"><label>Categorie</label><select name="category" id="uCat">${CATEGORIES.map(c => `<option>${esc(c)}</option>`).join('')}</select></div>
        <div id="uDayWrap"><label>Dagloon per ${SETTINGS.hours_per_day || 8} uur (${CURRENCY})</label><input name="day_rate" id="uDay" type="number" step="0.01" placeholder="standaard van categorie"></div>
      </div>
      <div class="msg error hidden" id="userMsg"></div>
      <div class="actions"><button class="btn" type="submit">Toevoegen</button></div>
      </form></div>`;
  const roleSel = $('#uRole');
  const catRate = () => CAT_RATES[$('#uCat').value] ?? '';
  const upd = () => { const r = roleSel.value; $('#uCatWrap').classList.toggle('hidden', r !== 'werker'); $('#uDayWrap').classList.toggle('hidden', r === 'admin'); $('#uDay').value = r === 'werker' ? catRate() : ''; };
  roleSel.onchange = upd; $('#uCat').onchange = () => { $('#uDay').value = catRate(); }; upd();
  $('#userForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { await api('POST', '/api/admin/users', f); renderAdmin('gebruikers'); } catch (err) { showMsg($('#userMsg'), err.message); }
  };
  body.querySelectorAll('[data-user]').forEach(b => b.onclick = () => userDialog(USERS.find(u => u.id === Number(b.dataset.user))));
}
function userDialog(u) {
  openModal(`<h2>${esc(u.name)} <span class="pill">${esc(u.role)}</span></h2>
    <label>Naam</label><input id="eName" value="${esc(u.name)}">
    ${u.role === 'werker' ? `<label>Categorie</label><select id="eCat">${[...new Set([u.category, ...CATEGORIES].filter(Boolean))].map(c => `<option ${c === u.category ? 'selected' : ''}>${esc(c)}${!CATEGORIES.includes(c) ? ' (afgesloten)' : ''}</option>`).join('')}</select>` : ''}
    ${u.role !== 'admin' ? `<label>Dagloon per ${SETTINGS.hours_per_day || 8} uur (${CURRENCY})</label><input id="eDay" type="number" step="0.01" value="${u.day_rate}">` : ''}
    <label>Nieuwe pincode (leeg = ongewijzigd)</label><input id="ePin" inputmode="numeric" placeholder="4-8 cijfers">
    <label><input type="checkbox" id="eActive" ${u.active ? 'checked' : ''} style="width:auto;margin-right:8px">Actief (kan inloggen)</label>
    <p class="muted">Een nieuw dagloon geldt voor diensten die vanaf nu worden afgesloten. Eerdere diensten houden het dagloon van dat moment.</p>
    <div class="msg error hidden" id="eMsg"></div>
    <div class="actions"><button class="btn secondary" id="eCancel">Annuleren</button><button class="btn" id="eSave">Opslaan</button></div>`);
  $('#eCancel').onclick = closeModal;
  $('#eSave').onclick = async () => {
    const payload = { name: $('#eName').value, active: $('#eActive').checked ? 1 : 0, pin: $('#ePin').value };
    if (u.role === 'werker') payload.category = $('#eCat').value;
    if (u.role !== 'admin') payload.day_rate = $('#eDay').value;
    try { await api('PUT', `/api/admin/users/${u.id}`, payload); closeModal(); renderAdmin('gebruikers'); } catch (err) { showMsg($('#eMsg'), err.message); }
  };
}

// ---------- Projecten ----------
async function renderProjects(body) {
  PROJECTS = await api('GET', '/api/admin/projects');
  body.innerHTML = `<div class="card"><h2>Projecten</h2><table>
      <tr><th>Naam</th><th>Status</th><th></th></tr>
      ${PROJECTS.map(p => `<tr style="${p.active ? '' : 'opacity:.5'}"><td>${esc(p.name)}</td><td>${p.active ? '<span class="pill open">actief</span>' : '<span class="pill">afgesloten</span>'}</td>
        <td class="inline-actions"><button class="btn small secondary" data-rename="${p.id}">Hernoem</button><button class="btn small secondary" data-toggle="${p.id}">${p.active ? 'Afsluiten' : 'Heropenen'}</button></td></tr>`).join('')}
    </table>
    <h3>Nieuw project</h3>
    <form id="projForm" class="row"><div><input name="name" placeholder="Projectnaam" required></div><div class="auto"><button class="btn" type="submit">Toevoegen</button></div></form>
    <div class="msg error hidden" id="projMsg"></div></div>`;
  $('#projForm').onsubmit = async (e) => { e.preventDefault(); try { await api('POST', '/api/admin/projects', { name: new FormData(e.target).get('name') }); renderAdmin('projecten'); } catch (err) { showMsg($('#projMsg'), err.message); } };
  body.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => { const p = PROJECTS.find(x => x.id === Number(b.dataset.toggle)); await api('PUT', `/api/admin/projects/${p.id}`, { active: p.active ? 0 : 1 }); renderAdmin('projecten'); });
  body.querySelectorAll('[data-rename]').forEach(b => b.onclick = () => {
    const p = PROJECTS.find(x => x.id === Number(b.dataset.rename));
    openModal(`<h2>Project hernoemen</h2><input id="rnName" value="${esc(p.name)}"><div class="msg error hidden" id="rnMsg"></div><div class="actions"><button class="btn secondary" id="rnCancel">Annuleren</button><button class="btn" id="rnSave">Opslaan</button></div>`);
    $('#rnCancel').onclick = closeModal;
    $('#rnSave').onclick = async () => { try { await api('PUT', `/api/admin/projects/${p.id}`, { name: $('#rnName').value }); closeModal(); renderAdmin('projecten'); } catch (err) { showMsg($('#rnMsg'), err.message); } };
  });
}

// ---------- Instellingen ----------
async function renderSettings(body) {
  const [s, cats] = await Promise.all([api('GET', '/api/admin/settings'), api('GET', '/api/admin/categories')]);
  const numField = (key, label, step = '0.25') => `<div><label>${label}</label><input data-set="${key}" type="number" step="${step}" min="0" value="${esc(s[key])}"></div>`;
  body.innerHTML = `<div class="card"><h2>Loonregels</h2>
      <div class="row">
        <div><label>Valuta (weergave)</label><input data-set="currency" value="${esc(s.currency)}" maxlength="5"></div>
        ${numField('hours_per_day', 'Betaalde uren per dagloon', '0.5')}
        ${numField('break_hours', 'Pauze per dag (eigen rekening, uren)')}
        ${numField('break_after_hours', 'Pauze pas aftrekken boven (uren geklokt)')}
      </div>
      <div class="msg hidden" id="setMsg"></div>
      <div class="actions"><button class="btn" id="setSave">Opslaan</button></div>
    </div>
    <div class="card"><h2>Categorieën</h2>
      <p class="muted">Het dagloon hier wordt voorgesteld bij het aanmaken van een nieuwe werker (${esc(s.currency)} per ${esc(s.hours_per_day)} uur). Bestaande werkers houden hun eigen dagloon; dat pas je aan onder Gebruikers. Hernoemen werkt direct door bij de werkers. Een afgesloten categorie is niet meer te kiezen, maar uren en werkers blijven bewaard.</p>
      <div class="table-wrap"><table>
        <tr><th>Categorie</th><th class="num">Standaard dagloon</th><th class="num">Werkers</th><th>Status</th><th></th></tr>
        ${cats.map(c => `<tr style="${c.active ? '' : 'opacity:.5'}"><td>${esc(c.name)}</td><td class="num">${money(c.day_rate)}</td><td class="num">${c.users}</td><td>${c.active ? '<span class="pill open">actief</span>' : '<span class="pill">afgesloten</span>'}</td>
          <td class="inline-actions"><button class="btn small secondary" data-cat-edit="${c.id}">Wijzig</button><button class="btn small secondary" data-cat-toggle="${c.id}">${c.active ? 'Afsluiten' : 'Heropenen'}</button></td></tr>`).join('')}
      </table></div>
      <h3>Nieuwe categorie</h3>
      <form id="catForm" class="row">
        <div><label>Naam</label><input name="name" placeholder="bijv. Voorman" required></div>
        <div><label>Standaard dagloon (${esc(s.currency)})</label><input name="day_rate" type="number" step="1" min="0" value="0"></div>
        <div class="auto"><button class="btn" type="submit">Toevoegen</button></div>
      </form>
      <div class="msg error hidden" id="catMsg"></div>
      <h3>Mijn account</h3><button class="btn secondary" id="pinBtn">Pincode wijzigen</button>
      <h3>Hoe werkt het?</h3>
      <ul class="muted">
        <li>Werkers kiezen een project en drukken op <b>Start</b>; als ze klaar zijn op <b>Stoppen</b>. Beide momenten leggen tijd en GPS-locatie vast.</li>
        <li>Werkers kunnen meerdere keren per dag starten en stoppen, bijvoorbeeld bij het wisselen van project. Elke dienst hoort bij één project.</li>
        <li>Categorieën (Voorman, Vakman, enz.) beheer je hierboven; nieuwe werkers krijgen het standaard dagloon van hun categorie.</li>
        <li>Iedereen heeft een dagloon voor ${esc(s.hours_per_day)} uur. Per dag gaat ${esc(s.break_hours)} uur pauze van de geklokte tijd af (alleen als iemand meer dan ${esc(s.break_after_hours)} uur heeft geklokt). Kosten = betaalde uren × dagloon ÷ ${esc(s.hours_per_day)}. Bij meerdere diensten op een dag wordt de pauze naar rato over de projecten verdeeld.</li>
        <li>De aannemer klokt zijn dag in en uit en geeft daarna op hoeveel uur hij op elk project was. Zijn kosten worden naar verhouding van die uren over de projecten verdeeld. Beheerders kunnen de verdeling achteraf aanpassen in het Overzicht.</li>
        <li>Vergeten uit te klokken? Pas de dienst aan via <b>Diensten → Wijzig</b>. Zulke diensten krijgen het label “handmatig”.</li>
        <li>Alle tijden zijn in Surinaamse tijd (America/Paramaribo).</li>
      </ul></div>`;
  $('#setSave').onclick = async () => {
    const payload = {}; body.querySelectorAll('[data-set]').forEach(i => payload[i.dataset.set] = i.value);
    try { const r = await api('PUT', '/api/admin/settings', payload); SETTINGS = r.settings; CURRENCY = r.settings.currency; showMsg($('#setMsg'), 'Opgeslagen.', 'ok'); }
    catch (err) { showMsg($('#setMsg'), err.message); }
  };
  $('#pinBtn').onclick = pinDialog;
  const afterCat = async () => { await refreshMe(); renderAdmin('instellingen'); };
  $('#catForm').onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try { await api('POST', '/api/admin/categories', f); await afterCat(); } catch (err) { showMsg($('#catMsg'), err.message); }
  };
  body.querySelectorAll('[data-cat-toggle]').forEach(b => b.onclick = async () => {
    const c = cats.find(x => x.id === Number(b.dataset.catToggle));
    try { await api('PUT', `/api/admin/categories/${c.id}`, { active: c.active ? 0 : 1 }); await afterCat(); } catch (err) { showMsg($('#catMsg'), err.message); }
  });
  body.querySelectorAll('[data-cat-edit]').forEach(b => b.onclick = () => {
    const c = cats.find(x => x.id === Number(b.dataset.catEdit));
    openModal(`<h2>Categorie wijzigen</h2>
      <label>Naam</label><input id="ceName" value="${esc(c.name)}">
      <label>Standaard dagloon (${CURRENCY})</label><input id="ceRate" type="number" step="1" min="0" value="${c.day_rate}">
      <p class="muted">Hernoemen werkt door bij ${c.users} werker(s). Het dagloon geldt alleen als standaard voor nieuwe werkers.</p>
      <div class="msg error hidden" id="ceMsg"></div>
      <div class="actions"><button class="btn secondary" id="ceCancel">Annuleren</button><button class="btn" id="ceSave">Opslaan</button></div>`);
    $('#ceCancel').onclick = closeModal;
    $('#ceSave').onclick = async () => {
      try { await api('PUT', `/api/admin/categories/${c.id}`, { name: $('#ceName').value, day_rate: $('#ceRate').value }); closeModal(); await afterCat(); }
      catch (err) { showMsg($('#ceMsg'), err.message); }
    };
  });
}

boot();
