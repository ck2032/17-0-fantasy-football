/* Player profiles and the shared leaderboard.
   window.store() gives { db, auth }: Firebase on the website, a stand-in on the preview page.
   names/<username in lower case> holds its owner's uid, so the database itself refuses duplicates.
   players/<uid> {name, t, acct: true} is written only by a profile with an email. entries/<id> {p, n, t, w, a, sc, mode, rr, l}.
   Guests can play, but their seasons are never saved. Records without acct come from before profiles existed:
   they stay off the board until that player adds an email in the same browser.
   A profile's finished season is first queued on this device, then sent; it leaves the queue only once saved. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const get = (k, d) => { try { return JSON.parse(localStorage.getItem('ff170.' + k)) ?? d; } catch { return mem[k] ?? d; } };
const put = (k, v) => { mem[k] = v; try { localStorage.setItem('ff170.' + k, JSON.stringify(v)); } catch {} };
const mem = {};
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const POS = ['QB','RB','RB','WR','WR','WR','TE','D/ST','K'];
let db = null, auth = null, me = null, guest = get('guest', false), guestLast = false, name = get('name', ''), queue = get('queue', []);   // me: null for a new visitor, {id, email}; email is null for a player from before profiles
let players = null, recent = [], older = [], state = 'wait', sending = false, last = null, retry = 0;
let view = 'players', shown = 25;
const pickd = { sc: get('sc', 'std') === 'ppr' ? 'ppr' : 'std', mode: get('mode', 'open') === 'blind' ? 'blind' : 'open', run: 'first' };   // which standings are on screen
const held = new Set();                                   // seasons the server refused; kept in the queue and tried again next time

/* ---------- profiles ---------- */
const clean = s => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const same = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
const signed = () => !!me?.email;
const counted = p => p === me?.id && signed() || !!players?.get(p)?.acct;
const oldSeasons = () => me && !me.email ? [...older, ...recent].filter(e => e.p === me.id).length : 0;   // saved before profiles existed
const takenBy = n => players && [...players].some(([id, x]) => id !== me?.id && same(x.name, n) && (x.acct || [...older, ...recent].some(e => e.p === id)));
const TAKEN = 'Someone already has that username. If it’s yours, sign in, or open the game in the browser you used before.';
const badName = n => [...n].length < 2 || [...n].length > 20 ? 'Use 2 to 20 characters for your username.' : !/^[\p{L}\p{N}\p{M} ._'’-]+$/u.test(n) ? 'Usernames can use letters, numbers, spaces and . _ - \' only.' : takenBy(n) ? TAKEN : '';
const FAIL = { exists: 'That email already has a profile. Enter its password to sign in.', email: 'Check the email address.', weak: 'Use at least 6 characters for the password.', wrong: 'That email and password don’t match. Try again or reset the password.', many: 'Too many tries. Wait a few minutes and try again.', network: 'No connection. Check your internet and try again.', off: 'Profiles aren’t switched on yet. You can play as a guest for now.' };
let form = 'new', busy = false, sure = false;
function gate(kind, note = '') {
  form = kind; sure = false;
  const n = oldSeasons(), keep = n && name;
  $('gateT').textContent = { new: keep ? `Keep your seasons, ${name}` : 'Create your profile', in: 'Sign in', forgot: 'Reset your password', me: 'Your profile', name: 'Pick a username' }[kind];
  $('gateP').textContent = { new: keep ? `Add an email to put your ${n} saved season${n > 1 ? 's' : ''} back on the leaderboard and play on any device.` : 'Your seasons count on the leaderboard, on any device. Other players see only your username and photo.', in: 'Use the email you made your profile with.', forgot: 'Enter your email and we’ll send a link to choose a new password.', me: me?.email ? `Signed in as ${me.email}. Other players see only your username and photo.` : '', name: 'This is the name shown on the leaderboard.' }[kind];
  const has = { em: 'new in forgot', un: 'new me name', pw: 'new in' };
  for (const k in has) { const on = has[k].split(' ').includes(kind); $(k + 'F').hidden = !on; $(k).required = on; }
  $('pw').autocomplete = kind === 'new' ? 'new-password' : 'current-password'; $('pwHint').hidden = kind !== 'new';
  $('unGo').textContent = { new: 'Create profile', in: 'Sign in', forgot: 'Send reset link', me: 'Save username', name: 'Save username' }[kind];
  $('toIn').hidden = !['new', 'forgot'].includes(kind); $('toNew').hidden = kind !== 'in'; $('toForgot').hidden = kind !== 'in';
  $('asGuest').hidden = signed() || !['new', 'in'].includes(kind); $('signOut').hidden = !signed();
  $('unCancel').hidden = $('stats').hidden = $('phF').hidden = kind !== 'me'; if (kind === 'me') { stats(); if (!$('gate').open) { $('phPick').hidden = true; $('phEdit').setAttribute('aria-expanded', 'false'); $('phMsg').textContent = ''; } photo(); }
  if (!$('un').value && kind !== 'in') $('un').value = name;
  $('unErr').textContent = note; $('gateN').textContent = window.store?.note || '';
  if (!$('gate').open) $('gate').showModal();
}
const settled = () => signed() ? !!name : guest;
const shut = () => { $('pw').value = ''; $('un').value = ''; if ($('gate').open) $('gate').close(); draw(); };
$('gate').addEventListener('cancel', e => { if (!settled()) e.preventDefault(); });
$('gate').addEventListener('close', () => { if (!settled()) gate(signed() ? 'name' : form); });      // the first visit needs a choice: profile or guest
$('unCancel').onclick = shut;
$('toIn').onclick = () => gate('in'); $('toNew').onclick = () => gate('new'); $('toForgot').onclick = () => gate('forgot');
$('asGuest').onclick = () => { guest = true; put('guest', true); shut(); };
$('signOut').onclick = async () => {
  const left = queue.some(q => q.u === me.id);
  if (left && !sure) { $('unErr').textContent = 'Some seasons haven’t been saved yet. They’ll be sent when you next sign in here. Press Sign out again to continue.'; sure = true; return; }
  try { await auth.signOut(); } catch { $('unErr').textContent = FAIL.network; return; }
  me = null; setName(''); guest = false; put('guest', false); $('em').value = ''; shut(); if (!$('gate').open) gate('in');
};
$('showPw').onchange = e => { $('pw').type = e.target.checked ? 'text' : 'password'; };
const setName = n => { name = n; put('name', n); };
$('unForm').onsubmit = async e => {
  e.preventDefault(); if (busy) return;
  const n = clean($('un').value), em = $('em').value.trim(), pw = $('pw').value, say = (t, f) => { $('unErr').textContent = t; if (f) $(f).focus(); };
  if (!$('emF').hidden && !/^\S+@\S+\.\S+$/.test(em)) return say(FAIL.email, 'em');
  if (!$('unF').hidden && badName(n)) return say(badName(n), 'un');
  if (!$('pwF').hidden && pw.length < 6) return say(form === 'new' ? FAIL.weak : FAIL.wrong, 'pw');
  if (form !== 'me' && form !== 'name' && !auth) return say(state === 'off' ? 'Profiles can’t be reached right now. You can play as a guest for now.' : 'Still connecting. Try again in a moment.');
  if (form === 'new' && !players) return say('Still connecting. Try again in a moment.');
  const old = oldSeasons();
  if (form === 'in' && old && !sure) { sure = true; return say(`This browser has ${old} saved season${old > 1 ? 's' : ''}${name ? ` as ${name}` : ''}. Signing in to a different profile leaves them behind for good. To keep them, create a profile here instead. Press Sign in again to go ahead.`); }
  busy = true; $('unGo').disabled = true; $('unErr').textContent = '';
  try {
    if (form === 'forgot') { await auth.reset(em); gate('in', 'If that email has a profile, a reset link is on its way. Check your spam folder too.'); return; }
    if (form === 'new') { me = await auth.create(em, pw); setName(n); const ok = await saveName(); if (ok !== true) { setName(''); $('pw').value = ''; return gate('name', ok ? TAKEN : 'Your profile is ready, but the username couldn’t be saved. Try again.'); } }
    else if (form === 'in') { me = await auth.signIn(em, pw); setName(players?.get(me.id)?.name || ''); if (players && !name) { $('pw').value = ''; return gate('name'); } }
    else { const was = name; setName(n); const ok = await saveName(); if (ok !== true) { setName(was); return say(ok ? TAKEN : 'Your username couldn’t be saved. Try again.', 'un'); } }
    held.clear(); shut(); send();
  } catch (x) { if (x?.code === 'exists') gate('in', FAIL.exists); else say(FAIL[x?.code] || 'Something went wrong. Try again.'); }
  finally { busy = false; $('unGo').disabled = false; }
};
const openProfile = () => { $('un').value = ''; gate(signed() ? 'me' : 'new'); };
$('acct').onclick = $('rename').onclick = $('join').onclick = openProfile;
const nameKey = n => n.toLowerCase().replaceAll('.', ',');      // must match database.rules.json, which allows one owner per key
async function saveName() {                                // true, false, or 'taken'
  if (!db || !signed() || !name) return false;
  const r = players?.get(me.id), k = nameKey(name), was = r?.acct ? nameKey(r.name) : k;
  if (r?.acct && r.name === name) return true;
  try {
    const w = { ['players/' + me.id]: { name, t: Date.now(), acct: true } }, owner = await db.value('names/' + k);
    if (owner && owner !== me.id) return 'taken';
    if (!owner) w['names/' + k] = me.id;
    if (was !== k && await db.value('names/' + was) === me.id) w['names/' + was] = null;      // free the old username
    await db.update(w); players?.set(me.id, { name, acct: true }); return true;
  } catch { try { const o = await db.value('names/' + k); return o && o !== me.id ? 'taken' : false; } catch { return false; } }
}
async function holdName() {                                // profiles made before usernames were locked in the database
  const r = players?.get(me.id); if (!r?.acct) return;
  try { if (!await db.value('names/' + nameKey(r.name))) await db.update({ ['names/' + nameKey(r.name)]: me.id }); } catch {}
}
/* ---------- profile photos ----------
   photos/<uid> is a team code such as 'DAL' or a small JPEG data URL. Loaded one player at a time, only when shown. */
const pics = new Map();
const SHADOW = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="15" r="7.5"/><path d="M5 40C5 29 11 25 20 25S35 29 35 40Z"/></svg>';
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+\/]+=*$/;
let due = 0;
const later = () => { due ||= setTimeout(() => { due = 0; draw(); }, 60); };
function face(p) {
  if (p && db && !pics.has(p)) { pics.set(p, null); db.value('photos/' + p).then(v => { if (v && !pics.get(p)) { pics.set(p, v); later(); } }, () => {}); }
  const v = pics.get(p), team = window.helmets?.teams[v];
  return `<span class="av${team ? ' tm' : ''}">${team ? window.helmets.art(v) : typeof v === 'string' && JPEG.test(v) ? `<img src="${v}" alt="">` : SHADOW}</span>`;
}
async function setPhoto(v) {
  if (busy || !signed()) return; busy = true; $('phMsg').textContent = 'Saving…';
  try { await db.update({ ['photos/' + me.id]: v }); pics.set(me.id, v); $('phMsg').textContent = v ? 'Photo saved.' : 'Photo removed.'; $('phPick').hidden = true; $('phEdit').setAttribute('aria-expanded', 'false'); $('phEdit').focus(); }
  catch { $('phMsg').textContent = 'Your photo couldn’t be saved. Try again.'; }
  busy = false; photo(); draw();
}
function photo() {
  $('phNow').innerHTML = face(me?.id); $('phOff').hidden = !pics.get(me?.id);
  if (!$('phTeams').children.length && window.helmets) $('phTeams').innerHTML = Object.entries(window.helmets.teams).map(([f, n]) => `<button type="button" data-f="${f}" aria-label="${n}" title="${n}">${window.helmets.art(f)}</button>`).join('');
  for (const b of $('phTeams').children) b.setAttribute('aria-pressed', b.dataset.f === pics.get(me?.id));
}
async function shrink(file) {                              // square, 160px, re-drawn: this also drops location and other hidden details
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url; await img.decode();
    const s = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement('canvas'); c.width = c.height = 160;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 160, 160); x.imageSmoothingQuality = 'high';
    x.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 160, 160);
    for (const q of [.85, .7, .5, .3]) { const d = c.toDataURL('image/jpeg', q); if (d.length <= 20000 && JPEG.test(d)) return d; }
  } finally { URL.revokeObjectURL(url); }
  throw 0;
}
$('phEdit').onclick = () => { const o = $('phPick').hidden = !$('phPick').hidden; $('phEdit').setAttribute('aria-expanded', !o); $('phMsg').textContent = ''; };
$('phTeams').onclick = e => { const b = e.target.closest('button'); if (b) setPhoto(b.dataset.f); };
$('phOff').onclick = () => setPhoto(null);
$('phUp').onclick = () => $('phFile').click();
$('phFile').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  let d; try { d = await shrink(f); } catch { $('phMsg').textContent = 'That file couldn’t be opened as a picture. Try a JPG or PNG.'; return; }
  setPhoto(d);
};
function stats() {
  const own = signed() ? all().filter(e => e.p === me.id) : [], col = ['open', 'blind'].map(m => own.filter(e => e.mode === m));
  const cell = f => col.map(L => `<td>${L.length ? f(L) : '–'}</td>`).join('');
  $('stats').innerHTML = `<thead><tr><th>Your stats</th><th>Shown</th><th>Hidden</th></tr></thead><tbody><tr><th>17-0 seasons</th>${cell(L => L.filter(e => e.w === 17).length)}</tr><tr><th>Highest PPG season</th>${cell(L => { const b = L.reduce((x, e) => e.a > x.a ? e : x); return `${b.a.toFixed(1)}<small>${b.sc === 'ppr' ? 'PPR' : 'Standard'}<br>${rec(b.w)}</small>`; })}</tr><tr><th>Overall record</th>${cell(L => { const w = L.reduce((x, e) => x + e.w, 0); return `${w}-${17 * L.length - w}<small>${L.length} season${L.length > 1 ? 's' : ''}</small>`; })}</tr></tbody>`;
}

