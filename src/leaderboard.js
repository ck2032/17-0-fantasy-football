/* Username gate and shared leaderboard.
   Shared store (window.store on the website, otherwise the Claude artifact db): players/<id> {name}, entries/<id> {p, n, t, w, a, sc, mode, rr, l}.
   Every finished season is first queued on this device, then sent; it leaves the queue only once saved. */
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const get = (k, d) => { try { return JSON.parse(localStorage.getItem('ff170.' + k)) ?? d; } catch { return mem[k] ?? d; } };
const put = (k, v) => { mem[k] = v; try { localStorage.setItem('ff170.' + k, JSON.stringify(v)); } catch {} };
const mem = {};
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
const POS = ['QB','RB','RB','WR','WR','WR','TE','D/ST','K'];
let db = null, pid = get('pid', '') || newId(), name = get('name', ''), queue = get('queue', []);
let players = null, recent = [], older = [], state = 'wait', sending = false, last = null, retry = 0;
let view = 'players', shown = 25;
const pickd = { sc: get('sc', 'std') === 'ppr' ? 'ppr' : 'std', mode: get('mode', 'open') === 'blind' ? 'blind' : 'open', run: 'first' };   // which standings are on screen
const held = new Set();                                   // seasons the server refused; kept in the queue and tried again next time
put('pid', pid);

