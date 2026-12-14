import express from 'express';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { db, DEFAULT_SETTINGS, allCategories, categoryNames, hashPin, verifyPin } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3000;
const TZ = process.env.TZ_LOCAL || 'America/Paramaribo';
const SESSION_DAYS = 90;

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html' }));

// ---------- Hulpfuncties ----------
const dateFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
export function localDate(d = new Date()) { return dateFmt.format(d); } // YYYY-MM-DD in Suriname-tijd
const round2 = (n) => Math.round(n * 100) / 100;
const hoursBetween = (a, b) => (new Date(b) - new Date(a)) / 3600000;

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setSessionCookie(req, res, token) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader('Set-Cookie', `sid=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? '; Secure' : ''}`);
}
function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}
function publicUser(u) {
  if (!u) return null;
  const { pin_hash, ...rest } = u;
  return rest;
}
const getUser = db.prepare('SELECT * FROM users WHERE id = ?');
const getSession = db.prepare('SELECT * FROM sessions WHERE token = ?');
const touchSession = db.prepare('UPDATE sessions SET last_seen = ? WHERE token = ?');

function auth(req, res, next) {
  const token = parseCookies(req).sid;
  if (!token) return res.status(401).json({ error: 'Niet ingelogd' });
  const s = getSession.get(token);
  if (!s) return res.status(401).json({ error: 'Sessie verlopen' });
  const ageDays = (Date.now() - new Date(s.last_seen)) / 86400000;
  if (ageDays > SESSION_DAYS) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return res.status(401).json({ error: 'Sessie verlopen' });
  }
  const user = getUser.get(s.user_id);
  if (!user || !user.active) return res.status(401).json({ error: 'Account inactief' });
  touchSession.run(new Date().toISOString(), token);
  req.user = user;
  next();
}
function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Alleen voor beheerders' });
  next();
}
function num(v, fallback = null) {
  if (v === null || v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}
function getSetting(key, fallback) {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? r.value : (fallback ?? DEFAULT_SETTINGS[key]);
}
function allSettings() {
  const out = { ...DEFAULT_SETTINGS };
  for (const r of db.prepare('SELECT key, value FROM settings').all()) out[r.key] = r.value;
  return out;
}
function payRules() {
  const st = allSettings();
  return { hoursPerDay: num(st.hours_per_day, 8) || 8, breakHours: num(st.break_hours, 1) || 0, breakAfter: num(st.break_after_hours, 5) || 0 };
}
function categoryRate(cat) { const c = db.prepare('SELECT day_rate FROM categories WHERE name = ?').get(cat); return c ? c.day_rate : 0; }
const publicCategories = () => allCategories().filter(c => c.active).map(c => ({ name: c.name, day_rate: c.day_rate }));

// Simpele bescherming tegen pincodes raden
const attempts = new Map();
function loginAllowed(ip) {
  const a = attempts.get(ip);
  if (!a) return true;
  if (a.until && Date.now() < a.until) return false;
  return true;
}
function loginFailed(ip) {
  const a = attempts.get(ip) || { count: 0 };
  a.count++;
  if (a.count >= 8) { a.until = Date.now() + 10 * 60 * 1000; a.count = 0; }
  attempts.set(ip, a);
}

// ---------- Inloggen ----------
app.post('/api/login', (req, res) => {
  const ip = req.ip;
  if (!loginAllowed(ip)) return res.status(429).json({ error: 'Te veel pogingen. Probeer het over 10 minuten opnieuw.' });
  const { username, pin } = req.body || {};
  const user = db.prepare('SELECT * FROM users WHERE lower(username) = lower(?)').get(String(username || '').trim());
  if (!user || !user.active || !verifyPin(String(pin || ''), user.pin_hash)) {
    loginFailed(ip);
    return res.status(401).json({ error: 'Gebruikersnaam of pincode onjuist' });
  }
  attempts.delete(ip);
  const token = randomBytes(32).toString('hex');
  const now = new Date().toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, created_at, last_seen) VALUES (?, ?, ?, ?)').run(token, user.id, now, now);
  setSessionCookie(req, res, token);
  res.json({ user: publicUser(user) });
});
app.post('/api/logout', (req, res) => {
  const token = parseCookies(req).sid;
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});
app.get('/api/me', auth, (req, res) => {
  res.json({ user: publicUser(req.user), today: localDate(), currency: getSetting('currency'), categories: publicCategories(), settings: allSettings() });
});
app.post('/api/me/pin', auth, (req, res) => {
  const { oldPin, newPin } = req.body || {};
  if (!verifyPin(String(oldPin || ''), req.user.pin_hash)) return res.status(400).json({ error: 'Huidige pincode onjuist' });
  if (!/^\d{4,8}$/.test(String(newPin || ''))) return res.status(400).json({ error: 'Nieuwe pincode: 4 tot 8 cijfers' });
  db.prepare('UPDATE users SET pin_hash = ? WHERE id = ?').run(hashPin(newPin), req.user.id);
  res.json({ ok: true });
});