/* ---------- saving ---------- */
const waiting = () => signed() ? queue.filter(q => q.u === me.id) : [];
async function send() {
  if (sending || !db || !name || !waiting().length || state === 'off') return;
  sending = true;
  const ok = await saveName();
  if (ok === 'taken') { setName(''); gate('name', TAKEN); }
  else if (ok) for (let q; (q = waiting().find(x => !held.has(x.id)));) {
    const { id, u, ...body } = q;
    try { await db.doc('entries/' + id).set({ ...body, p: u, n: name }); }
    catch (e) { if (e?.code === 'denied') { held.add(id); continue; }                 // one refused season must not block the rest
      setTimeout(send, Math.min(60000, 4000 * 2 ** retry++)); break; }
    retry = 0; recent.some(x => x.id === id) || recent.unshift({ id, ...body, p: u, n: name });
    queue = queue.filter(x => x.id !== id); put('queue', queue);
  } else setTimeout(send, Math.min(60000, 4000 * 2 ** retry++));
  sending = false; draw();
}
window.league = {
  record(e) {
    last = newId(); held.clear(); Object.assign(pickd, { sc: e.sc, mode: e.mode, run: e.rr ? 'rerun' : 'first' }); shown = 25;
    if (signed()) { guestLast = false; queue.push({ id: last, u: me.id, t: Date.now(), ...e }); put('queue', queue); } else guestLast = true;   // a guest's season is never kept
    draw(); send();
  },
  typed: () => $('un').value, restore: v => { if (v && $('gate').open) $('un').value = v; }
};

