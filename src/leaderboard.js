/* Player profiles and the shared leaderboard.
   window.store() gives { db, auth }: Firebase on the website, a stand-in on the preview page.
   names/<username in lower case> holds its owner's uid, so the database itself refuses duplicates.
   players/<uid> {name, t, acct: true} is written only by a profile with an email. entries/<id> {p, n, t, w, a, sc, mode, rr, l, s, r}.
   rank/<standings>/<uid> holds a player's running totals. A season and its effect on the totals are saved together, and the
   database rules check the sum. s and r (entries) and k (rank) are sort keys, so a visit loads only the rows on screen.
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
let mineRec = null, oldCount = 0, tallying = '', saved = null, state = 'wait', sending = false, last = null, retry = 0;
let view = 'players', shown = 25, rows = null, own = null, stop = null, asked = 0;
const folk = new Map(), totals = new Map();              // names by uid; this player's own totals by standings
const pickd = { sc: get('sc', 'std') === 'ppr' ? 'ppr' : 'std', mode: get('mode', 'open') === 'blind' ? 'blind' : 'open', run: 'first' };   // which standings are on screen
const held = new Set();                                   // seasons the server refused; kept in the queue and tried again next time

/* ---------- profiles ---------- */
const clean = s => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const signed = () => !!me?.email;
const oldSeasons = () => me && !me.email ? oldCount : 0;   // saved before profiles existed
const PROFILES_BEGAN = 1798176000000;
async function takenBy(n) {
  const owner = await db.value('names/' + nameKey(n)); if (owner) return owner !== me?.id;
  for (const x of await db.find('players', { by: 't', to: PROFILES_BEGAN, last: 100 }))          // names still waiting for their player to add an email
    if (x.id !== me?.id && !x.acct && nameKey(str(x.name, 40)) === nameKey(n) && (await db.find('entries', { by: 'p', equal: x.id, last: 1 })).length) return true;
  return false;
}
const TAKEN = 'Someone already has that username. If it’s yours, sign in, or open the game in the browser you used before.';
// racist and religious slurs and hate references; written by scripts/name_filter.py, which puts the same patterns in database.rules.json
const SLURS = [/(n+[i1l]+[g9q][g9q]+[e3]+r+|n+[i1l]+[g9q][g9q]+[a4]+|n+[i1l]+[g9q][g9q]+u+|n+[i1l]+[g9q][g9q]+l+[e3]+[t7]+|k+k+k+|k+u+[^a-z0-9]*k+l+u+x+|w+[e3]+[t7]+[^a-z0-9]*b+[a4]+c+k+|[t7]+[o0]+w+[e3]+l+[^a-z0-9]*h+[e3]+[a4]+d+|r+[a4]+[g9q]+[^a-z0-9]*h+[e3]+[a4]+d+|[s5z]+[a4]+n+d+[^a-z0-9]*m+[o0]+n+k+[e3]+y+|p+[o0]+r+c+h+[^a-z0-9]*m+[o0]+n+k+[e3]+y+|j+u+n+[g9q]+l+[e3]+[^a-z0-9]*b+u+n+n+y+|j+u+n+[g9q]+l+[e3]+[^a-z0-9]*m+[o0]+n+k+[e3]+y+|c+[o0]+[t7]+[t7]+[o0]+n+[^a-z0-9]*p+[i1l]+c+k+|p+[i1l]+c+k+[a4]+n+[i1l]+n+n+y+|z+[i1l]+p+p+[e3]+r+[^a-z0-9]*h+[e3]+[a4]+d+|k+[a4]+f+f+[i1l]+r+|m+u+d+[^a-z0-9]*[s5z]+l+[i1l]+m+[e3]+|c+h+r+[i1l]+[s5z]+[t7]+[^a-z0-9]*k+[i1l]+l+l+[e3]+r+|c+[a4]+m+[e3]+l+[^a-z0-9]*j+[o0]+c+k+[e3]+y+|[s5z]+l+[a4]+n+[t7]+[^a-z0-9]*[e3]+y+|h+[i1l]+[t7]+l+[e3]+r+|[s5z]+[i1l]+[e3]+[g9q]+[^a-z0-9]*h+[e3]+[i1l]+l+|w+h+[i1l]+[t7]+[e3]+[^a-z0-9]*p+[o0]+w+[e3]+r+|w+h+[i1l]+[t7]+[e3]+[^a-z0-9]*p+r+[i1l]+d+[e3]+|w+h+[i1l]+[t7]+[e3]+[^a-z0-9]*[s5z]+u+p+r+[e3]+m+[a4]+c+|[a4]+r+y+[a4]+n+[^a-z0-9]*n+[a4]+[t7]+[i1l]+[o0]+n+|[a4]+r+y+[a4]+n+[^a-z0-9]*b+r+[o0]+[t7]+h+[e3]+r+|h+[o0]+l+[o0]+c+[a4]+u+[s5z]+[t7]+|[a4]+u+[s5z]+c+h+w+[i1l]+[t7]+z+|[s5z]+w+[a4]+[s5z]+[t7]+[i1l]+k+[a4]+|[s5z]+l+[a4]+v+[e3]+[^a-z0-9]*[o0]+w+n+[e3]+r+|[s5z]+l+[a4]+v+[e3]+[^a-z0-9]*m+[a4]+[s5z]+[t7]+[e3]+r+|[g9q]+[a4]+[s5z]+[^a-z0-9]*[t7]+h+[e3]+[^a-z0-9]*j+[e3]+w+[s5z]+|j+[e3]+w+[^a-z0-9]*k+[i1l]+l+l+[e3]+r+)/, /[^a-z0-9](n+[^a-z0-9]+[i1l]+[^a-z0-9]+[g9q][^a-z0-9]+[g9q]+[^a-z0-9]+[e3]+[^a-z0-9]+r+|n+[^a-z0-9]+[i1l]+[^a-z0-9]+[g9q][^a-z0-9]+[g9q]+[^a-z0-9]+[a4]+|n+[^a-z0-9]+[i1l]+[^a-z0-9]+[g9q][^a-z0-9]+[g9q]+[^a-z0-9]+u+|n+[^a-z0-9]+[i1l]+[^a-z0-9]+[g9q][^a-z0-9]+[g9q]+[^a-z0-9]+l+[^a-z0-9]+[e3]+[^a-z0-9]+[t7]+|k+[^a-z0-9]+k+[^a-z0-9]+k+|k+[^a-z0-9]+u+[^a-z0-9]+k+[^a-z0-9]+l+[^a-z0-9]+u+[^a-z0-9]+x+|w+[^a-z0-9]+[e3]+[^a-z0-9]+[t7]+[^a-z0-9]+b+[^a-z0-9]+[a4]+[^a-z0-9]+c+[^a-z0-9]+k+|[t7]+[^a-z0-9]+[o0]+[^a-z0-9]+w+[^a-z0-9]+[e3]+[^a-z0-9]+l+[^a-z0-9]+h+[^a-z0-9]+[e3]+[^a-z0-9]+[a4]+[^a-z0-9]+d+|r+[^a-z0-9]+[a4]+[^a-z0-9]+[g9q]+[^a-z0-9]+h+[^a-z0-9]+[e3]+[^a-z0-9]+[a4]+[^a-z0-9]+d+|[s5z]+[^a-z0-9]+[a4]+[^a-z0-9]+n+[^a-z0-9]+d+[^a-z0-9]+m+[^a-z0-9]+[o0]+[^a-z0-9]+n+[^a-z0-9]+k+[^a-z0-9]+[e3]+[^a-z0-9]+y+|p+[^a-z0-9]+[o0]+[^a-z0-9]+r+[^a-z0-9]+c+[^a-z0-9]+h+[^a-z0-9]+m+[^a-z0-9]+[o0]+[^a-z0-9]+n+[^a-z0-9]+k+[^a-z0-9]+[e3]+[^a-z0-9]+y+|j+[^a-z0-9]+u+[^a-z0-9]+n+[^a-z0-9]+[g9q]+[^a-z0-9]+l+[^a-z0-9]+[e3]+[^a-z0-9]+b+[^a-z0-9]+u+[^a-z0-9]+n+[^a-z0-9]+n+[^a-z0-9]+y+|j+[^a-z0-9]+u+[^a-z0-9]+n+[^a-z0-9]+[g9q]+[^a-z0-9]+l+[^a-z0-9]+[e3]+[^a-z0-9]+m+[^a-z0-9]+[o0]+[^a-z0-9]+n+[^a-z0-9]+k+[^a-z0-9]+[e3]+[^a-z0-9]+y+|c+[^a-z0-9]+[o0]+[^a-z0-9]+[t7]+[^a-z0-9]+[t7]+[^a-z0-9]+[o0]+[^a-z0-9]+n+[^a-z0-9]+p+[^a-z0-9]+[i1l]+[^a-z0-9]+c+[^a-z0-9]+k+|p+[^a-z0-9]+[i1l]+[^a-z0-9]+c+[^a-z0-9]+k+[^a-z0-9]+[a4]+[^a-z0-9]+n+[^a-z0-9]+[i1l]+[^a-z0-9]+n+[^a-z0-9]+n+[^a-z0-9]+y+|z+[^a-z0-9]+[i1l]+[^a-z0-9]+p+[^a-z0-9]+p+[^a-z0-9]+[e3]+[^a-z0-9]+r+[^a-z0-9]+h+[^a-z0-9]+[e3]+[^a-z0-9]+[a4]+[^a-z0-9]+d+|k+[^a-z0-9]+[a4]+[^a-z0-9]+f+[^a-z0-9]+f+[^a-z0-9]+[i1l]+[^a-z0-9]+r+|m+[^a-z0-9]+u+[^a-z0-9]+d+[^a-z0-9]+[s5z]+[^a-z0-9]+l+[^a-z0-9]+[i1l]+[^a-z0-9]+m+[^a-z0-9]+[e3]+|c+[^a-z0-9]+h+[^a-z0-9]+r+[^a-z0-9]+[i1l]+[^a-z0-9]+[s5z]+[^a-z0-9]+[t7]+[^a-z0-9]+k+[^a-z0-9]+[i1l]+[^a-z0-9]+l+[^a-z0-9]+l+[^a-z0-9]+[e3]+[^a-z0-9]+r+|c+[^a-z0-9]+[a4]+[^a-z0-9]+m+[^a-z0-9]+[e3]+[^a-z0-9]+l+[^a-z0-9]+j+[^a-z0-9]+[o0]+[^a-z0-9]+c+[^a-z0-9]+k+[^a-z0-9]+[e3]+[^a-z0-9]+y+|[s5z]+[^a-z0-9]+l+[^a-z0-9]+[a4]+[^a-z0-9]+n+[^a-z0-9]+[t7]+[^a-z0-9]+[e3]+[^a-z0-9]+y+|h+[^a-z0-9]+[i1l]+[^a-z0-9]+[t7]+[^a-z0-9]+l+[^a-z0-9]+[e3]+[^a-z0-9]+r+|[s5z]+[^a-z0-9]+[i1l]+[^a-z0-9]+[e3]+[^a-z0-9]+[g9q]+[^a-z0-9]+h+[^a-z0-9]+[e3]+[^a-z0-9]+[i1l]+[^a-z0-9]+l+|w+[^a-z0-9]+h+[^a-z0-9]+[i1l]+[^a-z0-9]+[t7]+[^a-z0-9]+[e3]+[^a-z0-9]+p+[^a-z0-9]+[o0]+[^a-z0-9]+w+[^a-z0-9]+[e3]+[^a-z0-9]+r+|w+[^a-z0-9]+h+[^a-z0-9]+[i1l]+[^a-z0-9]+[t7]+[^a-z0-9]+[e3]+[^a-z0-9]+p+[^a-z0-9]+r+[^a-z0-9]+[i1l]+[^a-z0-9]+d+[^a-z0-9]+[e3]+|w+[^a-z0-9]+h+[^a-z0-9]+[i1l]+[^a-z0-9]+[t7]+[^a-z0-9]+[e3]+[^a-z0-9]+[s5z]+[^a-z0-9]+u+[^a-z0-9]+p+[^a-z0-9]+r+[^a-z0-9]+[e3]+[^a-z0-9]+m+[^a-z0-9]+[a4]+[^a-z0-9]+c+|[a4]+[^a-z0-9]+r+[^a-z0-9]+y+[^a-z0-9]+[a4]+[^a-z0-9]+n+[^a-z0-9]+n+[^a-z0-9]+[a4]+[^a-z0-9]+[t7]+[^a-z0-9]+[i1l]+[^a-z0-9]+[o0]+[^a-z0-9]+n+|[a4]+[^a-z0-9]+r+[^a-z0-9]+y+[^a-z0-9]+[a4]+[^a-z0-9]+n+[^a-z0-9]+b+[^a-z0-9]+r+[^a-z0-9]+[o0]+[^a-z0-9]+[t7]+[^a-z0-9]+h+[^a-z0-9]+[e3]+[^a-z0-9]+r+|h+[^a-z0-9]+[o0]+[^a-z0-9]+l+[^a-z0-9]+[o0]+[^a-z0-9]+c+[^a-z0-9]+[a4]+[^a-z0-9]+u+[^a-z0-9]+[s5z]+[^a-z0-9]+[t7]+|[a4]+[^a-z0-9]+u+[^a-z0-9]+[s5z]+[^a-z0-9]+c+[^a-z0-9]+h+[^a-z0-9]+w+[^a-z0-9]+[i1l]+[^a-z0-9]+[t7]+[^a-z0-9]+z+|[s5z]+[^a-z0-9]+w+[^a-z0-9]+[a4]+[^a-z0-9]+[s5z]+[^a-z0-9]+[t7]+[^a-z0-9]+[i1l]+[^a-z0-9]+k+[^a-z0-9]+[a4]+|[s5z]+[^a-z0-9]+l+[^a-z0-9]+[a4]+[^a-z0-9]+v+[^a-z0-9]+[e3]+[^a-z0-9]+[o0]+[^a-z0-9]+w+[^a-z0-9]+n+[^a-z0-9]+[e3]+[^a-z0-9]+r+|[s5z]+[^a-z0-9]+l+[^a-z0-9]+[a4]+[^a-z0-9]+v+[^a-z0-9]+[e3]+[^a-z0-9]+m+[^a-z0-9]+[a4]+[^a-z0-9]+[s5z]+[^a-z0-9]+[t7]+[^a-z0-9]+[e3]+[^a-z0-9]+r+|[g9q]+[^a-z0-9]+[a4]+[^a-z0-9]+[s5z]+[^a-z0-9]+[t7]+[^a-z0-9]+h+[^a-z0-9]+[e3]+[^a-z0-9]+j+[^a-z0-9]+[e3]+[^a-z0-9]+w+[^a-z0-9]+[s5z]+|j+[^a-z0-9]+[e3]+[^a-z0-9]+w+[^a-z0-9]+k+[^a-z0-9]+[i1l]+[^a-z0-9]+l+[^a-z0-9]+l+[^a-z0-9]+[e3]+[^a-z0-9]+r+)[^a-z0-9]/, /[^a-z](c+[o0]+[o0]+n+|[s5z]+p+[i1l]+c+|[s5z]+p+[i1l]+c+k+|c+h+[i1l]+n+k+|[g9q]+[o0]+[o0]+k+|j+[a4]+p+|k+[i1l]+k+[e3]+|p+[a4]+k+[i1l]+|w+[o0]+p+|d+[a4]+[g9q]+[o0]+|b+[e3]+[a4]+n+[e3]+r+|h+[e3]+[e3]+b+|y+[i1l]+d+|n+[e3]+[g9q]+r+[o0]+|[s5z]+q+u+[a4]+w+|d+[a4]+r+k+[i1l]+[e3]+|d+[a4]+r+k+y+|m+u+z+z+[i1l]+[e3]+|n+[a4]+z+[i1l]+|[g9q]+r+[i1l]+n+[g9q]+[o0]+|[i1l]+n+j+u+n+|j+[i1l]+[g9q]+[a4]+b+[o0]+[o0]+)[s5z]?[^a-z]/, /[^a-z0-9](c+[^a-z0-9]+[o0]+[^a-z0-9]+[o0]+[^a-z0-9]+n+|[s5z]+[^a-z0-9]+p+[^a-z0-9]+[i1l]+[^a-z0-9]+c+|[s5z]+[^a-z0-9]+p+[^a-z0-9]+[i1l]+[^a-z0-9]+c+[^a-z0-9]+k+|c+[^a-z0-9]+h+[^a-z0-9]+[i1l]+[^a-z0-9]+n+[^a-z0-9]+k+|[g9q]+[^a-z0-9]+[o0]+[^a-z0-9]+[o0]+[^a-z0-9]+k+|j+[^a-z0-9]+[a4]+[^a-z0-9]+p+|k+[^a-z0-9]+[i1l]+[^a-z0-9]+k+[^a-z0-9]+[e3]+|p+[^a-z0-9]+[a4]+[^a-z0-9]+k+[^a-z0-9]+[i1l]+|w+[^a-z0-9]+[o0]+[^a-z0-9]+p+|d+[^a-z0-9]+[a4]+[^a-z0-9]+[g9q]+[^a-z0-9]+[o0]+|b+[^a-z0-9]+[e3]+[^a-z0-9]+[a4]+[^a-z0-9]+n+[^a-z0-9]+[e3]+[^a-z0-9]+r+|h+[^a-z0-9]+[e3]+[^a-z0-9]+[e3]+[^a-z0-9]+b+|y+[^a-z0-9]+[i1l]+[^a-z0-9]+d+|n+[^a-z0-9]+[e3]+[^a-z0-9]+[g9q]+[^a-z0-9]+r+[^a-z0-9]+[o0]+|[s5z]+[^a-z0-9]+q+[^a-z0-9]+u+[^a-z0-9]+[a4]+[^a-z0-9]+w+|d+[^a-z0-9]+[a4]+[^a-z0-9]+r+[^a-z0-9]+k+[^a-z0-9]+[i1l]+[^a-z0-9]+[e3]+|d+[^a-z0-9]+[a4]+[^a-z0-9]+r+[^a-z0-9]+k+[^a-z0-9]+y+|m+[^a-z0-9]+u+[^a-z0-9]+z+[^a-z0-9]+z+[^a-z0-9]+[i1l]+[^a-z0-9]+[e3]+|n+[^a-z0-9]+[a4]+[^a-z0-9]+z+[^a-z0-9]+[i1l]+|[g9q]+[^a-z0-9]+r+[^a-z0-9]+[i1l]+[^a-z0-9]+n+[^a-z0-9]+[g9q]+[^a-z0-9]+[o0]+|[i1l]+[^a-z0-9]+n+[^a-z0-9]+j+[^a-z0-9]+u+[^a-z0-9]+n+|j+[^a-z0-9]+[i1l]+[^a-z0-9]+[g9q]+[^a-z0-9]+[a4]+[^a-z0-9]+b+[^a-z0-9]+[o0]+[^a-z0-9]+[o0]+)[^a-z0-9]/, /[^a-z](kill|hate|fuck|fuk|gas|lynch|burn|deathto|death to|stupid|dirty|filthy)(s|ed|ing)?[^a-z]*(the|all|all the)?[^a-z]*(jew|muslim|islam|christian|catholic|hindu|sikh|buddhist|mormon|black|white|asian|mexican|latino|hispanic|african|arab|indian|chinese|immigrant)(s|es)?[^a-z]/, /[^a-z](jew|muslim|islam|christian|catholic|hindu|sikh|buddhist|mormon|black|white|asian|mexican|latino|hispanic|african|arab|indian|chinese|immigrant)s?[^a-z]*(killer|hater|must die|should die)/];
const slur = n => [n, n.normalize('NFKC')].some(x => SLURS.some(r => r.test(` ${x.toLowerCase()} `)));
const badName = n => [...n].length < 2 || [...n].length > 20 ? 'Use 2 to 20 characters for your username.' : !/^[\p{L}\p{N}\p{M} ._'’-]+$/u.test(n) ? 'Usernames can use letters, numbers, spaces and . _ - \' only.' : slur(n) ? 'That username isn’t allowed. Please choose another.' : '';
const FAIL = { exists: 'That email already has a profile. Enter its password to sign in.', email: 'Check the email address.', weak: 'Use at least 6 characters for the password.', wrong: 'That email and password don’t match. Try again or reset the password.', many: 'Too many tries. Wait a few minutes and try again.', network: 'No connection. Check your internet and try again.', off: 'Profiles aren’t switched on yet. You can play as a guest for now.' };
let form = 'new', busy = false, sure = false;
function gate(kind, note = '') {
  form = kind; sure = false;
  const n = oldSeasons(), keep = n && name;
  $('gateT').textContent = { new: keep ? `Keep your seasons, ${name}` : 'Create your profile', in: 'Sign in', forgot: 'Reset your password', me: 'Your profile', name: 'Pick a username' }[kind];
  $('gateP').textContent = { new: keep ? `Add an email to put your ${n} saved season${n > 1 ? 's' : ''} back on the leaderboard and play on any device.` : 'Your seasons count on the leaderboard, on any device. Other players see only your username and helmet.', in: 'Use the email you made your profile with.', forgot: 'Enter your email and we’ll send a link to choose a new password.', me: me?.email ? `Signed in as ${me.email}. Other players see only your username and helmet.` : '', name: 'This is the name shown on the leaderboard.' }[kind];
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
  me = mineRec = null; totals.clear(); setName(''); guest = false; put('guest', false); $('em').value = ''; shut(); show(); if (!$('gate').open) gate('in');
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
  const old = oldSeasons();
  if (form === 'in' && old && !sure) { sure = true; return say(`This browser has ${old} saved season${old > 1 ? 's' : ''}${name ? ` as ${name}` : ''}. Signing in to a different profile leaves them behind for good. To keep them, create a profile here instead. Press Sign in again to go ahead.`); }
  busy = true; $('unGo').disabled = true; $('unErr').textContent = '';
  try {
    if (!$('unF').hidden && await takenBy(n)) return say(TAKEN, 'un');
    if (form === 'forgot') { await auth.reset(em); gate('in', 'If that email has a profile, a reset link is on its way. Check your spam folder too.'); return; }
    if (form === 'new') { me = await auth.create(em, pw); oldCount = 0; setName(n); const ok = await saveName(); if (ok !== true) { setName(''); $('pw').value = ''; return gate('name', ok ? TAKEN : 'Your profile is ready, but the username couldn’t be saved. Try again.'); } }
    else if (form === 'in') { me = await auth.signIn(em, pw); oldCount = 0; mineRec = await db.value('players/' + me.id); setName(mineRec?.acct ? str(mineRec.name, 40) : ''); if (!name) { $('pw').value = ''; return gate('name'); } }
    else { const was = name; setName(n); const ok = await saveName(); if (ok !== true) { setName(was); return say(ok ? TAKEN : 'Your username couldn’t be saved. Try again.', 'un'); } }
    held.clear(); shut(); show(); send();
  } catch (x) { if (x?.code === 'exists') gate('in', FAIL.exists); else say(FAIL[x?.code] || 'Something went wrong. Try again.'); }
  finally { busy = false; $('unGo').disabled = false; }
};
const openProfile = () => { $('un').value = ''; gate(signed() ? 'me' : 'new'); if (signed()) loadTotals(); };
$('acct').onclick = $('rename').onclick = $('join').onclick = openProfile;
const nameKey = n => n.toLowerCase().replaceAll('.', ',');      // must match database.rules.json, which allows one owner per key
async function saveName() {                                // true, false, or 'taken'
  if (!db || !signed() || !name) return false;
  const r = mineRec, k = nameKey(name), was = r?.acct ? nameKey(r.name) : k;
  if (r?.acct && r.name === name) return true;
  try {
    const w = { ['players/' + me.id]: { name, t: Date.now(), acct: true } }, owner = await db.value('names/' + k);
    if (owner && owner !== me.id) return 'taken';
    if (!owner) w['names/' + k] = me.id;
    if (was !== k && await db.value('names/' + was) === me.id) w['names/' + was] = null;      // free the old username
    await db.update(w); mineRec = { name, acct: true }; folk.set(me.id, name); return true;
  } catch { try { const o = await db.value('names/' + k); return o && o !== me.id ? 'taken' : false; } catch { return false; } }
}
async function holdName() {                                // profiles made before usernames were locked in the database
  const r = mineRec; if (!r?.acct) return;
  try { if (!await db.value('names/' + nameKey(r.name))) await db.update({ ['names/' + nameKey(r.name)]: me.id }); } catch {}
}
/* ---------- profile helmets ----------
   photos/<uid> is a team code such as 'DAL', or a custom helmet: shell, face mask and initials colors, then the initials,
   such as 'c8102e-ffb612-ffffff-CK'. Loaded one player at a time, only when shown. Anything else shows the silhouette. */
const pics = new Map();
const SHADOW = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="15" r="7.5"/><path d="M5 40C5 29 11 25 20 25S35 29 35 40Z"/></svg>';
const OWN = /^([0-9a-f]{6})-([0-9a-f]{6})-([0-9a-f]{6})-([A-Z0-9]{1,3})$/, RUDE = /^(KKK|FAG|FGT|NIG|NGR|CUM|TIT|SS|WTF|FUK|FUC|FUQ|FCK|FU|CNT|DIK|DIC|COK|ASS|SEX|KYS|JAP|GYP|HH|88|1488)$/;      // both also in database.rules.json
let due = 0;
const later = () => { due ||= setTimeout(() => { due = 0; draw(); }, 60); };
const custom = v => { const m = typeof v === 'string' && OWN.exec(v); return m && !RUDE.test(m[4]) ? { colors: m.slice(1, 4).map(c => '#' + c), text: m[4] } : null; };
const art = v => { const h = window.helmets, c = custom(v); return !h ? '' : typeof v === 'string' && Object.hasOwn(h.teams, v) ? h.art(v) : c ? h.draw(c.colors, c.text) : ''; };
function face(p) {
  if (p && db && !pics.has(p)) { pics.set(p, null); db.value('photos/' + p).then(v => { if (v && !pics.get(p)) { pics.set(p, v); later(); } }, () => {}); }
  const a = art(pics.get(p)); return `<span class="av${a ? ' tm' : ''}">${a || SHADOW}</span>`;
}
async function setPhoto(v) {
  if (busy || !signed()) return; busy = true; $('phMsg').textContent = 'Saving…';
  try { await db.update({ ['photos/' + me.id]: v }); pics.set(me.id, v); $('phMsg').textContent = v ? 'Helmet saved.' : 'Helmet removed.'; $('phPick').hidden = true; $('phEdit').setAttribute('aria-expanded', 'false'); $('phEdit').focus(); }
  catch { $('phMsg').textContent = 'Your helmet couldn’t be saved. Try again.'; }
  busy = false; photo(); draw();
}
function photo() {
  $('phNow').innerHTML = face(me?.id); $('phOff').hidden = !pics.get(me?.id);
  if (!$('phTeams').children.length && window.helmets) $('phTeams').innerHTML = Object.entries(window.helmets.teams).map(([f, n]) => `<button type="button" data-f="${f}" aria-label="${n}" title="${n}">${window.helmets.art(f)}</button>`).join('');
  for (const b of $('phTeams').children) b.setAttribute('aria-pressed', b.dataset.f === pics.get(me?.id));
}
const INKS = ['hShell', 'hMask', 'hInk'], initials = () => $('hText').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
const attempt = () => { $('hTry').innerHTML = window.helmets.draw(INKS.map(i => $(i).value), initials()); };
function design() {                                        // start from the helmet they have now
  const v = pics.get(me?.id), c = custom(v), h = window.helmets;
  const colors = c?.colors || (Object.hasOwn(h.colors, v) ? h.colors[v] : ['#1f6b3a', '#ffd23c', '#ffffff']);
  INKS.forEach((id, i) => { $(id).value = colors[i]; });
  $('hText').value = c?.text || name.normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 2); attempt();
}
for (const i of INKS) $(i).oninput = attempt;
$('hText').oninput = () => { const t = initials(); if ($('hText').value !== t) $('hText').value = t; $('phMsg').textContent = ''; attempt(); };
$('hText').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('hSave').click(); } };      // not the username form
$('hSave').onclick = () => {
  const t = initials(), bad = !t ? 'Add 1 to 3 letters or numbers.' : RUDE.test(t) ? 'Those initials aren’t allowed. Try different ones.' : '';
  if (bad) { $('phMsg').textContent = bad; $('hText').focus(); return; }
  setPhoto([...INKS.map(i => $(i).value.slice(1).toLowerCase()), t].join('-'));
};
$('phEdit').onclick = () => { const o = $('phPick').hidden = !$('phPick').hidden; $('phEdit').setAttribute('aria-expanded', !o); $('phMsg').textContent = ''; if (!o) design(); };
$('phTeams').onclick = e => { const b = e.target.closest('button'); if (b) setPhoto(b.dataset.f); };
$('phOff').onclick = () => setPhoto(null);
async function loadTotals() {
  const id = me.id;
  await Promise.all(KEYS.map(async k => { try { const v = await db.value(`rank/${k}/${id}`); if (me?.id === id) totals.set(k, v || null); } catch {} }));
  draw();
}
function stats() {
  const col = ['open', 'blind'].map(m => ({ on: KEYS.some(k => k.includes(`-${m}-`) && totals.has(k)), L: KEYS.filter(k => k.includes(`-${m}-`)).map(k => ({ sc: k.slice(0, 3), ...totals.get(k) })).filter(x => x.n) }));
  const sum = (L, f) => L.reduce((x, y) => x + y[f], 0), cell = f => col.map(c => `<td>${c.L.length ? f(c.L) : c.on ? '–' : '…'}</td>`).join('');
  $('stats').innerHTML = `<thead><tr><th>Your stats</th><th>Shown</th><th>Hidden</th></tr></thead><tbody><tr><th>17-0 seasons</th>${cell(L => sum(L, 'x'))}</tr><tr><th>Highest PPG season</th>${cell(L => { const b = L.reduce((x, y) => y.a > x.a ? y : x); return `${b.a.toFixed(1)}<small>${b.sc === 'ppr' ? 'PPR' : 'Standard'}<br>${rec(b.aw)}</small>`; })}</tr><tr><th>Overall record</th>${cell(L => { const w = sum(L, 'w'), n = sum(L, 'n'); return `${w}-${17 * n - w}<small>${n} season${n > 1 ? 's' : ''}</small>`; })}</tr></tbody>`;
}