/* ---------- username ---------- */
const clean = s => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const same = (a, b) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
const takenBy = n => players && [...players].some(([id, x]) => id !== pid && same(x, n));
function gate(note = '') {
  $('unErr').textContent = note; $('unCancel').hidden = !name || !!note; $('unGo').textContent = name ? 'Save name' : 'Start playing';
  if (!$('un').value) $('un').value = name;
  if (!$('gate').open) $('gate').showModal();
}
$('gate').addEventListener('cancel', e => { if (!name) e.preventDefault(); });
$('gate').addEventListener('close', () => { if (!name) gate(); });        // required: it cannot be dismissed without a name
$('unCancel').onclick = () => $('gate').close();
$('unForm').onsubmit = e => {
  e.preventDefault();
  const n = clean($('un').value);
  const bad = [...n].length < 2 || [...n].length > 20 ? 'Use 2 to 20 characters.' : !/^[\p{L}\p{N}\p{M} ._'’-]+$/u.test(n) ? 'Use letters, numbers, spaces and . _ - \' only.' : takenBy(n) ? 'Someone already has that name. Try another.' : '';
  if (bad) { $('unErr').textContent = bad; $('un').focus(); return; }
  name = n; put('name', n); $('un').value = ''; $('gate').close(); saveName(); draw();
};
$('rename').onclick = () => { $('un').value = name; gate(); };
async function saveName() {
  if (!db || !players || !name || state === 'readonly' || players.get(pid) === name) return;
  if (takenBy(name)) return gate('Someone already has that name. Try another.');
  try { await db.doc('players/' + pid).set({ name, t: Date.now() }); } catch (e) { refused(e); }
}

/* ---------- saving ---------- */
function refused(e) { if (e?.code === 'invalid_argument') state = 'readonly'; else if (['revoked', 'not_granted', 'capability_disabled', 'denied'].includes(e?.code)) state = 'off'; draw(); }
async function send() {
  if (sending || !db || !queue.length || state === 'readonly' || state === 'off') return;
  sending = true;
  for (let q; (q = queue.find(x => !held.has(x.id)));) {
    const { id, ...body } = q;
    try { await db.doc('entries/' + id).set({ ...body, p: pid, n: name }); }
    catch (e) { if (e?.code === 'denied') { held.add(id); continue; }                 // one refused season must not block the rest
      refused(e); if (state === 'live' || state === 'wait') setTimeout(send, Math.min(60000, 4000 * 2 ** retry++)); break; }
    retry = 0; recent.some(x => x.id === id) || recent.unshift({ id, ...body, p: pid, n: name });
    queue = queue.filter(x => x.id !== id); put('queue', queue);
  }
  sending = false; draw();
}
window.league = {
  record(e) { last = newId(); held.clear(); Object.assign(pickd, { sc: e.sc, mode: e.mode, run: e.rr ? 'rerun' : 'first' }); shown = 25; queue.push({ id: last, t: Date.now(), ...e }); put('queue', queue); draw(); send(); },
  typed: () => $('un').value, restore: v => { if (v && $('gate').open) $('un').value = v; }
};

/* ---------- reading ---------- */
const str = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
const read = d => { const x = d.data() || {}; return { id: d.id, p: str(x.p, 80), n: str(x.n, 40), t: +x.t || 0, w: Math.min(17, Math.max(0, Math.round(+x.w) || 0)), a: +x.a || 0, sc: x.sc === 'ppr' ? 'ppr' : 'std', mode: x.mode === 'blind' ? 'blind' : 'open', rr: +x.rr || 0, l: Array.isArray(x.l) ? x.l.slice(0, 9).map(s => str(s, 80)) : [] }; };
async function connect() {
  const slow = setTimeout(() => { if (state === 'wait') { state = 'slow'; draw(); } }, 10000);
  let d = null, u = null;
  try { if (window.store) ({ db: d, user: u } = await window.store() || {}); else [d, u] = await Promise.all([window.claude?.use?.('db') ?? null, window.claude?.use?.('user') ?? null]); } catch {}
  if (!d) { clearTimeout(slow); state = 'off'; return draw(); }
  const uid = await u?.id?.(); if (uid) { pid = uid; put('pid', uid); }
  if (await u?.can?.('data.write') === false) state = 'readonly';
  db = d;
  const dead = () => { clearTimeout(slow); state = 'off'; draw(); };
  let got = 0;
  const ready = snap => { if (snap.metadata.fromCache) return false; if (++got >= 2) { clearTimeout(slow); if (state === 'wait' || state === 'slow') state = 'live'; } return true; };
  let first = true;
  db.collection('players').limit(1000).onSnapshot(s => {
    players = new Map(s.docs.map(x => [x.id, str(x.data().name, 40)]).filter(x => x[1]));
    if (ready(s) && first) {
      first = false;
      if (players.has(pid) && !same(players.get(pid), name)) { name = players.get(pid); put('name', name); $('un').value = ''; if ($('gate').open) $('gate').close(); }   // known on another device
      else saveName();
      send();
    }
    draw();
  }, dead);
  let paged = false;
  db.collection('entries').orderBy('t', 'desc').limit(1000).onSnapshot(s => {
    recent = s.docs.map(read);
    if (ready(s) && !paged) { paged = true; if (recent.length === 1000) more(recent.at(-1).t); }
    draw();
  }, dead);
}
async function more(before) {                             // past the live window of 1,000: read the rest once
  try { for (;;) { const s = await db.collection('entries').where('t', '<', before).orderBy('t', 'desc').limit(1000).get(); older.push(...s.docs.map(read)); if (s.docs.length < 1000) break; before = older.at(-1).t; } } catch {}
  draw();
}

/* ---------- drawing ---------- */
const who = e => e.p === pid ? name || 'You' : players?.get(e.p) || e.n || 'Unknown player';
const rec = w => `${w}-${17 - w}`;
function all() { const m = new Map(); for (const e of [...older, ...recent, ...queue.map(q => ({ ...q, p: pid, wait: true }))]) m.set(e.id, m.has(e.id) && e.wait ? m.get(e.id) : e); return [...m.values()]; }
const board = (e, b) => e.sc === b.sc && e.mode === b.mode && (e.rr > 0) === (b.run === 'rerun');
const better = (a, b) => b.w - a.w || b.a - a.a || a.t - b.t;
function draw() {
  $('me').textContent = name ? `Playing as ${name}` : '';
  $('rename').hidden = !name;
  const every = all(), L = every.filter(e => board(e, pickd));
  for (const [id, v] of [['lbView', view], ['lbSc', pickd.sc], ['lbMode', pickd.mode], ['lbRun', pickd.run]]) for (const b of $(id).querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === v);
  $('lbNote').textContent = { wait: 'Connecting to the leaderboard…', slow: 'The leaderboard can’t be reached yet. Your seasons are kept on this device and sent when it connects.', off: window.store ? 'The shared leaderboard isn’t available right now. Your seasons are kept on this device and sent next time it is.' : 'The shared leaderboard isn’t available here, so you’re seeing only seasons from this device. Signing in to Claude may fix it.', readonly: 'You can see the leaderboard, but your access doesn’t allow saving to it. Ask the game’s owner to add you. Your seasons are kept on this device until then.', live: queue.some(x => !held.has(x.id)) ? 'Saving…' : held.size ? 'Some of your seasons haven’t been accepted by the leaderboard yet. They’re kept on this device and tried again next time you visit.' : '' }[state];
  const mine = last && every.find(e => e.id === last);
  if (mine) { const R = every.filter(e => board(e, { ...mine, run: mine.rr ? 'rerun' : 'first' })).sort(better); $('saved').textContent = mine.wait ? (state === 'live' && !held.has(mine.id) ? 'Saving to the leaderboard…' : 'Kept on this device. Not on the shared leaderboard yet.') : `On the leaderboard: #${R.indexOf(mine) + 1} of ${R.length} in ${mine.sc === 'ppr' ? 'PPR' : 'Standard'}, stats ${mine.mode === 'blind' ? 'hidden' : 'shown'}, ${mine.rr ? 'reruns' : 'new drafts'}.`; } else $('saved').textContent = '';
  if (!L.length) { $('lbBody').innerHTML = '<p>No seasons in these standings yet.</p>'; $('lbMore').hidden = true; return; }
  let n;
  if (view === 'players') {
    const m = new Map();
    for (const e of L) { const r = m.get(e.p) || m.set(e.p, { p: e.p, e, n: 0, w: 0, best: 0, perfect: 0, t: e.t }).get(e.p); r.n++; r.w += e.w; r.best = Math.max(r.best, e.w); r.perfect += e.w === 17; }
    const R = [...m.values()].sort((a, b) => b.best - a.best || b.perfect - a.perfect || b.w / b.n - a.w / a.n || a.t - b.t); n = R.length;
    $('lbBody').innerHTML = `<table><thead><tr><th>#</th><th>Player</th><th>Best</th><th>17-0s</th><th>Avg wins</th><th>Seasons</th></tr></thead><tbody>${R.slice(0, shown).map((r, i) => `<tr${r.p === pid ? ' class="mine"' : ''}><td>${i + 1}</td><td>${esc(who(r.e))}</td><td>${rec(r.best)}</td><td>${r.perfect}</td><td>${(r.w / r.n).toFixed(1)}</td><td>${r.n}</td></tr>`).join('')}</tbody></table>`;
  } else {
    const open = new Set([...$('lbBody').querySelectorAll('details[open]')].map(d => d.dataset.id));
    const R = L.sort(view === 'best' ? better : (a, b) => b.t - a.t); n = R.length;
    $('lbBody').innerHTML = `<ol>${R.slice(0, shown).map((e, i) => `<li><details data-id="${esc(e.id)}"${open.has(e.id) ? ' open' : ''}${e.p === pid ? ' class="mine"' : ''}><summary><span>${view === 'best' ? i + 1 : ''}</span><span class="who">${esc(who(e))}<small>${esc([e.rr ? `rerun ${e.rr} of same team` : '', new Date(e.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), e.wait ? 'not saved yet' : ''].filter(Boolean).join(' · '))}</small></span><span class="pts">${rec(e.w)}<small>${e.a.toFixed(1)} a week</small></span></summary><p>${e.l.map((s, j) => `<b>${POS[j]}</b> ${esc(s)}`).join('<br>')}</p></details></li>`).join('')}</ol>`;
  }
  $('lbMore').hidden = n <= shown; $('lbMore').textContent = `Show more (${n - shown} left)`;
}
$('lbView').onclick = e => { if (e.target.dataset.v) { view = e.target.dataset.v; shown = 25; draw(); } };
for (const [id, k] of [['lbSc', 'sc'], ['lbMode', 'mode'], ['lbRun', 'run']]) $(id).onclick = e => { if (e.target.dataset.v) { pickd[k] = e.target.dataset.v; shown = 25; draw(); } };
$('lbMore').onclick = () => { shown += 50; draw(); };
$('toBoard').onclick = () => $('league').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
draw(); if (!name) gate(); connect();
}
