/* Stand-in for the website's accounts and database, used only by the private preview page.
   Everything stays in this browser. Passwords are never kept or checked. */
window.store = async () => {
  const K = 'ff170.preview', mem = { accounts: {}, me: null, players: {}, names: {}, photos: {}, entries: {} };
  let d = mem; try { d = { ...mem, ...JSON.parse(localStorage.getItem(K)) }; } catch {}
  const subs = new Set(), save = () => { try { localStorage.setItem(K, JSON.stringify(d)); } catch {} subs.forEach(f => f()); };
  const query = (c, by, max = Infinity, lt = Infinity) => {
    const snap = () => ({ metadata: { fromCache: false }, docs: Object.entries(d[c]).filter(([, v]) => !by || v[by] < lt).sort((a, b) => by ? b[1][by] - a[1][by] : 0).slice(0, max).map(([id, v]) => ({ id, exists: true, data: () => v })) });
    return { orderBy: f => query(c, f, max, lt), where: (f, op, v) => query(c, f, max, v), limit: n => query(c, by, n, lt), get: async () => snap(), onSnapshot(next) { const f = () => next(snap()); subs.add(f); setTimeout(f); } };
  };
  const shape = () => d.me && { id: d.accounts[d.me], email: d.me }, key = em => em.toLowerCase();
  return {
    db: { collection: c => query(c), doc: p => ({ async set(v) { const [c, id] = p.split('/'); d[c][id] = v; save(); } }),
      value: async p => { const [c, id] = p.split('/'); return d[c][id] ?? null; },
      async update(w) { for (const p in w) { const [c, id] = p.split('/'); if (w[p] === null) delete d[c][id]; else d[c][id] = w[p]; } save(); } },
    auth: {
      me: shape,
      async create(em) { em = key(em); if (d.accounts[em]) throw { code: 'exists' }; d.accounts[em] = 'p' + Date.now().toString(36); d.me = em; save(); return shape(); },
      async signIn(em) { em = key(em); if (!d.accounts[em]) throw { code: 'wrong' }; d.me = em; save(); return shape(); },
      async reset() {}, async signOut() { d.me = null; save(); }
    }
  };
};
window.store.note = 'Preview only: use a made-up email and password. Nothing is sent or saved online.';
