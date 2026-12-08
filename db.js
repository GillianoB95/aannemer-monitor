import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'monitor.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  pin_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','aannemer','werker')),
  category TEXT,
  hourly_rate REAL NOT NULL DEFAULT 0,
  day_rate REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  project_id INTEGER REFERENCES projects(id),
  work_date TEXT NOT NULL,
  start_at TEXT NOT NULL,
  end_at TEXT,
  start_lat REAL, start_lng REAL, start_acc REAL,
  end_lat REAL, end_lng REAL, end_acc REAL,
  rate REAL,
  note TEXT,
  manual INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_shifts_date ON shifts(work_date);
CREATE INDEX IF NOT EXISTS idx_shifts_user ON shifts(user_id, end_at);
CREATE TABLE IF NOT EXISTS day_splits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  work_date TEXT NOT NULL,
  project_id INTEGER NOT NULL REFERENCES projects(id),
  share REAL NOT NULL,
  UNIQUE(user_id, work_date, project_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  last_seen TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

export const CATEGORIES = ['Vakman', 'Halfwas', 'Handlanger', 'Schilder'];
// Standaard dagloon per categorie (SRD per dag van 8 uur); per persoon aan te passen.
export const DEFAULT_CATEGORY_RATES = { Vakman: 1600, Halfwas: 1250, Handlanger: 1000, Schilder: 1750 };
// Standaardinstellingen voor de loonberekening
export const DEFAULT_SETTINGS = {
  currency: 'SRD',
  hours_per_day: '8',      // dagloon geldt voor dit aantal betaalde uren
  break_hours: '1',        // pauze per dag, eigen rekening (wordt van de geklokte uren afgetrokken)
  break_after_hours: '5',  // pauze alleen aftrekken als iemand die dag meer dan dit aantal uur heeft geklokt
  ...Object.fromEntries(Object.entries(DEFAULT_CATEGORY_RATES).map(([k, v]) => [`rate_${k}`, String(v)])),
};

export function hashPin(pin) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(String(pin), salt, 32).toString('hex');
  return `${salt}:${hash}`;
}
export function verifyPin(pin, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const check = scryptSync(String(pin), salt, 32);
  const expected = Buffer.from(hash, 'hex');
  return check.length === expected.length && timingSafeEqual(check, expected);
}

// Eerste keer: standaard admin, aannemer en de vier projecten aanmaken.
const userCount = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
if (userCount === 0) {
  const adminPin = process.env.ADMIN_PIN || '1234';
  db.prepare(`INSERT INTO users (name, username, pin_hash, role) VALUES (?, ?, ?, 'admin')`)
    .run('Beheerder', 'admin', hashPin(adminPin));
  db.prepare(`INSERT INTO users (name, username, pin_hash, role, day_rate) VALUES (?, ?, ?, 'aannemer', 5000)`)
    .run('Urrel', 'urrel', hashPin('0000'));
  const ins = db.prepare('INSERT INTO projects (name) VALUES (?)');
  for (const p of ['Project nr. 7', 'Project nr. 235', 'Project nr. 296', 'Project Resort', 'Project Dolly']) ins.run(p);
  console.log(`Eerste start: admin aangemaakt (gebruiker "admin", pincode "${adminPin}") en hoofdaannemer Urrel (gebruiker "urrel", pincode "0000"). Wijzig deze pincodes direct.`);
}
const insSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) insSetting.run(k, v);
