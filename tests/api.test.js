const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'studyswap-test-'));
const dbPath = path.join(tempDir, 'test.sqlite');
let child; const port = 34000 + Math.floor(Math.random()*10000); const base = `http://127.0.0.1:${port}`;
function startServer() {
  child = spawn(process.execPath, ['src/server.js'], { cwd:path.join(__dirname,'..'), env:{...process.env, PORT:String(port), DB_PATH:dbPath}, stdio:'ignore' });
  return new Promise((resolve,reject)=>{
    const started=Date.now();
    const poll=async()=>{
      if(child.exitCode!==null) return reject(new Error('Server exited before starting'));
      try { const r=await fetch(`${base}/api/health`); if(r.ok) return resolve(); } catch {}
      if(Date.now()-started>8000) return reject(new Error('Server did not start in time'));
      setTimeout(poll,100);
    }; poll();
  });
}
async function stopServer() {
  if(!child || child.exitCode!==null) return;
  child.kill('SIGTERM'); await new Promise(resolve=>child.once('exit',resolve));
}
async function request(pathname, method='GET', body) {
  const r=await fetch(`${base}${pathname}`,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,body:await r.json()};
}

test('StudySwap API: booking rules, capacity, cancellation and persistence', async t => {
  t.after(async()=>{await stopServer();fs.rmSync(tempDir,{recursive:true,force:true});});
  await startServer();
  let r=await request('/api/health'); assert.equal(r.status,200); assert.equal(r.body.status,'ok');
  r=await request('/api/sessions'); assert.equal(r.status,200); assert.equal(r.body.sessions.length,3);
  r=await request('/api/sessions/S1'); assert.equal(r.body.session.capacity,3);
  r=await request('/api/sessions/UNKNOWN'); assert.equal(r.status,404); assert.equal(r.body.error,'session_not_found');
  r=await request('/api/bookings','POST',{sessionId:'missing',alias:'owl42'}); assert.equal(r.status,404);
  r=await request('/api/bookings','POST',{sessionId:'S3',alias:'bad alias'}); assert.equal(r.status,400);

  // Simultaneous attempts for the three S1 seats: exactly three must succeed.
  const attempts=await Promise.all(['owl42','fox17','maple8','kite21'].map(alias=>request('/api/bookings','POST',{sessionId:'S1',alias})));
  const accepted=attempts.filter(x=>x.status===201); const rejected=attempts.filter(x=>x.status===409);
  assert.equal(accepted.length,3); assert.equal(rejected.length,1); assert.equal(rejected[0].body.error,'session_full');
  const duplicate=await request('/api/bookings','POST',{sessionId:'S1',alias:accepted[0].body.booking.alias.toUpperCase()});
  assert.equal(duplicate.status,409); assert.equal(duplicate.body.error,'duplicate_booking');
  r=await request('/api/sessions/S1'); assert.equal(r.body.session.booked,3); assert.equal(r.body.session.available,0);

  // Cancel a real booking; its slot is reusable.
  const first=accepted[0].body.booking;
  r=await request(`/api/bookings/${first.id}/cancel`,'POST',{alias:first.alias}); assert.equal(r.status,200); assert.equal(r.body.session.available,1);
  r=await request('/api/bookings','POST',{sessionId:'S1',alias:first.alias}); assert.equal(r.status,201);

  // Persist a booking through a full process restart.
  r=await request('/api/bookings','POST',{sessionId:'S2',alias:'persist42'}); assert.equal(r.status,201);
  await stopServer(); await startServer();
  r=await request('/api/bookings?alias=persist42'); assert.equal(r.status,200); assert.equal(r.body.bookings.length,1);
  r=await request('/api/sessions/S2'); assert.equal(r.body.session.booked,1);
});
