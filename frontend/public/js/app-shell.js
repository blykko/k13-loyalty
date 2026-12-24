/* Coquille de l'app mobile (/app) : remplace le site K13 autour du jeu.
 * Fournit les petites fonctions globales que le jeu utilise (api, toast…) et l'accueil :
 * jouer tout de suite en invité, ou se connecter avec Apple / Google (sauvegarde de la partie, mercato).
 */
/* eslint-disable no-unused-vars, no-var */
var STATE = { user: null };
function el(id) { return document.getElementById(id); }
function show(e) { (typeof e === 'string' ? el(e) : e)?.classList.remove('hidden'); }
function hide(e) { (typeof e === 'string' ? el(e) : e)?.classList.add('hidden'); }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmtNum(n) { return Number(n || 0).toLocaleString(window.K13_LANG === 'en' ? 'en-US' : 'fr-FR'); }
function fmtSecs(s) { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h ? `${h} h ${m} min` : `${m} min`; }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function updateBalance() {}
let toastT;
function toast(msg, type = 'info') {
  if (!msg) return;
  const t = el('toast');
  // Icônes du jeu à la place des emoji pièce / gemme (l'emoji 🪙 est gris sur iPhone)
  if (window.K13Icon && /[🪙💎]/u.test(msg)) t.innerHTML = String(msg).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/🪙/gu, window.K13Icon('coin', 'tst')).replace(/💎/gu, window.K13Icon('gem', 'tst'));
  else t.textContent = msg;
  t.className = 'toast show ' + type;
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 4500);
}
async function api(method, url, body) {
  try {
    const o = { method, headers: { 'Content-Type': 'application/json', ...(window.K13Native ? { 'X-App': window.K13Native.platform } : {}) }, credentials: 'same-origin' };
    if (body) o.body = JSON.stringify(body);
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 20000); o.signal = ctl.signal;
    const res = await fetch(url, o).finally(() => clearTimeout(tm));
    const data = await res.json().catch(() => ({ ok: false, message: 'Réponse invalide du serveur.' }));
    if (res.status === 401) { data.status = 401; window.K13App?.lost(); }
    return data;
  } catch { return { ok: false, message: 'Pas de connexion internet.' }; }
}
function logout() { window.K13App?.logout(); }

// Mouchard : note où en est le joueur. Si iOS coupe la page au premier plan (l'app se recharge seule), la note est
// encore là au redémarrage : on l'envoie au journal du serveur ([Client] coupure) et, si c'était pendant un pack,
// les ouvertures suivantes passent en version allégée sur ce téléphone. Fermeture ou recharge normale : note effacée.
(function () {
  const KEY = 'et-trace'; let step = '', on = true;
  const put = () => { try { if (on) localStorage.setItem(KEY, JSON.stringify({ step, t: Date.now() })); else localStorage.removeItem(KEY); } catch { /* */ } };
  let old = null; try { old = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* */ }
  if (old && window.K13Report) {
    window.K13Report('coupure', `page coupée par le téléphone · ${old.step || 'jeu'}`, `il y a ${Math.round((Date.now() - old.t) / 1000)} s · écran ${innerWidth}x${innerHeight}@${devicePixelRatio}`);
    if (/^pack/.test(old.step)) {
      try { localStorage.setItem('et-lite', '1'); } catch { /* */ }
      window.K13Cut = true;
    }
  }
  window.K13Trace = s => { step = s || ''; put(); };
  document.addEventListener('visibilitychange', () => { on = document.visibilityState === 'visible'; put(); });
  window.addEventListener('pagehide', () => { on = false; put(); });
  put();
})();