/* ---------- saving ---------- */
const keyOf = e => `${e.sc === 'ppr' ? 'ppr' : 'std'}-${e.mode === 'blind' ? 'blind' : 'open'}-${e.rr > 0 ? 'rerun' : 'first'}`;
const KEYS = ['std', 'ppr'].flatMap(a => ['open', 'blind'].flatMap(b => ['first', 'rerun'].map(c => `${a}-${b}-${c}`)));
const nth = k => (k.startsWith('ppr') ? 4 : 0) + (k.includes('blind') ? 2 : 0) + (k.endsWith('rerun') ? 1 : 0);       // same numbering as the database rules
const waiting = () => signed() ? queue.filter(q => q.u === me.id) : [];
async function post(id, e) {                               // one season and the totals it changes: both are saved or neither is
  const key = keyOf(e), b = nth(key), at = `rank/${key}/${e.p}`;
  for (let go = 0; ; go++) {
    const o = await db.value(at) || { n: 0, w: 0, b: 0, x: 0, a: -1, aw: 0 }, n = o.n + 1, w = o.w + e.w, best = Math.max(o.b, e.w), x = o.x + (e.w === 17 ? 1 : 0), top = e.a > o.a;
    const sum = { n, w, b: best, x, a: top ? e.a : o.a, aw: top ? e.w : o.aw, last: id, k: b * 1e12 + best * 1e10 + x * 1e4 + w / n * 100 };
    try { await db.update({ ['entries/' + id]: { ...e, s: b * 1e6 + e.w * 1e4 + e.a * 10, r: b * 1e13 + e.t }, [at]: sum }); totals.set(key, sum); return; }
    catch (x) {
      if (x?.code !== 'denied') throw x;
      if (typeof await db.value(`entries/${id}/s`) === 'number') return;                      // already counted: the last answer got lost
      if (go >= 3) throw x;                                                                  // otherwise another device may have just changed the totals
      await new Promise(r => setTimeout(r, 150 + Math.random() * 500));
    }
  }
}
async function tally() {                                   // seasons saved before running totals existed are counted once
  const id = me.id, flag = 'counted.' + id; if (get(flag, false)) return;
  const L = (await db.find('entries', { by: 'p', equal: id })).filter(e => typeof e.s !== 'number').sort((a, b) => a.t - b.t); let bad = 0, i = 0;
  for (const { id: eid, ...e } of L) {
    if (me?.id !== id) return;
    tallying = `Adding your earlier seasons: ${++i} of ${L.length}`; draw();
    try { await post(eid, e); } catch (x) { if (x?.code !== 'denied') throw x; bad++; }
  }
  if (!bad) put(flag, true);
}
const again = () => setTimeout(send, Math.min(60000, 4000 * 2 ** retry++));
async function send() {
  if (sending || !db || !signed() || !name || state === 'off') return;
  sending = true;
  const ok = await saveName(); let done = false;
  if (ok === 'taken') { setName(''); gate('name', TAKEN); }
  else if (!ok) again();
  else try {
    await tally(); tallying = '';
    for (let q; (q = waiting().find(x => !held.has(x.id)));) {
      const { id, u, ...body } = q;
      try { await post(id, { ...body, p: u, n: name }); } catch (x) { if (x?.code !== 'denied') throw x; held.add(id); continue; }      // one refused season must not block the rest
      done = true; queue = queue.filter(x => x.id !== id); put('queue', queue);
      if (id === last) { const c = nth(keyOf(q)); saved = { ...q, place: 0 }; try { saved.place = (await db.find('entries', { by: 's', from: c * 1e6, to: c * 1e6 + 999999, last: 100 })).sort(better).findIndex(x => x.id === id) + 1; } catch {} }
    }
    retry = 0;
  } catch { again(); }
  sending = false; tallying = ''; if (done) loadOwn(); draw();
}
window.league = {
  record(e) {
    last = newId(); held.clear(); saved = null; Object.assign(pickd, { sc: e.sc, mode: e.mode, run: e.rr ? 'rerun' : 'first' }); shown = 25; show();
    if (signed()) { guestLast = false; queue.push({ id: last, u: me.id, t: Date.now(), ...e }); put('queue', queue); } else guestLast = true;   // a guest's season is never kept
    draw(); send();
  },
  typed: () => $('un').value, restore: v => { if (v && $('gate').open) $('un').value = v; }
};

