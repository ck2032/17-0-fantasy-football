/* Stand-in for the website's accounts and database, used only by the private preview page.
   Everything stays in this browser. Passwords are never kept or checked. */
window.store = async () => {
  const K = 'ff170.preview', mem = { accounts: {}, me: null, players: {}, names: {}, photos: {}, rank: {}, entries: {} };
  let d = mem; try { d = { ...mem, ...JSON.parse(localStorage.getItem(K)) }; } catch {}
  const subs = new Set(), save = () => { try { localStorage.setItem(K, JSON.stringify(d)); } catch {} subs.forEach(f => f()); };
  const list = (c, o) => Object.entries(c.split('/').reduce((x, k) => x?.[k], d) || {}).map(([id, v]) => ({ ...v, id })).filter(x => o.by in x && (!('equal' in o) || x[o.by] === o.equal) && x[o.by] >= (o.from ?? -Infinity) && x[o.by] <= (o.to ?? Infinity)).sort((a, b) => a[o.by] - b[o.by]).slice(o.last ? -o.last : 0);
  const shape = () => d.me && { id: d.accounts[d.me], email: d.me }, key = em => em.toLowerCase();
  return {
    db: {
      watch(c, o, next) { const f = () => next(list(c, o)); subs.add(f); setTimeout(() => subs.has(f) && f()); return () => subs.delete(f); },
      find: async (c, o) => list(c, o),
      value: async p => p.split('/').reduce((x, k) => x?.[k], d) ?? null,
      async update(w) { for (const p in w) { const k = p.split('/'), z = k.pop(), at = k.reduce((x, y) => x[y] ||= {}, d); if (w[p] === null) delete at[z]; else at[z] = w[p]; } save(); }
    },
    auth: {
      me: shape,
      async create(em) { em = key(em); if (d.accounts[em]) throw { code: 'exists' }; d.accounts[em] = 'p' + Date.now().toString(36); d.me = em; save(); return shape(); },
      async signIn(em) { em = key(em); if (!d.accounts[em]) throw { code: 'wrong' }; d.me = em; save(); return shape(); },
      async reset() {}, async signOut() { d.me = null; save(); }
    }
  };
};
window.store.note = 'Preview only: use a made-up email and password. Nothing is sent or saved online.';
