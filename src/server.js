const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { db, listSessions, sessionWithCounts } = require('./db');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC = path.join(__dirname, '..', 'public');
const MIME = { '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg' };
const send = (res, status, body) => { res.writeHead(status, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store' }); res.end(JSON.stringify(body)); };
function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = ''; req.on('data', chunk => { raw += chunk; if (raw.length > 1e5) reject(new Error('Request body too large')); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(new Error('Request body must be valid JSON')); } });
    req.on('error', reject);
  });
}
function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'GET' && url.pathname === '/api/health') return send(res, 200, { status:'ok', service:'StudySwap API' });
  if (req.method === 'GET' && url.pathname === '/api/sessions') return send(res, 200, { sessions:listSessions() });
  const detail = url.pathname.match(/^\/api\/sessions\/([^/]+)$/);
  if (req.method === 'GET' && detail) {
    const s = sessionWithCounts(detail[1]);
    if (!s) return send(res, 404, { error:'session_not_found', message:'That study session does not exist.' });
    return send(res, 200, { session:s });
  }
  if (req.method === 'GET' && url.pathname === '/api/bookings') {
    const alias = (url.searchParams.get('alias') || '').trim();
    if (!alias) return send(res, 400, { error:'alias_required', message:'Enter your alias to view your bookings.' });
    const bookings = db.prepare(`SELECT b.id,b.session_id AS sessionId,b.alias,b.status,b.created_at AS createdAt,s.title,s.start
      FROM bookings b JOIN sessions s ON s.id=b.session_id WHERE lower(b.alias)=lower(?) AND b.status='confirmed' ORDER BY b.created_at DESC`).all(alias);
    return send(res, 200, { bookings });
  }
  if (req.method === 'POST' && url.pathname === '/api/bookings') return createBooking(req, res);
  const cancel = url.pathname.match(/^\/api\/bookings\/([^/]+)\/cancel$/);
  if (req.method === 'POST' && cancel) return cancelBooking(cancel[1], req, res);
  return send(res, 404, { error:'route_not_found', message:'The requested API route was not found.' });
}
async function createBooking(req, res) {
  let body; try { body = await readBody(req); } catch (e) { return send(res, 400, { error:'invalid_json', message:e.message }); }
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
  const alias = typeof body.alias === 'string' ? body.alias.trim() : '';
  if (!sessionId) return send(res, 400, { error:'session_id_required', message:'Choose a study session before booking.' });
  if (!alias || alias.length < 2 || alias.length > 24 || !/^[a-zA-Z0-9_-]+$/.test(alias))
    return send(res, 400, { error:'invalid_alias', message:'Use a 2–24 character alias with letters, numbers, underscores or hyphens.' });
  try {
    // BEGIN IMMEDIATE serializes writers. The seat is allocated by an INSERT...SELECT,
    // while the partial unique index is the final database-level capacity guard.
    db.exec('BEGIN IMMEDIATE');
    const session = db.prepare('SELECT id,capacity FROM sessions WHERE id=?').get(sessionId);
    if (!session) { db.exec('ROLLBACK'); return send(res, 404, { error:'session_not_found', message:'That study session does not exist.' }); }
    const duplicate = db.prepare("SELECT id FROM bookings WHERE session_id=? AND lower(alias)=lower(?) AND status='confirmed'").get(sessionId, alias);
    if (duplicate) { db.exec('ROLLBACK'); return send(res, 409, { error:'duplicate_booking', message:'This alias already has a booking for this session.' }); }
    const bookingId = randomUUID();
    const result = db.prepare(`INSERT INTO bookings(id,session_id,slot_no,alias,status)
      SELECT ?, ?, sl.slot_no, ?, 'confirmed' FROM session_slots sl
      WHERE sl.session_id=? AND NOT EXISTS (
        SELECT 1 FROM bookings b WHERE b.session_id=sl.session_id AND b.slot_no=sl.slot_no AND b.status='confirmed'
      ) ORDER BY sl.slot_no LIMIT 1`).run(bookingId, sessionId, alias, sessionId);
    if (Number(result.changes) === 0) { db.exec('ROLLBACK'); return send(res, 409, { error:'session_full', message:'This session has no places left.' }); }
    db.exec('COMMIT');
    return send(res, 201, { message:'Your place is confirmed!', booking:{ id:bookingId, sessionId, alias, status:'confirmed' }, session:sessionWithCounts(sessionId) });
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch {}
    if (String(e.message).includes('UNIQUE')) return send(res, 409, { error:'booking_conflict', message:'That place was just taken. Please refresh and try again.' });
    console.error(e); return send(res, 500, { error:'internal_error', message:'Something went wrong while creating the booking.' });
  }
}
async function cancelBooking(id, req, res) {
  let body; try { body = await readBody(req); } catch (e) { return send(res, 400, { error:'invalid_json', message:e.message }); }
  const alias = typeof body.alias === 'string' ? body.alias.trim() : '';
  if (!alias) return send(res, 400, { error:'alias_required', message:'Enter the alias used for this booking.' });
  const booking = db.prepare("SELECT id,session_id,alias FROM bookings WHERE id=? AND status='confirmed'").get(id);
  if (!booking || booking.alias.toLowerCase() !== alias.toLowerCase()) return send(res, 404, { error:'booking_not_found', message:'No active booking matched that ID and alias.' });
  db.prepare("UPDATE bookings SET status='cancelled' WHERE id=?").run(id);
  return send(res, 200, { message:'Booking cancelled. The place is available again.', booking:{ id, sessionId:booking.session_id, status:'cancelled' }, session:sessionWithCounts(booking.session_id) });
}
const server = http.createServer((req,res) => {
  if (req.url.startsWith('/api/')) { Promise.resolve(route(req,res)).catch(e => { console.error(e); if (!res.headersSent) send(res,500,{error:'internal_error',message:'Unexpected server error.'}); }); return; }
  let pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (pathname === '/') pathname = '/index.html';
  const file = path.normalize(path.join(PUBLIC, pathname));
  if (!file.startsWith(PUBLIC + path.sep)) return send(res,403,{error:'forbidden',message:'Not allowed.'});
  fs.readFile(file,(err,data) => { if (err) return send(res,404,{error:'not_found',message:'Page not found.'}); res.writeHead(200,{'Content-Type':MIME[path.extname(file)] || 'application/octet-stream'}); res.end(data); });
});
server.listen(PORT, () => console.log(`StudySwap running at http://localhost:${PORT}`));
module.exports = { server };
