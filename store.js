/* Website version of the leaderboard's storage: Firebase Realtime Database with anonymous sign-in.
   Offers the small part of the Claude db interface that leaderboard.js uses. */
window.store = async () => {
  const cfg = window.FIREBASE;
  if (!cfg || cfg.databaseURL === 'PASTE_ME') return null;
  firebase.initializeApp(cfg);
  const auth = firebase.auth(), rt = firebase.database();
  if (cfg.emulator) { auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); rt.useEmulator('127.0.0.1', 9000); }
  const known = await new Promise(r => { const off = auth.onAuthStateChanged(u => { off(); r(u); }); });
  const user = known || (await auth.signInAnonymously()).user;
  const flying = new Set(), again = new Set();             // writes shown locally but not yet confirmed by the server
  const err = e => ({ code: /permission/i.test(e.code || e.message) ? 'denied' : 'unavailable', message: e.message });
  const snap = (c, s, desc) => {
    const docs = [];
    s.forEach(x => { if (!flying.has(`${c}/${x.key}`)) { const v = x.val(); docs.push({ id: x.key, exists: true, data: () => v }); } });
    return { docs: desc ? docs.reverse() : docs, metadata: { fromCache: false } };
  };
  const query = (c, q, desc) => ({
    orderBy: f => query(c, q.orderByChild(f), true),
    where: (f, op, v) => ({ orderBy: () => query(c, q.orderByChild(f).endBefore(v), true) }),
    limit: n => query(c, desc ? q.limitToLast(n) : q.limitToFirst(n), desc),
    get: async () => snap(c, await q.get(), desc),
    onSnapshot(next, error) {
      let last; const emit = () => last && next(snap(c, last, desc));
      again.add(emit); q.on('value', s => { last = s; emit(); }, e => error?.(err(e)));
    }
  });
  return {
    db: {
      collection: c => query(c, rt.ref(c), false),
      doc: path => ({ async set(v) {
        flying.add(path);
        try { await rt.ref(path).set(v); } catch (e) { throw err(e); } finally { flying.delete(path); again.forEach(f => f()); }
      } })
    },
    user: { id: async () => user.uid }
  };
};
