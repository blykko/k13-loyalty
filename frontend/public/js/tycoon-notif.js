/* Rappels sur le téléphone : « tickets pleins » et « event du soir ».
 * Ce sont des notifications locales : le téléphone les programme lui-même, rien ne passe par un serveur.
 * Rien n'est envoyé sans accord : le jeu demande d'abord (carte dans le jeu), puis le téléphone.
 *   K13Notif.plan(s, now, prefs)  les rappels à programmer (calcul pur)     K13Notif.sync()     les programme s'ils ont changé
 *   K13Notif.afterPlay()          propose les rappels au bon moment         K13Notif.mount(el)  réglages de « Mon compte »
 * Sur le site (ou dans une app trop ancienne), window.K13Native.notify n'existe pas : tout reste caché.
 */
(function () {
  'use strict';
  const E = window.TycoonEngine, KEY = 'k13t-notif', MIN = 60e3, H = 36e5;
  const nat = () => (window.K13Native && window.K13Native.notify) || null;
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const put = p => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* */ } };
  const T = x => (window.tr ? window.tr(x) : x);
  let U = null, sig = null, timer = 0, goal = null;

  // ── Quoi, et quand ─────────────────────────────────────────────────────────────────────────────────
  // Jamais la nuit (heure du téléphone) : un rappel de tickets attend 9 h, un event de nuit est sauté
  const night = t => { const h = new Date(t).getHours(); return h >= 23 || h < 9; };
  const morning = t => { const d = new Date(t); if (d.getHours() >= 23) d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return d.getTime(); };
  const hour = t => { const d = new Date(t); return window.K13_LANG && window.K13_LANG !== 'fr' ? d.toLocaleTimeString(window.K13_LOCALE, { hour: 'numeric', minute: '2-digit' }) : `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`; };
  function plan(s, now, p) {
    const out = [], teams = (s.teams || []).filter((_, t) => E.fullTeam(s, t)).length; // une équipe incomplète ne joue pas : rien à rappeler
    if (!teams || (s.tuto || 0) < E.TUTO_DONE) return out;
    // Les 3 prochains events : 10 min avant. Ensuite, silence : on n'insiste pas auprès de quelqu'un qui ne revient pas.
    if (p.ev) {
      const seen = new Set();
      for (let k = 0; k < 4 && out.length < 3; k++) {
        const ev = E.eventInfo(now + k * 24 * H), at = ev.start - 10 * MIN;
        if (seen.has(ev.day) || at < now + MIN || night(at)) continue; seen.add(ev.day);
        out.push({ id: 201 + out.length, at, open: 'event', title: `🔥 ${T(`Event à ${hour(ev.start)}`)}`, body: `${T(ev.theme)}. ${T(`${E.EVENT_PLAYS} manches gratuites, un Pack Légende pour le 1er.`)}` });
      }
    }
    const full = p.tk ? E.ticketsFullAt(s, now) : null;
    if (full) {
      const at = night(full) ? morning(full) : full, near = out.find(n => Math.abs(n.at - at) < 45 * MIN);
      if (near) near.body += ` ${T('Tes tickets sont pleins aussi.')}`; // un seul rappel plutôt que deux coup sur coup
      else if (at - now > 10 * MIN) {
        const r = E.rivalInfo(s, at), n = teams * E.TICKET_MAX;
        out.push({ id: 101, at, open: 'cup', title: `🎟️ ${T('Tes tickets sont pleins !')}`, body: r && !r.won && r.their > r.pts ? T(`${n} tournois à jouer. ${T(r.name)} est devant toi, reprends la tête.`) : T(`${n} tournois à jouer avec tes équipes.`) });
      }
    }
    return out;
  }
  // Reprogramme tout, seulement si quelque chose a changé
  async function push(force) {
    const n = nat(); if (!n || !U || !U.V) return;
    const p = get(), list = p.tk || p.ev ? plan(U.live(), U.now(), p) : [], k = JSON.stringify(list.map(x => [x.id, Math.round(x.at / MIN), x.title, x.body]));
    if (!force && (k === sig || (sig === null && !list.length))) return;
    sig = k;
    // L'horloge du serveur fait foi dans le jeu ; le téléphone programme avec la sienne
    const off = U.now() - Date.now();
    try { await n.set(list.map(x => ({ ...x, at: x.at - off }))); } catch (e) { sig = null; console.warn('[Rappels]', e && e.message); }
  }
  const sync = () => { if (!nat()) return; clearTimeout(timer); timer = setTimeout(push, 1500); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && nat()) { clearTimeout(timer); push(); } });

  // ── Accord du joueur ───────────────────────────────────────────────────────────────────────────────
  // Renvoie true si les notifications sont permises (demande au téléphone si besoin)
  async function allow() {
    const n = nat(); if (!n) return false;
    let st = await n.status().catch(() => 'denied'); if (st === 'prompt') st = await n.ask().catch(() => 'denied');
    return st === 'granted';
  }
  async function turn(on) { // on = { tk, ev }
    const p = get();
    if (Object.values(on).some(Boolean) && !(await allow())) { U.track('notif', { k: 'blocked' }); return false; }
    put({ ...p, ...on, done: 1 }); U.track('notif', { k: 'set', ...on }); await push(true); return true;
  }
  const BLOCKED = () => (window.K13Native?.platform === 'android' ? 'Notifications bloquées : active-les dans les réglages du téléphone, Applications → Esport Tycoon.' : 'Notifications bloquées : active-les dans Réglages → Notifications → Esport Tycoon.');
  // Proposé quand le joueur vient de finir ses tickets : c'est là qu'un rappel sert. Deux fois au plus, à 3 jours d'écart.
  function afterPlay() {
    const n = nat(), p = get(), s = U && U.V && U.live(), box = document.getElementById('tg-offer');
    if (!n || !s || p.done || (p.asked || 0) >= 2 || Date.now() - (p.at || 0) < 72 * H || (s.tuto || 0) < E.TUTO_DONE || E.readyTeams(s, U.now()).length || !E.ticketsFullAt(s, U.now()) || !box.classList.contains('hidden')) return false;
    put({ ...p, asked: (p.asked || 0) + 1, at: Date.now() }); U.track('notif', { k: 'ask' });
    box.innerHTML = `<div class="tp-offer notif"><div class="tp-offer-rib">RAPPELS</div><div class="nt-bell">🔔</div><b class="tp-offer-t">On te prévient ?</b>
      <ul><li>Quand tes tickets sont pleins</li><li>Avant l'event du soir</li></ul>
      <button class="tp-big gold" data-notif="yes"><span>Oui, préviens-moi</span></button><button class="tp-later" data-later="1">Non merci</button>
      <small class="nt-note">Réglable à tout moment dans « Mon compte ».</small></div>`;
    box.classList.remove('hidden');
    return true;
  }

  // ── « Mon compte » ─────────────────────────────────────────────────────────────────────────────────
  async function mount(el) {
    if (!el) return;
    if (!nat()) { el.innerHTML = window.K13Native ? '<h4>Rappels</h4><p class="tp-note">Mets l\'app à jour pour être prévenu quand tes tickets sont pleins et avant l\'event du soir.</p>' : ''; return; }
    const st = await nat().status().catch(() => 'denied'), p = get(), ok = st === 'granted';
    if (!el.isConnected) return;
    el.innerHTML = `<h4>Rappels</h4><div class="tp-tabs tp-lang"><button data-notif="tk" class="${ok && p.tk ? 'on' : ''}">🎟️ Tickets pleins</button><button data-notif="ev" class="${ok && p.ev ? 'on' : ''}">🔥 Event du soir</button></div>${st === 'denied' ? `<p class="tp-note">${BLOCKED()}</p>` : ''}`;
  }
  async function click(k) {
    if (k === 'yes') { document.getElementById('tg-offer').classList.add('hidden'); const ok = await turn({ tk: true, ev: true }); return toast(ok ? '🔔 C\'est noté, on te prévient !' : BLOCKED(), ok ? 'success' : 'info'); }
    const p = get(), st = await nat().status().catch(() => 'denied'), now = st === 'granted' && !!p[k];
    const ok = await turn({ tk: st === 'granted' && !!p.tk, ev: st === 'granted' && !!p.ev, [k]: !now });
    if (!ok) toast(BLOCKED(), 'info');
    mount(document.getElementById('tp-acc-notif'));
  }

  // ── Rappel touché : on arrive sur le bon écran (l'app peut être en train de s'ouvrir) ──────────────
  function go() {
    if (!goal || !U || !U.V || document.getElementById('app-load')) return;
    const g = goal; goal = null; U.track('notif', { k: 'open', g });
    if (!document.getElementById('tg-cupres').classList.contains('hidden') || window.K13Pack?.isOpen?.()) return;
    U.openPanel(g === 'event' ? 'events' : 'cup', g === 'event' ? 'event' : undefined);
  }
  if (nat()) { try { nat().onTap(k => { goal = k || 'cup'; const t = setInterval(() => { go(); if (!goal) clearInterval(t); }, 400); setTimeout(() => clearInterval(t), 30e3); }); } catch { /* */ } }
  window.K13Notif = { init(u) { U = u; }, plan, sync, push, afterPlay, mount, click, get prefs() { return get(); } };
}());