/* ---------- reading ---------- */
const str = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
const read = d => { const x = d.data() || {}; return { id: d.id, p: str(x.p, 80), n: str(x.n, 40), t: +x.t || 0, w: Math.min(17, Math.max(0, Math.round(+x.w) || 0)), a: +x.a || 0, sc: x.sc === 'ppr' ? 'ppr' : 'std', mode: x.mode === 'blind' ? 'blind' : 'open', rr: +x.rr || 0, l: Array.isArray(x.l) ? x.l.slice(0, 9).map(s => str(s, 80)) : [] }; };
async function connect() {
  const slow = setTimeout(() => { if (state === 'wait') { state = 'slow'; draw(); } }, 10000);
  const dead = () => { clearTimeout(slow); state = 'off'; draw(); };
  let s = null; try { s = await window.store?.(); } catch {}
  if (!s) { dead(); if (!guest) gate('new'); return; }
  db = s.db; auth = s.auth; me = auth.me();
  if (me) { let ch = false; for (const q of queue) if (!q.u) { q.u = me.id; ch = true; } if (ch) put('queue', queue); }        // seasons queued before profiles existed
  if (!signed() && !guest) gate('new');
  draw();
  let got = 0;
  const ready = () => { if (++got >= 2) { clearTimeout(slow); if (state === 'wait' || state === 'slow') state = 'live'; } };
  let first = true, paged = false;
  db.collection('players').limit(5000).onSnapshot(s => {
    players = new Map(s.docs.map(x => [x.id, { name: str(x.data().name, 40), acct: x.data().acct === true }]).filter(x => x[1].name));
    ready();
    const mine = me && players.get(me.id);
    if (mine && !busy) setName(mine.name);
    if (first) { first = false; if (signed()) { if (!name) gate('name'); else { players.get(me.id)?.acct ? holdName() : saveName().then(ok => { if (ok === 'taken') { setName(''); gate('name', TAKEN); } }); send(); } } }
    if ($('gate').open && form === 'new' && !$('un').value) $('un').value = name;
    draw();
  }, dead);
  db.collection('entries').orderBy('t', 'desc').limit(1000).onSnapshot(s => {
    recent = s.docs.map(read); ready();
    if (!paged) { paged = true; if (recent.length === 1000) more(recent.at(-1).t); if ($('gate').open && form === 'new' && !busy) gate('new', $('unErr').textContent); }
    draw();
  }, dead);
}
async function more(before) {                             // past the live window of 1,000: read the rest once
  try { for (;;) { const s = await db.collection('entries').where('t', '<', before).orderBy('t', 'desc').limit(1000).get(); older.push(...s.docs.map(read)); if (s.docs.length < 1000) break; before = older.at(-1).t; } } catch {}
  draw();
}