/* ---------- reading ---------- */
const str = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
const num = x => Number.isFinite(+x) ? +x : 0, wins = x => Math.min(17, Math.max(0, Math.round(num(x))));
const read = x => ({ id: x.id, p: str(x.p, 80), n: str(x.n, 40), t: num(x.t), w: wins(x.w), a: num(x.a), rr: num(x.rr), l: Array.isArray(x.l) ? x.l.slice(0, 9).map(s => str(s, 80)) : [] });
const readRank = x => ({ p: x.id, n: Math.max(1, num(x.n)), w: num(x.w), b: wins(x.b), x: num(x.x), k: num(x.k) });
const board = () => keyOf({ ...pickd, rr: pickd.run === 'rerun' ? 1 : 0 });
const better = (a, b) => b.w - a.w || b.a - a.a || a.t - b.t;
function show() {                                          // follow just the rows on screen
  if (!db || state === 'off') return draw();
  const key = board(), b = nth(key), me1 = ++asked; stop?.(); rows = own = null;
  const got = L => { if (me1 !== asked) return; clearTimeout(slow); state = 'live'; rows = L; draw(); };
  const dead = () => { if (me1 !== asked) return; clearTimeout(slow); state = 'off'; draw(); };
  stop = view === 'players' ? db.watch('rank/' + key, { by: 'k', last: shown }, L => got(L.map(readRank).sort((x, y) => y.k - x.k)), dead)
    : view === 'best' ? db.watch('entries', { by: 's', from: b * 1e6, to: b * 1e6 + 999999, last: shown }, L => got(L.map(read).sort(better)), dead)
    : db.watch('entries', { by: 'r', from: b * 1e13, to: b * 1e13 + 9e12, last: shown }, L => got(L.map(read).sort((x, y) => y.t - x.t)), dead);
  loadOwn(); draw();
}
async function loadOwn() {                                 // this player's own line, for when it is further down the list
  if (!signed() || view !== 'players') return;
  const at = asked; try { const v = await db.value(`rank/${board()}/${me.id}`); if (at === asked) { own = v ? readRank({ ...v, id: me.id }) : null; draw(); } } catch {}
}
let slow = 0;
async function connect() {
  slow = setTimeout(() => { if (state === 'wait') { state = 'slow'; draw(); } }, 10000);
  let s = null; try { s = await window.store?.(); } catch {}
  if (!s) { clearTimeout(slow); state = 'off'; draw(); if (!guest) gate('new'); return; }
  db = s.db; auth = s.auth; me = auth.me();
  if (me) { let ch = false; for (const q of queue) if (!q.u) { q.u = me.id; ch = true; } if (ch) put('queue', queue); }        // seasons queued before profiles existed
  if (!signed() && !guest) gate('new');
  show(); if (me) loadMe();
}
async function loadMe(go = 0) {
  const id = me.id;
  try {
    const r = await db.value('players/' + id), n = signed() ? 0 : (await db.find('entries', { by: 'p', equal: id })).length;
    if (me?.id !== id || busy) return;
    mineRec = r; oldCount = n; if (r?.name) setName(str(r.name, 40));
  } catch { if (go < 8) setTimeout(() => me?.id === id && loadMe(go + 1), 3000 * (go + 1)); return; }
  if (signed()) { if (!name) gate('name'); else { if (mineRec?.acct) holdName(); send(); } }
  else if ($('gate').open && form === 'new') { if (!$('un').value) $('un').value = name; gate('new', $('unErr').textContent); }
  draw();
}

