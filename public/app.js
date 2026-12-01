const $ = (selector) => document.querySelector(selector);
let sessions = [];
let activeFilter = 'All';
const icons = { Mathematics: { icon:'∑', cls:'math' }, 'Career skills': { icon:'✧', cls:'career' }, Programming: { icon:'⌘', cls:'code' } };
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function toast(message, type='success') {
  const el = document.createElement('div'); el.className = `toast ${type}`; el.textContent = message; $('#toast-region').append(el);
  setTimeout(() => el.remove(), 3600);
}
async function api(url, options={}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type':'application/json', ...(options.headers || {}) } });
  let data; try { data = await response.json(); } catch { data = { message:'The server returned an unreadable response.' }; }
  if (!response.ok) { const error = new Error(data.message || 'Request failed.'); error.status=response.status; error.code=data.error; throw error; }
  return data;
}
async function loadSessions() {
  $('#session-grid').innerHTML = '<div class="loading-card">Loading your sessions<span class="loader"></span></div>';
  try {
    const data = await api('/api/sessions'); sessions = data.sessions;
    $('#stat-sessions').textContent = sessions.length;
    $('#stat-seats').textContent = sessions.reduce((sum,s)=>sum+s.available,0);
    $('#session-count').textContent = sessions.length;
    renderSessions();
  } catch (e) { $('#session-grid').innerHTML = `<div class="empty-state">${escapeHtml(e.message)} Please refresh to try again.</div>`; }
}
function renderSessions() {
  const term = $('#search-input').value.trim().toLowerCase();
  const visible = sessions.filter(s => (activeFilter==='All' || s.category===activeFilter) && `${s.title} ${s.description} ${s.category}`.toLowerCase().includes(term));
  if (!visible.length) { $('#session-grid').innerHTML='<div class="empty-state">No sessions match that search. Try another topic.</div>'; return; }
  $('#session-grid').innerHTML = visible.map(s => {
    const icon = icons[s.category] || {icon:'✦',cls:'math'}; const full = s.available===0; const percent = Math.round(s.booked/s.capacity*100);
    return `<article class="session-card"><div class="card-top"><div class="subject-icon ${icon.cls}">${icon.icon}</div><span class="category-tag">${escapeHtml(s.category)}</span></div><h3>${escapeHtml(s.title)}</h3><p class="description">${escapeHtml(s.description)}</p><div class="session-time">◷ <span>${escapeHtml(s.start)}</span></div><div class="seat-row"><div class="seat-text"><strong>${s.available}</strong> of ${s.capacity} seats left<div class="seat-track"><div class="seat-fill ${full?'full':''}" style="width:${percent}%"></div></div></div><span class="seat-text">${full?'Full':`${percent}% booked`}</span></div><div class="card-actions"><button class="book-btn" data-book="${s.id}" ${full?'disabled':''}>${full?'Session full':'Book a seat'} ${full?'':'→'}</button><button class="detail-btn" data-detail="${s.id}">Details</button></div></article>`;
  }).join('');
  $('#session-grid').querySelectorAll('[data-book]').forEach(btn=>btn.addEventListener('click',()=>openBooking(btn.dataset.book)));
  $('#session-grid').querySelectorAll('[data-detail]').forEach(btn=>btn.addEventListener('click',()=>showDetails(btn.dataset.detail)));
}
function openBooking(id) {
  const s=sessions.find(x=>x.id===id); if(!s || !s.available) return;
  $('#dialog-title').textContent=`Join ${s.title}`; $('#dialog-description').textContent='One small step toward a bigger goal.';
  $('#dialog-session').textContent=`${s.start}  ·  ${s.available} ${s.available===1?'seat':'seats'} remaining`;
  $('#booking-session-id').value=id; $('#booking-alias').value=''; $('#booking-dialog').showModal();
  setTimeout(()=>$('#booking-alias').focus(),80);
}
async function showDetails(id) {
  try {
    const {session:s}=await api(`/api/sessions/${encodeURIComponent(id)}`);
    $('#details-title').textContent=s.title; $('#details-description').textContent=s.description;
    $('#details-meta').textContent=`${s.category}  ·  ${s.start}  ·  ${s.available} of ${s.capacity} seats available`;
    const book=$('#details-book'); book.disabled=s.available===0; book.textContent=s.available===0?'Session full':'Book this session →';
    book.onclick=()=>{$('#session-details-dialog').close();openBooking(s.id);};
    $('#session-details-dialog').showModal();
  } catch(e){toast(e.message,'error');}
}
$('#booking-form').addEventListener('submit', async event => {
  event.preventDefault(); const button=event.currentTarget.querySelector('button[type="submit"]'); button.disabled=true; button.textContent='Confirming…';
  try {
    const data=await api('/api/bookings',{method:'POST',body:JSON.stringify({sessionId:$('#booking-session-id').value,alias:$('#booking-alias').value.trim()})});
    $('#booking-dialog').close(); toast(data.message,'success'); await loadSessions(); $('#lookup-alias').value=data.booking.alias; await lookupBookings(data.booking.alias);
  } catch(e) { toast(e.message,e.status===409?'error':'error'); }
  finally {button.disabled=false;button.innerHTML='Confirm my place <span>→</span>';}
});
async function lookupBookings(alias) {
  const target=$('#booking-results'); target.innerHTML='<div class="loading-card">Finding your bookings<span class="loader"></span></div>';
  try {
    const data=await api(`/api/bookings?alias=${encodeURIComponent(alias)}`);
    if(!data.bookings.length){target.innerHTML='<div class="empty-bookings"><span>▤</span><div><strong>No active bookings found</strong><p>Check the alias and try again.</p></div></div>';return;}
    target.innerHTML=data.bookings.map(b=>`<div class="booking-item"><div><strong>${escapeHtml(b.title)}</strong><p>${escapeHtml(b.start)} · Alias: ${escapeHtml(b.alias)}</p></div><button class="cancel-btn" data-cancel="${escapeHtml(b.id)}">Cancel booking</button></div>`).join('');
    target.querySelectorAll('[data-cancel]').forEach(btn=>btn.addEventListener('click',()=>cancelBooking(btn.dataset.cancel,alias,btn)));
  } catch(e){target.innerHTML=`<div class="empty-bookings"><span>!</span><div><strong>${escapeHtml(e.message)}</strong></div></div>`;}
}
async function cancelBooking(id,alias,button) {
  if(!confirm('Cancel this booking? The seat will become available again.')) return;
  button.disabled=true;
  try {const data=await api(`/api/bookings/${encodeURIComponent(id)}/cancel`,{method:'POST',body:JSON.stringify({alias})});toast(data.message,'success');await loadSessions();await lookupBookings(alias);}
  catch(e){toast(e.message,'error');button.disabled=false;}
}
$('#lookup-form').addEventListener('submit',event=>{event.preventDefault();const alias=$('#lookup-alias').value.trim();if(alias)lookupBookings(alias);});
$('#search-input').addEventListener('input',renderSessions);
document.querySelectorAll('[data-filter]').forEach(btn=>btn.addEventListener('click',()=>{activeFilter=btn.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.classList.toggle('active',x===btn));renderSessions();}));
$('#refresh-btn').addEventListener('click',loadSessions);
loadSessions();
