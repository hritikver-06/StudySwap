const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

const dbPath = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'studyswap.sqlite');
require('node:fs').mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');

db.exec(`
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  start TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  capacity INTEGER NOT NULL CHECK (capacity > 0)
);
CREATE TABLE IF NOT EXISTS session_slots (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  slot_no INTEGER NOT NULL CHECK (slot_no > 0),
  PRIMARY KEY (session_id, slot_no)
);
CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  slot_no INTEGER NOT NULL,
  alias TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id, slot_no) REFERENCES session_slots(session_id, slot_no)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_booking_per_seat
  ON bookings(session_id, slot_no) WHERE status = 'confirmed';
CREATE UNIQUE INDEX IF NOT EXISTS one_active_booking_per_alias
  ON bookings(session_id, lower(alias)) WHERE status = 'confirmed';
CREATE INDEX IF NOT EXISTS bookings_by_session ON bookings(session_id, status);
`);

const seed = [
  { id: 'S1', title: 'Algebra', start: 'Monday · 16:00', description: 'Build confidence with equations, functions and problem-solving strategies.', category: 'Mathematics', capacity: 3 },
  { id: 'S2', title: 'Resume review', start: 'Tuesday · 17:00', description: 'Get peer feedback on structure, clarity and how to present your experience.', category: 'Career skills', capacity: 2 },
  { id: 'S3', title: 'Python', start: 'Wednesday · 16:00', description: 'Practice Python fundamentals, loops, functions and clean problem-solving.', category: 'Programming', capacity: 4 }
];
const insertSession = db.prepare('INSERT OR IGNORE INTO sessions(id,title,start,description,category,capacity) VALUES(?,?,?,?,?,?)');
const insertSlot = db.prepare('INSERT OR IGNORE INTO session_slots(session_id,slot_no) VALUES(?,?)');
for (const s of seed) {
  insertSession.run(s.id, s.title, s.start, s.description, s.category, s.capacity);
  for (let i = 1; i <= s.capacity; i++) insertSlot.run(s.id, i);
}

function sessionWithCounts(id) {
  return db.prepare(`SELECT s.id,s.title,s.start,s.description,s.category,s.capacity,
    COUNT(b.id) AS booked,
    s.capacity - COUNT(b.id) AS available
    FROM sessions s LEFT JOIN bookings b ON b.session_id=s.id AND b.status='confirmed'
    WHERE s.id=? GROUP BY s.id`).get(id);
}
function listSessions() {
  return db.prepare(`SELECT s.id,s.title,s.start,s.description,s.category,s.capacity,
    COUNT(b.id) AS booked, s.capacity-COUNT(b.id) AS available
    FROM sessions s LEFT JOIN bookings b ON b.session_id=s.id AND b.status='confirmed'
    GROUP BY s.id ORDER BY s.id`).all();
}
module.exports = { db, listSessions, sessionWithCounts };