// ---------- Projecten ----------
app.get('/api/projects', auth, (req, res) => {
  res.json(db.prepare('SELECT * FROM projects WHERE active = 1 ORDER BY name').all());
});

// ---------- Diensten (klokken) ----------
const openShiftFor = db.prepare('SELECT * FROM shifts WHERE user_id = ? AND end_at IS NULL ORDER BY start_at DESC LIMIT 1');

function workerHoursByProject(workDate) {
  // Uren van werkers (gesloten diensten) per project op een dag: basis voor de verdeling van het dagloon van de aannemer.
  const rows = db.prepare(`
    SELECT s.project_id, SUM((julianday(s.end_at) - julianday(s.start_at)) * 24) AS hours
    FROM shifts s JOIN users u ON u.id = s.user_id
    WHERE s.work_date = ? AND s.end_at IS NOT NULL AND u.role = 'werker' AND s.project_id IS NOT NULL
    GROUP BY s.project_id`).all(workDate);
  return rows.filter(r => r.hours > 0);
}

function shiftRows(whereSql, params) {
  return db.prepare(`
    SELECT s.*, u.name AS user_name, u.role, u.category, u.hourly_rate, u.day_rate, p.name AS project_name
    FROM shifts s JOIN users u ON u.id = s.user_id LEFT JOIN projects p ON p.id = s.project_id
    ${whereSql} ORDER BY s.start_at DESC`).all(...params);
}

app.get('/api/status', auth, (req, res) => {
  const open = openShiftFor.get(req.user.id);
  const since = new Date(Date.now() - 21 * 86400000);
  const today = localDate();
  const recent = shiftRows('WHERE s.user_id = ? AND s.work_date >= ?', [req.user.id, localDate(since)])
    .map(s => ({ ...s, hours: s.end_at ? round2(hoursBetween(s.start_at, s.end_at)) : null }));
  const out = { open, recent, today };
  out.todayHours = round2(recent.filter(s => s.work_date === today && s.hours != null).reduce((a, s) => a + s.hours, 0));
  if (req.user.role === 'aannemer') {
    // Laatste afgesloten dag zonder ingevulde verdeling (meestal vandaag)
    const lastDay = db.prepare(`SELECT work_date FROM shifts WHERE user_id = ? AND end_at IS NOT NULL ORDER BY work_date DESC LIMIT 1`).get(req.user.id);
    if (lastDay) {
      const hours = round2(db.prepare(`SELECT SUM((julianday(end_at) - julianday(start_at)) * 24) AS h FROM shifts WHERE user_id = ? AND work_date = ? AND end_at IS NOT NULL`).get(req.user.id, lastDay.work_date).h || 0);
      const splits = db.prepare('SELECT project_id, share FROM day_splits WHERE user_id = ? AND work_date = ?').all(req.user.id, lastDay.work_date);
      out.lastDay = { work_date: lastDay.work_date, hours, hasSplit: splits.length > 0, splits: splits.map(sp => ({ project_id: sp.project_id, hours: round2(hours * sp.share) })) };
    }
  }
  res.json(out);
});