/* ---------- drawing ---------- */
const who = e => e.p === me?.id ? name || 'You' : players?.get(e.p)?.name || e.n || 'Unknown player';
const rec = w => `${w}-${17 - w}`;
function all() { const m = new Map(); for (const e of [...older, ...recent, ...waiting().map(q => ({ ...q, p: q.u, wait: true }))].filter(e => counted(e.p))) m.set(e.id, m.has(e.id) && e.wait ? m.get(e.id) : e); return [...m.values()]; }
const board = (e, b) => e.sc === b.sc && e.mode === b.mode && (e.rr > 0) === (b.run === 'rerun');
const better = (a, b) => b.w - a.w || b.a - a.a || a.t - b.t;
function draw() {
  $('me').textContent = signed() ? name && `Playing as ${name}` : 'Playing as a guest';
  $('rename').textContent = $('acct').textContent = signed() ? 'Profile' : 'Create profile';
  if ($('gate').open && form === 'me') { stats(); photo(); }
  const every = all(), L = every.filter(e => board(e, pickd));
  for (const [id, v] of [['lbView', view], ['lbSc', pickd.sc], ['lbMode', pickd.mode], ['lbRun', pickd.run]]) for (const b of $(id).querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === v);
  const off = oldSeasons();
  $('lbNote').textContent = { wait: 'Connecting to the leaderboard…', slow: 'The leaderboard can’t be reached yet.', off: 'The shared leaderboard isn’t available right now.', live: '' }[state] || (off ? `Your ${off} saved season${off > 1 ? 's' : ''}${name ? ` as ${name}` : ''} will be back on the leaderboard once you create a profile in this browser.` : !waiting().length ? '' : waiting().some(x => !held.has(x.id)) ? 'Saving…' : 'Some of your seasons haven’t been accepted by the leaderboard yet. They’re kept on this device and tried again next time you visit.');
  $('join').hidden = !guestLast || signed();
  const mine = last && every.find(e => e.id === last);
  if (mine) { const R = every.filter(e => board(e, { ...mine, run: mine.rr ? 'rerun' : 'first' })).sort(better); $('saved').textContent = mine.wait ? (state === 'live' && !held.has(mine.id) ? 'Saving to the leaderboard…' : 'Kept on this device. Not on the shared leaderboard yet.') : `On the leaderboard: #${R.indexOf(mine) + 1} of ${R.length} in ${mine.sc === 'ppr' ? 'PPR' : 'Standard'}, stats ${mine.mode === 'blind' ? 'hidden' : 'shown'}, ${mine.rr ? 'reruns' : 'new drafts'}.`; } else $('saved').textContent = last && guestLast ? 'Guest season: it won’t appear on the leaderboard. Create a profile and your next ones will.' : '';
  if (!L.length) { $('lbBody').innerHTML = '<p>No seasons in these standings yet.</p>'; $('lbMore').hidden = true; return; }
  let n;
  if (view === 'players') {
    const m = new Map();
    for (const e of L) { const r = m.get(e.p) || m.set(e.p, { p: e.p, e, n: 0, w: 0, best: 0, perfect: 0, t: e.t }).get(e.p); r.n++; r.w += e.w; r.best = Math.max(r.best, e.w); r.perfect += e.w === 17; }
    const R = [...m.values()].sort((a, b) => b.best - a.best || b.perfect - a.perfect || b.w / b.n - a.w / a.n || a.t - b.t); n = R.length;
    $('lbBody').innerHTML = `<table><thead><tr><th>#</th><th>Player</th><th>Best</th><th>17-0s</th><th>Avg wins</th><th>Seasons</th></tr></thead><tbody>${R.slice(0, shown).map((r, i) => `<tr${r.p === me?.id ? ' class="mine"' : ''}><td>${i + 1}</td><td><span class="nm">${face(r.p)}<span>${esc(who(r.e))}</span></span></td><td>${rec(r.best)}</td><td>${r.perfect}</td><td>${(r.w / r.n).toFixed(1)}</td><td>${r.n}</td></tr>`).join('')}</tbody></table>`;
  } else {
    const open = new Set([...$('lbBody').querySelectorAll('details[open]')].map(d => d.dataset.id));
    const R = L.sort(view === 'best' ? better : (a, b) => b.t - a.t); n = R.length;
    $('lbBody').innerHTML = `<ol>${R.slice(0, shown).map((e, i) => `<li><details data-id="${esc(e.id)}"${open.has(e.id) ? ' open' : ''}${e.p === me?.id ? ' class="mine"' : ''}><summary><span>${view === 'best' ? i + 1 : ''}</span>${face(e.p)}<span class="who">${esc(who(e))}<small>${esc([e.rr ? `rerun ${e.rr} of same team` : '', new Date(e.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), e.wait ? 'not saved yet' : ''].filter(Boolean).join(' · '))}</small></span><span class="pts">${rec(e.w)}<small>${e.a.toFixed(1)} a week</small></span></summary><p>${e.l.map((s, j) => `<b>${POS[j]}</b> ${esc(s)}`).join('<br>')}</p></details></li>`).join('')}</ol>`;
  }
  $('lbMore').hidden = n <= shown; $('lbMore').textContent = `Show more (${n - shown} left)`;
}
$('lbView').onclick = e => { if (e.target.dataset.v) { view = e.target.dataset.v; shown = 25; draw(); } };
for (const [id, k] of [['lbSc', 'sc'], ['lbMode', 'mode'], ['lbRun', 'run']]) $(id).onclick = e => { if (e.target.dataset.v) { pickd[k] = e.target.dataset.v; shown = 25; draw(); } };
$('lbMore').onclick = () => { shown += 50; draw(); };
$('toBoard').onclick = () => $('league').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
draw(); connect();
}
