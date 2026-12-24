'use strict';
/**
 * Mouchard d'erreurs : tout ce qui casse chez un joueur (erreurs JS, promesses rejetées, console.error,
 * requêtes qui échouent ou répondent 5xx, retour de connexion en erreur) est envoyé au serveur, qui l'écrit
 * dans son journal avec le préfixe [Client] (admin → Serveur → journal, module « Client »).
 * Chargé en premier : il voit aussi les erreurs de chargement des autres scripts.
 */
(function () {
  const T0 = Date.now(), sent = new Set(), q = [];
  let total = 0;
  const realFetch = window.fetch.bind(window);
  const cut = (s, n) => String(s == null ? '' : s).slice(0, n);
  const ctx = () => ({
    page: location.pathname + location.search.replace(/([?&](code|state)=)[^&]*/g, '$1…'),
    t: Math.round((Date.now() - T0) / 1000), online: navigator.onLine, vis: document.visibilityState,
    pwa: !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches) || !!navigator.standalone,
    ua: cut(navigator.userAgent, 180),
  });
  function report(kind, msg, detail) {
    const key = `${kind}|${msg}`;
    if (sent.has(key) || total >= 30) return;
    sent.add(key); total++;
    q.push({ kind, msg: cut(msg, 300), detail: cut(detail, 700), at: Date.now(), ...ctx() });
    if (q.length >= 5) flush(); else setTimeout(flush, 3000);
  }
  function flush(beacon) {
    if (!q.length) return;
    const body = JSON.stringify({ errors: q.splice(0, 10) });
    try {
      if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/client-errors', new Blob([body], { type: 'application/json' }));
      else realFetch('/api/client-errors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body, keepalive: true }).catch(() => {});
    } catch {}
  }
  window.addEventListener('pagehide', () => flush(true));
  window.addEventListener('error', e => {
    if (e.target && e.target !== window && (e.target.src || e.target.href)) return report('chargement', `${e.target.tagName} introuvable`, e.target.src || e.target.href);
    if (/^ResizeObserver loop/.test(e.message || '')) return; // simple mise en page étalée sur deux images, pas une panne
    report('js', e.message || 'Erreur', `${e.filename || ''}:${e.lineno || ''}:${e.colno || ''}\n${e.error?.stack || ''}`);
  }, true);
  window.addEventListener('unhandledrejection', e => report('promesse', e.reason?.message || String(e.reason), e.reason?.stack || ''));
  const ce = console.error.bind(console);
  console.error = (...a) => { try { report('console', a.map(x => (x && x.message) || (typeof x === 'string' ? x : JSON.stringify(x))).join(' '), a.find(x => x && x.stack)?.stack || ''); } catch {} ce(...a); };
  // Requêtes : réseau coupé, serveur en erreur (5xx), ou /auth qui échoue
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input?.url || '', t = Date.now(), m = init?.method || 'GET';
    if (url.includes('/api/client-errors')) return realFetch(input, init);
    try {
      const r = await realFetch(input, init);
      if (r.status >= 500 || (url.includes('/auth/') && r.status >= 400 && r.status !== 401)) report('requête', `${m} ${url.split('?')[0]} → ${r.status}`, `${Date.now() - t} ms`);
      return r;
    } catch (e) {
      if (e?.name !== 'AbortError') report('réseau', `${m} ${url.split('?')[0]} : ${e?.message || e}`, `${Date.now() - t} ms`);
      throw e;
    }
  };
  // Retour de connexion Discord / Google en erreur
  const p = new URLSearchParams(location.search);
  if (p.get('error')) report('connexion', `${p.get('error')}${p.get('why') ? ` (${p.get('why')})` : ''}`, document.referrer ? `venant de ${cut(document.referrer, 120)}` : '');
  window.K13Report = report;
})();
