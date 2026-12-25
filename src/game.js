{
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const SLOTS = ['QB','RB','RB','WR','WR','WR','TE','DST','K'];
const LABEL = p => p === 'DST' ? 'D/ST' : p;
const TEAM = {ARI:'Arizona Cardinals',ATL:'Atlanta Falcons',BAL:'Baltimore Ravens',BUF:'Buffalo Bills',CAR:'Carolina Panthers',CHI:'Chicago Bears',CIN:'Cincinnati Bengals',CLE:'Cleveland Browns',DAL:'Dallas Cowboys',DEN:'Denver Broncos',DET:'Detroit Lions',GB:'Green Bay Packers',HOU:'Houston Texans',IND:'Indianapolis Colts',JAX:'Jacksonville Jaguars',KC:'Kansas City Chiefs',LAC:'Los Angeles Chargers',LAR:'Los Angeles Rams',LV:'Las Vegas Raiders',MIA:'Miami Dolphins',MIN:'Minnesota Vikings',NE:'New England Patriots',NO:'New Orleans Saints',NYG:'New York Giants',NYJ:'New York Jets',PHI:'Philadelphia Eagles',PIT:'Pittsburgh Steelers',SEA:'Seattle Seahawks',SF:'San Francisco 49ers',TB:'Tampa Bay Buccaneers',TEN:'Tennessee Titans',WAS:'Washington Commanders'};
// earlier names: [last season used, name]
const OLD = {ARI:[[1987,'St. Louis Cardinals'],[1993,'Phoenix Cardinals']],IND:[[1983,'Baltimore Colts']],LAC:[[2016,'San Diego Chargers']],LAR:[[1994,'Los Angeles Rams'],[2015,'St. Louis Rams']],LV:[[1981,'Oakland Raiders'],[1994,'Los Angeles Raiders'],[2019,'Oakland Raiders']],NE:[[1970,'Boston Patriots']],TEN:[[1996,'Houston Oilers'],[1998,'Tennessee Oilers']],WAS:[[2019,'Washington Redskins'],[2021,'Washington Football Team']]};
// helmet colours: [shell, face mask, initials]
const HELMET = {ARI:['#97233f','#f4f4f2','#ffffff'],ATL:['#16161a','#a71930','#ffffff'],BAL:['#2b1a78','#e0b34a','#e0b34a'],BUF:['#00338d','#c60c30','#ffffff'],CAR:['#0085ca','#b4bbc0','#000000'],CHI:['#0b1f3f','#c83803','#ff8a4c'],CIN:['#fb4f14','#f4f4f2','#000000'],CLE:['#4a2410','#ff5a14','#ff8a4c'],DAL:['#b9c2c9','#f4f4f2','#002a70'],DEN:['#fb4f14','#f4f4f2','#0a1a33'],DET:['#0076b6','#b0b7bc','#ffffff'],GB:['#24513f','#ffb612','#ffb612'],HOU:['#0b2a3c','#a71930','#ffffff'],IND:['#0a3a80','#f4f4f2','#ffffff'],JAX:['#006778','#d7a22a','#ffffff'],KC:['#c8102e','#ffb612','#ffffff'],LAC:['#0080c6','#ffc20e','#000000'],LAR:['#1346a8','#ffd100','#ffd100'],LV:['#16161a','#b4bbc0','#d5dadd'],MIA:['#008e97','#fc4c02','#000000'],MIN:['#4f2683','#ffc62f','#ffc62f'],NE:['#0a2a57','#c60c30','#ffffff'],NO:['#d3bc8d','#f4f4f2','#000000'],NYG:['#123a8c','#c8102e','#ffffff'],NYJ:['#125740','#f4f4f2','#ffffff'],PHI:['#0a4d55','#a5acaf','#ffffff'],PIT:['#16161a','#ffb612','#ffb612'],SEA:['#0b2a4f','#69be28','#7ed63c'],SF:['#aa0000','#d0b27a','#ffffff'],TB:['#a50d12','#b4bbc0','#ffffff'],TEN:['#4b92db','#f4f4f2','#000000'],WAS:['#5a1414','#ffb612','#ffb612']};
const SHELL = 'M13 56C10 26 34 7 62 7C90 7 109 25 109 50L86 54C79 55 77 60 78 66L80 82C70 88 60 87 50 84L30 84C19 80 14 70 13 56Z';
const drawHelmet = ([shell, mask, ink], t) => `<svg class="helm" viewBox="6 2 114 94" aria-hidden="true"><path d="${SHELL}" fill="${shell}" stroke="#dfe7e0" stroke-width="1.5"/><text x="54" y="${t.length > 2 ? 53 : 55}" text-anchor="middle" font-size="${t.length > 2 ? 29 : 36}" fill="${ink}">${t}</text><path d="M24 34C32 18 46 12 62 12" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/><path d="M14 62C16 73 21 80 30 84L50 84C60 87 70 88 80 82L79 75C64 80 34 78 14 62Z" fill="#000" fill-opacity=".2"/><circle cx="66" cy="72" r="4" fill="#0b140f" fill-opacity=".75"/><path d="M80 62L114 59L112 80C110 89 102 92 92 90L80 79M80 70L113 69M99 61L97 90" fill="none" stroke="${mask}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const helmet = f => drawHelmet(HELMET[f], f);
window.helmets = { teams: TEAM, art: helmet, colors: HELMET, draw: drawHelmet };              // for profiles
const nameIn = (f, y) => ((OLD[f] || []).find(o => y <= o[0]) || [0, TEAM[f]])[1];
const aka = (f, d) => [...new Set(Array.from({length: 10}, (_, i) => nameIn(f, d + i)))].filter(n => n !== TEAM[f] && d < 2020 || n === 'Washington Football Team');
// weekly standard deviation = a + b * average, fitted on 1999-2025 weekly scores
const SD = {QB:[5.41,.116],RB:[3.42,.314],WR:[2.74,.389],TE:[2.42,.402],K:[2.55,.215],DST:[5.8,.2]};

const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('ff170.' + k)) ?? d; } catch { return d; } },
                set(k, v) { try { localStorage.setItem('ff170.' + k, JSON.stringify(v)); } catch {} } };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
let cells = {}, opps = {}, S, busy = false, tab = 'ALL', run = 0;
const fresh = () => ({ sc: store.get('sc', 'std') === 'ppr' ? 'ppr' : 'std', mode: store.get('mode', 'open'), cur: null, picks: Array(9).fill(null), skT: 1, skE: 1, res: null });
const val = p => p[S.sc];
const rnd = n => Math.floor(Math.random() * n);

/* ---------- season engine ---------- */
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
function gamma(k) {                                   // Marsaglia-Tsang
  if (k < 1) return gamma(k + 1) * Math.pow(1 - Math.random(), 1 / k);
  const d = k - 1/3, c = 1 / Math.sqrt(9 * d);
  for (;;) { const x = gauss(), v = (1 + c * x) ** 3; if (v > 0 && Math.log(1 - Math.random()) < .5*x*x + d - d*v + d*Math.log(v)) return d * v; }
}
function weekly(pos, mean) {                          // defenses can go negative, everyone else is right-skewed
  const sd = SD[pos][0] + SD[pos][1] * mean;
  const x = pos === 'DST' || mean <= 0 ? mean + gauss() * sd : gamma((mean / sd) ** 2) * sd * sd / mean;
  return Math.round(x * 10) / 10;
}
const total = a => Math.round(a.reduce((s, x) => s + x, 0) * 10) / 10;
function playSeason(team, sc) {
  const pool = [...opps[sc]], sched = [];
  while (sched.length < 17) sched.push(pool.splice(rnd(pool.length), 1)[0]);
  sched.sort((a, b) => a.t - b.t);
  return sched.map(o => {
    let me, op;
    do { me = team.map(p => weekly(p.p, p[sc])); op = o.l.map(p => weekly(p.p, p[sc])); } while (total(me) === total(op));
    return { f: o.f, d: o.d, l: o.l.map(p => `${p.y} ${title(p)}`), me, op, a: total(me), b: total(op) };
  });
}

/* ---------- drafting ---------- */
const open = pos => S.picks.findIndex((p, i) => !p && SLOTS[i] === pos);
const left = () => S.picks.filter(p => !p).length;
function options(key, sc = S.sc) {                    // one entry per player: his best season under the chosen scoring
  const best = new Map();
  for (const p of cells[key]) { const b = best.get(p.p + p.n); if (!b || p[sc] > b[sc]) best.set(p.p + p.n, p); }
  return [...best.values()].sort((a, b) => b[sc] - a[sc]);
}
function allDecade(sc) {                              // opponents: the best nine from every team and era that can fill all slots
  return Object.keys(cells).map(k => {
    const L = options(k, sc), l = SLOTS.map(s => L.splice(L.findIndex(p => p.p === s) >>> 0, 1)[0]), [f, d] = k.split('|');
    return { f, d: +d, l, t: l.every(Boolean) ? total(l.map(p => p[sc])) : 0 };
  }).filter(o => o.t);
}
const taken = p => S.picks.some(q => q && q.p === p.p && (p.n ? q.n === p.n : q.f === p.f && q.y === p.y));
const usable = key => options(key).some(p => open(p.p) >= 0 && !taken(p));
const keysWhere = fn => Object.keys(cells).filter(k => fn(...k.split('|')) && usable(k));

function drawReel(el, items, spin) {
  const old = el.firstElementChild?.outerHTML || '';
  if (!spin || still) { el.innerHTML = items.at(-1); el.style.transform = ''; return Promise.resolve(); }
  el.innerHTML = old + items.join('');
  const h = el.firstElementChild.offsetHeight, n = el.children.length - 1;
  const a = el.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-h * n}px)` }], { duration: 700 + n * 45, easing: 'cubic-bezier(.15,.7,.2,1)', fill: 'forwards' });
  return a.finished.catch(() => {}).then(() => { el.innerHTML = items.at(-1); a.cancel(); });
}
const teamCell = (f, d) => { const a = d ? aka(f, d) : []; return `<div class="tm">${helmet(f)}<span>${TEAM[f]}${a.length ? `<small>includes ${a.join(', ')}</small>` : ''}</span></div>`; };
const eraCell = d => `<div>${d}s</div>`;
async function spin(which) {
  if (busy || S.res) return;
  let ks = keysWhere((f, d) => which === 'team' ? d === String(S.cur.d) && f !== S.cur.f : which === 'era' ? f === S.cur.f && d !== String(S.cur.d) : true);
  if (!ks.length) return say(`No other ${which} works with your open slots.`);
  if (which === 'team') S.skT--; if (which === 'era') S.skE--;
  busy = true; const mine = ++run;
  let k;
  if (which) k = ks[rnd(ks.length)];
  else { const fs = [...new Set(ks.map(x => x.split('|')[0]))], f = fs[rnd(fs.length)]; ks = ks.filter(x => x.startsWith(f + '|')); k = ks[rnd(ks.length)]; }
  const [f, ds] = k.split('|'), d = +ds, fl = Object.keys(TEAM);
  S.cur = { f, d }; save();                           // saved before the reels stop, so a reload can't re-roll
  $('pool').hidden = true; buttons(); say('Spinning…');
  await Promise.all([
    which === 'era' ? drawReel($('rTeam'), [teamCell(f, d)]) : drawReel($('rTeam'), [...Array.from({ length: 18 }, () => teamCell(fl[rnd(32)])), teamCell(f, d)], true),
    which === 'team' ? 0 : drawReel($('rEra'), [...Array.from({ length: 26 }, () => eraCell(1970 + 10 * rnd(6))), eraCell(d)], true)]);
  if (mine !== run) return;
  busy = false; tab = 'ALL'; $('q').value = ''; render();
  $('pool').scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' });
}
function pick(p) {
  if (busy || !S.cur || taken(p)) return;
  const i = open(p.p); if (i < 0) return;
  S.picks[i] = p; S.cur = null; $('q').value = '';
  if (!left()) finish(); else { save(); render(); $('spin').focus({ preventScroll: true }); $('machine').scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' }); }
}
function finish() {
  S.rr = S.res ? (S.rr || 0) + 1 : 0;                 // how many times this same lineup has been rerun
  S.res = playSeason(S.picks, S.sc);
  const w = S.res.filter(r => r.a > r.b).length, b = store.get('rec', { n: 0, best: 0, perfect: 0 });
  store.set('rec', { n: b.n + 1, best: Math.max(b.best, w), perfect: b.perfect + (w === 17) });
  window.league?.record({ w, a: Math.round(S.res.reduce((s, r) => s + r.a, 0) / 17 * 10) / 10, sc: S.sc, mode: S.mode, rr: S.rr, l: S.picks.map(p => p.n ? `${p.n}, ${p.y} ${nameIn(p.f, p.y)}` : `${p.y} ${nameIn(p.f, p.y)}`) });
  save(); render(); $('season').scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
}
function reset() { run++; busy = false; S = fresh(); save(); idle(); render(); $('machine').scrollIntoView({ block: 'nearest' }); }

/* ---------- drawing ---------- */
const say = t => { $('msg').textContent = t; };
const rival = r => `${r.d}s ${(r.d < 2020 ? nameIn(r.f, r.d) : TEAM[r.f]).split(' ').at(-1)}`;
const n1 = x => x.toFixed(1), num = x => (x || 0).toLocaleString('en-US');
const title = p => p.n || `${nameIn(p.f, p.y)} D/ST`;
function line(p) {
  const s = p.s, a = [];
  if (p.p === 'K') { a.push(`${s.fg || 0}/${s.fga || 0} FG`, `${s.xp || 0} XP`); if (s.f50) a.push(`${s.f50} from 50+`); }
  else if (p.p === 'DST') { if (s.sk) a.push(`${s.sk} sacks`); a.push(`${s.to || 0} takeaways`); if (s.td) a.push(`${s.td} TD`); a.push(`${n1((s.pa || 0) / 10)} pts allowed/gm`); }
  else {
    if (s.py > 200) a.push(`${num(s.py)} pass yds, ${s.pt || 0} TD, ${s.i || 0} INT`);
    if (s.ry > 60 || p.p === 'RB' || s.rt) a.push(`${num(s.ry)} rush yds, ${s.rt || 0} TD`);
    if (s.rc) a.push(`${s.rc} rec, ${num(s.cy)} yds, ${s.ct || 0} TD`);
  }
  return a.join(' · ');
}
const who = (p, st) => `<span class="who">${esc(title(p))}<small>${p.n ? `${p.y} ${esc(nameIn(p.f, p.y))}` : p.y}${st ? ` · ${esc(line(p))}${p.e ? ' (est.)' : ''}` : ''}</small></span>`;
const RERUNS = 10;                                     // per lineup; the same limit is in database.rules.json
const rerunsLeft = () => Math.max(0, RERUNS - (S.rr || 0));
function buttons() {
  $('replay').disabled = busy || !rerunsLeft(); $('replay').textContent = rerunsLeft() ? `Same team, new schedule (${rerunsLeft()} left)` : 'No reruns left for this team';
  const c = S.cur && !S.res;
  $('spin').disabled = busy || !!c || !!S.res;
  $('reTeam').disabled = busy || !c || !S.skT; $('reEra').disabled = busy || !c || !S.skE;
  $('newS').disabled = busy || !(S.cur || S.res || S.picks.some(Boolean));
  $('reTeam').lastElementChild.textContent = `(${S.skT} left)`; $('reEra').lastElementChild.textContent = `(${S.skE} left)`;
  const lock = busy || !!S.cur || S.picks.some(Boolean);
  for (const [id, v] of [['scoring', S.sc], ['mode', S.mode]]) for (const b of $(id).querySelectorAll('button')) { b.setAttribute('aria-pressed', b.dataset.v === v); b.disabled = lock && b.dataset.v !== v; }
}
function drawList() {
  const show = S.mode === 'open', q = $('q').value.trim().toLowerCase();
  let L = options(`${S.cur.f}|${S.cur.d}`);
  const have = ['QB','RB','WR','TE','DST','K'].filter(p => L.some(x => x.p === p));
  $('tabs').innerHTML = ['ALL', ...have].map(p => `<button type="button" data-p="${p}" aria-pressed="${tab === p}" ${p !== 'ALL' && open(p) < 0 ? 'disabled' : ''}>${p === 'ALL' ? 'All open slots' : LABEL(p)}</button>`).join('');
  L = L.filter(p => open(p.p) >= 0 && (tab === 'ALL' || p.p === tab) && title(p).toLowerCase().includes(q));
  if (!show) L.sort((a, b) => SLOTS.indexOf(a.p) - SLOTS.indexOf(b.p) || title(a).localeCompare(title(b)));
  $('list').innerHTML = L.map(p => `<li><button type="button" data-k="${p.id}" ${taken(p) ? 'disabled' : ''}><span class="pos">${LABEL(p.p)}</span>${show ? who(p, true) : `<span class="who">${esc(title(p))}</span>`}<span class="pts">${show ? n1(val(p)) : ''}</span></button></li>`).join('') || '<li>No one matches that name.</li>';
}
function render() {
  const n = 9 - left();                              // hidden mode hides the draft list only: a drafted player's average is revealed
  buttons();
  $('slots').innerHTML = SLOTS.map((s, i) => { const p = S.picks[i]; return p ? `<li><span class="pos">${LABEL(s)}</span>${who(p)}<span class="pts">${n1(val(p))}</span></li>` : `<li class="empty"><span class="pos">${LABEL(s)}</span><span class="who">Open</span></li>`; }).join('');
  $('proj').textContent = n ? `${n1(S.picks.reduce((a, p) => a + (p ? val(p) : 0), 0))} points a week` : `${n} of 9 drafted`;
  $('pool').hidden = !S.cur || !!S.res; $('season').hidden = !S.res;
  if (S.cur && !S.res) { $('poolT').textContent = `${TEAM[S.cur.f]}, ${S.cur.d}s`; drawList(); say('Pick one player for an open slot. Points are per game in his best season there.'.replace(/ Points.*/, S.mode === 'open' ? '$&' : '')); }
  else if (S.res) say(rerunsLeft() ? 'Season complete.' : `Season complete. That was the last of ${RERUNS} reruns for this team. Start a new season to draft again.`);
  else say(n ? `${left()} slot${left() > 1 ? 's' : ''} to fill. Spin again.` : 'Hit spin to land on a team and an era.');
  if (S.res) drawSeason();
  const b = store.get('rec', null);
  $('best').textContent = b && b.n ? `Seasons played: ${b.n}. Best record: ${b.best}-${17 - b.best}. Perfect seasons: ${b.perfect}.` : '';
}
function drawSeason() {
  const R = S.res, w = R.filter(r => r.a > r.b).length, avg = R.reduce((s, r) => s + r.a, 0) / 17;
  const L = R.filter(r => r.a < r.b), worst = [...L].sort((a, b) => (a.b - a.a) - (b.b - b.a))[0];
  const tail = w === 17 ? 'Undefeated. All 17 weeks, no losses.' : L.length === 1 ? `One loss, to the ${rival(worst)} by ${n1(worst.b - worst.a)}.` : `Your closest loss was ${n1(worst.b - worst.a)} points, to the ${rival(worst)}.`;
  $('rec').innerHTML = `<strong>${w}-${17 - w}</strong><p>${esc(tail)} You averaged ${n1(avg)} points a week.</p>`;
  $('weeks').innerHTML = R.map((r, i) => `<li><details class="${r.a > r.b ? 'W' : 'L'}"><summary><span>${i + 1}</span><b>${r.a > r.b ? 'W' : 'L'}</b><span>${esc(rival(r))}</span><span class="pts">${n1(r.a)}–${n1(r.b)}</span></summary><table>${SLOTS.map((s, j) => `<tr><td>${esc(title(S.picks[j]))}</td><td>${n1(r.me[j])}</td><td>${esc(r.l[j])}</td><td>${n1(r.op[j])}</td></tr>`).join('')}</table></details></li>`).join('');
}
function idle() { drawReel($('rTeam'), ['<div>Team</div>']); drawReel($('rEra'), ['<div>Era</div>']); }

/* ---------- state ---------- */
const snap = () => ({ ...S, picks: S.picks.map(p => p && p.id) });
function save() { store.set('game', snap()); }
function load() {
  const g = window.claude?.hot?.data?.game || store.get('game', null); S = fresh();
  if (!g || !Array.isArray(g.picks)) return;
  const byId = new Map(Object.values(cells).flat().map(p => [p.id, p]));
  const picks = g.picks.map(id => id && byId.get(id));
  if (picks.some(p => p === undefined) || (g.cur && !cells[`${g.cur.f}|${g.cur.d}`])) return;
  S = { ...S, ...g, sc: g.sc === 'ppr' ? 'ppr' : 'std', picks };
}

for (const [id, k] of [['scoring', 'sc'], ['mode', 'mode']]) $(id).onclick = e => { const v = e.target.dataset.v; if (!v || !S) return; S[k] = v; store.set(k, v); save(); render(); };
$('spin').onclick = () => spin(); $('reTeam').onclick = () => spin('team'); $('reEra').onclick = () => spin('era');
$('q').oninput = drawList;
$('tabs').onclick = e => { const p = e.target.dataset.p; if (p) { tab = p; drawList(); } };
$('list').onclick = e => { const b = e.target.closest('button'); if (b && S.cur) pick(cells[`${S.cur.f}|${S.cur.d}`].find(p => p.id === b.dataset.k)); };
let sure = 0;                                          // mid-draft, ask once before throwing picks away
const calm = () => { clearTimeout(sure); sure = 0; $('newS').textContent = 'New season'; };
$('newS').onclick = () => {
  if (busy) return;
  if (S.res || sure || !S.picks.some(Boolean)) { calm(); return reset(); }
  $('newS').textContent = 'Discard draft?'; sure = setTimeout(calm, 4000);
};
$('again').onclick = reset; $('replay').onclick = () => { if (S.res && rerunsLeft()) finish(); };
const SITE = 'https://ck2032.github.io/17-0-fantasy-football/';      // where shared results point; build_site.py reads it too
function brag() {
  const w = S.res.filter(r => r.a > r.b).length;
  return [`17-0 Fantasy Football: I went ${w}-${17 - w}${w === 17 ? '. A perfect season!' : ''}${S.mode === 'blind' ? ' with stats hidden' : ''}`, S.res.map(r => r.a > r.b ? '🟩' : '🟥').join(''), '',
    ...S.picks.map((p, i) => `${LABEL(SLOTS[i])} ${title(p).replace(/ D\/ST$/, '')} (${p.y})`), '', w === 17 ? 'Can you match it?' : 'Can you beat it?'].join('\n');
}
async function copy(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch {}
  const x = document.createElement('textarea'); x.value = t; x.style.cssText = 'position:fixed;opacity:0'; document.body.append(x); x.select();      // for browsers that block the newer way
  let ok = false; try { ok = document.execCommand('copy'); } catch {} x.remove(); return ok;
}
let told = 0;
$('share').onclick = async () => {                       // phones open their share menu; computers copy the result and the link
  if (!S.res) return; const text = brag(), b = $('share');
  if (navigator.share && matchMedia('(pointer:coarse)').matches) try { await navigator.share({ text, url: SITE }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  b.textContent = await copy(`${text}\n${SITE}`) ? 'Copied. Paste it anywhere' : 'Copy failed'; b.focus({ preventScroll: true });
  clearTimeout(told); told = setTimeout(() => { b.textContent = 'Share result'; }, 2500);
};
idle(); $('spin').disabled = true;
fetch('data/players.json').then(r => { if (!r.ok) throw r.status; return r.json(); }).then(P => {
  for (const [n, p, f, d, y, g, std, ppr, s, e] of P) (cells[`${f}|${d}`] ||= []).push({ n, p, f, d, y, g, std, ppr, s, e, id: [f, y, p, n].join('|') });
  opps = { std: allDecade('std'), ppr: allDecade('ppr') };
  load(); window.league?.restore(window.claude?.hot?.data?.un); window.claude?.hot?.snapshot?.(() => ({ game: snap(), un: window.league?.typed() }));
  if (S.cur) { drawReel($('rTeam'), [teamCell(S.cur.f, S.cur.d)]); drawReel($('rEra'), [eraCell(S.cur.d)]); }
  render();
}).catch(() => say('The player data did not load. Reload the page; if you opened the file directly, run it from a local web server instead.'));
}