(function () {
  const N = window.K13Native;
  const App = window.K13App = { me: null };
  // Secret de l'invité : dans l'app il est gardé par le téléphone ; dans un navigateur (tests) dans localStorage
  async function guestSecret() {
    if (N) return N.secret();
    let v = localStorage.getItem('gg-guest-secret');
    if (!v) { const b = new Uint8Array(32); crypto.getRandomValues(b); v = Array.from(b, x => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('gg-guest-secret', v); }
    return v;
  }
  async function enter(me) {
    App.me = me; STATE.user = { id: me.id, username: me.name };
    hide('app-welcome');
    // Le jeu n'a pas répondu : on réessaie au lieu de laisser un écran vide
    if (window.Tycoon) for (let k = 0; !(await window.Tycoon.open()); k++) await sleep(Math.min(6000, 1500 * (k + 1)));
  }
  const L = (p, t) => { try { window.K13Load && window.K13Load.step(p, t); } catch { /* */ } };
  async function playGuest() {
    const r = await api('POST', '/api/app/guest', { secret: await guestSecret(), platform: N ? N.platform : 'web' });
    if (!r.ok) return toast(r.message || 'Connexion impossible.', 'error');
    enter(r.me);
  }
  // Apple (natif) / Discord / Google (navigateur sécurisé) : depuis l'accueil (connexion) ou le compte (sauvegarde de l'invité)
  async function signIn(provider) {
    if (!N) return toast('Disponible dans l\'app.', 'info');
    let r;
    try {
      if (provider === 'apple') r = await api('POST', '/api/app/auth/apple', { idToken: await N.login('apple') });
      else {
        if (!N.webLogin) throw new Error('Mets l\'app à jour (TestFlight) pour te connecter avec ' + (provider === 'google' ? 'Google' : 'Discord') + '.');
        r = await api('POST', '/api/app/web/finish', { code: await N.webLogin(provider) });
      }
    } catch (e) {
      const m = String(e && e.message || '');
      if (!/annul|cancel|1001/i.test(m)) toast(m || 'Connexion impossible.', 'error');
      return;
    }
    if (!r.ok) return toast(r.message || 'Connexion impossible.', 'error');
    if (App.me && r.switched) { toast('Partie retrouvée !', 'success'); return setTimeout(() => location.reload(), 600); }
    if (App.me) { App.me = r.me; toast('✅ Partie sauvegardée !', 'success'); window.Tycoon?.panel('account'); return; }
    enter(r.me);
  }
  App.start = async function () {
    L(0.12, 'Connexion au serveur…');
    const isIos = N ? N.platform === 'ios' : /iPhone|iPad/.test(navigator.userAgent);
    // Discord / Google n'apparaissent que s'ils sont configurés sur le serveur (sinon le bouton ne mènerait nulle part)
    const c = N ? await N.config().catch(() => ({})) : {};
    App.web = (c.web) || {};
    if (N) { el('aw-apple').classList.toggle('hidden', !isIos); el('aw-google').classList.toggle('hidden', !App.web.google); el('aw-discord').classList.toggle('hidden', !App.web.discord); }
    el('aw-discord').onclick = () => signIn('discord');
    el('aw-guest').onclick = playGuest;
    el('aw-apple').onclick = () => signIn('apple');
    el('aw-google').onclick = () => signIn('google');
    L(0.3, 'Connexion au serveur…');
    // Réseau absent ou serveur muet : on réessaie, sans jamais montrer l'écran de connexion à un joueur déjà connecté
    let r;
    for (let k = 0; ; k++) {
      r = await api('GET', '/api/app/me');
      if (r.ok) break;
      L(0.3, k < 2 ? 'Connexion au serveur…' : 'Pas de connexion : on réessaie…');
      await sleep(Math.min(5000, 800 * (k + 1)));
    }
    L(0.5, r.ok && r.me ? 'Chargement de ton QG…' : 'Presque prêt…');
    const ready = fn => (window.K13Load ? window.K13Load.ready(fn) : fn());
    if (r.ok && r.me) {
      try { await enter(r.me); } catch { /* le jeu affiche lui-même l'erreur */ }
      ready(() => { if (window.K13Cut) toast('Ouverture interrompue : tes cartes sont bien dans ta réserve.', 'info'); });
    } else ready(() => show('app-welcome'));
  };
  App.lost = function () { if (App.me) { App.me = null; location.reload(); } };
  App.logout = async function () {
    if (App.me?.guest && !confirm('Ta partie n\'est pas sauvegardée : en te déconnectant tu la perds. Continuer ?')) return;
    await api('POST', '/api/app/logout');
    if (App.me?.guest) localStorage.removeItem('gg-guest-secret');
    location.reload();
  };
  // Fenêtre « Mon compte » du jeu : sauvegarde, déconnexion, suppression (exigée par Apple), liens légaux
  App.mountAccount = function (box) {
    const me = App.me || {}, isIos = N ? N.platform === 'ios' : false;
    const btn = (p, label) => `<button class="tp-btn ${p}" data-appsign="${p}">${label}</button>`;
    box.innerHTML = `<h4>Sauvegarde</h4>
      ${me.guest ? `<p class="tp-note warn">⚠️ Ta partie n'est pas sauvegardée : si tu supprimes l'app ou changes de téléphone, tu la perds. Sauvegarde-la pour la garder et débloquer le mercato entre joueurs.</p>
        <div class="tp-appsign">${isIos || !N ? btn('apple', ' Sauvegarder avec Apple') : ''}${App.web?.discord ? btn('discord', 'Sauvegarder avec Discord') : ''}${App.web?.google ? btn('google', 'G  Sauvegarder avec Google') : ''}</div>`
      : `<p class="tp-note">✅ Partie sauvegardée${me.apple ? ' avec Apple' : ''}${me.google ? `${me.apple ? ' et' : ' avec'} Google` : ''}${me.discord ? `${me.apple || me.google ? ' et' : ' avec'} Discord` : ''}.</p>
        ${!me.apple && (isIos || !N) ? btn('apple', ' Ajouter Apple') : ''}${!me.discord && App.web?.discord ? btn('discord', 'Ajouter Discord') : ''}${!me.google && App.web?.google ? btn('google', 'G  Ajouter Google') : ''}`}
      <h4>Compte</h4>
      <p class="tp-note">Pseudo : <b>${esc(me.name || '')}</b></p>
      <div class="tp-appsign"><button class="tp-btn" data-applogout="1">Se déconnecter</button><button class="tp-btn danger" data-appdel="1">Supprimer mon compte</button></div>
      <p class="tp-note"><a href="/app/confidentialite" target="_blank">Confidentialité</a> · <a href="/app/conditions" target="_blank">Conditions</a></p>`;
    box.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.appsign) return signIn(t.dataset.appsign);
      if (t.dataset.applogout) return App.logout();
      if (t.dataset.appdel) {
        const v = prompt('Supprimer ton compte efface ta partie, tes joueurs et tes gemmes, pour toujours.\nTape SUPPRIMER pour confirmer.');
        if (v === null) return;
        const r = await api('POST', '/api/app/account/delete', { confirm: v });
        if (!r.ok) return toast(r.message || 'Suppression impossible.', 'error');
        localStorage.removeItem('gg-guest-secret');
        toast('Compte supprimé.', 'success'); setTimeout(() => location.reload(), 800);
      }
    };
  };
})();