function startShift(user, body) {
  const { project_id, lat, lng, acc } = body || {};
  const la = num(lat), ln = num(lng);
  if (la === null || ln === null) return { error: 'GPS-locatie is verplicht om te starten' };
  let pid = null;
  if (user.role === 'werker') {
    pid = num(project_id);
    const p = pid && db.prepare('SELECT * FROM projects WHERE id = ? AND active = 1').get(pid);
    if (!p) return { error: 'Kies een project' };
  } else if (project_id) {
    pid = num(project_id);
  }
  const now = new Date();
  const info = db.prepare(`INSERT INTO shifts (user_id, project_id, work_date, start_at, start_lat, start_lng, start_acc)
    VALUES (?, ?, ?, ?, ?, ?, ?)`).run(user.id, pid, localDate(now), now.toISOString(), la, ln, num(acc));
  return { shift: db.prepare('SELECT * FROM shifts WHERE id = ?').get(info.lastInsertRowid) };
}
function stopShift(user, open, body) {
  const { lat, lng, acc } = body || {};
  const la = num(lat), ln = num(lng);
  if (la === null || ln === null) return { error: 'GPS-locatie is verplicht om te stoppen' };
  const now = new Date();
  const rate = user.day_rate;
  db.prepare(`UPDATE shifts SET end_at = ?, end_lat = ?, end_lng = ?, end_acc = ?, rate = ? WHERE id = ?`)
    .run(now.toISOString(), la, ln, num(acc), rate, open.id);
  return { shift: db.prepare('SELECT * FROM shifts WHERE id = ?').get(open.id) };
}

app.post('/api/shift/start', auth, (req, res) => {
  if (req.user.role === 'admin') return res.status(400).json({ error: 'Beheerders klokken niet' });
  if (openShiftFor.get(req.user.id)) return res.status(400).json({ error: 'Je hebt al een open dienst. Beëindig die eerst.' });
  const r = startShift(req.user, req.body);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ ok: true, shift: r.shift });
});

// Wisselen van project: huidige dienst stoppen en direct een nieuwe starten (één GPS-meting)
app.post('/api/shift/switch', auth, (req, res) => {
  if (req.user.role !== 'werker') return res.status(400).json({ error: 'Alleen werkers wisselen van project' });
  const open = openShiftFor.get(req.user.id);
  if (!open) return res.status(400).json({ error: 'Geen open dienst gevonden' });
  if (num(req.body?.project_id) === open.project_id) return res.status(400).json({ error: 'Je werkt al op dit project' });
  const r1 = stopShift(req.user, open, req.body);
  if (r1.error) return res.status(400).json({ error: r1.error });
  const r2 = startShift(req.user, req.body);
  if (r2.error) return res.status(400).json({ error: r2.error });
  res.json({ ok: true, shift: r2.shift });
});

app.post('/api/shift/stop', auth, (req, res) => {
  const open = openShiftFor.get(req.user.id);
  if (!open) return res.status(400).json({ error: 'Geen open dienst gevonden' });
  const r = stopShift(req.user, open, req.body);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ ok: true, shift: r.shift });
});

// Aannemer verdeelt zijn eigen uren van een dag over de projecten
app.post('/api/shift/splits', auth, (req, res) => {
  if (req.user.role !== 'aannemer') return res.status(400).json({ error: 'Alleen voor de aannemer' });
  const { work_date, splits } = req.body || {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(work_date || '')) return res.status(400).json({ error: 'Ongeldige datum' });
  const has = db.prepare('SELECT 1 FROM shifts WHERE user_id = ? AND work_date = ? AND end_at IS NOT NULL').get(req.user.id, work_date);
  if (!has) return res.status(400).json({ error: 'Geen afgesloten dienst op deze dag' });
  saveSplits(req.user.id, work_date, Array.isArray(splits) ? splits : []);
  res.json({ ok: true });
});

