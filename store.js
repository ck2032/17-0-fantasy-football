/* Website version of the leaderboard's storage: Firebase Realtime Database, with email and password profiles.
   auth: me, create, signIn, reset, signOut. db: the small part of a document-database interface that leaderboard.js uses. */
window.store = async () => {
  const cfg = window.FIREBASE;
  if (!cfg || cfg.databaseURL === 'PASTE_ME') return null;
  firebase.initializeApp(cfg);
  const auth = firebase.auth(), rt = firebase.database();
  if (cfg.emulator) { auth.useEmulator('http://127.0.0.1:9099', { disableWarnings: true }); rt.useEmulator('127.0.0.1', 9000); }
  const known = await new Promise(r => { const off = auth.onAuthStateChanged(u => { off(); r(u); }); });
  let user = known;                                       // null for a new visitor; anonymous for a player from before profiles existed
  const shape = u => u && { id: u.uid, email: u.email || null };
  const CODE = { 'email-already-in-use': 'exists', 'credential-already-in-use': 'exists', 'invalid-email': 'email', 'missing-email': 'email', 'weak-password': 'weak', 'password-does-not-meet-requirements': 'weak', 'wrong-password': 'wrong', 'user-not-found': 'wrong', 'invalid-credential': 'wrong', 'invalid-login-credentials': 'wrong', 'too-many-requests': 'many', 'network-request-failed': 'network', 'operation-not-allowed': 'off', 'admin-restricted-operation': 'off' };
  const act = async f => { try { return await f(); } catch (e) { throw { code: CODE[String(e.code).replace('auth/', '')] || 'other', message: e.message }; } };
  const done = async u => { user = u; await u.getIdToken(true); return shape(u); };       // a fresh token, so the database sees the email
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
      } }),
      value: async path => { try { return (await rt.ref(path).get()).val(); } catch (e) { throw err(e); } },
      async update(w) {                                     // all or nothing
        const P = Object.keys(w); P.forEach(p => flying.add(p));
        try { await rt.ref().update(w); } catch (e) { throw err(e); } finally { P.forEach(p => flying.delete(p)); again.forEach(f => f()); }
      }
    },
    auth: {
      me: () => shape(user),
      // an anonymous player keeps the same id, and with it every saved season
      create: (em, pw) => act(async () => done((user?.isAnonymous ? await user.linkWithCredential(firebase.auth.EmailAuthProvider.credential(em, pw)) : await auth.createUserWithEmailAndPassword(em, pw)).user)),
      signIn: (em, pw) => act(async () => done((await auth.signInWithEmailAndPassword(em, pw)).user)),
      reset: em => act(() => auth.sendPasswordResetEmail(em).catch(e => { if (e.code !== 'auth/user-not-found') throw e; })),
      signOut: () => act(async () => { await auth.signOut(); user = null; })
    }
  };
};
