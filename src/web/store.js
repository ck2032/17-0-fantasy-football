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
  const err = e => ({ code: /permission/i.test(e.code || e.message) ? 'denied' : 'unavailable', message: e.message });
  // o: { by, from, to, equal, last }. Rows come back as [{ id, ...fields }].
  const pick = (path, o) => { let q = rt.ref(path).orderByChild(o.by); if ('equal' in o) q = q.equalTo(o.equal); if ('from' in o) q = q.startAt(o.from); if ('to' in o) q = q.endAt(o.to); return o.last ? q.limitToLast(o.last) : q; };
  const list = s => { const L = []; s.forEach(x => { L.push({ ...x.val(), id: x.key }); }); return L; };
  const ask = async f => { try { return await f(); } catch (e) { throw err(e); } };
  return {
    db: {
      watch(path, o, next, error) { const q = pick(path, o), f = q.on('value', s => next(list(s)), e => error?.(err(e))); return () => q.off('value', f); },
      find: (path, o) => ask(async () => list(await pick(path, o).get())),
      value: path => ask(async () => (await rt.ref(path).get()).val()),
      update: w => ask(() => rt.ref().update(w))            // all or nothing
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