function saveSplits(userId, workDate, splits) {
  const clean = splits.map(s => ({ project_id: num(s.project_id), share: num(s.hours ?? s.share, 0) })).filter(s => s.project_id && s.share > 0);
  const total = clean.reduce((a, s) => a + s.share, 0);
  const del = db.prepare('DELETE FROM day_splits WHERE user_id = ? AND work_date = ?');
  const ins = db.prepare('INSERT INTO day_splits (user_id, work_date, project_id, share) VALUES (?, ?, ?, ?)');
  db.exec('BEGIN');
  try {
    del.run(userId, workDate);
    if (total > 0) for (const s of clean) ins.run(userId, workDate, s.project_id, s.share / total);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ---------- Rapport (uren en kosten) ----------
function buildReport(from, to, projectFilter) {
  const rules = payRules();
  const projects = db.prepare('SELECT * FROM projects ORDER BY name').all();
  const projName = Object.fromEntries(projects.map(p => [p.id, p.name]));
  const rows = shiftRows('WHERE s.work_date >= ? AND s.work_date <= ?', [from, to]);

  // Per persoon per dag: geklokte uren, pauze eraf, betaalde uren. De pauze wordt naar rato over de diensten van die dag verdeeld.
  const dayTotals = new Map(); // user|date -> clocked
  for (const s of rows) if (s.end_at) {
    const key = `${s.user_id}|${s.work_date}`;
    dayTotals.set(key, (dayTotals.get(key) || 0) + hoursBetween(s.start_at, s.end_at));
  }
  const paidFactor = (key) => {
    const clocked = dayTotals.get(key) || 0;
    if (clocked <= 0) return 1;
    const brk = clocked > rules.breakAfter ? Math.min(rules.breakHours, clocked) : 0;
    return (clocked - brk) / clocked;
  };

  const shifts = [];
  const aannemerDays = new Map();
  for (const s of rows) {
    const hours = s.end_at ? hoursBetween(s.start_at, s.end_at) : null;
    const dayRate = s.rate ?? s.day_rate;
    const hourRate = dayRate / rules.hoursPerDay;
    const key = `${s.user_id}|${s.work_date}`;
    const paid = hours === null ? null : round2(hours * paidFactor(key));
    const cost = paid === null ? null : round2(paid * hourRate);
    const warn = hours !== null && hours > 14 ? 'Dienst langer dan 14 uur' : (hours !== null && hours < 0.1 ? 'Dienst korter dan 6 minuten' : null);
    shifts.push({ ...s, hours: hours === null ? null : round2(hours), paid_hours: paid, hour_rate: round2(hourRate), cost, warning: warn });
    if (s.role === 'aannemer' && s.end_at) {
      const d = aannemerDays.get(key) || { user_id: s.user_id, user_name: s.user_name, work_date: s.work_date, hours: 0, paid_hours: 0, cost: 0, day_rate: dayRate, shift_ids: [] };
      d.hours += hours; d.paid_hours += paid; d.cost += cost; d.shift_ids.push(s.id);
      aannemerDays.set(key, d);
    }
  }

  // Verdeling van de aannemerkosten over projecten, naar verhouding van de uren die hij zelf opgaf
  const splitsQ = db.prepare('SELECT * FROM day_splits WHERE user_id = ? AND work_date = ?');
  const days = [];
  for (const d of aannemerDays.values()) {
    let splits = splitsQ.all(d.user_id, d.work_date).map(r => ({ project_id: r.project_id, share: r.share }));
    let source = 'ingevuld';
    if (!splits.length) {
      const wh = workerHoursByProject(d.work_date);
      const tot = wh.reduce((a, r) => a + r.hours, 0);
      if (tot > 0) { splits = wh.map(r => ({ project_id: r.project_id, share: r.hours / tot })); source = 'automatisch (naar werkersuren)'; }
      else { splits = [{ project_id: null, share: 1 }]; source = 'niet toegewezen'; }
    }
    const totShare = splits.reduce((a, sp) => a + sp.share, 0) || 1;
    const dayCost = round2(d.cost);
    const out = splits.map(sp => ({ project_id: sp.project_id, project_name: sp.project_id ? projName[sp.project_id] : 'Niet toegewezen', share: round2(sp.share / totShare * 100), hours: round2(d.paid_hours * sp.share / totShare), clocked_hours: round2(d.hours * sp.share / totShare), cost: round2(dayCost * sp.share / totShare) }));
    if (out.length) { // afrondingsverschil op het grootste aandeel zetten
      const big = out.reduce((a, b) => (b.cost > a.cost ? b : a));
      big.cost = round2(big.cost + (dayCost - out.reduce((a, sp) => a + sp.cost, 0)));
      big.share = round2(big.share + (100 - out.reduce((a, sp) => a + sp.share, 0)));
    }
    days.push({ ...d, hours: round2(d.hours), paid_hours: round2(d.paid_hours), cost: dayCost, source, splits: out });
  }

  // Samenvatting per project
  const summary = {};
  const ensure = (pid) => {
    const key = pid ?? 0;
    if (!summary[key]) summary[key] = { project_id: pid, project_name: pid ? projName[pid] : 'Niet toegewezen', hours: {}, worker_hours: 0, worker_paid_hours: 0, worker_cost: 0, aannemer_hours: 0, aannemer_cost: 0, total: 0, open_shifts: 0 };
    return summary[key];
  };
  for (const p of projects) ensure(p.id);
  for (const s of shifts) {
    if (s.role !== 'werker') continue;
    const sm = ensure(s.project_id);
    if (s.hours === null) { sm.open_shifts++; continue; }
    const cat = s.category || 'Overig';
    sm.hours[cat] = round2((sm.hours[cat] || 0) + s.paid_hours);
    sm.worker_hours = round2(sm.worker_hours + s.hours);
    sm.worker_paid_hours = round2(sm.worker_paid_hours + s.paid_hours);
    sm.worker_cost = round2(sm.worker_cost + s.cost);
  }
  for (const d of days) for (const sp of d.splits) {
    const sm = ensure(sp.project_id);
    sm.aannemer_cost = round2(sm.aannemer_cost + sp.cost);
    sm.aannemer_hours = round2(sm.aannemer_hours + sp.hours);
  }
  for (const sm of Object.values(summary)) sm.total = round2(sm.worker_cost + sm.aannemer_cost);

  let summaryList = Object.values(summary).filter(sm => sm.project_id || sm.total > 0 || sm.open_shifts > 0);
  let shiftList = shifts, dayList = days;
  if (projectFilter) {
    summaryList = summaryList.filter(sm => sm.project_id === projectFilter);
    shiftList = shifts.filter(s => s.project_id === projectFilter || (s.role === 'aannemer' && days.some(d => d.shift_ids.includes(s.id) && d.splits.some(sp => sp.project_id === projectFilter))));
    dayList = days.filter(d => d.splits.some(sp => sp.project_id === projectFilter));
  }
  const totals = summaryList.reduce((a, sm) => ({
    worker_hours: round2(a.worker_hours + sm.worker_hours), worker_paid_hours: round2(a.worker_paid_hours + sm.worker_paid_hours), worker_cost: round2(a.worker_cost + sm.worker_cost),
    aannemer_hours: round2(a.aannemer_hours + sm.aannemer_hours), aannemer_cost: round2(a.aannemer_cost + sm.aannemer_cost), total: round2(a.total + sm.total), open_shifts: a.open_shifts + sm.open_shifts,
  }), { worker_hours: 0, worker_paid_hours: 0, worker_cost: 0, aannemer_hours: 0, aannemer_cost: 0, total: 0, open_shifts: 0 });
  totals.aannemer_days = dayList.length;
  const used = new Set(shifts.filter(s => s.role === 'werker' && s.category).map(s => s.category));
  const categories = allCategories().filter(c => c.active || used.has(c.name)).map(c => c.name);
  for (const c of used) if (!categories.includes(c)) categories.push(c);
  return { from, to, projects, summary: summaryList, shifts: shiftList, aannemerDays: dayList, totals, categories, rules };
}

function rangeFromQuery(q) {
  const today = localDate();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(q.from || '') ? q.from : today.slice(0, 8) + '01';
  const to = /^\d{4}-\d{2}-\d{2}$/.test(q.to || '') ? q.to : today;
  return { from, to, project: num(q.project_id) };
}

app.get('/api/admin/report', auth, adminOnly, (req, res) => {
  const { from, to, project } = rangeFromQuery(req.query);
  res.json(buildReport(from, to, project));
});

app.get('/api/admin/export.csv', auth, adminOnly, (req, res) => {
  const { from, to, project } = rangeFromQuery(req.query);
  const r = buildReport(from, to, project);
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const fmtT = (iso) => iso ? new Intl.DateTimeFormat('nl-NL', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).format(new Date(iso)) : '';
  const CATEGORIES = r.categories;
  const lines = [['Datum', 'Naam', 'Rol', 'Categorie', 'Project', 'Start', 'Einde', 'Geklokt', 'Betaald (na pauze)', 'Dagloon', 'Kosten', 'GPS start', 'GPS einde', 'Opmerking'].map(esc).join(';')];
  for (const s of r.shifts) {
    lines.push([s.work_date, s.user_name, s.role, s.category || '', s.project_name || (s.role === 'aannemer' ? 'meerdere' : ''), fmtT(s.start_at), fmtT(s.end_at),
      s.hours ?? '', s.paid_hours ?? '', s.rate ?? '', s.cost ?? '', s.start_lat != null ? `${s.start_lat},${s.start_lng}` : '', s.end_lat != null ? `${s.end_lat},${s.end_lng}` : '', s.note || ''].map(esc).join(';'));
  }
  lines.push('');
  lines.push(['Aannemer', 'Datum', 'Project', 'Uren', 'Aandeel %', 'Kosten', 'Bron'].map(esc).join(';'));
  for (const d of r.aannemerDays) for (const sp of d.splits) lines.push([d.user_name, d.work_date, sp.project_name, sp.hours, sp.share, sp.cost, d.source].map(esc).join(';'));
  lines.push('');
  lines.push(['Project', ...CATEGORIES.map(c => `Betaalde uren ${c}`), 'Betaalde uren werkers', 'Kosten werkers', 'Uren aannemer', 'Kosten aannemer', 'Totaal'].map(esc).join(';'));
  for (const sm of r.summary) lines.push([sm.project_name, ...CATEGORIES.map(c => sm.hours[c] || 0), sm.worker_paid_hours, sm.worker_cost, sm.aannemer_hours, sm.aannemer_cost, sm.total].map(esc).join(';'));
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="uren_${from}_${to}.csv"`);
  res.send('﻿' + lines.join('\r\n'));
});

// Diensten corrigeren (vergeten uit te klokken, verkeerd project, enz.)
app.post('/api/admin/shifts', auth, adminOnly, (req, res) => {
  const { user_id, project_id, start_at, end_at, note } = req.body || {};
  const u = getUser.get(num(user_id));
  if (!u || u.role === 'admin') return res.status(400).json({ error: 'Kies een geldige werker of aannemer' });
  if (!start_at || isNaN(new Date(start_at))) return res.status(400).json({ error: 'Starttijd ongeldig' });
  if (end_at && new Date(end_at) <= new Date(start_at)) return res.status(400).json({ error: 'Eindtijd moet na de starttijd liggen' });
  const rate = end_at ? u.day_rate : null;
  const info = db.prepare(`INSERT INTO shifts (user_id, project_id, work_date, start_at, end_at, rate, note, manual) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`)
    .run(u.id, num(project_id), localDate(new Date(start_at)), new Date(start_at).toISOString(), end_at ? new Date(end_at).toISOString() : null, rate, note || null);
  res.json({ ok: true, id: info.lastInsertRowid });
});
app.put('/api/admin/shifts/:id', auth, adminOnly, (req, res) => {
  const s = db.prepare('SELECT * FROM shifts WHERE id = ?').get(num(req.params.id));
  if (!s) return res.status(404).json({ error: 'Dienst niet gevonden' });
  const u = getUser.get(s.user_id);
  const { project_id, start_at, end_at, note, rate } = req.body || {};
  const start = start_at ? new Date(start_at) : new Date(s.start_at);
  const end = end_at === null || end_at === '' ? null : (end_at ? new Date(end_at) : (s.end_at ? new Date(s.end_at) : null));
  if (isNaN(start) || (end && isNaN(end))) return res.status(400).json({ error: 'Ongeldige tijd' });
  if (end && end <= start) return res.status(400).json({ error: 'Eindtijd moet na de starttijd liggen' });
  const newRate = rate !== undefined ? num(rate) : (end ? (s.rate ?? u.day_rate) : s.rate);
  db.prepare(`UPDATE shifts SET project_id = ?, work_date = ?, start_at = ?, end_at = ?, rate = ?, note = ?, manual = 1 WHERE id = ?`)
    .run(project_id !== undefined ? num(project_id) : s.project_id, localDate(start), start.toISOString(), end ? end.toISOString() : null, newRate, note !== undefined ? (note || null) : s.note, s.id);
  res.json({ ok: true });
});
app.delete('/api/admin/shifts/:id', auth, adminOnly, (req, res) => {
  db.prepare('DELETE FROM shifts WHERE id = ?').run(num(req.params.id));
  res.json({ ok: true });
});
app.put('/api/admin/splits', auth, adminOnly, (req, res) => {
  const { user_id, work_date, splits } = req.body || {};
  if (!num(user_id) || !/^\d{4}-\d{2}-\d{2}$/.test(work_date || '')) return res.status(400).json({ error: 'Ongeldige invoer' });
  saveSplits(num(user_id), work_date, Array.isArray(splits) ? splits : []);
  res.json({ ok: true });
});

// ---------- Gebruikers ----------
app.get('/api/admin/users', auth, adminOnly, (req, res) => {
  res.json(db.prepare('SELECT * FROM users ORDER BY role, category, name').all().map(publicUser));
});
app.post('/api/admin/users', auth, adminOnly, (req, res) => {
  const { name, username, pin, role, category, hourly_rate, day_rate } = req.body || {};
  if (!name || !username) return res.status(400).json({ error: 'Naam en gebruikersnaam zijn verplicht' });
  if (!/^[a-zA-Z0-9._-]{2,30}$/.test(username)) return res.status(400).json({ error: 'Gebruikersnaam: 2-30 letters/cijfers, zonder spaties' });
  if (!/^\d{4,8}$/.test(String(pin || ''))) return res.status(400).json({ error: 'Pincode: 4 tot 8 cijfers' });
  if (!['admin', 'aannemer', 'werker'].includes(role)) return res.status(400).json({ error: 'Ongeldige rol' });
  if (role === 'werker' && !categoryNames(true).includes(category)) return res.status(400).json({ error: 'Kies een categorie' });
  try {
    const rate = day_rate !== undefined && day_rate !== '' ? num(day_rate, 0) : (role === 'werker' ? categoryRate(category) : 0);
    const info = db.prepare(`INSERT INTO users (name, username, pin_hash, role, category, hourly_rate, day_rate) VALUES (?, ?, ?, ?, ?, 0, ?)`)
      .run(name.trim(), username.trim(), hashPin(pin), role, role === 'werker' ? category : null, rate);
    res.json({ ok: true, user: publicUser(getUser.get(info.lastInsertRowid)) });
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) return res.status(400).json({ error: 'Gebruikersnaam bestaat al' });
    throw e;
  }
});
app.put('/api/admin/users/:id', auth, adminOnly, (req, res) => {
  const u = getUser.get(num(req.params.id));
  if (!u) return res.status(404).json({ error: 'Gebruiker niet gevonden' });
  const { name, category, hourly_rate, day_rate, active, pin } = req.body || {};
  if (pin !== undefined && pin !== '' && !/^\d{4,8}$/.test(String(pin))) return res.status(400).json({ error: 'Pincode: 4 tot 8 cijfers' });
  if (u.role === 'werker' && category !== undefined && category !== u.category && !categoryNames(true).includes(category)) return res.status(400).json({ error: 'Ongeldige categorie' });
  if (u.id === req.user.id && active === 0) return res.status(400).json({ error: 'Je kunt jezelf niet deactiveren' });
  db.prepare(`UPDATE users SET name = ?, category = ?, hourly_rate = ?, day_rate = ?, active = ?, pin_hash = ? WHERE id = ?`).run(
    name !== undefined ? String(name).trim() : u.name,
    u.role === 'werker' ? (category ?? u.category) : null,
    hourly_rate !== undefined ? num(hourly_rate, 0) : u.hourly_rate,
    day_rate !== undefined ? num(day_rate, 0) : u.day_rate,
    active !== undefined ? (active ? 1 : 0) : u.active,
    pin ? hashPin(pin) : u.pin_hash, u.id);
  if (active === 0) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
  res.json({ ok: true, user: publicUser(getUser.get(u.id)) });
});

// ---------- Projecten beheren ----------
app.get('/api/admin/projects', auth, adminOnly, (req, res) => res.json(db.prepare('SELECT * FROM projects ORDER BY name').all()));
app.post('/api/admin/projects', auth, adminOnly, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name) return res.status(400).json({ error: 'Naam is verplicht' });
  try { db.prepare('INSERT INTO projects (name) VALUES (?)').run(name); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ error: 'Project bestaat al' }); }
});
app.put('/api/admin/projects/:id', auth, adminOnly, (req, res) => {
  const p = db.prepare('SELECT * FROM projects WHERE id = ?').get(num(req.params.id));
  if (!p) return res.status(404).json({ error: 'Project niet gevonden' });
  const { name, active } = req.body || {};
  try {
    db.prepare('UPDATE projects SET name = ?, active = ? WHERE id = ?').run(name ? String(name).trim() : p.name, active !== undefined ? (active ? 1 : 0) : p.active, p.id);
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: 'Projectnaam bestaat al' }); }
});

// ---------- Categorieën beheren ----------
app.get('/api/admin/categories', auth, adminOnly, (req, res) => {
  const counts = Object.fromEntries(db.prepare(`SELECT category, COUNT(*) AS n FROM users WHERE role = 'werker' AND active = 1 GROUP BY category`).all().map(r => [r.category, r.n]));
  res.json(allCategories().map(c => ({ ...c, users: counts[c.name] || 0 })));
});
app.post('/api/admin/categories', auth, adminOnly, (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (!name || name.length > 40) return res.status(400).json({ error: 'Naam is verplicht (max. 40 tekens)' });
  const rate = num(req.body?.day_rate, 0);
  if (rate === null || rate < 0) return res.status(400).json({ error: 'Dagloon ongeldig' });
  const order = (db.prepare('SELECT MAX(sort_order) AS m FROM categories').get().m || 0) + 1;
  try { db.prepare('INSERT INTO categories (name, day_rate, sort_order) VALUES (?, ?, ?)').run(name, rate, order); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ error: 'Categorie bestaat al' }); }
});
app.put('/api/admin/categories/:id', auth, adminOnly, (req, res) => {
  const c = db.prepare('SELECT * FROM categories WHERE id = ?').get(num(req.params.id));
  if (!c) return res.status(404).json({ error: 'Categorie niet gevonden' });
  const { name, day_rate, active } = req.body || {};
  const newName = name !== undefined ? String(name).trim() : c.name;
  if (!newName || newName.length > 40) return res.status(400).json({ error: 'Naam is verplicht (max. 40 tekens)' });
  const rate = day_rate !== undefined ? num(day_rate) : c.day_rate;
  if (rate === null || rate < 0) return res.status(400).json({ error: 'Dagloon ongeldig' });
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE categories SET name = ?, day_rate = ?, active = ? WHERE id = ?').run(newName, rate, active !== undefined ? (active ? 1 : 0) : c.active, c.id);
    if (newName !== c.name) db.prepare('UPDATE users SET category = ? WHERE category = ?').run(newName, c.name); // hernoemen werkt door bij de werkers
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); if (String(e.message).includes('UNIQUE')) return res.status(400).json({ error: 'Categorie bestaat al' }); throw e; }
  res.json({ ok: true });
});

// ---------- Instellingen ----------
app.get('/api/admin/settings', auth, adminOnly, (req, res) => res.json(allSettings()));
app.put('/api/admin/settings', auth, adminOnly, (req, res) => {
  const body = req.body || {};
  const upd = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (body[key] === undefined) continue;
    let v = String(body[key]).trim();
    if (key === 'currency') { if (!v) return res.status(400).json({ error: 'Valuta is verplicht' }); v = v.slice(0, 5); }
    else { const n = num(v); if (n === null || n < 0) return res.status(400).json({ error: `Ongeldig getal bij ${key}` }); if (key === 'hours_per_day' && n <= 0) return res.status(400).json({ error: 'Uren per dag moet groter dan 0 zijn' }); v = String(n); }
    upd.run(key, v);
  }
  res.json({ ok: true, settings: allSettings() });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Onbekende route' }));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Er ging iets mis op de server' });
});

app.listen(PORT, () => console.log(`Aannemer Monitor draait op poort ${PORT} (tijdzone ${TZ})`));