/* ---------- drawing ---------- */
function who(p) {
  if (p === me?.id) return name || 'You';
  if (p && db && !folk.has(p)) { folk.set(p, ''); db.value(`players/${p}/name`).then(v => { if (v) { folk.set(p, str(v, 40)); later(); } }, () => {}); }
  return folk.get(p) || '…';
}
const rec = w => `${w}-${17 - w}`;
function draw() {
  $('me').textContent = signed() ? name && `Playing as ${name}` : 'Playing as a guest';
  $('rename').textContent = $('acct').textContent = signed() ? 'Profile' : 'Create profile';
  if ($('gate').open && form === 'me') { stats(); photo(); }
  for (const [id, v] of [['lbView', view], ['lbSc', pickd.sc], ['lbMode', pickd.mode], ['lbRun', pickd.run]]) for (const b of $(id).querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.v === v);
  const off = oldSeasons(), wait = waiting();
  $('lbNote').textContent = { wait: 'Connecting to the leaderboard…', slow: 'The leaderboard can’t be reached yet.', off: 'The shared leaderboard isn’t available right now.', live: '' }[state] || (off ? `Your ${off} saved season${off > 1 ? 's' : ''}${name ? ` as ${name}` : ''} will be back on the leaderboard once you create a profile in this browser.` : tallying || (!wait.length ? '' : wait.some(x => !held.has(x.id)) ? 'Saving…' : 'Some of your seasons haven’t been accepted by the leaderboard yet. They’re kept on this device and tried again next time you visit.'));
  $('join').hidden = !guestLast || signed();
  const mine = last && wait.find(e => e.id === last), done = saved?.id === last && saved;
  $('saved').textContent = !last ? '' : guestLast ? 'Guest season: it won’t appear on the leaderboard. Create a profile and your next ones will.'
    : done ? `On the leaderboard${done.place ? `: #${done.place} best season` : ', outside the top 100 seasons,'} in ${done.sc === 'ppr' ? 'PPR' : 'Standard'}, stats ${done.mode === 'blind' ? 'hidden' : 'shown'}, ${done.rr ? 'reruns' : 'new drafts'}.`
    : mine ? state === 'live' && !held.has(last) ? 'Saving to the leaderboard…' : 'Kept on this device. Not on the shared leaderboard yet.' : '';
  if (!rows?.length) { $('lbBody').innerHTML = rows ? '<p>No seasons in these standings yet.</p>' : state === 'live' ? '<p>Loading…</p>' : ''; $('lbMore').hidden = true; return; }
  if (view === 'players') {
    const line = (r, i) => `<tr${r.p === me?.id ? ' class="mine"' : ''}><td>${i}</td><td><span class="nm">${face(r.p)}<span>${esc(who(r.p))}</span></span></td><td>${rec(r.b)}</td><td>${r.x}</td><td>${(r.w / r.n).toFixed(1)}</td><td>${r.n}</td></tr>`;
    $('lbBody').innerHTML = `<table><thead><tr><th>#</th><th>Player</th><th>Best</th><th>17-0s</th><th>Avg wins</th><th>Seasons</th></tr></thead><tbody>${rows.map((r, i) => line(r, i + 1)).join('')}${own && signed() && rows.length >= shown && !rows.some(r => r.p === own.p) ? line(own, '–') : ''}</tbody></table>`;
  } else {
    const open = new Set([...$('lbBody').querySelectorAll('details[open]')].map(d => d.dataset.id));
    $('lbBody').innerHTML = `<ol>${rows.map((e, i) => `<li><details data-id="${esc(e.id)}"${open.has(e.id) ? ' open' : ''}${e.p === me?.id ? ' class="mine"' : ''}><summary><span>${view === 'best' ? i + 1 : ''}</span>${face(e.p)}<span class="who">${esc(who(e.p))}<small>${esc([e.rr ? `rerun ${e.rr} of same team` : '', new Date(e.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })].filter(Boolean).join(' · '))}</small></span><span class="pts">${rec(e.w)}<small>${e.a.toFixed(1)} a week</small></span></summary><p>${e.l.map((s, j) => `<b>${POS[j]}</b> ${esc(s)}`).join('<br>')}</p></details></li>`).join('')}</ol>`;
  }
  $('lbMore').hidden = rows.length < shown || shown >= 100; $('lbMore').textContent = 'Show more';
}
$('lbView').onclick = e => { if (e.target.dataset.v) { view = e.target.dataset.v; shown = 25; show(); } };
for (const [id, k] of [['lbSc', 'sc'], ['lbMode', 'mode'], ['lbRun', 'run']]) $(id).onclick = e => { if (e.target.dataset.v) { pickd[k] = e.target.dataset.v; shown = 25; show(); } };
$('lbMore').onclick = () => { shown = Math.min(100, shown * 2); show(); };
$('toBoard').onclick = () => $('league').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
draw(); connect();
}
