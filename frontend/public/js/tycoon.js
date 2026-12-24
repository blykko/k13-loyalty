/* K13 Tycoon : ton orga K13 vue de dessus (2D cartoon).
 * Le serveur fait foi : chaque achat s'applique tout de suite à l'écran (même moteur), puis part au serveur
 * en paquet. Si le serveur refuse ou si la connexion coupe, on se recale sur sa version, sans jamais bloquer. */
(function () {
  'use strict';
  const E = window.TycoonEngine, A = window.TycoonArt;
  const $ = id => document.getElementById(id);
  const F = n => E.fmt(n);
  const N = n => fmtNum(Math.floor(n));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let V = null, offset = 0, loop = null, sync = null, qty = '1', jersey = null, shopTab = 'packs';
  let k13Last = null;
  let ASSETS = {}, assetsV = -1, mapKey = '', panel = null, layout = null, pendingPanel = null, offerT = 0;
  const cam = { x: 0, y: 0, z: 1, fitted: false };

  // Animations : « calmes » par défaut (rien ne bouge sans raison, fluide sur les petites configs) ; complètes au choix
  const FX = { get: () => 'calm', set: v => { try { localStorage.setItem('k13-fx', v); } catch { /* */ } FX.apply(); }, apply: () => document.documentElement.classList.toggle('calm', FX.get() !== 'full') };
  FX.apply();
  const now = () => Date.now() + offset;
  const live = () => { const s = E.clone(V.state); E.settle(s, now(), V.mods); return s; };
  const mins = ms => { const m = Math.ceil(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
  const RAR = { commun: '#94a3b8', rare: '#3b82f6', 'épique': '#a855f7', 'légendaire': '#f59e0b', exclusif: '#21d4c6' };
  const KIND_ICO = { outfit: '👕', theme: '🏠', neon: '💡', mascot: '🐾' };
  const boom = () => { if (typeof confetti === 'function') confetti(); };
  const S = (n, a) => { try { window.K13Audio && window.K13Audio.sfx(n, a); } catch { /* */ } };
  // Icône : image de l'admin si elle existe, sinon l'icône dessinée du jeu
  const I = (k, cls = '') => { const u = ASSETS[`icon:${k}`]; return u ? `<img class="ic ${cls}" src="${esc(u)}" alt="">` : `<span class="ic ${cls}">${A.icon(k) || '•'}</span>`; };
  window.K13Icon = I;
  // La zone de jeu ne doit jamais défiler (un focus ou un scrollIntoView la décalait : fenêtres coupées, tuto mal placé)
  // (iOS fait aussi défiler les blocs « overflow:hidden » quand on touche un menu déroulant : on les remet en place)
  document.addEventListener('scroll', e => {
    const t = e.target; if (!t || t.nodeType !== 1 || !(t.scrollTop || t.scrollLeft)) return;
    if (t.id === 'tg' || (t.closest('#tg') && /hidden|clip/.test(getComputedStyle(t).overflowY + getComputedStyle(t).overflowX) && !/auto|scroll/.test(getComputedStyle(t).overflowY + getComputedStyle(t).overflowX))) { t.scrollTop = 0; t.scrollLeft = 0; }
  }, true); // les messages (toasts) affichent les vraies icônes du jeu à la place des emoji 🪙 💎
  const SI = it => { const u = ASSETS[`setup:${it.id}`]; return u ? `<img class="ic" src="${esc(u)}" alt="">` : `<span class="ic">${A.icon(it.id)}</span>`; };
  const eur = c => `${(c / 100).toFixed(2).replace('.', ',')} €`;
  // ── Suivi d'usage (page de stats de l'admin) : envoi groupé, rien de bloquant ──
  const SID = Math.random().toString(36).slice(2, 10);
  const evq = [];
  function track(name, data) { evq.push({ name, data, at: Date.now(), session: SID }); if (evq.length >= 15) flushEvents(); }
  // Parcours des joueurs : chaque bouton touché (le type d'action, la fenêtre ouverte), pour voir où ils vont,
  // ce qu'ils cherchent et où ils bloquent (admin → Tycoon → Parcours). Rien de personnel n'est envoyé.
  let lastTap = '', lastTapAt = 0;
  function tapLog(el, d) {
    const key = Object.keys(d)[0] || el.tagName.toLowerCase(), val = String(d[key] ?? '').slice(0, 24);
    const id = `${key}:${val}`, now = Date.now();
    if (id === lastTap && now - lastTapAt < 800) return;
    lastTap = id; lastTapAt = now;
    track('tap', { a: key, v: val, p: panel?.kind || 'map', dis: el.disabled ? 1 : undefined });
  }
  function flushEvents(beacon) {
    if (!evq.length) return;
    const body = JSON.stringify({ events: evq.splice(0, 40) });
    try {
      if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/user/tycoon/events', new Blob([body], { type: 'application/json' }));
      else fetch('/api/user/tycoon/events', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body, keepalive: true }).catch(() => {});
    } catch {}
  }
  setInterval(() => { if (V && document.visibilityState === 'visible' && $('page-tycoon')?.classList.contains('active')) track('beat'); flushEvents(); }, 60e3);
  window.addEventListener('pagehide', () => flushEvents(true));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushEvents(true); });
  const left = ms => { const m = Math.max(0, Math.round(ms / 60e3)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
  // Contenu de l'offre éclair en lignes lisibles
  const flashPerks = f => [...(f.packs || []).map(([id, k]) => `${k} × ${E.packOf(id).name}`), f.coins && `${F(f.coins)} pièces d'un coup`, f.gems && `${N(f.gems)} gemmes`, f.tickets && 'Tickets pleins pour toute l\'équipe', f.boost && `Boost ×2 pendant ${f.boost} h`, f.warp && `${f.warp} h de revenus en pièces`, f.cosName && `Skin « ${f.cosName} »`].filter(Boolean);
  const outfitColors = s => (E.COS_BY_ID[s.cos.eq.outfit] || E.COS_BY_ID['outfit:k13']).colors;
  const neonColor = s => { const c = (E.COS_BY_ID[s.cos.eq.neon] || {}).colors || ['#22d3ee']; return c.length > 1 ? '#a855f7' : c[0]; };
  const lookOf = (s, p) => ({ ...p.look, shirt: outfitColors(s)[0], shirt2: outfitColors(s)[1] || '#111827', cap: outfitColors(s)[0], headset: (p.setup.headset || 0) >= 1 ? 1 : 0, neon: neonColor(s) });
  const staffLook = i => A.worker(i * 17 + 3, { shirt: '#ffffff', shirt2: E.ROOMS[i].color, bg: '#e0f2fe' });
  const staffPic = (i, size) => (ASSETS[`staff:${E.ROOMS[i].id}`] ? `<img class="tp-pic" src="${esc(ASSETS[`staff:${E.ROOMS[i].id}`])}" width="${size}" height="${size}" alt="">` : A.portrait(staffLook(i), size));

  // ── Serveur : chargement et file d'actions ────────────────────────────────────
  async function req(method, body, ms = 12000) {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetch('/api/user/tycoon', { method, headers: { 'Content-Type': 'application/json', ...(window.K13Native ? { 'X-App': window.K13Native.platform } : {}) }, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined, signal: ctl.signal });
      return await res.json().catch(() => ({ ok: false, message: 'Réponse invalide du serveur.' }));
    } catch { return { ok: false, message: 'Connexion perdue : on se recale…' }; } finally { clearTimeout(tm); }
  }
  async function load() {
    const r = await req('GET');
    if (!r.ok) { toast(r.message || 'Jeu indisponible.', 'error'); return false; }
    window.K13Load?.step(0.75, 'On installe tes salles…');
    apply(r);
    if (r.offline) offlineCard(r.offline);
    if (r.delivered) showDelivered(r.delivered);
    track('session', { w: innerWidth, h: innerHeight, touch: matchMedia('(pointer:coarse)').matches ? 1 : 0, tuto: r.state.tuto, cups: r.state.stats.cups, poles: E.openPoles(r.state) });
    if (r.hypeGift) setTimeout(() => toast(`⚡ Bonus : +${F(r.hypeGift.coins)} pièces`, 'success'), 600);
    await loadAssets();
    window.K13Load?.step(0.92, 'Tes joueurs arrivent…');
    draw(true);
    if (pendingPanel) { const [k, tab] = pendingPanel; pendingPanel = null; if (tab) shopTab = tab; openPanel(k); }
    clearTimeout(offerT); offerT = setTimeout(() => offer('load'), 40e3);
    setTimeout(() => { if (!r.delivered && $('tg-offer').classList.contains('hidden') && $('tg-modal').classList.contains('hidden')) showPatch(); }, 1500);
    return true;
  }
  async function loadAssets() {
    if (!V || V.assetsV === assetsV) return;
    const r = await api('GET', '/api/user/tycoon/assets');
    if (r.ok) { ASSETS = r.assets || {}; assetsV = V.assetsV; document.querySelectorAll('#tg [data-ico]').forEach(el => { el.innerHTML = I(el.dataset.ico); }); }
  }
  function apply(r) { if (r.ads !== undefined) window.K13Ads?.init(r.ads); patchCheck(r); if (r.mega && r.mega.id !== megaShown && r.mega.endsAt > Date.now()) setTimeout(() => { if (V?.mega?.id === r.mega.id && $('tg-cupres').classList.contains('hidden')) showMega(r.mega); else megaPending = r.mega; }, 900); V = r; offset = r.now - Date.now(); for (const u of r.unlocked || []) celebrate(u); if (typeof updateBalance === 'function' && r.balance !== undefined) updateBalance(r.balance); if (window.K13Squad) setTimeout(() => window.K13Squad.render(), 0); }
  function celebrate(u) {
    S('notify');
    if (u.type === 'promo') { toast(`🎉 ${N(u.pr)} PR atteints !`, 'success'); boom(); }
    else toast(`🎉 ${u.pr ? `${N(u.pr)} PR : ` : ''}${u.text}`, 'success');
  }
  let lastSoft = 0, poorHits = [];
  function soft(msg) {
    S('error');
    if (/Pas assez de pièces/.test(msg)) { poorHits = poorHits.filter(t => Date.now() - t < 30e3).concat(Date.now()); if (poorHits.length >= 4) { poorHits = []; offer('poor'); } } if (Date.now() - lastSoft < 1200) return; lastSoft = Date.now(); const o = $('tg-soft'); if (/[🪙💎]/u.test(msg)) o.innerHTML = esc(msg).replace(/🪙/gu, I('coin')).replace(/💎/gu, I('gem')); else o.textContent = msg; o.classList.remove('hidden'); clearTimeout(soft.t); soft.t = setTimeout(() => o.classList.add('hidden'), 1800); }

  // Achats rapides : appliqués tout de suite, envoyés en paquet ; jamais de blocage
  const Q = { list: [], busy: false, t: 0 };
  // Étiquette de niveau d'un pôle (dessinée tout de suite au bon niveau, pas « Niv. 1 » le temps de la mise à jour)
  // Le niveau tient toujours dans sa case (80 de large), même « Niv. 1000 ★5 »
  const lvSize = x => String(Math.min(20, Math.floor(80 / (x.length * 0.52))));
  const lvTxt = l => { const tr = E.tierOf(l); return tr ? `Niv. ${l} ★${tr}` : `Niv. ${l}`; };
  function quick(a) {
    if (!V) return false;
    let res;
    try { const s = V.state, t = now(); E.settle(s, t, V.mods); res = E.act(s, a, t); } catch (e) { soft(e.message); return false; }
    if (res && res.tiers && res.tiers.length) setTimeout(() => { for (const x of res.tiers) { toast(`⭐ ${E.ROOMS[a.i].name} : palier ${x.name} ! Production ×${String(E.TIER_X).replace('.', ',')} · +${x.gems} 💎`, 'success'); track('tier', { i: a.i, tier: x.tier }); } S('top1'); boom(); draw(); }, 0);
    Q.list.push(a); clearTimeout(Q.t); Q.t = setTimeout(flush, 160);
    S(a.type === 'level' || a.type === 'train' || a.type === 'setup' || a.type === 'gear' ? 'level' : a.type === 'hire' || a.type === 'recruit' || a.type === 'place' ? 'buy' : 'tap');
    tick(); return true;
  }
  async function flush() {
    if (Q.busy || !Q.list.length) return;
    Q.busy = true;
    const batch = Q.list.splice(0, 80);
    const r = await req('POST', { type: 'batch', actions: batch });
    Q.busy = false;
    if (!r.ok) { Q.list.length = 0; await resync(r.message); }
    else {
      apply(r);
      if (r.result?.error) soft(r.result.error);
      const rest = Q.list.splice(0); // ce qui a été acheté pendant l'envoi : rejoué sur la version du serveur
      for (const a of rest) { try { E.settle(V.state, now(), V.mods); E.act(V.state, a, now()); Q.list.push(a); } catch {} }
      draw();
    }
    if (Q.list.length) { clearTimeout(Q.t); Q.t = setTimeout(flush, 60); }
  }
  async function resync(msg) {
    const r = await req('GET');
    if (r.ok) { apply(r); draw(true); if (r.delivered) showDelivered(r.delivered); }
    if (msg) soft(msg);
  }
  // Actions qui ont besoin de la réponse du serveur (cup, coffre, achats…)
  async function call(a) {
    clearTimeout(Q.t);
    for (let k = 0; k < 60 && (Q.busy || Q.list.length); k++) { if (!Q.busy) await flush(); else await sleep(80); }
    const r = await req('POST', a);
    if (!r.ok) { soft(r.message || 'Action impossible.'); return null; }
    if (r.url) { location.href = r.url; return null; }
    apply(r); draw();
    return r;
  }

  // ── Patch notes : affichées une fois à chaque mise à jour ──────────────────────────
  const PATCHNOTES = [
    { id: '2026-12-22', title: 'Série journalière et classement tout neuf', items: [
      ['🔥', 'Série journalière', 'Ouvre ton coffre chaque jour : la récompense monte jusqu\'au Pack Légende du 7e jour. Un jour raté ? Tu peux sauver ta série.'],
      ['🏆', 'Classement', 'Orgas, joueurs, fans et paliers dans une grande fenêtre, avec ta place en haut. Le PR d\'une orga additionne ses 5 meilleurs joueurs de chaque jeu.'],
      ['⏳', 'PR des inactifs', 'Un joueur qui ne joue plus perd son PR petit à petit après 7 jours.'],
      ['⚗️', 'Alchimie', 'Les rôles comptent plus que les pays. Lien orange : même région. L\'alchimie reste un petit plus (+5 max).'],
      ['🎁', 'Offres de packs', 'Des lots de packs moins chers, 10 minutes seulement.'],
    ] },
    { id: '2026-12-21', title: 'Les vrais pros, partout', items: [
      ['🌍', 'Que des vrais joueurs', 'Plus de 900 vrais pros des 6 jeux (pseudo, pays, rôle), dans tous les packs. Comme dans FIFA, il peut y avoir plusieurs Faker. Les GOAT sont à 98, et tes joueurs peuvent évoluer jusqu\'à 98.'],
      ['🤝', 'Mercato entre joueurs', 'Le mercato, ce sont uniquement les cartes mises en vente par les autres joueurs. Vente rapide : la carte disparaît contre 50 % de sa valeur.'],
      ['🎮', 'Écran Jouer', 'Les 6 jeux au même endroit, ton niveau face au tournoi, et « Tout jouer » pour enchaîner tous les tournois d\'une équipe d\'un coup.'],
      ['⚖️', 'Équilibrage', 'Tous les jeux donnent le même PR à niveau égal. L\'event du soir est ouvert à tous tes joueurs, tous jeux confondus.'],
      ['💎', 'Réseaux', 'Suis le jeu sur ses réseaux : des gemmes offertes, une fois par réseau (onglet Events).'],
      ['🍃', 'Plus fluide', 'Animations calmes par défaut et une bulle « À faire » au-dessus du menu pour savoir quoi faire.'],
    ] },
    { id: '2026-12-19b', title: 'Mercato dans tes équipes et packs rééquilibrés', items: [
      ['🧩', 'Tout au même endroit', 'Menu Équipe : réserve, mercato et tes ventes au même endroit. Touche un joueur pour le vendre ou le revendre au jeu.'],
      ['👑', 'Fondateur', 'Ton fondateur peut aller en réserve et jouer à n\'importe quel jeu.'],
      ['🎁', 'Packs', 'Les packs donnent des joueurs de tous les jeux, et coûtent beaucoup moins cher en earnings.'],
      ['⬆️', 'Évolution', 'Pour faire évoluer un joueur, il faut sacrifier des cartes de la même couleur que lui.'],
    ] },
    { id: '2026-12-19', title: 'Rosters par pays et coachs', items: [
      ['🗺️', 'Rosters par pays et coachs', 'Chaque pays a un roster par jeu, avec le nombre de places du vrai format (Turbo Ball : 3, Bomb Squad : 5…), plus une place de coach. Tout est ouvert : il suffit d\'y placer des joueurs.'],
      ['🧩', 'Écran d\'équipe', 'Menu Équipe : glisse les cartes sur le terrain, vois l\'alchimie changer avant de lâcher, et achète au mercato sans changer d\'écran.'],
      ['🃏', 'Nouvelles cartes', 'Bronze, Argent, Or, Légende, Icône et Coach : de nouveaux designs avec des reflets qui suivent le doigt.'],
      ['🎁', 'Ouverture des packs', 'Déchire le pack, fais défiler tes cartes, et la meilleure a droit à son entrée : drapeau, rôle, note, puis la carte.'],
      ['🌍', 'Classement mondial', 'Pour chaque jeu, le classement des meilleurs joueurs du monde, toutes orgas confondues.'],
    ] },
    { id: '2026-12-18b', title: 'Un jeu par joueur, alchimie et nouveaux packs', items: [
      ['🎮', 'Un jeu par joueur', 'Chaque joueur ne joue qu\'à un seul jeu, dans une équipe de ce jeu. Les cash cups ont un onglet par jeu, et le classement aussi.'],
      ['⚗️', 'Alchimie', 'Des rôles complémentaires (avec un IGL) et des coéquipiers du même pays ou de la même région donnent jusqu\'à +5 de niveau en cup.'],
      ['🏆', 'Résultats', 'Toute l\'équipe joue tous ses tickets, manche par manche : jamais deux joueurs à la même place, et un récap complet.'],
      ['🎁', 'Packs', 'Nouveaux Packs Bronze (20 gemmes) et Argent. Déchire le pack du bout du doigt pour l\'ouvrir.'],
    ] },
    { id: '2026-12-18', title: 'Events, paliers et nouveaux jeux', items: [
      ['🔥', 'Event du soir', 'Tous les soirs à 18 h 30 : 1 h de cups spéciales, 5 cups gratuites par joueur et un classement. Top 1 : un Pack Légende ; tout le monde gagne au moins un pack.'],
      ['⭐', 'Paliers des pôles', 'Niveaux 100, 250, 500, 750 et 1000 : production ×1,25 à chaque palier et quelques gemmes.'],
      ['🎮', 'Divisions', 'Tes nouvelles équipes peuvent jouer à d\'autres jeux : foot en voiture, FPS tactique, MOBA, auto-battler… chacun avec son format de tournoi.'],
      ['🧭', 'Nouveau menu', 'Équipe, Packs, Cash cup, Events et Boutique : tout à portée de pouce.'],
    ] },
    { id: '2026-12-17', title: 'Les packs arrivent', items: [
      ['🎁', 'Packs', 'Boutique → Packs : tire des joueurs au hasard (Or, 85+, Légende et Icône), en earnings ou en gemmes. Les taux sont affichés sur chaque pack.'],
      ['🪑', 'Réserve', 'Les joueurs tirés vont dans ta réserve (menu Équipe) : place-les, vends-les au mercato ou revends-les au jeu.'],
      ['★', 'Icônes', 'Cartes spéciales 95+, seulement dans les packs : +50 % d\'earnings en cup.'],
      ['⬆️', 'Évolution', 'Faire évoluer un joueur demande maintenant de sacrifier des joueurs de ta réserve.'],
      ['💸', 'Mercato', 'Le mercato, ce sont les cartes que les autres joueurs mettent en vente.'],
    ] },
    { id: '2026-12-14', title: 'Équilibrage et performances', items: [
      ['⚡', 'Plus fluide', 'Les grands locaux ne figent plus, même en zoomant ou très dézoomé : le jeu ne calcule plus que ce qui est à l\'écran.'],
      ['🏆', 'Cups', 'Gagner une cup est maintenant rare, même avec un joueur au max : chaque top 1 compte.'],
      ['🛠️', 'Matériel', 'Le setup et l\'entraînement coûtent bien plus cher. Leurs prix sont fixés à l\'arrivée de chaque joueur, d\'après tes revenus à ce moment-là, et repartent à zéro quand tu déménages.'],
      ['🏋️', 'Entraînement', 'Nouveau bouton « Max » : entraîne ton joueur d\'autant de niveaux que tes pièces le permettent.'],
      ['💸', 'Mercato', 'Prix de vente libre (de $1 à $100 000 000). Les légendes 90+ coûtent beaucoup plus cher.'],
      ['🎟️', 'Tickets', 'Recharge les tickets d\'un seul joueur depuis sa fiche.'],
    ] },
    { id: '2026-12-12', title: 'Grosse mise à jour', items: [
      ['🌍', 'Pays', 'Quand ton orga gagne 1aa pièces dans une seule ville, ouvre un QG aux États-Unis, puis en Corée, au Japon et au Brésil. Chaque pays a ses villes, son décor, sa monnaie et ses fans.'],
      ['✨', 'Bonus volants', 'Des bonus traversent l\'écran de temps en temps : touche-les avant qu\'ils partent !'],
      ['💰', 'Jackpots', 'Des offres limitées apparaissent quand ton orga passe un cap. Elles ne durent que 10 minutes.'],
      ['❤️', 'Earnings et fans', 'Visibles en haut de l\'écran. Les fans ont leur classement par pays.'],
      ['📱', 'Téléphone', 'Tes joueurs sont alignés en haut, tes pôles juste en dessous.'],
      ['🇬🇧', 'English', 'Le jeu existe en anglais : bouton de langue dans « Mon compte ».'],
    ] },
  ];
  let version = null;
  function patchCheck(r) {
    if (!r?.version) return;
    if (version && r.version !== version && !$('tg-update')) {
      // Le site a été mis à jour pendant que tu jouais : on propose de recharger
      const b = document.createElement('button');
      b.id = 'tg-update'; b.className = 'tg-update';
      b.innerHTML = '🎉 <b>Mise à jour dispo</b> · Toucher pour recharger';
      b.onclick = () => location.reload();
      $('tg').appendChild(b);
    }
    version = version || r.version;
  }
  function showPatch(force) {
    const last = PATCHNOTES[0];
    // Vu une fois par compte (enregistré dans la partie), pas à chaque connexion
    let seenHere = ''; try { seenHere = localStorage.getItem('k13t-patch') || ''; } catch { /* */ }
    const mark = () => { try { localStorage.setItem('k13t-patch', last.id); } catch { /* */ } if (V?.state?.patchSeen !== last.id) quick({ type: 'seen', id: last.id }); };
    if (!last || (!force && (V?.state?.patchSeen === last.id || seenHere === last.id))) { if (last && seenHere === last.id && V?.state?.patchSeen !== last.id) mark(); return false; }
    if (!force && (V?.state?.tuto || 0) < E.TUTO_DONE) { mark(); return false; } // nouveau joueur : le tuto suffit
    mark();
    track('patch', { id: last.id });
    const box = $('tg-offer');
    box.innerHTML = `<div class="tp-offer patch"><div class="tp-offer-rib">NOUVEAUTÉS</div><b class="tp-offer-t">${esc(last.title)}</b>
      <ul class="tp-patch">${last.items.map(([ic, t, d]) => `<li><span>${ic}</span><span><b>${esc(t)}</b><small>${esc(d)}</small></span></li>`).join('')}</ul>
      <button class="tp-big gold" data-later="1"><span>C'est parti !</span></button></div>`;
    box.classList.remove('hidden');
    return true;
  }

  // ── Bonus volants : ils traversent l'écran quelques secondes, il faut les toucher avant qu'ils partent ──
  const BONUS_GAP = 120e3;
  let bonusNext = 0, bonusEl = null;
  let flyerForced = null;
  function bonusTick() {
    if (!V || bonusEl || document.visibilityState !== 'visible' || !$('page-tycoon')?.classList.contains('active')) return;
    const s = V.state;
    // Envoyé par un admin : on le montre tout de suite
    if (s.forceFlyer && s.forceFlyer !== flyerForced && s.forceFlyer > (s.bonusAt || 0) && Date.now() - s.forceFlyer < 15 * 60e3) { flyerForced = s.forceFlyer; return spawnBonus(); }
    if ((s.tuto || 0) < E.TUTO_DONE) return;
    if (['tg-modal', 'tg-offer', 'tg-cupres'].some(id => !$(id).classList.contains('hidden'))) return;
    if (!bonusNext) bonusNext = Math.max(Date.now() + 20e3 + Math.random() * 25e3, (s.bonusAt || 0) + BONUS_GAP);
    if (Date.now() >= bonusNext) spawnBonus();
  }
  function spawnBonus() {
    const box = $('tg').getBoundingClientRect(), span = Math.max(60, box.height - 330);
    const el = document.createElement('button');
    el.className = 'tg-flyer';
    el.setAttribute('aria-label', 'Bonus');
    el.innerHTML = `<span class="tg-flyi">${I('chest')}</span><b>BONUS</b>`;
    $('tg').appendChild(el);
    bonusEl = el;
    track('bonus', { a: 'show' });
    // Déplacement en JavaScript (les animations CSS sont coupées si Windows réduit les animations)
    const ltr = Math.random() < 0.5, y0 = 150 + Math.random() * span, y1 = 150 + Math.random() * span;
    const x0 = ltr ? -110 : box.width + 20, x1 = ltr ? box.width + 20 : -110, T = 9000, t0 = performance.now();
    let got = false, raf = 0;
    const step = t => {
      if (got || !el.isConnected) return;
      const k = Math.min(1, (t - t0) / T);
      el.style.transform = `translate(${Math.round(x0 + (x1 - x0) * k)}px, ${Math.round(y0 + (y1 - y0) * k + Math.sin((t - t0) / 220) * 10)}px)`;
      if (k >= 1) return done();
      raf = requestAnimationFrame(step);
    };
    const done = () => { if (bonusEl !== el) return; cancelAnimationFrame(raf); el.remove(); bonusEl = null; bonusNext = Date.now() + BONUS_GAP + Math.random() * 60e3; };
    raf = requestAnimationFrame(step);
    el.addEventListener('click', async e => {
      e.stopPropagation();
      if (got) return;
      got = true; cancelAnimationFrame(raf);
      el.classList.add('got');
      track('bonus', { a: 'tap' });
      setTimeout(done, 450);
      const r = await call({ type: 'bonus' });
      if (!r) return;
      const x = r.result || {};
      boom();
      toast(x.kind === 'gems' ? `💎 Bonus : +${x.gems} gemmes !` : x.kind === 'boost' ? `🚀 Bonus : boost ×2 pendant ${x.minutes} min !` : x.kind === 'fans' ? `❤️ Bonus : +${N(x.fans)} fans !` : `🪙 Bonus : +${F(x.coins)} pièces (${x.minutes} min de revenus) !`, 'success');
    });
  }

  // Taille de l'écran de jeu, gardée en mémoire : la relire à chaque image force le navigateur
  // à recalculer toute la page (très lent avec un grand local, ça faisait tout figer)
  let BOX = null, PT = null, offRooms = [];
  const tgBox = () => BOX || (BOX = $('tg').getBoundingClientRect());
  const resetBox = () => { BOX = null; PT = null; };
  // ── Le plan du local (vue de dessus) ─────────────────────────────────────────────
  const CW = 86, PW = 56; // couloir (paysage), couloir-ascenseur (portrait)
  function computeLayout(s) {
    const box = tgBox();
    const portrait = box.width < 720 || box.height > box.width * 1.15;
    const shown = Math.min(E.ROOMS.length, E.openPoles(s) + 1);
    const W = A.W, H = A.H, rooms = [];
    let gaming, bw, bh;
    const corridors = [], gamings = [];
    const teams = s.teams || [{ name: 'Drop Squad' }], rT = E.recruitInfo(s)?.team;
    const slotsOf = t => E.teamPlayers(s, t).length + (rT === t || E.seatsOf(s, t) > E.teamPlayers(s, t).length ? 1 : 0);
    if (!portrait) {
      // Étages de 12 pôles (6 colonnes × 2 rangées autour d'un couloir) : le local s'agrandit sans devenir une bande infinie
      const PER = 12, FH = 2 * H + CW, GAP = 60;
      // Salles de jeu : seulement les rosters qui ont des joueurs (un roster par jeu, souvent vides)
      const used = teams.map((_, t) => t).filter(t => E.teamPlayers(s, t).length);
      if (!used.length) used.push(0);
      const GW = used.some(t => slotsOf(t) > 2) ? 660 : 440;
      const floors = Math.max(Math.ceil(shown / PER), used.length);
      used.forEach((t, k) => gamings.push({ x: 0, y: k * (FH + GAP), w: GW, h: FH, door: 'right', team: t }));
      gaming = gamings[0];
      for (let k = 0; k < shown; k++) {
        const f = Math.floor(k / PER), w = k % PER, y0 = f * (FH + GAP);
        rooms.push({ x: GW + Math.floor(w / 2) * W, y: y0 + (w % 2 ? H + CW : 0), door: w % 2 ? 'top' : 'bottom' });
      }
      for (let f = 0; f < floors; f++) { const n = Math.min(PER, shown - f * PER); if (n <= 0) continue; corridors.push({ x: f ? GW - 60 : GW, y: f * (FH + GAP) + H, w: Math.ceil(n / 2) * W + (f ? 60 : 0), h: CW, dir: 'h' }); }
      // escalier entre les étages
      for (let f = 1; f < floors; f++) corridors.push({ x: GW - 60, y: (f - 1) * (FH + GAP) + H, w: 60, h: f * (FH + GAP) - (f - 1) * (FH + GAP) + CW, dir: 'v', stairs: true });
      bw = GW + Math.min(PER / 2, Math.ceil(shown / 2)) * W; bh = floors * FH + (floors - 1) * GAP;
    } else {
      // Téléphone : les joueurs sont dans la bande du haut (#tg-strip), la carte ne montre que les pôles
      const y = 0;
      // Couloir au milieu, une salle de chaque côté
      const rows = Math.ceil(shown / 2);
      for (let k = 0; k < shown; k++) rooms.push(k % 2 ? { x: W + PW, y: y + Math.floor(k / 2) * H, door: 'left' } : { x: 0, y: y + Math.floor(k / 2) * H, door: 'right' });
      corridors.push({ x: W, y, w: PW, h: rows * H, dir: 'v' });
      bw = 2 * W + PW; bh = y + rows * H;
    }
    const corridor = corridors[0];
    const M = portrait ? 70 : 170;
    // Téléphone : un bandeau en haut du plan avec la ville, son monument et le décor du pays
    const T = portrait ? 120 : 0;
    return { portrait, shown, gaming, gamings, rooms, corridor, corridors, bw, bh, M, T, ww: bw + 2 * M, wh: bh + 2 * M + T };
  }
  function structKey(s) {
    return JSON.stringify([layout?.portrait, s.land, s.moves, s.rep, s.cos.eq, assetsV, s.rooms.map(r => [r.lvl > 0, E.furniture(r.lvl), r.gear, r.mgr]), s.players.map(p => [p.name, p.team, p.look, E.SETUP.map(x => p.setup[x.id])]), (s.teams || []).map(t => [t.name, t.seats]), Math.min(6, s.stats.wins || 0), !!E.recruitInfo(s), E.recruitInfo(s)?.cost]);
  }
  function draw(force) {
    if (!V) return;
    const s = live();
    const L = computeLayout(s);
    const key = structKey(s) + JSON.stringify([L.portrait, L.shown]);
    if (layout && !force && key === mapKey) renderStrip(s, L); // la bande se met à jour seule (évolution, Icône…), elle a son propre cache
    if (force || key !== mapKey || !layout || layout.portrait !== L.portrait) {
      const refit = !layout || layout.portrait !== L.portrait || !cam.fitted || layout.shown !== L.shown; // le local grandit : on recadre pour voir le nouveau pôle
      layout = L; mapKey = key;
      renderStrip(s, L);
      placeChrome();
      if (L.portrait) towerDraw(s, L);
      else {
        const w = $('tg-world');
        if (w.classList.contains('tg-tower')) { $('tg').insertBefore($('tg-strip'), document.querySelector('.tg-side')); w.className = 'tg-world'; }
        w.innerHTML = mapSVG(s, L); offRooms = [];
      }
      $('tg').style.background = A.worldLook(s.moves, s.land).lawn;
      if (refit) fit();
      applyCam();
    }
    renderPanel(false);
    tick();
  }
  // ── La tour (téléphone) : une salle par étage, en pleine largeur, défilement natif ────────────────
  // Chaque étage est une coquille légère ; son dessin n'existe que près de l'écran (mémoire du téléphone).
  const BOLT = '<svg class="tw-bolt" viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 1.5 4 13.6h6.2L8.4 22.5 20 9.4h-6.8z" fill="#2a1240" stroke="#2a1240" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  const TW = { h: 178, top: 0, keys: [], drawn: [], shown: -1 };
  function towerDraw(s, L) {
    const w = $('tg-world'), st = $('tg-strip');
    if (!w.classList.contains('tg-tower')) {
      $('tg').appendChild(st); w.className = 'tg-world tg-tower'; w.removeAttribute('style');
      w.innerHTML = `<div class="tw-sky"></div><header class="tw-roof" id="tw-roof"></header><section class="tw-house" id="tw-house"></section><div class="tw-floors" id="tw-floors"></div><footer class="tw-ground"></footer>`;
      $('tw-house').appendChild(st);
      TW.keys = []; TW.drawn = []; TW.shown = -1; TW.top = 0;
    }
    const nx = s.rooms.findIndex(r => !r.lvl), wl = A.worldLook(s.moves, s.land);
    setHTML2($('tw-roof'), `<svg class="tw-city" viewBox="0 0 390 74" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${Array.from({ length: 24 }, (_, k) => { const h = 14 + ((k * 53) % 40); return `<rect x="${k * 17 - 4}" y="${74 - h}" width="15" height="${h}" fill="#241a4d"/>${[0, 1, 2].map(j => (k * 7 + j * 5) % 3 ? `<rect x="${k * 17 - 1 + (j % 2) * 6}" y="${78 - h + j * 9}" width="3" height="3.5" fill="#ffd76a" opacity=".7"/>` : '').join('')}`; }).join('')}<g transform="translate(338 74) scale(.42)">${A.landmark(s.moves, 0, 0, s.land)}</g></svg>
      <div class="tw-sign"><span class="tw-flag">${A.flag(s.land || 'fr', 26)}</span><b>${esc(E.worldName(s))}</b>${s.rep ? `<i>★ ${s.rep}</i>` : ''}</div>
      <button class="tw-move hidden" id="tw-move" data-open="move">${I('move')}<span><b>Déménager</b><small id="tw-moven"></small></span></button>`);
    w.style.setProperty('--sky', wl.lawn);
    if (TW.shown !== L.shown) {
      const box = $('tw-floors');
      for (let i = box.children.length; i < L.shown; i++) { const d = document.createElement('section'); d.className = 'tw-floor'; d.dataset.f = i; box.appendChild(d); }
      while (box.children.length > L.shown) box.lastChild.remove();
      TW.shown = L.shown;
    }
    [...$('tw-floors').children].forEach((el, i) => {
      const r = s.rooms[i], R = E.ROOMS[i], k = r.lvl ? 'on' : i === nx ? 'plot' : 'off';
      if (TW.keys[i] === k) return;
      TW.keys[i] = k; TW.drawn[i] = '';
      el.id = `tg-room-${i}`; el.style.setProperty('--c', R.color); el.className = `tw-floor ${k}`;
      el.innerHTML = r.lvl ? `<div class="tw-scene tg-tap" data-act="run" data-i="${i}"><div class="tw-art"></div><div class="tw-hint"><span>👆 Touche pour lancer</span></div><div class="tw-fl"></div></div>
        <button class="tw-mgr tg-mgr" data-boost="${i}" aria-label="Manager"><span class="tw-mi"></span><b></b></button>
        <div class="tw-cyc"><i></i></div>
        <div class="tw-bar"><button class="tw-info" data-open="pole" data-i="${i}"><b>${R.emoji} ${esc(R.name)}</b><span class="tw-mile"><i></i></span><small><span class="tw-lv"></span><span class="tw-rt"></span></small></button>
          <button class="tw-up" data-up="${i}"><small></small><b></b></button></div>`
        : `<button class="tw-plot tg-plotbtn" data-act="open" data-i="${i}"><span class="tw-plote">${R.emoji}</span><span class="tw-plott"><small>Prochain étage</small><b>${esc(R.name)}</b></span><span class="tw-plotc"></span></button>`;
    });
  }
  const twPct = v => `${Math.max(0, Math.min(100, Math.round(v * 100)))}%`;
  const setT = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
  function towerTick(s, t, mods, dt) {
    const w = $('tg-world'), box = $('tw-floors'); if (!box || !box.children.length) return;
    const y0 = w.scrollTop, vh = w.clientHeight, off = box.offsetTop, neon = neonColor(s), fh = box.children[0].offsetHeight || TW.h;
    let ready = 0;
    s.rooms.forEach((p, i) => { if (p.lvl && p.mgr && p.abReady <= t) ready++; });
    [...box.children].forEach((el, i) => {
      const top = off + el.offsetTop, near = top < y0 + vh * 1.8 && top + fh > y0 - vh * 0.8, vis = top < y0 + vh && top + fh > y0;
      const p = s.rooms[i], R = E.ROOMS[i];
      if (!p.lvl) { const c = el.querySelector('.tw-plotc'); if (c) { const k = E.cost(s, i, 1), ok = k <= s.coins; setHTML2(c, `${F(k)} ${I('coin')}`); el.firstChild.classList.toggle('ok', ok); } return; }
      const art = el.querySelector('.tw-art');
      const key = near ? `${E.furniture(p.lvl)}|${p.gear}|${p.mgr ? 1 : 0}|${neon}` : '';
      if (TW.drawn[i] !== key) { TW.drawn[i] = key; art.innerHTML = near ? window.K13Rooms.scene(i, p, R, neon) : ''; }
      el.classList.toggle('vis', vis);
      if (!vis || (panel && i % 4 !== slow)) return;
      const on = E.working(p, t), ab = p.ab > t, cyc = E.cycle(s, i) * 1000, rate = E.ratePerSec(s, i, mods, t) * (ab ? (E.worldPerk(s).abilityX || E.ABILITY.x) : 1);
      const tr = E.tierOf(p.lvl), nm = E.nextMilestone(p.lvl), pm = [0, ...E.SPEED_AT, ...E.PROFIT_AT].filter(x => x <= p.lvl).reduce((a, b) => Math.max(a, b), 0);
      setT(el.querySelector('.tw-lv'), `Niv. ${p.lvl}${nm ? `/${nm}` : ''}${tr ? ` ★${tr}` : ''}`);
      setT(el.querySelector('.tw-rt'), on ? `${F(rate)}/s` : 'En pause');
      el.querySelector('.tw-mile i').style.width = nm ? twPct((p.lvl - pm) / (nm - pm)) : '100%';
      el.classList.toggle('boosted', ab); el.classList.toggle('idle', !on);
      const frac = !on ? 0 : cyc < 700 ? 1 : ((t % cyc) / cyc); el.querySelector('.tw-cyc i').style.transform = `scaleX(${frac.toFixed(3)})`;
      // Amélioration directe
      const k = qtyOf(s, i), c = E.cost(s, i, k), up = el.querySelector('.tw-up'), max = p.lvl >= E.MAX_LEVEL;
      up.disabled = max; up.classList.toggle('ok', !max && c <= s.coins);
      setT(up.firstChild, max ? 'Niveau' : `Améliorer${k > 1 ? ` ×${k}` : ''}`); setHTML2(up.lastChild, max ? 'MAX' : `${F(c)} ${I('coin')}`);
      // Manager : recruter, booster, en cours, en recharge
      const m = el.querySelector('.tw-mgr'), st = !p.mgr ? (R.mgr <= s.coins ? 'hire can' : 'hire') : ab ? 'run' : p.abReady > t ? 'wait' : 'go';
      if (m.dataset.st !== st) { m.dataset.st = st; m.className = `tw-mgr tg-mgr ${st}`; m.firstChild.innerHTML = !p.mgr ? '👔' : ab ? '🔥' : st === 'wait' ? '⏳' : BOLT; }
      setHTML2(m.lastChild, !p.mgr ? `${F(R.mgr)}` : ab ? mmss(p.ab - t) : st === 'wait' ? mins(p.abReady - t) : `×${E.worldPerk(s).abilityX || E.ABILITY.x}`);
      m.style.setProperty('--p', ab ? twPct((p.ab - t) / (E.ABILITY.ms * (E.worldPerk(s).abilityMs || 1))) : st === 'wait' ? twPct(1 - (p.abReady - t) / E.ABILITY.cooldown) : '100%');
      if (on && dt) {
        acc[i] = (acc[i] || 0) + rate * dt; acc[`t${i}`] = (acc[`t${i}`] || 0) + dt;
        if (acc[`t${i}`] >= Math.max(1.6, cyc / 1000)) { towerFloat(el, acc[i]); acc[i] = 0; acc[`t${i}`] = 0; }
      }
    });
    const rg = E.repGain(s), mv = $('tw-move'); if (mv) { mv.classList.toggle('hidden', !(rg >= 1 && E.openPoles(s) >= 4)); setT($('tw-moven'), `+${rg}★ pour toujours`); }
    const ba = $('tw-all'); ba.classList.toggle('hidden', ready < 2 || (s.tuto || 0) < E.TUTO_DONE); setT(ba.lastElementChild, String(ready));
    setT($('tw-qty').firstElementChild, { 1: '×1', 10: '×10', next: 'Palier', max: 'Max' }[qty] || '×1');
    $('tw-qty').classList.toggle('hidden', (s.tuto || 0) < E.TUTO_DONE);
  }
  function towerFloat(el, amount, cls = '') {
    const f = el.querySelector('.tw-fl'); if (!f || f.children.length > 2 || !(amount > 0 || cls)) return;
    const e = document.createElement('span'); e.className = cls; e.style.left = `${18 + Math.random() * 48}%`; e.textContent = cls ? amount : `+${F(amount)}`;
    f.appendChild(e); setTimeout(() => e.remove(), 1300);
  }
  // Le manager : un toucher suffit (recruter, ou lancer le boost ×3)
  function boostRoom(i) {
    const s = live(), p = s.rooms[i], t = now(), R = E.ROOMS[i];
    if (!p.lvl) return;
    if (!p.mgr) { if (R.mgr > s.coins) return soft(`${R.mgrName} coûte ${F(R.mgr)} pièces : il fera tourner la salle tout seul.`); if (quick({ type: 'hire', i })) { S('buy'); toast(`👔 ${R.mgrName} recruté : ${R.name} tourne tout seul !`, 'success'); draw(); } return; }
    if (p.ab > t) return soft(`Boost en cours : encore ${mmss(p.ab - t)}.`);
    if (p.abReady > t) return soft(`${R.mgrName} se repose : prêt dans ${mins(p.abReady - t)}.`);
    if (quick({ type: 'ability', i })) { S('win'); soft(`⚡ ${R.name} : production ×${E.worldPerk(s).abilityX || E.ABILITY.x} pendant ${mins(E.ABILITY.ms * (E.worldPerk(s).abilityMs || 1))} !`); window.K13Native?.haptic?.('success'); }
  }
  function boostAll() {
    const s = V.state, t = now(); let n = 0; E.settle(s, t, V.mods);
    s.rooms.forEach((p, i) => { if (!p.lvl || !p.mgr || p.abReady > t) return; try { E.act(s, { type: 'ability', i }, t); Q.list.push({ type: 'ability', i }); n++; } catch { /* pas prêt */ } });
    if (!n) return;
    clearTimeout(Q.t); Q.t = setTimeout(flush, 160); S('top1'); boom(); toast(`⚡ ${n} salles boostées : production ×${E.worldPerk(s).abilityX || E.ABILITY.x} !`, 'success'); track('tap', { k: 'boostall', n }); tick();
  }
  function upRoom(i) {
    const s = live(), k = qtyOf(s, i), c = E.cost(s, i, k);
    if (c > s.coins) { soft(`Il manque ${F(c - s.coins)} pièces pour améliorer ${E.ROOMS[i].name}.`); return false; }
    if (!quick({ type: 'level', i, k: qty === 'max' || qty === 'next' ? qty : Number(qty) })) return false;
    const el = $(`tg-room-${i}`); if (el) { towerFloat(el, `Niv. +${k}`, 'lvl'); const a = el.querySelector('.tw-up'); a.classList.remove('hit'); void a.offsetWidth; a.classList.add('hit'); }
    window.K13Native?.haptic?.('light');
    return true;
  }
  function mapSVG(s, L) {
    const th = A.theme(s.cos.eq.theme, s.land || 'fr'), neon = neonColor(s), M = L.M;
    let out = `<svg xmlns="http://www.w3.org/2000/svg" width="${L.ww}" height="${L.wh}" viewBox="0 0 ${L.ww} ${L.wh}" class="tg-svg">${A.DEFS}`;
    const wl = A.worldLook(s.moves, s.land);
    out += `<rect width="${L.ww}" height="${L.wh}" fill="${wl.lawn}"/><rect width="${L.ww}" height="${L.wh}" fill="url(#tg-lawn)"/>`;
    if (wl.sea) out += `<rect x="0" y="${L.wh - 70}" width="${L.ww}" height="70" fill="#5ec8e8"/><path d="M0 ${L.wh - 70} ${Array.from({ length: Math.ceil(L.ww / 60) }, (_, k) => `q15 -10 30 0 q15 10 30 0`).join(' ')}" fill="none" stroke="#fff" stroke-width="4" opacity=".7"/>`;
    // Arbres autour du bâtiment (toujours aux mêmes places)
    const trees = [];
    for (let x = 40; x < L.ww; x += 150) { trees.push([x + ((x * 7) % 40), M * 0.62]); trees.push([x + ((x * 13) % 50), L.wh - M * 0.18]); }
    if (!L.portrait) for (let y = M + 60; y < L.wh - M; y += 170) { trees.push([M * 0.45, y]); trees.push([L.ww - M * 0.45, y + 40]); }
    out += trees.filter(([, y]) => !wl.sea || y < L.wh - 80).map(([x, y], k) => (wl.deco && k % 4 === 2 ? A.landDeco(wl.deco, x, y, k) : wl.cactus && k % 2 ? A.cactus(x, y, 0.9) : k % 3 === 1 && !wl.palm ? A.bush(x, y) : A.tree(x, y, 0.8 + (k % 4) * 0.08, wl.tree, wl.palm && k % 2 === 0))).join('');
    // Panneau de la ville + son monument
    const sign = `${A.rr(0, 0, 290, 46, 12, '#2a2040')}<g transform="translate(12 10)">${A.flag(s.land || 'fr', 39).replace('<svg ', '<svg x="0" y="0" ')}</g>${A.txt(165, 31, `${E.worldName(s)}${s.rep ? `  ★ ${s.rep}` : ''}`, 21, '#fff')}`;
    if (L.portrait) {
      const by = M + L.T - 8;
      out += `<rect x="${M - 22}" y="${M - 10}" width="${L.bw + 44}" height="${L.T}" rx="18" fill="${A.mix(wl.lawn, '#000000', 0.08)}" opacity=".6"/>`;
      if (wl.deco) out += A.landDeco(wl.deco, M + 34, by, s.moves || 0) + A.landDeco(wl.deco, M + 110, by + 4, (s.moves || 0) + 1);
      else out += A.tree(M + 40, by, 0.8, wl.tree, wl.palm) + A.bush(M + 110, by);
      out += `<g transform="translate(${M + L.bw - 60} ${by}) scale(.62)">${A.landmark(s.moves, 0, 0, s.land)}</g>`;
      out += `<g transform="translate(${(L.ww - 290) / 2} ${M + 2})">${sign}</g>`;
    } else {
      out += `<g transform="translate(${M - 10} ${M + L.bh + 30})">${sign}</g>`;
      out += A.landmark(s.moves, L.ww - M * 0.5, M + L.bh * 0.55, s.land);
    }
    out += `<g transform="translate(${M} ${M + L.T})">`;
    out += `<rect x="-22" y="-22" width="${L.bw + 44}" height="${L.bh + 44}" rx="18" fill="#d9d4ca" stroke="${A.OL}" stroke-width="3"/>`;
    // Couloir + passants
    // Chaque pôle a son propre <svg> posé par-dessus le décor : quand un pôle bouge, le navigateur ne
    // redessine que lui (avec un seul grand <svg>, chaque animation redessinait les 20 000 éléments de la carte).
    const bx = M, by0 = M + L.T;
    const box = (x, y, w, h, cls, body) => `<svg xmlns="http://www.w3.org/2000/svg" class="tg-svg tg-rs${cls ? ` ${cls}` : ''}" style="left:${bx + x}px;top:${by0 + y}px" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" overflow="visible">${body}</svg>`;
    let walk = '', rooms = '';
    const c = L.corridor;
    for (const k of L.corridors) out += `<rect x="${k.x}" y="${k.y}" width="${k.w}" height="${k.h}" fill="${th.corridor}"/><rect x="${k.x}" y="${k.y}" width="${k.w}" height="${k.h}" fill="url(${k.stairs ? '#tg-tiles' : '#tg-corr'})"/>`;
    if (E.openPoles(s) >= 2) {
      const len = (c.dir === 'h' ? c.w : c.h) - 60;
      for (let k = 0; k < Math.min(2, E.openPoles(s) - 1); k++) {
        const p = A.worker(40 + k * 9, {}), sc = c.dir === 'h' ? 0.62 : 0.5, L2 = Math.round((c.dir === 'h' ? len : len - 80) / sc);
        const sx = c.dir === 'h' ? c.x + 30 : c.x + c.w / 2, sy = c.dir === 'h' ? c.y + c.h - 4 : c.y + 100;
        const vals = c.dir === 'h' ? `0 0; ${L2} 0; 0 0` : `0 0; 0 ${L2}; 0 0`;
        walk += `<g transform="translate(${sx} ${sy}) scale(${sc})"><g>${A.standing(0, 0, p)}${FX.get() === 'full' ? `<animateTransform attributeName="transform" type="translate" values="${vals}" dur="${22 + k * 9}s" begin="${-k * 7}s" repeatCount="indefinite"/>` : ''}</g></g>`;
      }
    }
    // Salle de jeu (l'équipe)
    const ri = E.recruitInfo(s);
    for (const g of L.gamings) {
      const ids = s.players.map((p, k) => (p.team || 0) === g.team ? k : -1).filter(k => k >= 0);
      rooms += box(g.x, g.y, g.w, g.h, '', `<g class="tg-room gaming">${A.gamingRoom({ w: g.w, h: g.h, th, players: ids.map(k => s.players[k]), ids, team: g.team, teamName: (s.teams || [])[g.team]?.name, outfit: outfitColors(s), neon, wins: g.team ? 0 : s.stats.wins || 0, mascotId: g.team ? null : s.cos.eq.mascot, door: g.door, img: ASSETS['room:gaming'],
        recruit: E.seatsOf(s, g.team) > E.teamPlayers(s, g.team).length ? { free: true, title: 'Place libre', label: 'Recruter', game: (s.teams[g.team] || {}).game || 'dropzone' } : ri && ri.team === g.team ? { ok: false, title: '+ Place', label: E.openPoles(s) < ri.poles ? `${ri.poles} pôles requis` : F(ri.cost), coin: E.openPoles(s) >= ri.poles } : null })}</g>`);
    }
    // Les pôles
    L.rooms.forEach((r, i) => {
      const def = E.ROOMS[i], room = s.rooms[i];
      if (!room.lvl) {
        out += `<g transform="translate(${r.x} ${r.y})" class="tg-room plot">${A.plot({ i, def, cost: F(E.cost(s, i, 1)), ok: false })}</g>`;
        return;
      }
      rooms += box(r.x, r.y, A.W, A.H, '', `<g class="tg-room" id="tg-room-${i}">
        <rect class="tg-tap" data-act="run" data-i="${i}" x="9" y="${A.WALL}" width="${A.W - 18}" height="${A.H - A.WALL - 9}" fill="transparent"/>
        <g pointer-events="none">${A.pole(i, room, def, { th, furni: E.furniture(room.lvl), neon, door: r.door, img: ASSETS[`room:${def.id}`] })}</g>
        ${roomUI(i, room.lvl)}</g>`);
    });
    out += `</g></svg>`;
    if (walk) out += box(0, 0, L.bw, L.bh, 'tg-walk', walk);
    out += rooms;
    // Pièces qui s'envolent : calque à part, au-dessus des pôles
    out += box(0, 0, L.bw, L.bh, 'tg-floatl', '<g id="tg-floats"></g>');
    return out;
  }
  // Boutons posés sur chaque pôle : niveau (+ flèche si achetable), staff, production
  function roomUI(i, lvl) {
    const W = A.W, H = A.H;
    return `<g class="tg-ui">
      <rect x="9" y="${H - 9}" width="${W - 18}" height="9" fill="#2a2040" opacity=".55"/><rect id="tg-wb-${i}" x="9" y="${H - 9}" width="0" height="9" fill="#ffd23f"/>
      <g class="tg-hint hidden" id="tg-hint-${i}" pointer-events="none"><g class="tg-bob">${A.rr(W / 2 - 74, 110, 148, 40, 14, '#ffffff')}${A.txt(W / 2, 137, '👆 Touche pour lancer', 15, '#2a2040')}</g></g>
      <g class="tg-lvl" data-open="pole" data-i="${i}" style="cursor:pointer">${A.rr(14, H - 62, 112, 48, 14, '#ffd23f')}
        <text id="tg-lv-${i}" x="62" y="${H - 38}" font-size="${lvSize(lvTxt(lvl))}" fill="#2a2040" text-anchor="middle" font-family="Lilita One, sans-serif">${lvTxt(lvl)}</text>
        <text id="tg-rt-${i}" x="62" y="${H - 20}" font-size="14" fill="#2a2040" text-anchor="middle" font-family="Lilita One, sans-serif"></text>
        <g class="tg-up" id="tg-up-${i}"><circle cx="112" cy="${H - 62}" r="15" fill="#3ccf4e" stroke="#2a2040" stroke-width="3"/><path d="M104 ${H - 60} L112 ${H - 70} L120 ${H - 60} M112 ${H - 70} L112 ${H - 54}" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none"/></g></g>
      <g class="tg-mgr" data-boost="${i}" style="cursor:pointer" id="tg-mg-${i}">${A.rr(W - 66, H - 62, 52, 48, 14, '#ffffff')}<g transform="translate(${W - 59} ${H - 57}) scale(0.8)">${A.ICONS.staff.replace(/<\/?svg[^>]*>/g, '')}</g><text id="tg-mgt-${i}" x="${W - 22}" y="${H - 18}" font-size="15" text-anchor="middle"></text></g>
    </g>`;
  }

  // ── Caméra : glisser pour se déplacer, molette/pincer pour zoomer ───────────────
  function fit() {
    if (!layout) return;
    const box = tgBox(), top = 74, bottom = 96;
    if (layout.portrait) { cam.fitted = true; return; }
    if (layout.portrait) { const g = phoneGutter(box.width); cam.z = Math.min(0.9, Math.max(0.3, (box.width - 2 * g) / layout.bw)); cam.x = (box.width - layout.ww * cam.z) / 2; cam.y = phoneTop() - (layout.M - 4) * cam.z; cam.fitted = true; return; }
    const vw = box.width, vh = box.height - top - bottom;
    // Téléphone : largeur fixe (le local tient entre les deux colonnes de boutons), on ne fait que défiler verticalement
    if (layout.portrait) { const g = phoneGutter(vw); cam.z = Math.min(1.1, Math.max(0.42, (vw - 2 * g) / layout.bw)); cam.x = (vw - layout.ww * cam.z) / 2; cam.y = top - (layout.M - 6) * cam.z; }
    else {
      const side = 90; // boutons ronds à gauche et à droite
      cam.z = Math.min(1.05, Math.max(0.3, Math.min((vw - 2 * side) / (layout.bw + 40), vh / (layout.bh + 60))));
      cam.x = (vw - layout.ww * cam.z) / 2; cam.y = top + (vh - layout.wh * cam.z) / 2;
    }
    cam.fitted = true;
  }
  // Haut de la zone de carte sur téléphone : sous la barre du haut et la bande des joueurs
  function phoneTop() {
    if (PT !== null) return PT;
    const box = tgBox(), st = $('tg-strip'), hud = document.querySelector('.tg-hud');
    const el = st && !st.classList.contains('hidden') ? st : hud;
    return (PT = el ? Math.round(el.getBoundingClientRect().bottom - box.top + 6) : 64);
  }
  // Place la bande des joueurs sous la barre du haut, et les colonnes de boutons dessous
  let chromeRO = null;
  function placeChrome() {
    PT = null;
    const hud = document.querySelector('.tg-hud'), st = $('tg-strip'), box = tgBox();
    if (!hud) return;
    // La barre du haut change de hauteur (chiffres qui s'allongent, 2e ligne, écran qui se redimensionne) :
    // la bande des joueurs reste toujours collée dessous
    if (!chromeRO && window.ResizeObserver) { chromeRO = new ResizeObserver(() => requestAnimationFrame(placeChrome)); chromeRO.observe(hud); chromeRO.observe($('tg')); }
    const hb = hud.getBoundingClientRect().bottom - box.top;
    if (layout?.portrait) {
      st.style.top = ''; const sd = document.querySelectorAll('.tg-side'); sd.forEach(e => { e.style.top = `${Math.round(hb)}px`; });
      const w = $('tg-world'), top = Math.round(hb + (sd[0]?.offsetHeight || 52)); if (w.classList.contains('tg-tower')) w.style.top = `${top}px`;
      return;
    }
    st.style.top = `${Math.round(hb)}px`;
    const below = !st.classList.contains('hidden') ? st.getBoundingClientRect().bottom - box.top : hb;
    document.querySelectorAll('.tg-side').forEach(e => { e.style.top = `${Math.round(below + 8)}px`; });
  }
  // Bande des joueurs (téléphone) : 5 joueurs en petit, alignés en haut
  let stripKey = '', stripTeam = 0;
  function renderStrip(s, L) {
    const st = $('tg-strip');
    $('tg').classList.toggle('portrait', !!L.portrait);
    if (!L.portrait) { st.classList.add('hidden'); stripKey = ''; return; }
    st.classList.remove('hidden');
    const nt = (s.teams || []).length;
    if (!(stripTeam < nt)) stripTeam = 0;
    const tm = stripTeam, ri = E.recruitInfo(s, tm), key = JSON.stringify([tm, s.players.map(p => [p.name, p.look, p.team, p.setup, p.ovr, p.icon]), s.cos.eq, ri && [ri.team, ri.cost, ri.poles], (s.teams || []).map(t => [t.name, t.seats])]);
    if (key === stripKey) return;
    stripKey = key;
    const free = Math.max(0, E.seatsOf(s, tm) - E.teamPlayers(s, tm).length);
    const nav = nt > 1 ? `<div class="tg-stripnav"><button data-striptm="-1" aria-label="Équipe précédente">◀</button><b>${esc(s.teams[tm].name)} · ${tm + 1}/${nt}</b><button data-striptm="1" aria-label="Équipe suivante">▶</button></div>` : '';
    st.classList.toggle('teams', nt > 1);
    st.innerHTML = nav + '<div class="tg-striprow">' + s.players.map((p, k) => ((p.team || 0) !== tm ? '' : `<button class="tg-sp tg-player ${E.cardRarity(E.playerOvr(p))}${p.icon ? ' icon' : ''}" data-player="${k}"><b>${esc(p.name)}</b>${A.deskPlayer(p, outfitColors(s), neonColor(s), 58)}<small id="tg-spr-${k}">PR</small><i class="tg-sptk" id="tg-stk-${k}"></i></button>`)).join('')
      + Array.from({ length: free }, () => `<button class="tg-sp free" data-open="team" data-arg="${esc((s.teams[tm] || {}).game || 'dropzone')}"><span class="tg-spplus">🪑</span><b>Place libre</b><small>Recruter</small></button>`).join('')
      + (ri ? `<button class="tg-sp add" data-open="recruit" data-arg="${ri.team}"><span class="tg-spplus">＋</span><b>Place</b><small>${E.openPoles(s) < ri.poles ? `${ri.poles} pôles` : `${F(ri.cost)}`}</small></button>` : '') + '</div>';
  }
  // Marge de chaque côté sur téléphone pour les colonnes de boutons
  const phoneGutter = vw => (vw < 380 ? 46 : 52);
  function clampCam() {
    if (!layout) return;
    const box = tgBox(), z = cam.z, M = layout.M * z, bw = layout.bw * z, bh = layout.bh * z;
    if (layout.portrait) {
      // Fenêtre fixe : x bloqué au centre, y borné au local (impossible de partir dans le vide)
      cam.x = (box.width - layout.ww * z) / 2;
      const top = phoneTop(), bottom = 86, hi = top - M, lo = Math.min(hi, box.height - bottom - M - bh - layout.T * z);
      cam.y = Math.min(hi, Math.max(lo, cam.y));
      return;
    }
    // Fenêtre fixe : sur chaque axe, si le local tient à l'écran il reste centré ;
    // sinon on peut glisser jusqu'à ses bords, jamais dans le vide
    const padL = 90, padR = 90, padT = 74, padB = 104;
    const axis = (pos, size, view, a, b) => {
      const room = view - a - b;
      if (size <= room) return a + (room - size) / 2 - M;
      return Math.min(a - M, Math.max(view - b - size - M, pos));
    };
    cam.x = axis(cam.x, bw, box.width, padL, padR);
    cam.y = axis(cam.y, bh, box.height, padT, padB);
  }
  let moveT = 0, moving = false;
  function applyCam() {
    if (layout?.portrait) return; // tour : défilement natif
    clampCam();
    const w = $('tg-world');
    w.style.transform = `translate(${Math.round(cam.x)}px, ${Math.round(cam.y)}px) scale(${cam.z})`;
    // La carte est une image à part (will-change) : zoomer ou glisser ne redessine plus ses milliers d'éléments.
    // À la fin du geste, on la redessine une fois à la nouvelle échelle pour qu'elle reste nette.
    moving = true;
    clearTimeout(moveT);
    moveT = setTimeout(() => { moving = false; w.style.willChange = 'auto'; requestAnimationFrame(() => requestAnimationFrame(() => { w.style.willChange = ''; })); }, 250);
  }
  function zoomAt(f, cx, cy) {
    const z = Math.min(1.6, Math.max(0.3, cam.z * f));
    cam.x = cx - (cx - cam.x) * (z / cam.z); cam.y = cy - (cy - cam.y) * (z / cam.z); cam.z = z; applyCam();
  }
  const pts = new Map(); let drag = null, moved = false, pinch = null;
  function onDown(e) {
    if (e.target.closest('.tg-hud, .tg-modal, .tg-dock, .tg-side, .tg-strip, .tg-flyer, .tg-tower, .tg-tools')) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y }; moved = false; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z }; }
  }
  function onMove(e) {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pts.size === 2 && !layout?.portrait) {
      const [a, b] = [...pts.values()], box = $('tg').getBoundingClientRect();
      zoomAt(pinch.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d / cam.z, (a.x + b.x) / 2 - box.left, (a.y + b.y) / 2 - box.top);
      moved = true; return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 8) return;
    moved = true; if (!layout?.portrait) cam.x = drag.cx + dx; cam.y = drag.cy + dy; applyCam();
  }
  function onUp(e) { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) { drag = null; setTimeout(() => { moved = false; }, 0); } }

  // ── À chaque image : chiffres, boutons, production ─────────────────────────────
  const acc = {};
  let lastTick = 0, slow = 0;
  const STILL_AT = 12;
  // « Que faire maintenant ? » : une seule chose claire à faire, touche-la et le jeu t'y emmène
  let goalAt = 0;
  function goalOf(s, t) {
    const tk = s.players.reduce((a, p) => a + E.tickets(p, t).n, 0);
    if (tk >= Math.max(4, s.players.length * 2)) return { ico: 'cup', txt: `${tk} tickets à jouer : lance une cup`, short: 'Lance une cup', cup: 1 };
    const bench = (s.bench || []).filter(p => p.role !== 'coach');
    for (const p of bench) { const g = p.game || 'dropzone', ti = (s.teams || []).findIndex(x => (x.game || 'dropzone') === g); if (ti >= 0 && E.seatsOf(s, ti) > E.teamPlayers(s, ti).length) return { ico: 'team', txt: `Place ${p.name} dans ton équipe ${E.gameOf(g).name}`, short: `Placer ${p.name}`, open: 'team', arg: g }; }
    if (E.PACKS.some(pk => bench.length + pk.n <= E.BENCH_MAX && E.packCurs(pk).some(c => E.packWallet(s, c) >= E.packPrice(s, pk, c)))) return { ico: 'pack', txt: 'Tu peux ouvrir un pack de joueurs', short: 'Ouvrir un pack', open: 'shop', tab: 'packs' };
    const up = s.rooms.map((r, i) => ({ r, i })).filter(x => x.r.lvl > 0 && E.cost(s, x.i, 1) <= s.coins).sort((a, b) => a.r.lvl - b.r.lvl)[0];
    if (up) return { ico: 'coin', txt: `Améliore ${E.ROOMS[up.i].name} (+ de pièces)`, short: 'Améliorer un pôle', open: 'pole', i: up.i };
    if (tk) return { ico: 'cup', txt: `${tk} ticket(s) à jouer : lance une cup`, short: 'Lance une cup', cup: 1 };
    return null;
  }
  function goalTick(s, t) {
    const el = $('tg-goal'); if (!el || Date.now() - goalAt < 1500) return; goalAt = Date.now();
    const busy = ['tg-modal', 'tg-offer', 'tg-cupres'].some(id => !$(id).classList.contains('hidden')) || (s.tuto || 0) < E.TUTO_DONE || $('tg-tuto');
    const g = busy ? null : goalOf(s, t);
    el.classList.toggle('hidden', !g);
    if (!g) return;
    const h = `<span class="tg-goalk">À faire</span>${I(g.ico)}<b class="l">${esc(g.txt)}</b><b class="s">${esc(g.short || g.txt)}</b><i>›</i>`;
    if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
    el.dataset.goal = JSON.stringify(g);
  }
  function tick() {
    if (!V || !layout) return;
    const s = live(), t = now(), mods = V.mods, dt = lastTick ? Math.min(2, (t - lastTick) / 1000) : 0;
    lastTick = t;
    $('tg-coins').textContent = F(s.coins);
    goalTick(s, t);
    const ips = E.incomePerSec(s, mods, t);
    $('tg-ips').textContent = `${F(ips)}/s${s.rep ? ` · ★${s.rep}` : ''}`;
    fitText($('tg-coins'));
    $('tg-gems').textContent = N(s.gems);
    const land = E.landOf(s);
    if ($('tg-flag').dataset.land !== land.id) { $('tg-flag').dataset.land = land.id; $('tg-flag').innerHTML = A.flag(land.id, 18); $('tg').style.setProperty('--land', land.color); $('tg').style.setProperty('--hue', `${land.hue || 0}deg`); $('tg-landflag').innerHTML = A.flag(land.id, 30); }
    $('tg-usd').textContent = E.usd(s.earnings);
    $('tg-fans').textContent = fansFmt(s.fans);
    $('dot-lands').classList.toggle('hidden', !(V.lands || []).some(l => l.unlocked && !l.started));
    $('tg-pr').textContent = E.prFmt(E.prOf(s, t));
    if (layout.portrait) s.players.forEach((p, k) => { const e = $(`tg-spr-${k}`); if (e) e.textContent = `${E.prFmt(E.prOf(p, t))} PR`; const tk = $(`tg-stk-${k}`); if (tk) { const n = E.tickets(p, t).n; tk.textContent = n || ''; tk.classList.toggle('hidden', !n); } });
    setHTML('tg-boost', `${I('boost')}<b>${s.boostUntil > t ? mins(s.boostUntil - t) : '×2'}</b>`);
    $('tg-boost').classList.toggle('on', s.boostUntil > t);
    const rg = E.repGain(s);
    $('tg-move').classList.toggle('hidden', !(rg >= 1 && E.openPoles(s) >= 4));
    setHTML('tg-move', `${I('move')}<b>+${rg}★</b>`);
    const top = offers(s, t)[0];
    $('tg-offerbtn').classList.toggle('hidden', !top);
    if (top) setHTML('tg-offerbtn', `<span class="tg-offi">${I(top.icon)}</span><span class="tg-offt"><b>${esc(top.title)}</b><small>${esc(top.price)}</small></span>`);
    adBubble(s, t);
    { const st = V.streak || {}, ch = $('tg-chest'); ch.classList.remove('hidden'); ch.classList.toggle('ready', !!V.chestReady); ch.classList.toggle('risk', !!st.risk);
      const n = st.claimed ? st.streak : st.risk ? st.streak : Math.max(0, st.next - 1); const b = $('tg-chestn'); if (b && b.textContent !== String(n)) b.textContent = n; }
    const tk = E.teamTickets(s, t);
    $('tg-cupn').textContent = tk;
    $('tg-cupbtn').classList.toggle('ready', tk > 0);
    slow = (slow + 1) % 4;
    if (layout.portrait) towerTick(s, t, mods, dt);
    else {
    // Pôles : seuls ceux visibles à l'écran sont mis à jour (un local de 70 pôles faisait tout figer)
    const vb = tgBox(), z = cam.z, M = layout ? layout.M : 0, T0 = layout ? layout.T || 0 : 0;
    const seen = r => { if (!r) return false; const x = cam.x + (M + r.x) * z, y = cam.y + (M + T0 + r.y) * z; return x < vb.width + 40 && x + A.W * z > -40 && y < vb.height + 40 && y + A.H * z > -40; };
    // Beaucoup de pôles à l'écran (très dézoomé) : on fige les animations et on rafraîchit les pôles moins souvent
    const nVis = s.rooms.reduce((a, p, i) => a + (p.lvl && seen(layout.rooms[i]) ? 1 : 0), 0), wasStill = $('tg-world').classList.contains('tg-still');
    const still = wasStill ? nVis > STILL_AT - 3 : nVis > STILL_AT;
    if (wasStill !== still) $('tg-world').classList.toggle('tg-still', still);
    s.rooms.forEach((p, i) => {
      if (!p.lvl) return;
      const vis = !layout || seen(layout.rooms[i]);
      // Hors écran : animations en pause (le navigateur n'a plus à les recalculer)
      if (offRooms[i] !== !vis) { offRooms[i] = !vis; $(`tg-room-${i}`)?.classList.toggle('tg-off', !vis); }
      if (!vis) return;
      // Fiche ouverte par-dessus la carte, geste en cours, ou très dézoomé : moins (ou pas) de mises à jour
      if (moving || (panel && i % 8 !== slow * 2) || (still && i % 4 !== slow)) return;
      const lv = $(`tg-lv-${i}`); if (!lv) return;
      { const txt = lvTxt(p.lvl); if (lv.textContent !== txt) { lv.textContent = txt; lv.setAttribute('font-size', lvSize(txt)); } }
      $(`tg-up-${i}`).classList.toggle('on', E.cost(s, i, 1) <= s.coins);
      const on = E.working(p, t), cyc = E.cycle(s, i) * 1000, rate = E.ratePerSec(s, i, mods, t) * (p.ab > t ? (E.worldPerk(s).abilityX || E.ABILITY.x) : 1);
      $(`tg-rt-${i}`).textContent = on ? `${F(rate)}/s` : 'EN PAUSE';
      $(`tg-rt-${i}`).setAttribute('fill', on ? '#2a2040' : '#c2410c');
      const wb = $(`tg-wb-${i}`);
      const frac = !on ? 0 : cyc < 400 ? 1 : ((t % cyc) / cyc);
      wb.setAttribute('width', String(Math.round((A.W - 18) * frac)));
      wb.setAttribute('fill', p.ab > t ? '#f97316' : '#ffd23f');
      $(`tg-hint-${i}`).classList.toggle('hidden', on);
      $(`tg-room-${i}`)?.classList.toggle('boosted', p.ab > t);
      const mg = $(`tg-mgt-${i}`);
      mg.textContent = !p.mgr ? '+' : p.ab > t ? '×3' : p.abReady > t ? '' : '⚡';
      $(`tg-mg-${i}`).classList.toggle('on', (!p.mgr && E.ROOMS[i].mgr <= s.coins) || (p.mgr && p.abReady <= t));
      // Pièces qui sortent du pôle
      if (on && dt) {
        acc[i] = (acc[i] || 0) + rate * dt;
        acc[`t${i}`] = (acc[`t${i}`] || 0) + dt;
        if (acc[`t${i}`] >= Math.max(1.2, cyc / 1000)) { floatCoin(i, acc[i]); acc[i] = 0; acc[`t${i}`] = 0; }
      }
    });
    // Chantier : prochain pôle
    const nextI = s.rooms.findIndex(r => !r.lvl);
    const plotc = $('tg-plotc');
    if (plotc && nextI >= 0) {
      const ok = E.cost(s, nextI, 1) <= s.coins;
      { const t = `Ouvrir · ${F(E.cost(s, nextI, 1))}`; if (plotc.textContent !== t) { plotc.textContent = t; const pc = $('tg-plotcoin'); if (pc) pc.setAttribute('transform', `translate(${Math.round(A.W / 2 - 10 + A.textW(t, 19) / 2 + 13)} ${A.H / 2 + 17})`); } }
      plotc.closest('.tg-plotbtn')?.classList.toggle('ok', ok);
    }
    }
    // Joueurs
    s.players.forEach((p, k) => { const el = $(`tg-pprt-${k}`); if (el) el.textContent = `${E.prFmt(E.prOf(p, t))} PR`; });
    const ri = E.recruitInfo(s);
    document.querySelector('.tg-recruit')?.classList.toggle('ok', !!ri && E.openPoles(s) >= ri.poles && ri.cost <= s.coins);
    // Points rouges
    const canMission = s.missions.some(m => E.missionProgress(s, m) >= m.goal);
    const P = V.pass, ev = E.eventInfo(t);
    const passReady = P.live && P.rewards.some(r => r.tier <= P.tier && ((r.free && !P.claimedFree.includes(r.tier)) || (P.premium && r.prem && !P.claimedPrem.includes(r.tier))));
    $('dot-defis').classList.toggle('hidden', !((V.socials || []).some(x => !x.done) || (V.event?.pending || []).length));
    $('dot-pass').classList.toggle('hidden', !passReady); $('tg-passbtn').classList.toggle('hidden', !P.live);
    { const f = P.live ? `${P.tier}/${P.rewards.length}` : ''; if ($('tg-passn').textContent !== f) $('tg-passn').textContent = f; }
    const pill = $('tg-evpill');
    if (pill) {
      const soon = !ev.live && ev.start - t < 3 * 3600e3;
      pill.classList.toggle('hidden', !(ev.live || soon));
      pill.classList.toggle('live', ev.live);
      const txt = ev.live ? `🔥 ${hm(ev.end - t)}` : `${hm(ev.start - t)}`;
      if (pill.textContent !== txt) pill.textContent = txt;
    }
    $('dot-packs')?.classList.toggle('hidden', !((s.tuto || 0) >= E.TUTO_DONE && E.PACKS.some(pk => (s.bench || []).length + pk.n <= E.BENCH_MAX && E.packCurs(pk).some(c => E.packWallet(s, c) >= E.packPrice(s, pk, c)))));
    $('dot-team').classList.toggle('hidden', !(ri && E.openPoles(s) >= ri.poles && ri.cost <= s.coins));
    updatePanel(s, t);
    tuto(s, t);
  }
  // Le chiffre rétrécit s'il est trop long pour sa case
  function fitText(el) { const n = el.textContent.length; el.style.fontSize = n > 7 ? '0.82em' : ''; }
  const htmlCache = {};
  function setHTML2(el, h) { if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; } }
  function setHTML(id, h) { const e = $(id); if (e && htmlCache[id] !== h) { htmlCache[id] = h; e.innerHTML = h; } }
  let floats = 0;
  function floatCoin(i, amount) {
    S('coin');
    const cc = $('tg-coins'); if (cc && !cc.classList.contains('bump')) { cc.classList.add('bump'); setTimeout(() => cc.classList.remove('bump'), 360); }
    if (floats > (document.documentElement.classList.contains('calm') ? 3 : 14) || !layout || !(amount > 0)) return;
    const r = layout.rooms[i], g = $('tg-floats'); if (!r || !g) return;
    floats++;
    const el = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    el.setAttribute('x', String(r.x + A.W / 2 + (Math.random() * 80 - 40)));
    el.setAttribute('y', String(r.y + 120));
    el.setAttribute('class', 'tg-float');
    el.setAttribute('text-anchor', 'middle');
    el.textContent = `+${F(amount)}`;
    g.appendChild(el);
    setTimeout(() => { el.remove(); floats--; }, 1300);
  }

  // ── Tuto de démarrage : une étape à la fois, une carte toujours lisible (haut ou bas selon l'écran) ──
  // kind « info » : bouton Suivant ; kind « do » : passe tout seul quand le joueur a fait l'action
  const TUTO = [
    { kind: 'info', title: 'Bienvenue dans ton QG 👋', text: 'Tu diriges une orga esport. Ton local fait gagner des pièces, et tes joueurs jouent des cups pour gagner du PR et grimper au classement.' },
    { kind: 'do', sel: '#tg-room-0 .tg-tap', title: 'Lance ton premier live', text: 'Touche ton studio stream : le live démarre et rapporte des pièces.', done: s => s.rooms[0].mgr || s.rooms[0].lvl > 1 || E.working(s.rooms[0], now()) },
    { kind: 'do', sel: '#tg-room-0 .tg-lvl', phone: '#tg-room-0 .tw-up', title: 'Améliore le studio', text: 'Touche le bouton d\'amélioration : plus de viewers, plus de pièces à chaque live. Monte le studio au niveau 3.', inPanel: { kind: 'pole', sel: '#pp-buy', text: 'Touche « Améliorer » : plus de viewers, plus de pièces à chaque live. Monte-le au niveau 3.' }, wait: s => (E.cost(s, 0, 1) > s.coins ? `Attends d'avoir ${F(E.cost(s, 0, 1))} pièces (relance le live en attendant).` : ''), done: s => s.rooms[0].lvl >= 3 || s.rooms[0].mgr },
    { kind: 'do', sel: '#tg-room-0 .tg-mgr', title: 'Recrute un manager', text: 'Touche le bouton du manager : il relance le live tout seul, même quand tu n\'es pas là. Ensuite, le même bouton lancera son boost ×3.', inPanel: { kind: 'pole', sel: '#pp-staff', text: 'Recrute-le ici. Ton QG tournera même quand tu dors.' }, wait: s => (E.ROOMS[0].mgr > s.coins ? `Il coûte ${F(E.ROOMS[0].mgr)} pièces : améliore et relance le studio en attendant.` : ''), done: s => s.rooms[0].mgr },
    { kind: 'info', sel: '.tg-hud', title: 'Tes ressources', text: 'En haut : tes pièces (et ce qu\'elles rapportent par seconde), tes gemmes 💎 et le PR de ton meilleur joueur.' },
    { kind: 'do', sel: '#tg-cupbtn', title: 'Ta première cup', text: 'Ton joueur a des tickets 🎟️ (1 toutes les 15 min). Touche le gros bouton « Jouer » pour lancer sa première cup.', inPanel: { kind: 'cup', sel: '#tp-cupall, [data-match]', text: 'Touche ce bouton : tes joueurs jouent et gagnent du PR et des earnings.' }, done: s => s.stats.cups > 0 },
    { kind: 'info', sel: '.tg-player', title: 'Ton joueur', text: 'Touche-le pour acheter son setup (souris, écran, PC…) et l\'entraîner. Plus il est fort, mieux il se classe en cup.' },
    { kind: 'do', sel: '.tg-plotbtn', title: 'Agrandis ton local', text: 'Ouvre un 2e pôle : chaque pôle rapporte des pièces en plus.', wait: s => (E.cost(s, 1, 1) > s.coins ? `Il faut ${F(E.cost(s, 1, 1))} pièces : ton studio les gagne tout seul.` : ''), done: s => s.rooms[1].lvl > 0 },
    { kind: 'info', sel: '.tg-dock', title: 'Le menu', text: 'Équipe (joueurs et divisions), Packs, Events (event du soir, défis, pass) et Boutique. Les boutons en haut : coffre du jour, classement, mercato…' },
    { kind: 'info', title: 'À toi de jouer 🚀', text: 'Fais tourner ton QG, monte tes joueurs et vise le haut du classement. Perdu ? La bulle « À faire » au-dessus du menu te dit toujours quoi faire.' },
  ];
  let tutoScrolled = -1;
  function tutoStep(n) { if (quick({ type: 'tuto', step: n })) { track('tuto', { step: n }); tutoScrolled = -1; } }
  function tuto(s, t) {
    const card = $('tg-tcard'), spot = $('tg-spot');
    const st = s.tuto === undefined ? 0 : s.tuto;
    const hide = () => { card.classList.add('hidden'); spot.classList.add('hidden'); };
    const d0 = TUTO[st];
    // Dans une fenêtre : le tuto ne continue que si l'étape s'y passe (ex. bouton Améliorer du studio)
    const inP = panel && d0?.inPanel && panel.kind === d0.inPanel.kind;
    if (!s.startGame && !(s.stats.cups > 0) && !tuto.chose && window.K13Squad && !panel) { tuto.chose = true; setTimeout(() => window.K13Squad.open(), 600); }
    if (window.K13Squad && window.K13Squad.isOpen()) return hide();
    if (st >= E.TUTO_DONE || (panel && !inP) || !$('tg-cupres').classList.contains('hidden') || !$('tg-offer').classList.contains('hidden')) return hide();
    const d = inP ? { ...d0, ...d0.inPanel } : d0;
    if (!d) return tutoStep(E.TUTO_DONE);
    if (d.done && d.done(s, t)) { if (inP) closePanel(); return tutoStep(st + 1); }
    const root = $('tg').getBoundingClientRect();
    const el = d.sel ? document.querySelector((layout?.portrait && !inP && d.phone) || d.sel) : null;
    // Amène la cible à l'écran une fois par étape (téléphone : défilement vertical)
    if (el && tutoScrolled !== st) {
      tutoScrolled = st;
      const b = el.getBoundingClientRect();
      if (b.top < root.top + 80 || b.bottom > root.bottom - 120) { if (layout?.portrait) { if (el.closest('.tg-tower')) $('tg-world').scrollTop += (b.top + b.height / 2) - (root.top + root.height * 0.42); } else cam.y += (root.top + root.height / 2) - (b.top + b.height / 2); applyCam(); }
    }
    let r = el ? el.getBoundingClientRect() : null;
    if (r && (r.width < 2 || r.bottom < root.top || r.top > root.bottom)) r = null;
    if (r) {
      const pad = 8;
      Object.assign(spot.style, { left: `${r.left - root.left - pad}px`, top: `${r.top - root.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
      spot.classList.remove('hidden', 'full');
    } else { spot.classList.remove('hidden'); spot.classList.add('full'); }
    const wait = d.wait ? d.wait(s) : '';
    const key = `${st}|${wait}|${inP ? 1 : 0}`;
    if (card.dataset.key !== key) {
      card.dataset.key = key;
      card.innerHTML = `<div class="tg-tdots">${TUTO.map((_, k) => `<i class="${k < st ? 'on' : k === st ? 'cur' : ''}"></i>`).join('')}</div>
        <b>${esc(d.title)}</b><p>${esc(d.text)}</p>${wait ? `<p class="tg-twait">⏳ ${esc(wait)}</p>` : ''}
        <div class="tg-tbtns"><button type="button" class="tg-tskip" data-tuto="skip">${st === TUTO.length - 1 ? '' : 'Passer le tuto'}</button>${d.kind === 'info' ? `<button type="button" class="tp-btn gold" data-tuto="next">${st === TUTO.length - 1 ? 'C\'est parti !' : 'Suivant'}</button>` : '<span class="tg-tdo">👆 À toi !</span>'}</div>`;
    }
    card.classList.remove('hidden');
    // La carte va là où elle ne cache pas la cible : en bas si la cible est en haut, et inversement
    const atTop = r && (r.top + r.height / 2 - root.top) > root.height * (inP ? 0.62 : 0.5);
    card.classList.toggle('top', !!atTop); card.classList.toggle('mid', !r);
  }

  // ── Panneaux ─────────────────────────────────────────────────────────────────────
  function openPanel(kind, arg) { track('panel', { kind }); openPanel_(kind, arg); if (kind === 'shop' && shopTab === 'packs') dealPeek(); }
  function openPanel_(kind, arg) {
    if (kind === 'market' && window.K13Squad) { closePanel(); return window.K13Squad.open(undefined, 'market'); }
    if (kind === 'team' && window.K13Squad) { closePanel(); return window.K13Squad.open(typeof arg === 'string' ? arg : undefined); }
    if ((kind === 'events' && arg === 'pass')) { kind = 'pass'; arg = undefined; } else if (kind === 'defis' || kind === 'missions' || kind === 'reseaux') { evTab = 'reseaux'; kind = 'events'; } else if (kind === 'events' && typeof arg === 'string') evTab = arg;
    if (kind === 'events' && evTab === 'event') resync();
    if (kind === 'rewards') { kind = 'top'; arg = undefined; topMode = 'rewards'; topTab = 'pr'; } else if (kind === 'top') { topTab = typeof arg === 'string' ? arg : 'pr'; if (arg === undefined) topMode = topMode === 'rewards' ? 'orgs' : topMode; }
    unmountDefis(); panel = { kind, arg }; $('tg-modal').classList.remove('hidden'); renderPanel(true); $('tg-mbody').scrollTop = 0; if (kind === 'events' && evTab === 'defis' && typeof loadAll === 'function') loadAll().catch(() => {}); }
  // En sortant d'une fenêtre : une offre limitée toutes les 15 à 20 min environ (le serveur décide)
  let offerAskAt = 0;
  function closePanel() {
    const was = !!panel;
    unmountDefis(); panel = null; $('tg-modal').classList.add('hidden');
    if (!was || !V || (V.state.tuto || 0) < E.TUTO_DONE) return;
    const last = Math.max(V.state.mega?.at || 0, offerAskAt);
    if (Date.now() - last < (45 + Math.random() * 15) * 60e3 || !$('tg-offer').classList.contains('hidden') || Q.busy || Q.list.length) return;
    offerAskAt = Date.now();
    req('POST', { type: 'offer' }).then(r => { if (r?.ok && !Q.busy && !Q.list.length) { apply(r); draw(); } }).catch(() => {});
  }
  // Compte : les blocs de l'ancienne page (comptes liés, parrainage, réglages) sont prêtés à la fenêtre du jeu
  // puis remis à leur place à la fermeture (ils gardent leurs boutons et leur logique)
  const borrowed = [];
  function mountAccount(body) {
    unmountDefis();
    const pick = el => { if (!el) return null; const ph = document.createComment('k13-acc'); el.parentNode.insertBefore(ph, el); borrowed.push([el, ph]); return el; };
    const me = (typeof STATE !== 'undefined' && STATE.user) || {};
    body.innerHTML = `<div class="tp-acc-head"><span class="nav-avatar" id="tp-acc-av"><span>${esc((me.discord_username || me.username || '?')[0] || '?')}</span></span><div><b>${esc(me.discord_username || me.username || '')}</b><small>${window.K13App ? (window.K13App.me?.guest ? 'Invité' : 'Partie sauvegardée') : 'Membre'}</small></div><button class="tp-btn" data-acc="logout">Se déconnecter</button></div>
      <h4>Langue</h4><div class="tp-tabs tp-lang"><button data-setlang="fr" class="${window.K13_LANG !== 'en' ? 'on' : ''}">Français</button><button data-setlang="en" class="${window.K13_LANG === 'en' ? 'on' : ''}">English</button></div>
      <h4>Son</h4><div class="tp-tabs tp-lang"><button data-audio="sfx" class="${window.K13Audio?.get('sfx') ? 'on' : ''}">🔊 Bruitages</button><button data-audio="music" class="${window.K13Audio?.get('music') ? 'on' : ''}">🎵 Musique</button></div>
      <p class="tp-note"><button class="tp-btn" data-patch="1">📰 Voir les nouveautés</button></p>
      ${window.K13App ? '<div id="tp-acc-app"></div>' : `<h4>Comptes liés</h4><div class="tp-acc-slot" id="tp-acc-links"></div>
      <h4>Parrainage</h4><div class="tp-acc-slot" id="tp-acc-ref"></div>
      <h4>Réglages</h4><div class="tp-acc-slot" id="tp-acc-settings"></div>
      <p class="tp-note"><a href="/leaderboard" target="_blank">Classement du site</a></p>`}`;
    // App mobile : sauvegarde Apple / Google, déconnexion, suppression du compte (gérés par app-shell.js)
    if (window.K13App) { window.K13App.mountAccount($('tp-acc-app')); return; }
    const av = document.querySelector('#tg-avatar img'); if (av) $('tp-acc-av').innerHTML = `<img src="${av.src}" alt=""/>`;
    for (const id of ['accounts-row', 'epic-form', 'socials-form']) { const n = pick(document.getElementById(id)); if (n) $('tp-acc-links').appendChild(n); }
    const ref = pick(document.getElementById('ref-link')?.closest('.card')); if (ref) $('tp-acc-ref').appendChild(ref);
    const st = pick(document.querySelector('#page-profile .settings')); if (st) $('tp-acc-settings').appendChild(st);
    if (typeof loadAll === 'function') loadAll().catch(() => {});
    if (typeof loadProfile === 'function') loadProfile().catch?.(() => {});
  }
  const mountDefis = () => {};
  function unmountDefis() { while (borrowed.length) { const [el, ph] = borrowed.pop(); ph.parentNode?.insertBefore(el, ph); ph.remove(); } }
  let defCat = 'all', giftBusy = false, giftShow = null;
  const ST = () => (typeof STATE !== 'undefined' ? STATE : {});
  const defSig = () => JSON.stringify([(ST().challenges || []).map(c => [c.id, c.completed, c.pending, c.screenshotPending, c.progress?.current]), ST().gift?.available, defCat, giftShow && 1]);
  function chCard(c) {
    const data = `data-slug="${esc(c.slug)}" data-id="${c.id}"`;
    const isTime = c.type === 'watchtime' || c.type === 'vocal';
    const fmtP = v => (isTime && typeof fmtSecs === 'function' ? fmtSecs(v) : N(v));
    let btn;
    if (c.completed) btn = `<span class="tp-ch-done">${I('star')} Validé</span>`;
    else if (c.screenshotPending) btn = `<button class="tp-btn" data-action="verify" ${data}>En attente</button>`;
    else if (c.pending) btn = '<span class="tp-ch-wait">En attente</span>';
    else if (c.type === 'redirect') btn = `<button class="tp-btn gold" data-action="redirect" ${data}>Y aller</button>`;
    else if (c.type === 'screen') btn = `<button class="tp-btn gold" data-action="verify" ${data}>Envoyer</button>`;
    else if (c.progress && c.progress.current < c.progress.required) btn = `<button class="tp-btn" data-action="verify" ${data}>Actualiser</button>`;
    else btn = `<button class="tp-btn green" data-action="verify" ${data}>Valider</button>`;
    const tag = c.repeat_seconds === 86400 ? 'Chaque jour' : c.repeat_seconds === 604800 ? 'Chaque semaine' : c.repeat_seconds === 2592000 ? 'Chaque mois' : '';
    const prog = c.progress && c.progress.required > 0 && !c.completed ? `<div class="tp-bar"><i style="width:${Math.min(100, Math.round(c.progress.current / c.progress.required * 100))}%"></i></div><small>${fmtP(c.progress.current)} / ${fmtP(c.progress.required)}</small>` : '';
    const ico = (typeof PLATFORMS !== 'undefined' && PLATFORMS[c.platform]?.icon) || '⭐';
    return `<div class="tp-ch${c.completed ? ' done' : ''}"><span class="tp-ch-ico ${esc(c.platform)}">${ico}</span>
      <div class="tp-ch-main"><b>${esc(c.name)}</b>${c.description && c.description !== c.name ? `<small>${esc(c.description)}</small>` : ''}
        <div class="tp-ch-meta"><span class="tp-ch-rew">${I('hype')} +${N(c.points)}</span>${tag ? `<span class="tp-ch-tag">${tag}</span>` : ''}</div>${prog}</div>
      <div class="tp-ch-act">${btn}</div></div>`;
  }
  function defisRealHTML() {
    const all = ST().challenges || [];
    const cats = typeof CATS !== 'undefined' ? CATS.filter(c => c.id === 'all' || all.some(x => matchesCat(x, c.id))) : [{ id: 'all', label: 'Tous' }];
    const list = all.filter(c => (typeof matchesCat === 'function' ? matchesCat(c, defCat) : true)).sort((a, b) => (a.completed - b.completed) || (b.points - a.points));
    const left = c => all.filter(x => !x.completed && (typeof matchesCat === 'function' ? matchesCat(x, c.id) : true)).length;
    return `<div class="tp-tabs wrap">${cats.map(c => `<button data-defcat="${esc(c.id)}" class="${defCat === c.id ? 'on' : ''}">${esc(String(c.label).replace(/^\S+\s/, ''))} <em>${left(c)}</em></button>`).join('')}</div>
      <div class="tp-chs">${list.map(chCard).join('') || '<p class="tp-note">Aucun défi ici pour l\'instant.</p>'}</div>`;
  }
  function giftHTML() {
    const g = ST().gift; if (!g) return '';
    if (giftShow) return `<div class="tp-gift"><b>Cadeau du jour</b><div class="tp-gift-boxes">${giftShow.values.map((v, n) => `<span class="tp-gbox ${n === giftShow.choice ? 'picked' : 'missed'}">${I(n === giftShow.choice ? 'hype' : 'chest')}<b>+${N(v)}</b></span>`).join('')}</div><small>+${N(giftShow.values[giftShow.choice])} Hype : des pièces arrivent dans ton QG</small></div>`;
    if (!g.available) return '';
    return `<div class="tp-gift"><b>Cadeau du jour</b><small>Choisis 1 coffre sur 3 : jusqu'à ${N(g.max)} Hype</small><div class="tp-gift-boxes">${[0, 1, 2].map(n => `<button class="tp-gbox" data-gift="${n}" ${giftBusy ? 'disabled' : ''}>${I('chest', 'big')}</button>`).join('')}</div></div>`;
  }
  let panelKey = '';
  function renderPanel(force) {
    if (!panel || !V) return;
    const s = live();
    // Ne pas reconstruire pendant un appui long (sinon le bouton disparaît sous le doigt)
    const key = JSON.stringify([panel, panelSig(s)]);
    if (!force && (key === panelKey || holdI)) return;
    panelKey = key;
    unmountDefis();
    const head = $('tg-mtitle'), body = $('tg-mbody'), k = panel.kind;
    $('tg-modal').dataset.kind = k;
    const R = {
      pole: () => { head.innerHTML = `${E.ROOMS[panel.arg].emoji} ${esc(E.ROOMS[panel.arg].name)}`; body.innerHTML = poleHTML(s, panel.arg); },
      player: () => { head.innerHTML = `${I('team')} ${esc(s.players[panel.arg]?.name || '')}`; body.innerHTML = playerHTML(s, panel.arg); },
      team: () => { head.innerHTML = `${I('team')} Ton équipe`; body.innerHTML = teamHTML(s); },
      recruit: () => { head.innerHTML = `${I('team')} Débloquer une place`; body.innerHTML = recruitHTML(s); },
      cup: () => { head.innerHTML = `${I('cup')} Jouer`; body.innerHTML = cupHTML(s); const on = body.querySelector('.tp-gtabs .on'); if (on && on.parentElement.scrollWidth > on.parentElement.clientWidth) on.parentElement.scrollLeft = on.offsetLeft - 20; },
      hype: () => { head.innerHTML = `${I('hype')} Bonus Hype`; body.innerHTML = hypeHTML(); },
      events: () => { head.innerHTML = `${I('event')} Events`; if (evTab === 'defis') evTab = 'reseaux'; body.innerHTML = evTabs(s) + (evTab === 'event' ? eventHTML(s) : evTab === 'pass' ? passHTML() : socialsHTML()); },
      missions: () => { head.innerHTML = `${I('defis')} Défis`; body.innerHTML = missionsHTML(s); mountDefis(); },
      defis: () => { head.innerHTML = `${I('defis')} Défis`; body.innerHTML = missionsHTML(s); mountDefis(); },
      move: () => { head.innerHTML = `${I('move')} Déménager`; body.innerHTML = moveHTML(s); },
      pass: () => { head.innerHTML = `${I('pass')} ${esc(V.pass.name)}`; body.innerHTML = passHTML(); },
      shop: () => { head.innerHTML = `${I('shop')} Boutique`; body.innerHTML = shopHTML(s); },
      rewards: () => { head.innerHTML = `${I('rewards')} Paliers de PR`; body.innerHTML = rewardsHTML(s); },
      top: () => { head.innerHTML = `${I('top')} Classement`; renderTop(); },
      market: () => { head.innerHTML = `${I('market')} Mercato`; renderMarket(); },
      lands: () => { head.innerHTML = `🌍 Tes pays`; body.innerHTML = landsHTML(s); },
      account: () => { head.innerHTML = `${I('team')} Mon compte`; mountAccount(body); },
      streak: () => { head.innerHTML = `🔥 Série journalière`; body.innerHTML = streakHTML(s); },
    }[k];
    if (R) R();
    updatePanel(s, now());
  }
  // Ce qui, quand ça change, demande de redessiner le panneau
  function panelSig(s) {
    const k = panel.kind;
    if (k === 'streak') return [s.streak, s.streakDay, s.gems];
    if (k === 'pole') { const r = s.rooms[panel.arg]; return [r.lvl > 0, r.mgr, r.gear, r.abReady > now()]; }
    if (k === 'player') { const p = s.players[panel.arg]; return p ? [p.name, p.setup, p.train, p.stats.cups, E.tickets(p, now()).n] : 0; }
    if (k === 'cup') return [cupGame, (s.teams || []).map(t => t.game), s.players.map(p => [p.name, p.team, p.stats.cups, E.tickets(p, now()).n, p.train, p.setup])];
    if (k === 'recruit') return [E.totalSeats(s), panel.arg];
    if (k === 'team') return [s.players.map(p => [p.name, p.team, p.stats.cups, p.train, E.tickets(p, now()).n]), (s.teams || []).map(t => [t.name, t.game]), E.newTeamInfo(s) && E.openPoles(s), newGame, (s.bench || []).length];
    if (k === 'missions' || k === 'defis') return [s.missions.map(m => m.id), defSig()];
    if (k === 'events') { const ev = E.eventInfo(now()); return [evTab, evTab === 'event' ? [ev.live, ev.day, JSON.stringify(V.event?.top), V.event?.me, V.event?.pending, s.players.map(p => [p.name, p.team, E.evPlays(p, ev.day)])] : evTab === 'pass' ? [s.pass] : [s.missions.map(m => m.id), defSig()]]; }
    if (k === 'shop') return [shopTab, s.cos, V.starter && 1, V.k13.map(i => i.bought)];
    if (k === 'move') return [E.repGain(s), s.rep];
    if (k === 'pass') return [s.pass];
    if (k === 'rewards') return [s.rewards, V.codes.length];
    if (k === 'hype') return [V.hype.week];
    if (k === 'market' || k === 'account') return 0;
    if (k === 'lands') return [s.land, Math.floor(Math.log10(Math.max(1, E.bestEarned(s)))), (V.lands || []).map(l => l.unlocked)]; // rechargé à l'ouverture et après chaque achat / vente
    return 0;
  }
  const qtyBar = () => `<div class="tp-qty">${[['1', '×1'], ['10', '×10'], ['next', 'Palier'], ['max', 'Max']].map(([q, l]) => `<button data-q="${q}" class="${qty === q ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const qtyOf = (s, i) => {
    const l = s.rooms[i].lvl;
    if (qty === 'max') return Math.max(1, E.maxBuy(s, i));
    if (qty === 'next') return Math.max(1, (E.nextMilestone(l) || l + 1) - l);
    return Math.max(1, Math.min(Number(qty), E.MAX_LEVEL - l));
  };
  function poleHTML(s, i) {
    const R = E.ROOMS[i], r = s.rooms[i];
    if (!r.lvl) return `<p class="tp-note">Ce pôle n'est pas encore ouvert.</p>`;
    return `<div class="tp-hero" style="--c:${R.color}"><span class="tp-emo">${R.emoji}</span><div class="tp-hero-main"><b id="pp-lvl">Niveau ${r.lvl}</b><small id="pp-mtxt"></small><div class="tp-bar"><i id="pp-mile"></i></div></div><div class="tp-rate"><b id="pp-rate"></b><small>pièces / s</small></div></div>
      <div class="tp-tierrow" id="pp-tier"></div>
      ${qtyBar()}
      <button class="tp-big" data-level="${i}" id="pp-buy"><span id="pp-buyl"></span><b id="pp-buyc"></b><small id="pp-gain"></small></button>
      <h4>Staff</h4>
      <div class="tp-staff">${staffPic(i, 58)}<div class="tp-staff-main"><b>${esc(R.mgrName)}</b><small>${esc(R.mgrRole)}</small><small id="pp-stxt"></small></div><button class="tp-btn" id="pp-staff" data-staff="${i}"></button></div>
      <h4>Équipements</h4>
      <div class="tp-gear">${R.gear.map((name, j) => `<div class="tp-gr"><div class="tp-gr-main"><b>${esc(name)}</b><span class="tp-dots" id="pp-gd-${j}"></span><small>+15 % de production par niveau</small></div><button class="tp-btn green" data-gear="${j}" data-i="${i}" id="pp-g-${j}"></button></div>`).join('')}</div>`;
  }
  function playerHTML(s, k) {
    const p = s.players[k]; if (!p) return '';
    const t = now(), pr = E.prOf(p, t), cup = E.cupFor(pr), R = E.ratingOf(p);
    const hist = [...p.cups].reverse().slice(0, 6);
    E.ensureTraits(p);
    return `<div class="tp-player"><div class="tp-face tp-facecard">${window.K13Cards.card({ id: p.card || k + 1, name: p.name, ovr: E.playerOvr(p), nat: p.nat, role: p.role, game: p.game, look: p.look }, { w: 104, cls: 'hov mini' })}</div>
        <div class="tp-player-main"><div class="tp-name"><b>${esc(p.name)}</b><button class="tp-ico" data-rename="${k}" title="Renommer">✏️</button></div>
          <div class="tp-renamebox hidden" id="tp-renamebox"><input id="tp-rename" maxlength="16" value="${esc(p.name)}"/><button class="tp-btn green" id="tp-renameok" data-p="${k}">OK</button></div>
          <span class="tp-chip">Accès jusqu'à : ${esc(E.cupName(cup.id, p.game))}</span>
          <div class="tp-rating"><span>Niveau</span><b>${R.toFixed(1).replace('.', ',')}</b><small>/100</small></div><div class="tp-bar"><i style="width:${R}%"></i></div></div></div>
      <div class="tp-tracker"><div>${I('pr')}<b>${E.prFmt(pr)}</b><small>PR (${E.PR_CUPS} cups)</small></div><div>${I('usd')}<b>${E.usd(p.earnings)}</b><small>Earnings</small></div><div><b>${p.stats.cups}</b><small>cups · ${p.stats.wins} top 1</small></div></div>
      ${evoHTML(s, k)}
      ${p.card && s.players.length > 1 ? `<button class="tp-btn tp-tobench" data-tobench="${k}">🪑 Mettre en réserve (libère sa place)</button>` : ''}
      <div class="tp-cuprow">${cupSelect(s, k)}</div>
      ${V.gemShop?.tickets_team && E.tickets(p, t).n < E.TICKET_MAX ? `<button class="tp-btn gold tp-tkone" data-gemshop="tickets_team" data-tkp="${k}" data-gems="${V.gemShop.tickets_team.gems}">${I('ticket')} Recharger ses tickets · ${V.gemShop.tickets_team.gems} ${I('gem')}</button>` : ''}
      <button class="tp-big gold" data-cup="${k}" id="pl-cup"><span>Jouer la cup</span><b id="pl-tk"></b><small id="pl-next"></small></button>
      <p class="tp-note">PR = ses ${E.PR_CUPS} dernières cups. À son niveau actuel (${R.toFixed(0)}), il peut viser environ <b>${E.prFmt(E.targetPR(R))} PR</b> : améliore-le pour aller plus haut.${E.prDropNext(p) ? ` À la prochaine cup, une vieille cup de <b>${N(E.prDropNext(p))} PR</b> s'efface.` : ''}</p>
      <h4>Setup</h4><p class="tp-note">Ses prix sont fixés à son arrivée dans l'orga, d'après tes revenus à ce moment-là. Ils repartent à zéro quand tu déménages.${k ? ` Joueur n°${k + 1} : ×${N(Math.pow(8, k))} par rapport au 1er joueur.` : ''}</p>
      <div class="tp-setup">${E.SETUP.map(it => { const l = p.setup[it.id] || 0; return `<div class="tp-it">${SI(it)}<b>${l ? esc(E.setupTierName(it, l)) : `Sans ${it.name.toLowerCase()}`}</b><span class="tp-dots small">${Array.from({ length: E.SETUP_MAX }, (_, n) => `<i class="${n < l ? 'on' : ''}"></i>`).join('')}</span>${l >= E.SETUP_MAX ? '<span class="tp-max">MAX</span>' : `<button class="tp-btn green" data-setup="${it.id}" data-p="${k}">${F(E.setupCost(it, l, s, k))} ${I('coin')}</button>`}</div>`; }).join('')}</div>
      <div class="tp-train">${I('train')}<div><b>Entraînement ${p.train}/${E.TRAIN.max}</b><small>Aim, build, stratégie : +0,3 de niveau</small></div>${p.train >= E.TRAIN.max ? '<span class="tp-max">MAX</span>' : `<button class="tp-btn green" data-train="${k}">${F(E.trainCost(p.train, s, k))} ${I('coin')}</button><button class="tp-btn gold tp-trmax" data-trainmax="${k}">Max</button>`}</div>
      ${hist.length ? `<h4>Dernières cups</h4><div class="tp-hist">${hist.map(c => `<div><span>${esc(E.cupName(c.cup, c.game || p.game))}</span><b>#${N(c.place)}${c.of ? `/${c.of}` : ""}</b><span>+${N(c.pr)} PR</span><span class="usd">${c.prize ? E.usd(c.prize) : '—'}</span></div>`).join('')}</div>` : ''}`;
  }
  // Série journalière : 7 jours de récompenses qui montent ; un jour raté remet à 1 (sauvetage possible en gemmes)
  const streakLbl = r => [r.pack ? E.packOf(r.pack).name : '', r.gems ? `${r.gems} 💎` : ''].filter(Boolean).join(' + ');
  function streakHTML(s) {
    const st = V.streak || { claimed: true, streak: s.streak || 0, next: (s.streak || 0) + 1 };
    const cur = st.claimed ? st.streak : st.next, base = Math.floor((Math.max(1, cur) - 1) / 7) * 7;
    const days = E.STREAK.map((r, k) => { const d = base + k + 1, done = st.claimed ? d <= st.streak : d < st.next, today = !st.claimed && d === st.next;
      return `<div class="tp-sday${done ? ' done' : ''}${today ? ' today' : ''}${k === 6 ? ' big' : ''}"><small>Jour ${d}</small>${r.pack ? packArt(E.packOf(r.pack), 'sm') : `<span class="tp-semo">${I('gem')}</span>`}<b>${esc(streakLbl(r))}</b>${done ? '<i>✓</i>' : ''}</div>`; }).join('');
    const head = st.claimed ? `<p class="tp-shead">🔥 <b>${st.streak} jour${st.streak > 1 ? 's' : ''} d'affilée</b><small>Reviens demain pour le jour ${st.next} : ${esc(streakLbl(E.streakReward(st.next)))}.</small></p>`
      : st.risk ? `<p class="tp-shead risk">😱 <b>Tu as raté un jour !</b><small>Ta série de ${st.streak} jours va repartir à zéro… sauf si tu la sauves.</small></p>`
      : `<p class="tp-shead">🔥 <b>${st.next > 1 ? `Jour ${st.next} : ta série continue !` : st.lost ? `Série perdue (${st.lost} jours). On repart !` : 'Ouvre ton coffre chaque jour'}</b><small>Chaque jour d'affilée, une meilleure récompense. Le 7e jour : un Pack Légende.</small></p>`;
    const btns = st.claimed ? '' : st.risk
      ? `<button class="tp-big gold" data-streak="keep"><span>Sauver ma série</span><b>Jour ${st.saveNext} · ${E.STREAK_SAVE} ${I('gem')}</b></button><button class="tp-btn tp-sreset" data-streak="reset">Non merci, recommencer au jour 1</button>`
      : `<button class="tp-big gold" data-streak="go"><span>Ouvrir le coffre du jour</span><b>${esc(streakLbl(E.streakReward(st.next)))} + ${V.chestMinutes} min de revenus</b></button>`;
    return `${head}<div class="tp-sdays">${days}</div>${btns}<p class="tp-note">Le coffre se recharge à minuit. Record : ${N(s.streakBest || st.streak || 0)} jour${(s.streakBest || st.streak || 0) > 1 ? "s" : ""}.</p>`;
  }
  async function claimStreak(keep) {
    if (keep && (V.state.gems || 0) < E.STREAK_SAVE) return needGems(E.STREAK_SAVE - (V.state.gems || 0));
    const r = await call({ type: 'chest', keep });
    if (!r) return;
    const x = r.result; track('streak', { day: x.day, saved: x.saved ? 1 : 0 });
    boom(); S('top1');
    toast(`🔥 Jour ${x.day}${x.saved ? ' (série sauvée)' : ''} : +${F(x.gained)} 🪙${x.gems ? ` · +${x.gems} 💎` : ''}${x.pack?.full ? ` · réserve pleine : +${x.pack.gems} 💎` : ''}`, 'success');
    if (x.pack && x.pack.cards.length) {
      closePanel();
      window.K13Pack.open({ pack: E.packOf(x.pack.pack), cards: x.pack.cards, S, again: null, title: `🔥 Série · jour ${x.day}<small>Ton cadeau du jour</small>`,
        onTeam: best => window.K13Squad && window.K13Squad.open(best && best.game) });
    } else renderPanel(true);
  }
  let newGame = 'dropzone';
  // Drapeau + rôle d'un joueur (alchimie) ; badge du jeu
  const traitTag = p => { const x = E.ensureTraits(p), n = E.natOf(x.nat), r = E.roleOf(x.role); return `<i class="tp-trait" title="${esc(n.name)} · ${esc(r.name)}">${n.flag} <span>${r.emoji} ${esc(r.name)}</span></i>`; };
  const gameTag = id => { const g = E.gameOf(id); return `<i class="tp-gbadge sm" style="--c:${g.color}">${g.emoji} ${esc(g.name)}</i>`; };
  function chemHTML(s, ti) {
    const c = E.chemistry(s, ti);
    if (c.n < 2) return `<div class="tp-chem off"><span>⚗️ <b>Alchimie</b></span><small>Il faut au moins 2 joueurs : rôles complémentaires et même pays ou région = petit bonus en cup.</small></div>`;
    const nats = {}; for (const p of E.teamPlayers(s, ti)) { const n = E.natOf(E.ensureTraits(p).nat); nats[n.flag] = (nats[n.flag] || 0) + 1; }
    const flags = Object.entries(nats).sort((a, b) => b[1] - a[1]).map(([f, k]) => `${f}${k > 1 ? `×${k}` : ''}`).join(' ');
    const col = c.score >= 70 ? '#16a34a' : c.score >= 40 ? '#f59e0b' : '#ef4444';
    return `<div class="tp-chem" style="--c:${col}"><span>⚗️ <b>Alchimie ${c.score}</b><em>+${String(c.bonus).replace('.', ',')} niveau en cup</em></span><span class="tp-chembar"><i style="width:${c.score}%"></i></span>
      <small><span>Pays : ${flags}</span> · <span>Rôles : ${c.distinct}/${Math.min(4, c.n)}</span> · <span>${c.igl ? 'IGL ✓' : 'Pas d\'IGL'}</span></small></div>`;
  }
  const FMT_LBL = { cups: 'Cash cups', bracket: 'Bracket', league: 'Ligue', lobby: 'Lobby de 8' };
  function gameChips(s, cur, attr) {
    return E.GAMES.map(g => { const ok = E.gameUnlocked(s, g); return `<button class="tp-gchip${g.id === cur ? ' on' : ''}${ok ? '' : ' locked'}" style="--c:${g.color}" ${attr} data-game="${g.id}"><span>${g.emoji}</span><b>${esc(g.name)}</b><small>${ok ? `${esc(g.genre)} · ${g.size === 1 ? 'solo' : `${g.size}v${g.size}`}` : `🔒 ${g.poles} pôles`}</small></button>`; }).join('');
  }
  function matchBox(s, ti, t) {
    const g = E.teamGame(s, ti);
    if (g.format === 'cups') return '';
    const ready = E.lineup(s, ti, t, g.size).length, gs = (s.gameStats || {})[g.id];
    const fmt = g.format === 'bracket' ? `${g.teams} équipes · BO${g.bo}` : g.format === 'league' ? `${g.teams} équipes · BO${g.bo} · 7 matchs` : `${g.lobby} joueurs`;
    const subs = Math.max(0, g.size - ready), tk = Math.max(0, ...E.teamPlayers(s, ti).map(p => E.tickets(p, t).n));
    return `<div class="tp-matchbox" style="--c:${g.color}"><div><b>${FMT_LBL[g.format]} · ${fmt}</b><small><span>${ready}/${g.size} joueur(s) prêt(s), 1 ticket chacun par tournoi.</span>${subs && ready ? ` <span>${subs} place(s) vide(s) : -4 de niveau par place.</span>` : ''}${gs ? ` <span>${gs.played} tournois · ${gs.wins} titre(s) · meilleur : #${gs.best}</span>` : ''}</small></div><div class="tp-mbtns"><button class="tp-btn gold" data-matchall="${ti}" ${ready >= 1 ? '' : 'disabled'}>Tout jouer${tk ? ` · ${tk} ${I('ticket')}` : ''}</button><button class="tp-btn" data-match="${ti}" ${ready >= 1 ? '' : 'disabled'}>1 tournoi</button></div></div>`;
  }
  // Jeux d'équipe : un tournoi, ou tous les tickets d'un coup (même écran de résultats que Drop Royale)
  const playMatchUI = ti => playTeam(ti, false), playAllMatchesUI = ti => playTeam(ti, true);
  async function playTeam(ti, all) {
    const s0 = live(), g = E.teamGame(s0, ti), box = resLoad(all ? `${g.name} : l'équipe joue tous ses tickets…` : `${g.name} · ${s0.teams[ti].name}`, g);
    const [r] = await Promise.all([call({ type: all ? 'matchall' : 'match', team: ti }), sleep(1000)]);
    if (!r) { box.classList.add('hidden'); return; }
    const list = all ? r.result.matches || [] : [r.result], best = list.reduce((b, m) => (!b || m.place < b.place ? m : b), null);
    if (all) track('match_all', { g: g.id, n: list.length, best: best.place }); else track('match', { g: best.game, place: best.place, n: best.teams });
    const RND = n => (n === 1 ? 'Finale' : n === 2 ? 'Demies' : n === 3 ? 'Quarts' : `1/${Math.pow(2, n - 1)}`);
    const path = m => (m.format === 'bracket' ? `<div class="tp-bracket">${m.rounds.map(x => `<span class="${x.won ? 'w' : 'l'}"><small>${RND(x.r)}</small><b>${x.score}</b></span>`).join('')}</div>`
      : m.format === 'league' ? `<div class="tp-bracket">${m.rounds.slice(1).map(x => `<span class="${x.won ? 'w' : 'l'}"><small>M${x.m}</small><b>${x.won ? 'V' : 'D'}</b></span>`).join('')}</div>` : '');
    const by = {};
    for (const m of list) for (const w of m.who || []) { const o = by[w.p] = by[w.p] || { p: w.p, name: w.name, n: 0, best: Infinity, pr: 0, usd: 0, top: 0 }; o.n++; o.best = Math.min(o.best, m.place); o.pr += m.pr; o.usd += Math.round(m.prize / m.who.length); o.total = w.prTotal; if (m.place === 1) o.top++; }
    const more = E.lineup(r.state, ti, r.now, g.size).length;
    showResults({ game: g, cls: teamCls(best), place: best.place, of: best.teams, big: best.place <= Math.max(1, best.teams / 8), good: best.place <= best.teams / 4,
      title: best.place === 1 ? 'CHAMPIONS !' : best.place <= best.teams / 4 ? 'GROS PARCOURS' : best.place <= best.teams / 2 ? 'PAS MAL' : 'ÇA VIENDRA',
      top: `${esc(g.name)} · ${list.length} tournoi(s)`, by: `${esc(best.teamName)} · ${esc(best.cupName)}`, list, prLbl: 'PR / joueur',
      players: Object.values(by).map(o => ({ ...o, sub: `${o.n} tournoi(s) · ${o.top} titre(s)`, of: best.teams, cls: teamCls({ place: o.best, teams: best.teams }) })),
      rounds: list.map((m, k) => ({ name: `Tournoi ${k + 1}`, sub: `${m.cupName} · PR ×${String(m.mult).replace('.', ',')}`, extra: path(m), rows: [{ place: m.place, of: m.teams, cls: teamCls(m), name: m.teamName, pr: m.pr, prize: m.prize }] })),
      note: best.subs ? `${best.subs} place(s) vide(s) dans l'équipe : −4 de niveau chacune. Complète ton roster pour gagner plus de PR.` : '',
      again: more ? `<button class="tp-big" data-match="${ti}"><span>Rejouer</span></button>` : '' });
  }
  function teamHTML(s) {
    const t = now(), nt = E.newTeamInfo(s);
    const teams = s.teams || [{ name: 'Drop Squad' }];
    return `<div class="tp-teamtop"><div><b>${A.flag(s.land || 'fr', 20)} ${fansFmt(s.fans)}</b><small>fans</small></div><div>${I('pr')}<b>${E.prFmt(E.prOf(s, t))}</b><small>meilleur PR</small></div><div>${I('usd')}<b>${E.usd(s.earnings)}</b><small>earnings de l'orga</small></div><div><b>${s.stats.cups}</b><small>cups · ${s.stats.wins} top 1</small></div></div>
      ${teams.map((tm, ti) => { const ids = s.players.map((p, k) => (p.team || 0) === ti ? k : -1).filter(k => k >= 0); const ri = E.recruitInfo(s, ti); return `<div class="tp-teambox">
        <div class="tp-teamhead"><b>${esc(tm.name)}</b><i class="tp-gbadge" style="--c:${E.teamGame(s, ti).color}">${E.teamGame(s, ti).emoji} ${esc(E.teamGame(s, ti).name)}</i><small>${ids.length}/${E.PLAYER_MAX}</small>${ids.length ? '' : `<button class="tp-ico" data-teamgamebox="${ti}" title="Changer de jeu">🎮</button>`}<button class="tp-ico" data-teamrename="${ti}" title="Renommer l'équipe">✏️</button></div>
        <div class="tp-gpick hidden" id="tp-gbox-${ti}">${gameChips(s, E.teamGame(s, ti).id, `data-teamgame="${ti}"`)}</div>
        ${chemHTML(s, ti)}
        <div class="tp-renamebox hidden" id="tp-tbox-${ti}"><input id="tp-tname-${ti}" maxlength="16" value="${esc(tm.name)}"/><button class="tp-btn green" data-teamnameok="${ti}">OK</button></div>
        <div class="tp-roster">${ids.map(k => { const p = s.players[k]; return `<button class="tp-pcard${p.icon ? ' icon' : ''}" data-open="player" data-arg="${k}">${A.portrait({ ...lookOf(s, p), bg: p.icon ? '#fde68a' : '#ffe9a8' }, 56)}<span><b><i class="tp-ovr ${E.cardRarity(E.playerOvr(p))}">${E.playerOvr(p)}</i> ${esc(p.name)}${p.icon ? ' ✨' : ''}${p.card ? ' <i class="tp-cardtag">MERCATO</i>' : ''}</b><small>${traitTag(p)} Niveau ${E.ratingOf(p).toFixed(1).replace('.', ',')} · ${E.tickets(p, t).n} ${I('ticket')}</small></span><span class="tp-pr"><b>${E.prFmt(E.prOf(p, t))}</b><small>PR</small></span></button>`; }).join('')}
        ${Array.from({ length: Math.max(0, E.seatsOf(s, ti) - ids.length) }, () => `<button class="tp-pcard add free" data-open="market">🪑<span><b>Place libre</b><small>Pour un joueur ${esc(E.teamGame(s, ti).name)} : achète-le au mercato ou place-le depuis ta réserve</small></span></button>`).join('')}
        ${ri ? `<button class="tp-pcard add" data-open="recruit" data-arg="${ti}">＋<span><b>Débloquer une place dans ${esc(tm.name)}</b><small>${E.openPoles(s) < ri.poles ? `Ouvre ${ri.poles} pôles` : `${F(ri.cost)} ${I('coin')}`}</small></span></button>` : ''}</div></div>`; }).join('')}
      ${benchHTML(s)}
      ${nt ? `<div class="tp-newteam"><div><b>Créer une nouvelle division</b><small><span>Une nouvelle salle de jeu, dans le jeu de ton choix.</span>${E.openPoles(s) < nt.poles ? ` <span>Il faut ${nt.poles} pôles ouverts (tu en as ${E.openPoles(s)}).</span>` : ''}</small></div>
        <div class="tp-gpick">${gameChips(s, newGame, 'data-newgame="1"')}</div>
        <p class="tp-note tp-gdesc">${esc(E.gameOf(newGame).desc)}</p>
        <div class="tp-renamebox"><input id="tp-newteam" maxlength="16" placeholder="Nom de l'équipe"/><button class="tp-btn gold" id="tp-newteambtn" ${E.openPoles(s) >= nt.poles && nt.cost <= s.coins ? '' : 'disabled'}>${F(nt.cost)} ${I('coin')}</button></div></div>` : ''}
      <button class="tp-big" data-open="market"><span>${I('market')} Mercato : acheter des joueurs</span><b>${E.usd(s.earnings || 0)}</b></button>
      <p class="tp-note"><span>Chaque joueur ne joue qu'à un seul jeu, et seulement dans une équipe de ce jeu.</span> <span>Alchimie : des coéquipiers du même pays et des rôles complémentaires (avec un IGL) jouent mieux en cup.</span></p>
      <button class="tp-btn" data-tutoreplay="1">📘 Revoir le tuto</button>`;
  }
  function recruitHTML(s) {
    const team = panel && panel.arg !== undefined && !Number.isNaN(panel.arg) ? panel.arg : undefined;
    const ri = E.recruitInfo(s, team);
    if (!ri) return '<p class="tp-note">Cette équipe a déjà ses 5 places : crée une nouvelle équipe dans « Équipe » 💪</p>';
    const okPoles = E.openPoles(s) >= ri.poles;
    return `<div class="tp-recruit"><div class="tp-face tp-seat">🪑</div>
      <p>Débloque une place de plus dans <b>${esc((s.teams || [])[ri.team]?.name || '')}</b>. La place reste vide : tu la remplis en achetant un joueur au <b>mercato</b> (en earnings).</p>
      ${okPoles ? '' : `<p class="tp-warn">Ouvre d'abord ${ri.poles} pôles (tu en as ${E.openPoles(s)}).</p>`}
      <button class="tp-big" id="tp-recruit" data-team="${ri.team}" ${okPoles && ri.cost <= s.coins ? '' : 'disabled'}><span>Débloquer la place</span><b>${F(ri.cost)} ${I('coin')}</b></button></div>`;
  }
  const cupSelect = (s, k) => { const p = s.players[k], pr = E.prOf(p, now()), cur = E.defaultCup(p, now());
    return `<select class="tp-sel" data-cupsel="${k}"><option value="" ${p.cupPref ? '' : 'selected'}>Auto : ${esc(E.cupName(p.cupPref ? E.bestCup(E.ratingOf(p), pr).id : cur, p.game))}</option>${E.CUPS.map(c => `<option value="${c.id}" ${c.id === p.cupPref ? 'selected' : ''} ${pr >= c.minPR ? '' : 'disabled'}>${esc(E.cupName(c.id, p.game))} · PR ×${String(c.mult).replace('.', ',')}${pr >= c.minPR ? '' : ` (${E.prFmt(c.minPR)} PR)`}</option>`).join('')}</select>`; };
  let cupGame = 'dropzone';
  const myGames = s => { const used = new Set(s.players.map(p => p.game || 'dropzone')); const l = E.GAMES.filter(g => used.has(g.id)); return l.length ? l : [E.GAMES[0]]; };
  // Difficulté du tournoi pour ce niveau : même échelle pour tous les jeux
  function levelTag(R, D) {
    const d = R - D, k = d > 15 ? 'easy' : d > -5 ? 'even' : 'hard';
    const lbl = { easy: 'Facile', even: 'Équilibré', hard: 'Difficile' }[k];
    return `<div class="tp-lvl ${k}"><div class="tp-lvlrow"><span>Ton niveau <b>${Math.round(R)}</b></span><span class="tp-lvltag">${lbl}</span><span>Tournoi <b>${Math.round(D)}</b></span></div><div class="tp-lvlbar"><i style="left:${Math.max(4, Math.min(96, 50 + d * 1.6))}%"></i></div></div>`;
  }
  function cupHTML(s) {
    const t = now(), have = new Set(myGames(s).map(g => g.id));
    if (!E.GAMES.some(g => g.id === cupGame)) cupGame = [...have][0] || 'dropzone';
    const g = E.gameOf(cupGame);
    const tkOf = id => s.players.filter(p => (p.game || 'dropzone') === id).reduce((a, p) => a + E.tickets(p, t).n, 0);
    const tabs = `<div class="tp-tabs tp-gtabs tp-cuptabs">${E.GAMES.map(x => { const n = tkOf(x.id); return `<button data-cupgame="${x.id}" class="${x.id === cupGame ? 'on' : ''} ${have.has(x.id) ? '' : 'empty'}" style="--c:${x.color}"><span>${x.emoji}</span> <span class="tp-gn">${esc(x.name)}<small>${esc(x.genre)}</small></span>${have.has(x.id) ? `<em class="tp-gtk">${n}</em>` : ''}</button>`; }).join('')}</div>`;
    const steps = `<div class="tp-steps"><span><i>1</i>Chaque joueur a des ${I('ticket')} tickets (1 toutes les 15 min)</span><span><i>2</i>Un ticket = un tournoi : PR + earnings</span><span><i>3</i>Plus de PR = des tournois plus gros, et un joueur qui vaut plus cher</span></div>`;
    const head = `<div class="tp-ghead" style="--c:${g.color}"><span>${g.emoji}</span><div><b>${esc(g.name)}</b><small>${esc(g.genre)} · ${esc(g.desc)}</small></div><button class="tp-btn" data-open="top" data-arg="${g.id}" title="Classement">🏆</button></div>`;
    // Jeu sans joueur : on explique comment commencer
    if (!have.has(g.id)) {
      return `${tabs}${head}<div class="tp-empty"><b>Aucun joueur ${esc(g.name)} pour l'instant</b><small>Place des joueurs de ce jeu dans ton équipe : ouvre un pack ou achète-les au mercato.</small><div class="tp-emptybtns"><button class="tp-btn gold" data-open="team" data-arg="${g.id}">Mon équipe ${esc(g.name)}</button><button class="tp-btn" data-open="shop" data-tab="packs">Ouvrir un pack</button></div></div>${steps}`;
    }
    if (g.format !== 'cups') {
      const teams = (s.teams || []).map((tm, ti) => ({ tm, ti })).filter(x => (x.tm.game || 'dropzone') === g.id && E.teamPlayers(s, x.ti).length);
      return `${tabs}${head}${teams.map(({ tm, ti }) => {
        const pl = E.teamPlayers(s, ti), ch = E.chemistry(s, ti), subs = Math.max(0, g.size - pl.length);
        const R = pl.reduce((a, p) => a + E.rating(p), 0) / pl.length - subs * 4 + ch.bonus + ch.coach; // même calcul que playMatch
        const cup = E.bestCup(R, pl.reduce((a, p) => a + E.prOf(p, t), 0) / pl.length);
        return `<div class="tp-teambox"><div class="tp-teamhead"><b>${esc(tm.name)}</b><small>${pl.length}/${g.seats} joueurs</small></div>
          <div class="tp-next"><small>Prochain tournoi</small><b>${esc(E.cupName(cup.id, g.id))}</b><span>PR ×${String(cup.mult).replace('.', ',')}</span></div>${levelTag(R, cup.diff)}${matchBox(s, ti, t)}
          <div class="tp-roster">${pl.map(p => { const tk = E.tickets(p, t); return `<div class="tp-pcard cup">${A.portrait({ ...lookOf(s, p), bg: '#ffe9a8' }, 44)}<span><b>${esc(p.name)} · ${E.prFmt(E.prOf(p, t))} PR</b><small>${traitTag(p)} ${tk.n}/${E.TICKET_MAX} ${I('ticket')}${tk.next ? ` · +1 dans ${mins(tk.next - t)}` : ''}</small></span></div>`; }).join('')}</div></div>`;
      }).join('') || `<div class="tp-empty"><b>Aucune équipe ${esc(g.name)} complète</b><button class="tp-btn gold" data-open="team" data-arg="${g.id}">Mon équipe</button></div>`}${steps}`;
    }
    const dz = s.players.map((p, k) => ({ p, k })).filter(x => (x.p.game || 'dropzone') === 'dropzone');
    const n = dz.reduce((a, x) => a + E.tickets(x.p, t).n, 0);
    const best = dz.reduce((b, x) => (!b || E.prOf(x.p, t) > E.prOf(b.p, t) ? x : b), null);
    const cup = E.CUPS.find(c => c.id === E.defaultCup(best.p, t)) || E.CUPS[0];
    const R = dz.reduce((a, x) => a + E.rating(x.p), 0) / dz.length + E.chemistry(s, best.p.team || 0).bonus;
    return `${tabs}${head}
      <div class="tp-next"><small>Prochain tournoi</small><b>${esc(cup.name)}</b><span>${N(cup.players)} joueurs · PR ×${String(cup.mult).replace('.', ',')}</span></div>${levelTag(R, cup.diff)}
      <button class="tp-big gold" id="tp-cupall" ${n ? '' : 'disabled'}><span>${n ? 'Jouer avec toute l\'équipe' : 'Plus de ticket'}</span><b>${n} ${I('ticket')}</b></button>
      ${V.gemShop.tickets_team && n < dz.length * E.TICKET_MAX ? `<button class="tp-big" data-gemshop="tickets_team" data-gems="${V.gemShop.tickets_team.gems * s.players.length}"><span>Recharger tous les tickets</span><b>${V.gemShop.tickets_team.gems * s.players.length} ${I('gem')}</b></button>` : ''}
      <div class="tp-sect">Ou un joueur à la fois</div>
      <div class="tp-roster">${dz.map(({ p, k }) => { const tk = E.tickets(p, t), pr = E.prOf(p, t); return `<div class="tp-pcard cup">${A.portrait({ ...lookOf(s, p), bg: '#ffe9a8' }, 48)}<span><b>${esc(p.name)} · ${E.prFmt(pr)} PR</b>${E.cupsFor(pr).length > 1 ? cupSelect(s, k) : `<small>${esc(E.cupFor(pr).name)}</small>`}<small>${tk.n}/${E.TICKET_MAX} tickets${tk.next ? ` · +1 dans ${mins(tk.next - t)}` : ''}</small></span><button class="tp-btn gold" data-cup="${k}" ${tk.n ? '' : 'disabled'}>Jouer</button></div>`; }).join('')}</div>
      ${steps}
      <details class="tp-prtable"><summary>Comment marche le PR ?</summary><p class="tp-note">Le PR d'un joueur = ses ${E.PR_CUPS} derniers tournois : les plus vieux s'effacent. Les grosses cups rapportent plus (×1 → ×8) mais le niveau est plus dur. En « Auto », chaque joueur joue la cup qui lui rapporte le plus à son niveau. Pour monter : meilleure note, setup, entraînement, alchimie et coach. PR de base par place :</p><div>${V.prTable.map(([pl, v]) => `<span>Top ${N(pl)}</span><b>${N(v)}</b>`).join('')}</div></details>
`;
  }

  // Mise à jour sur place (sans reconstruire le panneau)
  function updatePanel(s, t) {
    if (!panel) return;
    if (panel.kind === 'pole') {
      const i = panel.arg, r = s.rooms[i], R = E.ROOMS[i]; if (!r.lvl || !$('pp-buy')) return;
      const k = qtyOf(s, i), c = E.cost(s, i, k), nb = E.nextMilestone(r.lvl);
      const prev = [0, ...E.SPEED_AT, ...E.PROFIT_AT].filter(x => x <= r.lvl).pop() || 0;
      $('pp-lvl').textContent = `Niveau ${r.lvl}`;
      $('pp-mtxt').textContent = nb ? `${E.SPEED_AT.includes(nb) ? '×2 vitesse' : '×2 production'} au niveau ${nb}` : 'Niveau maximum';
      $('pp-mile').style.width = `${nb ? Math.floor((r.lvl - prev) / (nb - prev) * 100) : 100}%`;
      $('pp-rate').textContent = F(E.ratePerSec(s, i, V.mods, t) * (r.ab > t ? (E.worldPerk(s).abilityX || E.ABILITY.x) : 1));
      $('pp-buyl').textContent = r.lvl >= E.MAX_LEVEL ? 'Niveau max' : `Améliorer ×${k}`;
      $('pp-buyc').innerHTML = `${F(c)} ${I('coin')}`;
      const s2 = E.clone(s); s2.rooms[i].lvl = Math.min(E.MAX_LEVEL, r.lvl + k);
      $('pp-gain').textContent = `+${F(E.ratePerSec(s2, i, V.mods, t) - E.ratePerSec(s, i, V.mods, t))} /s`;
      $('pp-buy').disabled = c > s.coins || r.lvl >= E.MAX_LEVEL;
      const ti = E.tierOf(r.lvl), nt = E.nextTier(r.lvl), pt = ti ? E.TIER_AT[ti - 1] : 0;
      setHTML2($('pp-tier'), `<span class="tp-stars">${E.TIER_NAMES.map((n, j) => `<i class="${j < ti ? 'on' : ''}" title="${n}">★</i>`).join('')}</span><span class="tp-tiertxt">${nt ? `<span>Palier ${E.TIER_NAMES[ti]} au niveau ${nt}</span> <small>×${String(E.TIER_X).replace('.', ',')} production · +${E.TIER_GEMS[ti]} 💎</small>` : '<span>Palier Diamant atteint</span>'}</span><span class="tp-tierbar"><i style="width:${nt ? Math.floor((r.lvl - pt) / (nt - pt) * 100) : 100}%"></i></span>`);
      const st = $('pp-staff');
      if (!r.mgr) { st.innerHTML = `Recruter · ${F(R.mgr)} ${I('coin')}`; st.disabled = R.mgr > s.coins; st.className = 'tp-btn green'; $('pp-stxt').textContent = 'Lance le pôle tout seul, même hors ligne'; }
      else if (r.ab > t) { st.textContent = `⚡ ×3 · ${mins(r.ab - t)}`; st.disabled = true; st.className = 'tp-btn'; $('pp-stxt').textContent = 'Coup de boost en cours'; }
      else if (r.abReady > t) { st.textContent = `Prêt dans ${mins(r.abReady - t)}`; st.disabled = true; st.className = 'tp-btn'; $('pp-stxt').textContent = 'Coup de boost ×3 en recharge'; }
      else { st.textContent = '⚡ Boost ×3 (5 min)'; st.disabled = false; st.className = 'tp-btn gold'; $('pp-stxt').textContent = 'Production ×3 pendant 5 min'; }
      r.gear.forEach((g, j) => {
        $(`pp-gd-${j}`).innerHTML = Array.from({ length: E.GEAR_MAX }, (_, n) => `<i class="${n < g ? 'on' : ''}"></i>`).join('');
        const b = $(`pp-g-${j}`);
        if (g >= E.GEAR_MAX) { b.textContent = 'MAX'; b.disabled = true; } else { const gc = E.gearCost(i, j, g); b.innerHTML = `${F(gc)} ${I('coin')}`; b.disabled = gc > s.coins; }
      });
    } else if (panel.kind === 'events') {
      const el = $('ev-left'); if (el) { const ev = E.eventInfo(t); el.textContent = ev.live ? hm(ev.end - t) : hm(ev.start - t); }
    } else if (panel.kind === 'player') {
      const p = s.players[panel.arg]; if (!p || !$('pl-cup')) return;
      const tk = E.tickets(p, t);
      $('pl-tk').innerHTML = `${tk.n}/${E.TICKET_MAX} ${I('ticket')}`;
      $('pl-next').textContent = tk.next ? `Prochain ticket dans ${mins(tk.next - t)}` : 'Tickets au max';
      $('pl-cup').disabled = tk.n < 1;
      document.querySelectorAll('#tg-mbody [data-setup]').forEach(b => { const it = E.SETUP.find(x => x.id === b.dataset.setup); const c = E.setupCost(it, p.setup[it.id], s, panel.arg); b.disabled = c > s.coins; setHTML2(b, `${F(c)} ${I('coin')}`); });
      const tr = document.querySelector('#tg-mbody [data-train]'); if (tr) { const c = E.trainCost(p.train, s, panel.arg); tr.disabled = c > s.coins; setHTML2(tr, `${F(c)} ${I('coin')}`); }
      const tm = document.querySelector('#tg-mbody [data-trainmax]'); if (tm) { const m = E.trainMax(s, panel.arg); tm.disabled = !m.n; setHTML2(tm, m.n ? `Max +${m.n} · ${F(m.total)} ${I('coin')}` : 'Max'); }
    } else if (panel.kind === 'recruit') {
      const b = $('tp-recruit'), ri = b && E.recruitInfo(s, Number(b.dataset.team)); if (b && ri) b.disabled = !(E.openPoles(s) >= ri.poles && ri.cost <= s.coins);
    } else if (panel.kind === 'missions' || panel.kind === 'defis') {
      s.missions.forEach(m => {
        const p = E.missionProgress(s, m), done = p >= m.goal;
        const f = document.querySelector(`[data-mfill="${m.id}"]`), tx = document.querySelector(`[data-mtxt="${m.id}"]`), bt = document.querySelector(`[data-claim="${m.id}"]`);
        if (f) f.style.width = `${Math.min(100, Math.floor(p / m.goal * 100))}%`;
        if (tx) tx.textContent = m.kind === 'earn' ? `${F(p)} / ${F(m.goal)} pièces` : `${N(p)} / ${N(m.goal)}`;
        if (bt) { bt.disabled = !done; bt.classList.toggle('ready', done); }
      });
    }
    // Pas assez de gemmes : le bouton reste actif (on prévient et on envoie vers l'achat), juste un peu atténué
    document.querySelectorAll('#tg-mbody [data-gems]').forEach(b => { b.classList.toggle('poor', Number(b.dataset.gems) > s.gems); });
    document.querySelectorAll('#tg-mbody [data-k13]').forEach(b => {
      const price = Number(b.dataset.price), miss = b.parentNode.querySelector('[data-k13miss]');
      if (b.textContent.trim() === 'Épuisé') return;
      b.disabled = price > s.coins;
      if (miss) miss.textContent = price > s.coins ? `Il manque ${F(price - s.coins)}` : '';
    });
  }
  function hypeHTML() {
    const h = V.hype;
    const src = h.sources.map(x => `<li><span>${esc(x.label)}</span><b>+${N(x.n)} ⚡</b></li>`).join('') || '<li><span>Rien cette semaine pour l\'instant</span></li>';
    return `<div class="tp-hypebig">+${Math.round(h.bonus * 100)} %<small>sur le PR de tes joueurs et tes pièces</small></div>
      <div class="tp-bar big"><i style="width:${Math.min(100, h.week / h.full * 100)}%"></i></div>
      <p class="tp-note">${N(h.week)} / ${N(h.full)} Hype sur les 7 derniers jours (bonus max +${Math.round(h.max * 100)} %). La Hype, ce sont les points gagnés sur K13 : défis Discord et Twitch, série du jour, invitations, grind, pronos. Ce n'est pas obligatoire, c'est un bonus.</p>
      <ul class="tp-src">${src}</ul>
      <button class="tp-big" data-page="challenges"><span>⚡ Faire des défis</span></button>`;
  }
  // ── Events : event du soir, défis, pass ──────────────────────────────────────────
  let evTab = 'event';
  const hm = ms => { const m = Math.max(0, Math.ceil(ms / 60e3)); return m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
  function evTabs(s) {
    const ev = E.eventInfo(now());
    const defDot = (V.socials || []).some(x => !x.done);
    const evDot = ev.live || (V.event?.pending || []).length > 0;
    return `<div class="tp-tabs tp-evtabs">${[['event', '🔥', 'Event du soir', evDot], ['reseaux', '💎', 'Réseaux', defDot]].map(([k, e, l, d]) => `<button data-evtab="${k}" class="${evTab === k ? 'on' : ''}"><span>${e}</span> <span>${l}</span>${d ? '<i class="tp-tabdot"></i>' : ''}</button>`).join('')}</div>`;
  }
  // Réseaux du jeu : suivre = des gemmes (une fois par réseau)
  const SOC = { tiktok: ['TikTok', '#111', 'Suivre'], x: ['X', '#000', 'Suivre'], instagram: ['Instagram', '#d6249f', 'Suivre'], youtube: ['YouTube', '#ff0000', "S'abonner"], twitch: ['Twitch', '#9146ff', 'Suivre'], discord: ['Discord', '#5865f2', 'Rejoindre'] };
  const SOC_ICO = {
    tiktok: '<path d="M14 3h3c.2 2 1.6 3.6 3.6 3.8v3c-1.4 0-2.7-.4-3.7-1.1V15a5.5 5.5 0 1 1-5.5-5.5v3a2.5 2.5 0 1 0 2.6 2.5z" fill="#fff"/>',
    x: '<path d="M4 4h4.5l3.8 5.3L17 4h2.6l-6 7 6.6 9H15.7l-4.2-5.8L6.4 20H3.8l6.4-7.4z" fill="#fff"/>',
    instagram: '<rect x="4" y="4" width="16" height="16" rx="5" fill="none" stroke="#fff" stroke-width="2"/><circle cx="12" cy="12" r="3.6" fill="none" stroke="#fff" stroke-width="2"/><circle cx="16.8" cy="7.2" r="1.2" fill="#fff"/>',
    youtube: '<rect x="2.5" y="6" width="19" height="12" rx="4" fill="#fff"/><path d="M10 9.2v5.6l5-2.8z" fill="#ff0000"/>',
    twitch: '<path d="M5 3 4 6.5V19h4v2.5h2.5L13 19h3.5L20 15.5V3zm13 11.5L16 16.5h-3.5L10 19v-2.5H7V5h11z" fill="#fff"/><path d="M11 8h2v4.5h-2zM15 8h2v4.5h-2z" fill="#fff"/>',
    discord: '<path d="M19 6.3A16 16 0 0 0 15 5l-.5 1a14 14 0 0 0-5 0L9 5a16 16 0 0 0-4 1.3C2.6 10 2 13.6 2.3 17.2A16 16 0 0 0 7.2 19.6l1-1.6a10 10 0 0 1-1.6-.8l.4-.3a11.4 11.4 0 0 0 10 0l.4.3-1.6.8 1 1.6a16 16 0 0 0 4.9-2.4c.4-4.2-.7-7.8-2.7-10.9zM9 15c-1 0-1.8-.9-1.8-2S8 11 9 11s1.8.9 1.8 2S10 15 9 15zm6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2z" fill="#fff"/>',
  };
  function socialsHTML() {
    const L = V.socials || [];
    if (!L.length) return '<p class="tp-note">Bientôt : suis le jeu sur ses réseaux pour gagner des gemmes.</p>';
    return `<p class="tp-note">Suis le jeu sur ses réseaux : +${V.socialGems} ${I('gem')} par réseau, une seule fois.</p><div class="tp-socials">${L.map(x => { const [n, c, verb] = SOC[x.id] || [x.id, '#333', 'Suivre']; return `<div class="tp-soc${x.done ? ' done' : ''}"><span class="tp-socico" style="background:${c}"><svg viewBox="0 0 24 24" width="26" height="26">${SOC_ICO[x.id] || ''}</svg></span><b>${esc(n)}</b>${x.done ? `<span class="tp-socok">✓ +${V.socialGems} ${I('gem')}</span>` : `<button class="tp-btn gold" data-social="${x.id}" data-url="${esc(x.url)}">${verb} · +${V.socialGems} ${I('gem')}</button>`}</div>`; }).join('')}</div>`;
  }
  function eventHTML(s) {
    const t = now(), ev = E.eventInfo(t), X = V.event || {}, th = ev.theme;
    const me = X.day === ev.day ? X.me : null, top = X.day === ev.day ? X.top || [] : [];
    const pend = X.pending || [];
    // Tous les joueurs de l'orga, quel que soit leur jeu : l'event est une grande cup commune
    const dz = s.players.map((p, k) => ({ p, k }));
    const status = ev.live
      ? `<div class="tp-evlive"><i class="tp-evdotlive"></i><b>EN DIRECT</b><span>Fin dans <b id="ev-left">${hm(ev.end - t)}</b></span></div>`
      : `<div class="tp-evsoon"><span>Prochain event</span><b id="ev-left">${t < ev.start ? hm(ev.start - t) : '—'}</b><small>Tous les soirs à 18 h 30 (heure de Paris), pendant 1 h</small></div>`;
    const wd = E.EVENT_THEMES.indexOf(th), emo = ['✨', '💸', '⚔️', '👑', '🔥', '🚀', '🏆'][wd] || '🔥';
    return `<div class="tp-evhero"><span class="tp-evemo">${emo}</span><div><b>${esc(typeof th === 'string' ? th : 'Event du soir')}</b><small><span>Chaque soir, une cup spéciale : 1 h pour grimper au classement.</span> <span>Top 1 : un Pack Légende.</span></small></div></div>
      ${status}
      ${pend.length ? `<button class="tp-big gold tp-evclaim" id="tp-evclaim"><span>🎁 Récupérer ta récompense d'event</span><b>${pend.length > 1 ? `${pend.length} events` : 'Prête'}</b></button>` : ''}
      <div class="tp-evme"><div><b>${me ? `#${N(me.rank)}` : '—'}</b><small>ta place${X.total ? ` sur ${N(X.total)}` : ''}</small></div><div><b>${me ? N(me.points) : 0}</b><small>points</small></div><div><b>${me ? me.cups : 0}</b><small>cups jouées</small></div></div>
      ${ev.live ? `<h4>Tous tes joueurs (tous les jeux) · ${E.EVENT_PLAYS} cups gratuites chacun</h4>
        <div class="tp-evplayers">${dz.map(({ p, k }) => { const left = E.EVENT_PLAYS - E.evPlays(p, ev.day); return `<div class="tp-evp">${A.portrait({ ...lookOf(s, p), bg: '#ffe9a8' }, 40)}<span><b>${E.gameOf(p.game || 'dropzone').emoji} ${esc(p.name)}</b><small>${left}/${E.EVENT_PLAYS} cups d'event</small></span><button class="tp-btn gold" data-evcup="${k}" ${left > 0 ? '' : 'disabled'}>${left > 0 ? 'Jouer' : 'Fini'}</button></div>`; }).join('') || '<p class="tp-note">Place un joueur dans une équipe pour jouer l\'event.</p>'}</div>` : ''}
      <h4>Récompenses</h4>
      <div class="tp-evrw">${(X.rewards || E.EVENT_REWARDS.map(r => ({ rank: r.rank === Infinity ? null : r.rank, label: r.label }))).map(r => `<div><b>${r.rank ? (r.rank === 1 ? '🥇 1er' : `Top ${N(r.rank)}`) : 'Tout le monde'}</b><span>${esc(r.label)}</span></div>`).join('')}</div>
      <h4>Classement du soir</h4>
      <div class="tp-evtop">${top.map((x, n) => `<div class="${x.me ? 'me' : ''}"><b>${n + 1}</b><span>${esc(x.name)}</span><b>${N(x.points)}</b></div>`).join('') || '<p class="tp-note">Personne n\'a encore joué ce soir.</p>'}</div>
      <p class="tp-note"><span>Points selon la place : top 1 = 120, top 10 = 60, top 100 = 30, top 1000 = 15, sinon 8.</span> <span>Les cups d'event ne coûtent aucun ticket et rapportent aussi PR, earnings et pièces. Récompenses à récupérer après la fin de l'event.</span></p>`;
  }
  function missionsHTML(s) {
    return `<div class="tp-defis-top">${I('hype')}<span>Chaque défi K13 te donne de la <b>Hype</b> : des pièces tout de suite et un bonus sur le PR de tes joueurs.</span></div>
      <h4>Missions du QG</h4>${s.missions.map(m => `<div class="tp-mission"><div><b>${esc(E.missionLabel(m, s))}</b><div class="tp-bar"><i data-mfill="${m.id}"></i></div><small data-mtxt="${m.id}"></small></div>
        <button class="tp-btn green" data-claim="${m.id}" disabled>${m.warp} min ${I('coin')}</button></div>`).join('')}
      ${giftHTML()}
      <h4>Défis K13</h4>${defisRealHTML()}`;
  }
  function moveHTML(s) {
    const g = E.repGain(s);
    return `<div class="tp-movehero">${I('move', 'big')}<div><b>+${g} ★</b><small>étoiles de réputation</small></div></div>
      <div class="tp-worlds"><span>📍 ${esc(E.worldName(s))}</span><b>→</b><span class="next">📍 ${esc(E.worldName(s, (s.moves || 0) + 1))}</span></div>
      <div class="tp-perk">${I('star')}<span><b>Bonus de ${esc(E.worldName(s, (s.moves || 0) + 1))}</b><small>${esc(E.worldPerk({ moves: (s.moves || 0) + 1 }).text)}</small></span></div>
      <div class="tp-worldprev">${A.landmark ? `<svg viewBox="-95 -240 190 250" width="110" height="140">${A.landmark((s.moves || 0) + 1, 0, 0)}</svg>` : ''}<small>Nouveau décor, nouveau monument, nouveau bonus</small></div>
      <p class="tp-note">Ton local devient trop petit : déménage dans une nouvelle ville, avec un plus grand local. Tes pôles, leur staff, leurs équipements, tes pièces et le setup et l'entraînement de tes joueurs repartent de zéro (ils gardent leur PR), mais tes étoiles multiplient tes pièces pour toujours (chaque nouvelle étoile compte un peu moins que la précédente).</p>
      <div class="tp-tracker"><div>${I('star')}<b>${s.rep || 0} → ${(s.rep || 0) + g}</b><small>étoiles</small></div><div><b>×${E.repMult(s.rep).toFixed(2).replace('.', ',')} → ×${E.repMult((s.rep || 0) + g).toFixed(2).replace('.', ',')}</b><small>pièces</small></div><div>${I('team')}<b>Gardés</b><small>joueurs et PR</small></div></div>
      <p class="tp-note"><span>Plus tu gagnes de pièces avant de déménager, plus tu reçois d'étoiles.</span> <span>${g < 1 ? `Il faut avoir gagné ${F(E.moveNeed(s))} pièces dans cette ville (tu en es à ${F(s.runEarned || 0)}).` : `Le prochain déménagement demandera ${F(E.moveNeed({ moves: (s.moves || 0) + 1 }))} pièces.`}</span></p>
      <button class="tp-big gold" id="tp-move" ${g >= 1 ? '' : 'disabled'}><span>Déménager</span><b>+${g} ★</b></button>`;
  }
  function passHTML() {
    const P = V.pass;
    if (!P.live) return '<p class="tp-note">Pas de saison en cours, la prochaine arrive bientôt.</p>';
    const days = Math.max(0, Math.ceil((new Date(`${P.to}T23:59:59`) - new Date()) / 86400e3));
    const rw = r => (!r ? '—' : r.gems ? `💎 ${r.gems}` : r.cos ? `${KIND_ICO[E.COS_BY_ID[r.cos]?.kind] || '✨'} ${esc(E.COS_BY_ID[r.cos]?.name || '')}` : r.warp ? `⏩ ${r.warp} min` : r.boost ? `🚀 ×2 ${r.boost} h` : r.tickets ? `🎟️ +${r.tickets} tickets / joueur` : '—');
    const cell = (r, t, track) => {
      if (!r) return '<div class="tp-tier empty"></div>';
      const claimed = (track === 'prem' ? P.claimedPrem : P.claimedFree).includes(t), ok = t <= P.tier && (track === 'free' || P.premium);
      return `<div class="tp-tier ${track} ${claimed ? 'claimed' : ok ? 'ready' : 'locked'}">${rw(r)}${ok && !claimed ? `<button data-pass="${t}" data-track="${track}">Prendre</button>` : claimed ? '<i>✓</i>' : ''}</div>`;
    };
    return `<div class="tp-pass-top"><div><b>Palier ${P.tier} / ${P.tiers}</b><small>Fin dans ${days} jour(s) · cup = 15 XP, mission = 100 XP, coffre = 100 XP</small></div>
        ${P.premium ? '<span class="tp-tag gold">⭐ Premium</span>' : `<button class="tp-btn gold" id="tp-passbuy">⭐ Premium · ${N(P.gems)} ${I('gem')}</button>`}</div>
      <div class="tp-bar big"><i style="width:${P.tier >= P.tiers ? 100 : Math.floor((P.xp - P.tierStart) / Math.max(1, P.tierNext - P.tierStart) * 100)}%"></i></div>
      <div class="tp-pass-grid"><div></div><div class="tp-pass-h">Gratuit</div><div class="tp-pass-h prem">⭐ Premium</div>
        ${P.rewards.map(r => `<div class="tp-pass-t${r.tier === P.tier + 1 ? ' next' : ''}">${r.tier}</div>${cell(r.free, r.tier, 'free')}${cell(r.prem, r.tier, 'prem')}`).join('')}</div>
      <p class="tp-legal">Le pass premium est cosmétique et confort : il ne donne ni PR ni récompense réelle.</p>`;
  }
  function skinPreview(c) {
    if (c.secret) return '<div class="tp-prev q">?</div>';
    if (c.kind === 'outfit') return `<div class="tp-prev">${A.portrait({ skin: 1, hair: 1, hairColor: 0, shirt: c.colors[0], shirt2: c.colors[1] || '#111827', cap: c.colors[0], headset: 1, bg: '#e0f2fe' }, 76)}</div>`;
    if (c.kind === 'theme') { const th = A.theme(c.id); return `<div class="tp-prev"><svg viewBox="0 0 80 60" width="88" height="66"><rect width="80" height="60" fill="${th.wallTop}"/><rect width="80" height="20" fill="${th.wall}"/><rect y="20" width="80" height="40" fill="${A.mix('#8b5cf6', th.mixTo, th.tint)}"/><rect x="0" y="0" width="80" height="60" fill="none" stroke="#2a2040" stroke-width="4"/><rect x="0" y="0" width="5" height="60" fill="${th.side}"/><rect x="75" y="0" width="5" height="60" fill="${th.side}"/></svg></div>`; }
    if (c.kind === 'neon') { const col = c.colors.length > 1 ? 'url(#tp-rgb)' : c.colors[0]; return `<div class="tp-prev dark"><svg viewBox="0 0 80 40" width="88" height="44"><defs><linearGradient id="tp-rgb"><stop offset="0" stop-color="#ff0000"/><stop offset=".5" stop-color="#00ff00"/><stop offset="1" stop-color="#0000ff"/></linearGradient></defs><text x="40" y="28" text-anchor="middle" font-size="22" font-family="Lilita One" fill="${col}" style="filter:drop-shadow(0 0 5px ${c.colors[0]})">K13</text><rect x="8" y="34" width="64" height="3" rx="1.5" fill="${col}"/></svg></div>`; }
    if (c.kind === 'mascot') return c.id === 'mascot:none' ? '<div class="tp-prev q">—</div>' : `<div class="tp-prev"><svg viewBox="-30 -50 60 60" width="70" height="70">${A.mascot(c.id, 0, 0, 1).replace('class="tg-pet"', '')}</svg></div>`;
    return '';
  }
  function skinCard(c) {
    const sw = skinPreview(c);
    let act = '';
    if (c.equipped) act = '<span class="tp-tag">Équipé</span>';
    else if (c.owned) act = `<button class="tp-btn" data-equip="${c.id}">Équiper</button>`;
    else if (c.src === 'shop') act = `<button class="tp-btn gold" data-skin="${c.id}" data-gems="${c.gems}">${N(c.gems)} ${I('gem')}</button>`;
    else act = `<span class="tp-tag">${{ pass: '🎫 Pass', pr: '🏆 PR', jersey: c.secret ? '👕 Bientôt' : '👕 Maillot', starter: '🎁 Pack de départ' }[c.src] || ''}</span>`;
    return `<div class="tp-skin${c.equipped ? ' on' : ''}" style="--rar:${RAR[c.rarity] || '#94a3b8'}">${sw}<b>${esc(c.name)}</b><small>${esc(c.rarity)}</small>${act}</div>`;
  }
  function shopHTML(s) {
    // Boutique = achats en vrai argent d'abord (gemmes, offres), puis boosts et skins ; les avantages K13 en pièces ne sont plus vendus ici
    if (shopTab === 'k13') shopTab = 'gems';
    const tabs = `<div class="tp-tabs">${[['packs', 'chest', 'Packs'], ['gems', 'gem', 'Gemmes'], ['boosts', 'boost', 'Boosts'], ['skins', 'pass', 'Skins']].map(([k, ic, l]) => `<button data-shoptab="${k}" class="${shopTab === k ? 'on' : ''}">${I(ic)} ${l}</button>`).join('')}</div>`;
    if (shopTab === 'k13') {
      return tabs + `${k13Last ? `<div class="tp-k13ok">${I('star')}<span><b>${esc(k13Last.item)}</b>${k13Last.result ? `<small>${esc(k13Last.result)}</small>` : ''}</span>${k13Last.result && /^K13-/.test(k13Last.result) ? `<button class="tp-btn" data-copy="${esc(k13Last.result)}">Copier</button>` : ''}</div>` : ''}
        <p class="tp-note">De vrais avantages K13, payés avec les pièces de ton QG. Prix fixe, le même pour tout le monde : il augmente fortement à chaque rachat du même article.</p>
        <div class="tp-k13">${V.k13.map(it => `<div class="tp-k13i"><span class="tp-emo">${esc(it.emoji || { promo_code: '🏷️', discord_role: '🏅', product: '📦', streak_shield: '🧊' }[it.type] || '🎁')}</span>
          <span class="tp-li-main"><b>${esc(it.name)}</b><small>${esc(it.description)}</small>${it.bought ? `<small class="tp-bought">Acheté ${it.bought} fois</small>` : ''}${it.stock > 0 ? `<small>Plus que ${it.stock}</small>` : ''}</span>
          <span class="tp-k13buy"><button class="tp-btn gold" data-k13="${it.id}" data-price="${it.price}" ${it.stock === 0 || it.price > s.coins ? 'disabled' : ''}>${it.stock === 0 ? 'Épuisé' : `${F(it.price)} ${I('coin')}`}</button>${it.stock !== 0 && it.price > s.coins ? `<small data-k13miss="${it.id}">Il manque ${F(it.price - s.coins)}</small>` : ''}</span></div>`).join('') || '<p class="tp-note">Aucun article pour le moment.</p>'}</div>`;
    }
    if (shopTab === 'packs') return tabs + packsHTML(s);
    if (shopTab === 'skins') {
      return tabs + `<h4>⭐ À la une aujourd'hui</h4><div class="tp-skins">${V.cosmetics.filter(c => c.featured).map(skinCard).join('')}</div>`
        + [['outfit', 'Tenues de l\'équipe'], ['theme', 'Thèmes du local'], ['neon', 'Néons'], ['mascot', 'Mascottes']].map(([k, l]) => `<h4>${KIND_ICO[k]} ${l}</h4><div class="tp-skins">${V.cosmetics.filter(c => c.kind === k && (c.src !== 'jersey' || c.owned)).map(skinCard).join('')}</div>`).join('');
    }
    if (shopTab === 'boosts') {
      const ipsNow = E.incomePerSec(V.state, V.mods, now());
      const coinRow = ([id, it]) => `<div class="tp-li"><span class="tp-emo">${I('coin')}</span><span class="tp-li-main"><b>+${F(Math.max(30, ipsNow * it.hours * 3600))} pièces</b><small>${esc(it.label)} · ${it.hours < 1 ? `${it.hours * 60} min` : `${it.hours} h`} de revenus, tout de suite</small></span><button class="tp-btn gold" data-gemshop="${id}" data-gems="${it.gems}">${it.gems} ${I('gem')}</button></div>`;
      const all = Object.entries(V.gemShop);
      const adRow = V.ads ? `<div class="tp-li tp-adli"><span class="tp-emo">📺</span><span class="tp-li-main"><b>Regarder une pub</b><small>+${V.ads.shopMinutes} min de revenus en pièces · encore ${V.ads.left} pub(s) aujourd'hui</small></span><button class="tp-btn green" data-ad="shop" ${V.ads.left ? '' : 'disabled'}>Gratuit</button></div>` : '';
      return tabs + adRow
        + all.filter(([, it]) => it.kind === 'tickets').map(([id, it]) => { const price = it.gems * s.players.length; return `<h4>${I('ticket')} Tickets de cup</h4><div class="tp-li"><span class="tp-emo">${I('ticket')}</span><span class="tp-li-main"><b>${esc(it.label)}</b><small>${s.players.length} joueur(s) · chacun repasse à ${E.TICKET_MAX} tickets</small></span><button class="tp-btn gold" data-gemshop="${id}" data-gems="${price}">${price} ${I('gem')}</button></div>`; }).join('')
        + `<h4>${I('coin')} Acheter des pièces</h4>` + all.filter(([, it]) => it.kind === 'warp').sort((x, y) => x[1].gems - y[1].gems).map(coinRow).join('')
        + `<h4>${I('boost')} Boosts</h4>` + all.filter(([, it]) => it.kind !== 'warp' && it.kind !== 'tickets').map(([id, it]) => `<div class="tp-li"><span class="tp-emo">${I(it.kind === 'x2' ? 'boost' : 'coin')}</span><span class="tp-li-main"><b>${esc(it.label)}</b><small>${it.kind === 'x2' ? 'Toutes tes pièces doublées' : `${it.hours} h de pièces tout de suite`}</small></span><button class="tp-btn gold" data-gemshop="${id}" data-gems="${it.gems}">${it.gems} ${I('gem')}</button></div>`).join('')
        + '<p class="tp-note">Les boosts accélèrent tes pièces, jamais ton PR ni tes tickets.</p>'
        ;
    }
    return tabs + `<div class="tp-gembal">${I('gem')} ${N(s.gems)} gemmes</div>
      ${V.flash && !V.flash.bought ? `<button class="tp-starter flash" data-pack="flash"><span class="tp-emo">${I('boost')}</span><span><b>⚡ ${esc(V.flash.name)} · offre éclair</b><small>${flashPerks(V.flash).map(x => `<span>${esc(x)}</span>`).join(' · ')}</small><small class="tp-flashleft" data-flashleft="${V.flash.endsAt}">Encore ${left(V.flash.endsAt - Date.now())}</small></span><b class="tp-price">${eur(V.flash.price)}</b></button>` : V.flash?.bought ? `<p class="tp-note">⚡ Offre éclair déjà prise : la suivante arrive dans ${left(V.flash.endsAt - Date.now())}.</p>` : ''}
      ${V.starter ? `<button class="tp-starter" data-pack="starter"><span class="tp-emo">${I('chest')}</span><span><b>Pack de départ</b><small>${V.starter.gems} 💎 + tenue Rookie exclusive · une seule fois</small></span><b class="tp-price">${(V.starter.price / 100).toFixed(2).replace('.', ',')} €</b></button>` : ''}
      ${V.packs.length ? `<div class="tp-packs">${V.packs.map((p, gi) => `<button class="tp-pack" data-pack="${p.id}">${p.tag ? `<em>${esc(p.tag)}</em>` : ''}<span class="tp-gemico g${gi + 1}">${I('gem').repeat(Math.min(5, gi * 2 + 1))}</span><b>${N(p.gems)}</b><span class="tp-price">${(p.price / 100).toFixed(2).replace('.', ',')} €</span></button>`).join('')}</div>` : ''}
      <p class="tp-note">Les gemmes sont rares en jeu : paliers de PR, pass, et parfois le coffre du jour.</p>
      <p class="tp-legal">${document.body.classList.contains('in-app') ? '' : 'Paiement sécurisé par Stripe. '}Les gemmes servent uniquement dans le jeu (skins, pass, boosts de pièces) : ni remboursables, ni échangeables contre de l'argent ou des points. Le PR ne débloque que des pièces du jeu, jamais de récompense réelle. Mineur ? Demande l'accord d'un parent.</p>`;
  }
  function rewardsHTML(s) {
    const best = s.stats.peakPR || 0;
    const codes = '' && V.codes.map(c => `<div class="tp-code${c.used ? ' used' : ''}"><b>${esc(c.code)}</b> -${c.discount} %${c.used ? ' · utilisé' : ` · jusqu'au ${new Date(c.expires_at.replace(' ', 'T') + 'Z').toLocaleDateString('fr-FR')} <button class="tp-btn" data-copy="${esc(c.code)}">Copier</button>`}</div>`).join('');
    const text = r => `${I('coin')} <b>${String(r.value).replace('.', ',')} h</b> de revenus en pièces`;
    return `<p class="tp-note">Un bonus de pièces à chaque palier, avec le meilleur PR atteint par un de tes joueurs (une fois chacun). Record : <b>${E.prFmt(best)} PR</b>.</p>
      <div class="tp-ladder">${V.rewards.map(r => `<div class="tp-rung${r.done ? ' done' : ''}"><span class="tp-rung-lvl">${E.prFmt(r.pr)}</span><span>${text(r)}<div class="tp-bar"><i style="width:${Math.min(100, best / r.pr * 100)}%"></i></div></span><span>${r.done ? '✅' : '🔒'}</span></div>`).join('')}</div>
`;
  }
  // ── Packs : façon FIFA (taux affichés), cartes rangées dans la réserve ─────────────
  const pct = x => `${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;
  const curLbl = (cur, pr) => (cur === 'earn' ? `${I('usd')} ${E.usd(pr)}` : `${N(pr)} ${I('gem')}`);
  const RAR_ORDER = ['icone', 'legende', 'or', 'argent', 'bronze'];
  function packArt(pk, size = '') {
    return `<div class="tp-pkart ${pk.id} ${size}"><i class="tp-pkshine"></i><span class="tp-pkbrand">PRO</span><b class="${pk.min ? '' : 'word'}">${pk.min ? `${pk.min}+` : esc(pk.name.replace('Pack ', ''))}</b><small>${pk.n === 1 ? '1 joueur' : `${pk.n} joueurs`}</small></div>`;
  }
  // ── Pubs récompensées : pièces ×3 au retour, boost ×2 gratuit, pièces dans la boutique ──
  let adBusy = false, adBubbleAt = Date.now() + 90e3;
  async function watchAd(kind) {
    if (adBusy || !V?.ads) return;
    if (!V.ads.left) return soft('Plus de pub aujourd\'hui : reviens demain !');
    adBusy = true; track('ad_show', { kind });
    const res = await window.K13Ads.reward(kind);
    adBusy = false; adBubbleAt = Date.now() + 6 * 60e3;
    if (res === 'unavailable') { track('ad_skip', { kind, why: 'none' }); return soft('Pas de pub disponible pour le moment, réessaie un peu plus tard.'); }
    if (res !== 'viewed') { track('ad_skip', { kind, why: 'dismissed' }); return soft('Pub fermée avant la fin : pas de récompense.'); }
    track('ad_done', { kind });
    const r = await call({ type: 'ad', kind });
    if (!r) return;
    const x = r.result; boom(); S('top1');
    toast(x.kind === 'x2' ? `🚀 Boost ×2 pendant ${x.minutes} min, merci !` : `📺 +${F(x.gained)} ${I('coin')}, merci !`, 'success');
    $('tg-cupres').classList.add('hidden');
    if (panel) renderPanel(true);
  }
  // Bulle « pièces ×2 gratuites » : revient souvent (toutes les ~6 min) tant qu'il reste des pubs et qu'aucun boost ne tourne
  function adBubble(s, t) {
    const b = $('tg-adbub'); if (!b) return;
    const on = !!(V.ads && V.ads.left && (s.tuto || 0) >= E.TUTO_DONE && !(s.boostUntil > t) && Date.now() > adBubbleAt && !panel && $('tg-offer').classList.contains('hidden'));
    if (b.classList.contains('hidden') === on) { b.classList.toggle('hidden', !on); if (on) track('ad_offer', { kind: 'x2' }); }
  }
  function needGems(miss) {
    track('gems_short', { miss });
    soft(`Tu n'as pas assez de gemmes : il t'en manque ${N(miss)}.`);
    shopTab = 'gems'; if (panel?.kind === 'shop') renderPanel(true); else openPanel('shop');
  }
  const mmss = ms => { const t2 = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t2 / 60)}:${String(t2 % 60).padStart(2, '0')}`; };
  // Offre de packs en cours (10 min) : bandeau en tête de la boutique, avec le compte à rebours à la seconde
  function dealHTML(s) {
    const live = E.dealLive(s, now());
    if (!live) return '';
    const d = E.dealOf(live.id), price = E.dealPrice(d), short = Math.max(0, price - (s.gems || 0));
    const arts = d.items.map(([id, k]) => `<span class="tp-dealpk">${packArt(E.packOf(id), 'sm')}${k > 1 ? `<i>×${k}</i>` : ''}</span>`).join('');
    return `<div class="tp-deal"><div class="tp-dealrib"><em>${d.free ? `+${d.free} OFFERT` : `-${E.dealOffPct(d)} %`}</em><b>Offre limitée</b><span>⏳ <span data-dealleft="${live.endsAt}">${mmss(live.endsAt - now())}</span></span></div>
      <div class="tp-dealbody"><div class="tp-dealarts">${arts}</div><div class="tp-dealinfo"><b>${esc(d.name)}</b><small>${E.dealCards(d)} joueurs · tous les packs s'ouvrent d'un coup</small><small><s>${N(E.dealBase(d))}</s> → <b>${N(price)} ${I('gem')}</b></small></div></div>
      <button class="tp-btn gold tp-dealbuy" data-deal="1">${short ? `Il te manque ${N(short)} ${I('gem')}` : `Prendre · ${N(price)} ${I('gem')}`}</button></div>`;
  }
  // Packs : portefeuille compact, offre du moment, puis les packs du meilleur au plus simple, une ligne chacun
  function packsHTML(s) {
    const n = (s.bench || []).length;
    return `<div class="tp-wallet"><button class="tp-wgem" data-shoptab="gems">${I('gem')} ${N(s.gems)} <b>+</b></button><span>${I('usd')} ${E.usd(s.earnings || 0)}</span><span class="${n >= E.BENCH_MAX - 3 ? 'warn' : ''}">🪑 ${n}/${E.BENCH_MAX}</span></div>
      ${dealHTML(s)}
      <div class="tp-pkl">${E.PACKS.slice().reverse().map(pk => {
        const full = n + pk.n > E.BENCH_MAX;
        const btns = E.packCurs(pk).map(cur => { const pr = E.packPrice(s, pk, cur), poor = E.packWallet(s, cur) < pr; return `<button class="tp-btn ${cur === 'gems' ? 'gold' : 'green'}${poor ? ' poor' : ''}" data-openpack="${pk.id}" data-cur="${cur}" ${full || (poor && cur === 'earn') ? 'disabled' : ''}>${curLbl(cur, pr)}</button>`; }).join('');
        const sub = [pk.n === 1 ? '1 joueur' : `${pk.n} joueurs`, pk.min ? `1 garanti ${pk.min}${pk.max && pk.max < 95 ? `-${pk.max}` : '+'}` : '', pk.iconChance ? `${pct(pk.iconChance)} d'Icône` : ''].filter(Boolean).join(' · ');
        return `<div class="tp-pkr ${pk.id}">${packArt(pk, 'sm')}<div class="tp-pkinfo"><b>${esc(pk.name)}</b><small>${sub}</small>
          <div class="tp-pkodds">${RAR_ORDER.filter(r => pk.odds[r]).map(r => `<span class="${r}">${RAR_LBL[r]} <b>${pct(pk.odds[r])}</b></span>`).join('')}</div>${full ? '<small class="tp-pkwarn">Réserve pleine</small>' : ''}</div>
          <div class="tp-pkbtns">${btns}</div></div>`;
      }).join('')}</div>
      <p class="tp-note">Les joueurs tirés arrivent dans ta réserve (menu Équipe). Les taux sont ceux de chaque carte ; la carte garantie remplace la moins bonne du pack. Une Icône (95+) touche +50 % d'earnings en cup.</p>`;
  }
  // Achat de l'offre : les packs s'ouvrent l'un après l'autre avec l'animation habituelle
  let dealBusy = false;
  async function buyDeal() {
    const live = E.dealLive(V.state, now());
    if (!live || dealBusy) return;
    const price = E.dealPrice(E.dealOf(live.id));
    if ((V.state.gems || 0) < price) return needGems(price - V.state.gems);
    dealBusy = true;
    const r = await api('POST', '/api/user/tycoon/market', { type: 'deal' });
    dealBusy = false;
    if (!r.ok) return soft(r.message || 'Offre impossible.');
    apply(r); draw(); mkCards = r.market.cards;
    const packs = r.market.deal.packs, tot = packs.length;
    track('deal_buy', { id: live.id });
    // Tous les packs dans la même scène : ils s'enchaînent sans revenir au QG (son et animation continus)
    closePanel();
    window.K13Pack.open({ packs: packs.map(p2 => ({ pack: E.packOf(p2.id), cards: p2.cards })), S, again: null,
      title: esc(E.dealOf(live.id).name),
      onTeam: best => window.K13Squad && window.K13Squad.open(best && best.game),
      onEnd: best => track('pack_end', { id: live.id, best: best.ovr, n: tot }) });
  }
  let packBusy = false, lastPack = null;
  async function openPack(id, cur) {
    if (packBusy) return;
    if (cur === 'gems') { const pr = E.packPrice(V.state, E.packOf(id), 'gems'); if (pr > (V.state.gems || 0)) return needGems(pr - (V.state.gems || 0)); }
    packBusy = true;
    clearTimeout(Q.t);
    for (let k = 0; k < 60 && (Q.busy || Q.list.length); k++) { if (!Q.busy) await flush(); else await sleep(80); }
    const r = await api('POST', '/api/user/tycoon/market', { type: 'pack', pack: id, cur });
    packBusy = false;
    if (!r.ok) {
      track('pack_fail', { id, cur, why: String(r.message || '').slice(0, 60) });
      if (/gemmes/.test(r.message || '')) return needGems(E.packPrice(V.state, E.packOf(id), 'gems') - (V.state.gems || 0));
      return soft(r.message || 'Pack impossible à ouvrir.');
    }
    apply(r); draw(); mkCards = r.market.cards;
    lastPack = { id, cur };
    const cards = r.market.pack.cards;
    track('pack_open', { id, cur, best: Math.max(...cards.map(c => c.ovr)) });
    revealPack(id, cards);
    if (panel?.kind === 'shop') renderPanel(true);
  }
  // ── Ouverture : le pack tremble, se déchire, puis chaque carte se révèle ; la meilleure a droit à son entrée
  // (rayon de la couleur de sa rareté, note qui grimpe, puis la carte) comme les « walkouts » de FIFA ─────────
  const vib = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch { /* */ } };
  function cardFace(c, cls = '') {
    const r = E.cardRarity(c.ovr);
    return `<div class="tp-card ${r} ${cls}">${r === 'icone' ? '<i class="tp-holo"></i>' : ''}<span class="tp-cardovr">${c.ovr}</span><span class="tp-cardrar">${r === 'icone' ? '★ ICÔNE' : esc(RAR_LBL[r])}</span>
      <div class="tp-cardface">${A.portrait({ ...A.worker(c.id * 7 + c.name.length), shirt: r === 'icone' ? '#d4a017' : '#475569', shirt2: '#0f172a', bg: 'transparent' }, 64)}</div><i class="tp-cardname">${esc(c.name)}</i><i class="tp-cardtr">${E.gameOf(c.game).emoji} ${E.natOf(E.cardTraits(c).nat).flag} ${E.roleOf(E.cardTraits(c).role).emoji}</i></div>`;
  }
  let revT = [];
  // Récompense de l'event : l'ouverture du pack gagné, avec le classement en bandeau (un pack par soirée)
  function eventPacks(list) {
    if (!list.length) return;
    const all = list.splice(0, list.length).map(c => {
      const medal = c.rank === 1 ? '🥇' : c.rank === 2 ? '🥈' : c.rank === 3 ? '🥉' : '🏁';
      return { pack: E.packOf(c.pack) || { name: 'Pack', id: c.pack, min: 60, n: c.cards.length }, cards: c.cards, title: `${medal} Event du soir · #${N(c.rank)}<small>${esc(c.label)}</small>`, rank: c.rank };
    });
    window.K13Pack.open({
      packs: all, S, again: null,
      onTeam: best => { closePanel(); window.K13Squad && window.K13Squad.open(best && best.game); },
      onClose: () => { if (panel) renderPanel(true); },
      onEnd: best => track('event_pack_end', { rank: all[0].rank, best: best.ovr }),
    });
  }
  // Ouverture : tycoon-pack.js (déchirure, pile de cartes, entrée de la meilleure carte, récap)
  function revealPack(id, cards) {
    const pk = E.packOf(id) || { name: 'Pack', id, min: 80, n: cards.length };
    window.K13Audio?.duck(true);
    const again = lastPack && E.packOf(lastPack.id), pr = again && E.packPrice(V.state, again, lastPack.cur);
    const can = !!(again && E.packWallet(V.state, lastPack.cur) >= pr && (V.state.bench || []).length + again.n <= E.BENCH_MAX);
    window.K13Pack.open({
      pack: pk, cards, S,
      again: again ? { label: `Ouvrir un autre ${again.name}`, price: curLbl(lastPack.cur, pr), can, go: () => { track('pack_again', { id: lastPack.id }); openPack(lastPack.id, lastPack.cur); } } : null,
      onTeam: best => { closePanel(); window.K13Squad && window.K13Squad.open(best && best.game); },
      onClose: () => { window.K13Audio?.duck(false); if (panel?.kind === 'shop') renderPanel(true); },
      onEnd: best => track('pack_end', { id, best: best.ovr, again: can }),
    });
  }
  const closeReveal = () => { window.K13Pack?.close(); $('tg-packrev')?.classList.add('hidden'); window.K13Audio?.duck(false); };
  // Réserve : joueurs possédés sans place (packs, achats sans place libre, retirés de la vente)
  function benchHTML(s) {
    const b = s.bench || []; if (!b.length) return '';
    const canPlace = p => E.freeTeam(s, undefined, p.game || 'dropzone') >= 0;
    return `<div class="tp-teambox tp-benchbox"><div class="tp-teamhead"><b>🪑 Réserve</b><small>${b.length}/${E.BENCH_MAX} joueurs</small></div>
      <p class="tp-note">Ils ne jouent pas : place-les sur une place libre (leurs prix de setup et d'entraînement seront fixés à ce moment-là), vends-les au mercato ou revends-les au jeu.</p>
      <div class="tp-bench">${[...b].sort((x, y) => (y.ovr || 0) - (x.ovr || 0)).map(p => `<div class="tp-bcard"><i class="tp-ovr ${E.cardRarity(p.ovr || 60)}">${p.ovr || '?'}</i>${A.portrait({ ...lookOf(s, p), bg: '#ffe9a8' }, 44)}<b>${esc(p.name)}</b><small class="tp-btraits">${gameTag(p.game)} ${traitTag(p)}</small>
        <span class="tp-bbtns"><button class="tp-btn green" data-place="${p.card}" ${canPlace(p) ? '' : 'disabled'}>${canPlace(p) ? 'Placer' : `Pas de place ${esc(E.gameOf(p.game).name)}`}</button><button class="tp-btn" data-open="market" data-mkgo="mine">Vendre</button><button class="tp-btn" data-mkrel="${p.card}">+${E.usd(Math.floor(E.playerValue(p.ovr || 60, E.prOf(p, now())) / 2))}</button></span></div>`).join('')}</div></div>`;
  }
  // ── Mercato : cartes uniques façon FIFA, achat / vente en earnings ───────────────
  let mkTab = 'sale', mkCards = null, mkBusy = false, mkRar = 'all', mkSort = 'ovr', mkShow = 24;
  const RAR_LBL = { icone: 'Icône', legende: 'Légende', or: 'Or', argent: 'Argent', bronze: 'Bronze' };
  const onBench = (s, id) => (s.bench || []).some(p => p.card === id);
  function futCard(c, s) {
    const stats = E.CARD_STATS.map(([k, l]) => `<span><b>${c.stats[k] ?? '–'}</b>${l}</span>`).join('');
    const face = A.portrait({ ...A.worker(c.id * 7 + c.name.length), shirt: c.club === 'K13' ? '#1eaaa9' : '#475569', shirt2: '#0f172a', bg: 'transparent' }, 64);
    const tm = E.freeTeam(s, undefined, c.game || 'dropzone'), slot = tm >= 0 || (s.bench || []).length < E.BENCH_MAX, earn = s.earnings || 0;
    let act = '';
    if (c.mine) {
      act = `<div class="tp-futact"><label>Prix de vente $<input type="number" min="1" id="mk-p-${c.id}" value="${c.list_price || Math.round((c.value || c.price) * 1.5)}"/></label>
        <button class="tp-btn ${c.list_price ? '' : 'gold'}" data-mklist="${c.id}">${c.list_price ? 'Changer le prix' : 'Mettre en vente'}</button>
        ${c.list_price ? `<button class="tp-btn" data-mkunlist="${c.id}">Retirer de la vente</button>` : ''}
        <button class="tp-btn" data-mkrel="${c.id}">Vente rapide (+${E.usd(Math.floor((c.value || c.price) / 2))})</button></div>`;
    } else if (c.owner && !c.list_price) {
      act = `<button class="tp-btn" disabled>Pas à vendre</button><small>Seulement si ${esc(c.owner)} le met en vente</small>`;
    } else {
      const price = c.owner ? c.list_price : c.price;
      act = `<button class="tp-btn gold" data-mkbuy="${c.id}" ${slot && earn >= price ? '' : 'disabled'}>Acheter ${E.usd(price)}</button>${!slot ? '<small>Équipes et réserve pleines</small>' : tm < 0 ? `<small>Pas de place ${esc(E.gameOf(c.game).name)} : ira dans ta réserve</small>` : earn < price ? `<small>Il manque ${E.usd(price - earn)}</small>` : ''}`;
    }
    void stats; void face;
    return `<div class="tp-fut2">${window.K13Cards.card(c, { w: 150, cls: 'hov' })}<div class="tp-futtraits">${gameTag(c.game)}</div>
      <div class="tp-futown">${c.mine ? (c.list_price ? `Dans ton orga · en vente ${E.usd(c.list_price)}` : onBench(s, c.id) ? 'Dans ta réserve' : 'Dans ton orga') : c.owner ? `Chez ${esc(c.owner)}` : 'Libre'}</div>${c.mine && !c.list_price && onBench(s, c.id) ? `<button class="tp-btn green" data-open="team" data-arg="${esc(c.game || 'dropzone')}">Placer dans une équipe</button>` : ''}${act}</div>`;
  }
  async function renderMarket(reload = true) {
    const body = $('tg-mbody');
    if (reload || !mkCards) { body.innerHTML = '<p class="tp-note">Chargement du mercato…</p>'; const r = await api('GET', '/api/user/tycoon/market'); if (!r.ok || panel?.kind !== 'market') return; mkCards = r.cards; }
    const s = live();
    const tabs = [['sale', 'En vente'], ['mine', 'Mes joueurs']];
    const priceOf = c => (c.owner_id ? c.list_price || Infinity : c.price);
    const list = mkCards.filter(c => (mkTab === 'free' ? !c.owner_id : mkTab === 'sale' ? c.owner_id && c.list_price && !c.mine : mkTab === 'mine' ? c.mine : true))
      .filter(c => mkRar === 'all' || c.rarity === mkRar)
      .sort((x, y) => (mkSort === 'cheap' ? priceOf(x) - priceOf(y) : mkSort === 'pricey' ? priceOf(y) - priceOf(x) : y.ovr - x.ovr));
    body.innerHTML = `<div class="tp-mkhead">${I('usd')}<b>${E.usd(s.earnings || 0)}</b><small>earnings de ton orga</small></div>
      ${E.freeSeats(V.state) ? `<p class="tp-seatnote ok">🪑 ${E.freeSeats(V.state)} place(s) libre(s) : achète un joueur pour la remplir.</p>` : `<p class="tp-seatnote">🪑 Aucune place libre. Débloque une place avec des pièces dans « Équipe », ou mets un joueur en vente (sa chaise se libère).</p>`}
      <p class="tp-note">Le mercato entre joueurs : un membre met sa carte en vente, tu l'achètes (il touche le prix moins 5 %). Le joueur part avec ses cups et son PR. Tout se paie en earnings, jamais en gemmes.</p>
      <div class="tp-tabs">${tabs.map(([k, l]) => `<button data-mktab="${k}" class="${mkTab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="tp-mkfilters"><select class="tp-sel" data-mkrar>${[['all', 'Toutes les raretés'], ['legende', 'Légendes'], ['or', 'Or'], ['argent', 'Argent'], ['bronze', 'Bronze']].map(([k, l]) => `<option value="${k}" ${mkRar === k ? 'selected' : ''}>${l} (${k === 'all' ? mkCards.length : mkCards.filter(c => c.rarity === k).length})</option>`).join('')}</select>
        <select class="tp-sel" data-mksort>${[['ovr', 'Meilleure note'], ['cheap', 'Moins cher'], ['pricey', 'Plus cher']].map(([k, l]) => `<option value="${k}" ${mkSort === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="tp-futgrid">${list.slice(0, mkShow).map(c => futCard(c, s)).join('') || '<p class="tp-note">Personne ici pour le moment.</p>'}</div>
      ${list.length > mkShow ? `<button class="tp-big" data-mkmore="1"><span>Voir plus de joueurs</span><b>${list.length - mkShow}</b></button>` : ''}`;
  }
  async function marketAct(a) {
    if (mkBusy) return; mkBusy = true;
    clearTimeout(Q.t);
    for (let k = 0; k < 60 && (Q.busy || Q.list.length); k++) { if (!Q.busy) await flush(); else await sleep(80); }
    const r = await api('POST', '/api/user/tycoon/market', a);
    mkBusy = false;
    if (!r.ok) return soft(r.message || 'Action impossible.');
    apply(r); draw();
    mkCards = r.market.cards;
    toast(r.market.message, 'success'); if (a.type === 'buy' || a.type === 'evolve' || a.type === 'icon') boom();
    if (panel?.kind === 'player') openPanel('player', panel.arg); else if (panel?.kind === 'market') renderMarket(false);
    if (window.K13Squad) window.K13Squad.marketChanged(mkCards);
  }
  // Évolution d'un joueur (bronze → argent → or → légende) et version Icône
  // Cartes sacrifiées pour une évolution : les plus faibles de la réserve
  // Sacrifices : cartes de la réserve de la même couleur que le joueur (jamais le fondateur)
  const fodderFor = (s, n, ovr) => [...(s.bench || [])].filter(b => b.card > 0 && !b.founder && (ovr === undefined || E.cardRarity(b.ovr || 60) === E.cardRarity(ovr))).sort((a, b) => (a.ovr || 0) - (b.ovr || 0)).slice(0, n);
  function evoHTML(s, k) {
    const p = s.players[k], ovr = E.playerOvr(p), r = E.cardRarity(ovr), e = E.evoInfo(p);
    const chip = (o, rr) => `<span class="tp-evochip ${rr}">${o}<small>${esc(RAR_LBL[rr])}</small></span>`;
    if (!e) return `<div class="tp-evo ${r}"><div class="tp-evohead">${chip(ovr, r)}<div><b>${esc(RAR_LBL[r])}</b><small>${r === 'icone' ? 'Icône : +50 % d\'earnings en cup.' : `Note maximale par évolution (${E.EVO_MAX}). Les Icônes (95+) s'obtiennent dans les packs.`}</small></div></div></div>`;
    const fod = fodderFor(s, e.fodder, ovr), okC = e.have >= e.need, okF = fod.length >= e.fodder, okE = (s.earnings || 0) >= e.cost;
    return `<div class="tp-evo ${r}"><div class="tp-evohead">${chip(ovr, r)}<span class="tp-evoarrow">→</span>${chip(e.to, e.rTo)}<div><b>Évolution${e.rTo !== e.rFrom ? ` : devient ${esc(RAR_LBL[e.rTo])}` : ''}</b><small>+${E.EVO_STEP} de note, ses prix de setup et d'entraînement ne changent pas.</small></div></div>
      <div class="tp-evoreq"><span>${okC ? '✅' : '⏳'} Cups jouées depuis la dernière évolution : <b>${Math.min(e.have, e.need)}/${e.need}</b></span><div class="tp-bar"><i style="width:${Math.min(100, e.have / e.need * 100)}%"></i></div></div>
      <div class="tp-evoreq"><span>${okF ? '✅' : '🪑'} <span>Sacrifier ${e.fodder} cartes ${esc(RAR_LBL[r])} de ta réserve</span></span>${fod.length ? `<span class="tp-evofod">${fod.map(f => `<i class="tp-ovr ${E.cardRarity(f.ovr || 60)}">${f.ovr || '?'}</i> ${esc(f.name)}`).join(' ')}</span>` : ''}${okF ? '' : `<small class="tp-evomiss"><span>Il en manque ${e.fodder - fod.length}.</span> <a href="#" data-open="shop" data-tab="packs">Ouvrir des packs</a></small>`}</div>
      <button class="tp-big green" data-evolve="${k}" ${okC && okF && okE ? '' : 'disabled'}><span>Faire évoluer</span><b>${E.usd(e.cost)}</b></button></div>`;
  }
  // ── Pays : un QG par pays (sa monnaie, ses équipes, ses joueurs, ses fans) ──
  const fansFmt = n => N(Math.round(n || 0));
  function landsHTML(s) {
    return `<p class="tp-note">Chaque pays est un QG à part, avec ses villes, son décor, sa monnaie, ses équipes, ses joueurs et ses fans. Tes gemmes, tes skins et ton pass servent partout. Le pays que tu quittes continue de gagner hors ligne.</p>
      <div class="tp-lands">${(V.lands || []).map(l => {
        const need = l.need || [];
        return `<div class="tp-land${l.active ? ' on' : ''}${l.unlocked ? '' : ' locked'}" style="--c:${l.color}">
          <span class="tp-landflag">${A.flag(l.id, 46)}</span>
          <span class="tp-landmain"><b>${esc(l.name)}</b><small><i class="tp-coinc"></i>${esc(l.coin)} · ${esc((E.CITIES[l.id] || [])[0] || '')} → ${esc((E.CITIES[l.id] || []).slice(-1)[0] || '')}${l.started ? ` · ${fansFmt(l.fans)} fans · ${l.moves} déménagement(s)` : ''}</small>
            ${l.unlocked ? '' : `${l.days && l.days.need ? `<small class="tp-needl">📅 Jours de jeu (coffre du jour ouvert) : ${Math.min(l.days.have, l.days.need)} / ${l.days.need}</small><div class="tp-bar"><i style="width:${Math.min(100, l.days.have / l.days.need * 100)}%"></i></div>` : ''}<small>Record de pièces dans une seule ville (sans déménager) :</small>${need.map(n => `<small class="tp-needl">${A.flag(n.land, 16)} ${F(Math.min(n.have, n.need))} / ${F(n.need)}</small><div class="tp-bar"><i style="width:${Math.min(100, Math.log10(Math.max(1, n.have)) / Math.log10(n.need) * 100)}%"></i></div>`).join('')}`}</span>
          ${l.active ? '<span class="tp-chip">Tu y es</span>' : l.unlocked ? `<button class="tp-btn gold" data-land="${l.id}">${l.started ? 'Y aller' : 'Ouvrir'}</button>` : `<span class="tp-chip">${I('lock')}</span>`}
        </div>`;
      }).join('')}</div>
      <p class="tp-note">Classement des fans par pays : dans « Classement ».</p>`;
  }
  // ── Classement : grande fenêtre. Onglets clairs (Orgas · Joueurs · Fans · Paliers), puis le jeu ──
  // topTab garde l'ancienne valeur d'ouverture ('pr', un jeu ou 'fans') ; topMode / topGame décident de l'affichage
  let topTab = 'pr', topLand = null, topMode = 'orgs', topGame = 'all', topSeq = 0;
  const topMain = () => `<div class="tp-tabs tp-topmain">${[['orgs', '🏢', 'Orgas'], ['players', '🎮', 'Joueurs'], ['fans', '❤️', 'Fans'], ['rewards', '🎁', 'Paliers']].map(([k, e, l]) => `<button data-topmode="${k}" class="${topMode === k ? 'on' : ''}">${e} ${l}</button>`).join('')}</div>`;
  const topGames = all => `<div class="tp-topgames">${all ? `<button data-topgame="all" class="${topGame === 'all' ? 'on' : ''}">🌍 Tous les jeux</button>` : ''}${E.GAMES.map(g => `<button data-topgame="${g.id}" class="${topGame === g.id ? 'on' : ''}" style="--c:${g.color}">${g.emoji} ${esc(g.name)}</button>`).join('')}</div>`;
  const medal = pos => ['🥇', '🥈', '🥉'][pos - 1] || pos;
  const avatar = (x, nat) => (nat ? window.K13Cards.flag(nat, 26) : x.avatar ? `<img class="tp-av" src="${esc(x.avatar)}" alt=""/>` : `<span class="tp-avl">${esc((x.name || '?')[0].toUpperCase())}</span>`);
  // Ta place, en grand en haut : rang, valeur, sur combien
  const meCard = (rank, total, val, unit, hint) => `<div class="tp-mecard"><div><small>Ta place</small><b>${rank ? `${N(rank)}<sup>${rank === 1 ? 'er' : 'e'}</sup>` : '—'}</b>${total ? `<small>sur ${N(total)}</small>` : ''}</div><div><small>${esc(unit)}</small><b>${val}</b></div>${hint ? `<p>${hint}</p>` : ''}</div>`;
  // Podium (3 premiers) puis la liste : une ligne = rang, nom, détail, valeur
  function board(list, { val, sub, nat }) {
    if (!list.length) return '<p class="tp-note">Personne ici pour l\'instant : à toi de prendre la 1re place !</p>';
    const pod = list.slice(0, 3), rest = list.slice(3);
    const podium = `<div class="tp-podium">${[1, 0, 2].filter(k => pod[k]).map(k => { const x = pod[k]; return `<div class="tp-pod p${k + 1}${x.me ? ' me' : ''}"><span class="tp-podav">${avatar(x, nat && x.nat)}</span><b>${esc(x.name)}</b><small>${sub(x)}</small><em>${val(x)}</em><i>${medal(k + 1)}</i></div>`; }).join('')}</div>`;
    return podium + (rest.length ? `<div class="tp-rows">${rest.map(x => `<div class="tp-row${x.me ? ' me' : ''}"><span class="tp-rk">${x.pos}</span>${avatar(x, nat && x.nat)}<span class="tp-rmain"><b>${esc(x.name)}</b><small>${sub(x)}</small></span><b class="tp-rval">${val(x)}</b></div>`).join('')}</div>` : '');
  }
  function setTop(html) { const b = $('tg-mbody'); if (panel?.kind === 'top') b.innerHTML = html; }
  async function renderTop() {
    // Compatibilité : ouverture avec 'fans' ou un jeu
    if (topTab === 'fans') topMode = 'fans'; else if (topTab !== 'pr' && E.GAMES.some(g => g.id === topTab)) { topGame = topTab; } topTab = 'pr';
    const seq = ++topSeq, s = V.state;
    if (topMode === 'rewards') return setTop(topMain() + rewardsHTML(s));
    if (topMode === 'fans') return renderFans(seq);
    if (topMode === 'players' && topGame === 'all') topGame = (s.players[0] && s.players[0].game) || 'dropzone';
    setTop(`${topMain()}${topGames(topMode === 'orgs')}<p class="tp-note">Chargement…</p>`);
    if (topMode === 'players') {
      const r = await api('GET', `/api/user/tycoon/players-board?game=${topGame}`);
      if (!r.ok || seq !== topSeq) return;
      const best = r.mine[0];
      const mineOut = r.mine.filter(x => x.pos > r.top.length);
      return setTop(`${topMain()}${topGames(false)}${meCard(best && best.pos, r.total, best ? `${E.prFmt(best.pr)} PR` : '0 PR', best ? `Ton meilleur joueur : ${best.name}` : 'Ton meilleur joueur', best ? '' : `Tu n'as pas encore de joueur classé dans ce jeu.`)}
        ${board(r.top, { nat: true, val: x => `${E.prFmt(x.pr)}`, sub: x => `${esc(x.org || '')} · ${x.ovr} · ${esc(E.roleOf(x.role).name)}` })}
        ${mineOut.length ? `<h4>Tes autres joueurs</h4><div class="tp-rows">${mineOut.map(x => `<div class="tp-row me"><span class="tp-rk">${N(x.pos)}</span>${avatar(x, x.nat)}<span class="tp-rmain"><b>${esc(x.name)}</b><small>${x.ovr} · ${esc(E.roleOf(x.role).name)}</small></span><b class="tp-rval">${E.prFmt(x.pr)}</b></div>`).join('')}</div>` : ''}
        <p class="tp-note">Les meilleurs joueurs du monde dans ce jeu, toutes orgas confondues. PR = leurs 90 dernières cups.</p>`);
    }
    const gm = topGame === 'all' ? null : topGame;
    const r = await api('GET', `/api/user/tycoon/leaderboard${gm ? `?game=${gm}` : ''}`);
    if (!r.ok || seq !== topSeq) return;
    const gamesOf = x => (x.games || []).map(id => E.gameOf(id).emoji).join(' ') || 'Aucun jeu classé';
    setTop(`${topMain()}${topGames(true)}${meCard(r.rank, r.total, `${E.prFmt(r.me ? r.me.pr : 0)} PR`, gm ? `PR ${E.gameOf(gm).name}` : 'PR de ton orga', '')}
      ${board(r.top, { val: x => E.prFmt(x.pr), sub: x => (gm ? `${x.star ? `${esc(x.star)} · ` : ''}${x.team || 1} joueur(s)` : gamesOf(x)) })}
      <p class="tp-note">${gm ? `PR de l'orga dans ce jeu = ses 5 meilleurs joueurs.` : `PR d'une orga = jeu par jeu, ses 5 meilleurs joueurs, additionnés : plus ton orga est forte dans de nombreux jeux, plus elle monte.`} Un joueur qui ne joue plus perd son PR petit à petit après 7 jours.</p>`);
  }
  async function renderFans(seq = ++topSeq) {
    const land = topLand || V.state.land || 'fr';
    setTop(`${topMain()}<p class="tp-note">Chargement…</p>`);
    const r = await api('GET', `/api/user/tycoon/fans?country=${land}`);
    if (!r.ok || seq !== topSeq) return;
    const mine = r.top.find(x => x.me);
    setTop(`${topMain()}<div class="tp-topgames">${E.COUNTRIES.map(c => `<button data-topland="${c.id}" class="${c.id === land ? 'on' : ''}">${A.flag(c.id, 22)} ${esc(c.name || '')}</button>`).join('')}</div>
      ${meCard(r.rank || (mine && mine.pos), r.total, fansFmt(mine ? mine.fans : V.state.fans || 0), 'Tes fans ici', '')}
      ${board(r.top, { val: x => fansFmt(x.fans), sub: () => '' })}
      <p class="tp-note">Les fans arrivent avec les bons résultats en cup, et partent si ton orga ne joue plus (−5 % par jour après 24 h sans cup).</p>`);
  }

  // ── Résultats de cup : UN seul écran pour tous les jeux et tous les modes ────────────────────────
  // Grosse place, gains qui défilent, récap par joueur (avec son PR total) et détail des tournois.
  const placeCls = pl => (pl === 1 ? 'p1' : pl <= 10 ? 'p10' : pl <= 100 ? 'p100' : pl <= 1000 ? 'p1k' : '');
  const teamCls = m => (m.place === 1 ? 'p1' : m.place <= m.teams / 8 ? 'p10' : m.place <= m.teams / 4 ? 'p100' : m.place <= m.teams / 2 ? 'p1k' : '');
  function countUp(el, to, fmt, ms = 900) { const t0 = performance.now(); const f = () => { const q = Math.min(1, (performance.now() - t0) / ms); el.textContent = fmt(to * (1 - Math.pow(1 - q, 3))); if (q < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
  function resLoad(text, g) {
    const box = $('tg-cupres'); closePanel();
    box.classList.add('fn'); box.innerHTML = `<div class="tp-fn" style="--c:${g.color}"><div class="tp-fnload"><span class="tp-fnemo">${g.emoji}</span><b>EN GAME</b><small>${esc(text)}</small><div class="tp-spin"></div></div></div>`;
    box.classList.remove('hidden'); S('cup');
    return box;
  }
  function showResults(o) {
    const box = $('tg-cupres'), st = live(), sum = k => o.list.reduce((t, x) => t + (x[k] || 0), 0);
    const badge = (pl, of, cls) => `<i class="tp-fnbadge ${cls}">#${N(pl)}${of ? `<small>/${of}</small>` : ''}</i>`;
    box.classList.add('fn');
    box.innerHTML = `<div class="tp-fn ${o.cls}" style="--c:${o.game.color}">
      <div class="tp-fnhead"><small>${o.game.emoji} ${o.top}</small><div class="tp-fnplace"><span>#</span>${N(o.place)}${o.of ? `<em>/${o.of}</em>` : ''}</div><b class="tp-fntitle">${o.title}</b><small>${o.by}</small></div>
      <div class="tp-fngains"><div>${I('pr')}<b id="fn-pr">0</b><small>${o.prLbl || 'PR'}</small></div><div>${I('usd')}<b id="fn-usd">$0</b><small>earnings</small></div><div>${I('coin')}<b id="fn-coin">0</b><small>pièces</small></div><div>⭐<b id="fn-fans">0</b><small>fans</small></div></div>
      <div class="tp-fnscroll">
        ${o.banner ? `<div class="tp-evgain">${o.banner}</div>` : ''}
        <h4>Tes joueurs</h4>
        <div class="tp-fnplayers">${o.players.sort((a, b) => a.best - b.best).map(x => { const p = st.players[x.p]; return `<div class="tp-fnp">${p ? A.portrait({ ...lookOf(st, p), bg: 'transparent' }, 40) : '<i></i>'}<span><b>${esc(x.name)}</b><small>${x.sub}</small><small class="tp-fntot">${E.prFmt(x.total !== undefined ? x.total : p ? E.prOf(p, now()) : 0)} PR</small></span>${badge(x.best, x.of, x.cls)}<span class="tp-fnv"><b>+${N(x.pr)}</b><small>PR</small></span><span class="tp-fnv usd"><b>${x.usd ? E.usd(x.usd) : '—'}</b><small>$</small></span></div>`; }).join('')}</div>
        ${o.note ? `<p class="tp-fnnote">${o.note}</p>` : ''}
        <h4>${o.roundsLbl || 'Tournoi par tournoi'}</h4>
        ${o.rounds.map(rd => `<div class="tp-fnround"><div class="tp-fnrh"><b>${esc(rd.name)}</b><small>${esc(rd.sub)}</small></div>${rd.extra || ''}${rd.rows.map(x => `<div class="tp-fnrow">${badge(x.place, x.of, x.cls)}<span>${esc(x.name)}</span><span>+${N(x.pr)} PR</span><span class="usd">${x.prize ? E.usd(x.prize) : '—'}</span></div>`).join('')}</div>`).join('')}
      </div>
      <div class="tp-fnbtns${o.again ? ' two' : ''}">${o.again || ''}<button class="tp-big gold" data-cupok="1"><span>Continuer</span></button></div></div>`;
    countUp($('fn-pr'), sum('pr'), v => `+${N(Math.round(v))}`); countUp($('fn-usd'), sum('prize'), v => E.usd(Math.round(v))); countUp($('fn-coin'), sum('coins'), v => `+${F(v)}`); countUp($('fn-fans'), sum('fans'), v => `+${N(Math.round(v))}`);
    S(o.place === 1 ? 'top1' : o.good ? 'win' : 'lose');
    if (o.big) boom();
  }
  // Cups Drop Royale : un joueur, l'event du soir ou toute l'équipe
  function cupResults(rounds, r, opts = {}) {
    const g = E.gameOf('dropzone'), list = rounds.flat(), best = list.reduce((b, x) => (x.place < b.place ? x : b), list[0]), by = {};
    for (const x of list) { const o = by[x.p] = by[x.p] || { name: x.name, p: x.p, n: 0, best: Infinity, pr: 0, usd: 0, top10: 0 }; o.n++; o.best = Math.min(o.best, x.place); o.pr += x.pr; o.usd += x.prize; o.total = x.prTotal; if (x.place <= 10) o.top10++; }
    showResults({ game: g, cls: placeCls(best.place), place: best.place, big: best.place <= 10, good: best.place <= 100, list,
      title: best.place === 1 ? 'VICTOIRE !' : best.place <= 10 ? 'TOP 10' : best.place <= 100 ? 'TOP 100' : best.place <= 1000 ? 'PAS MAL' : 'ÇA VIENDRA',
      top: `${esc(g.name)} · ${list.length} cash cup(s)`, by: `${esc(best.name)} · ${esc(best.cupName)}`,
      players: Object.values(by).map(o => ({ ...o, sub: `${o.n} cup(s) · ${o.top10} top 10`, cls: placeCls(o.best) })),
      roundsLbl: 'Manche par manche',
      rounds: rounds.map((rd, k) => ({ name: `Manche ${k + 1}`, sub: [...new Set(rd.map(x => `${x.cupName} · PR ×${String(x.mult).replace('.', ',')}`))].join(' · '), rows: rd.map(x => ({ place: x.place, cls: placeCls(x.place), name: x.name, pr: x.pr, prize: x.prize })) })), ...opts });
    return best;
  }
  async function playCup(k, evt) {
    const s = live(), p = s.players[k], cup = E.CUPS.find(c => c.id === E.defaultCup(p, now())), box = resLoad(`${p.name} · ${cup.name} · ${N(cup.players)} joueurs`, E.gameOf('dropzone'));
    const [r] = await Promise.all([call({ type: evt ? 'evcup' : 'cup', p: k }), sleep(900)]);
    if (!r) { box.classList.add('hidden'); return; }
    const x = r.result, tk = E.tickets(r.state.players[k], r.now).n;
    if (evt) track('event_cup', { pts: x.evPoints, left: x.evLeft });
    cupResults([[x]], r, {
      banner: evt ? `🔥 +${N(x.evPoints)} points d'event · encore ${x.evLeft} cup(s) d'event` : '',
      again: evt ? (x.evLeft > 0 ? `<button class="tp-big" data-evcup="${k}"><span>Rejouer</span><b>${x.evLeft}</b></button>` : `<button class="tp-big" data-open="events" data-arg="event"><span>Classement</span></button>`) : tk > 0 ? `<button class="tp-big" data-cup="${k}"><span>Rejouer</span><b>${tk} ${I("ticket")}</b></button>` : '' });
  }
  async function playAll() {
    const box = resLoad('Toute l\'équipe Drop Royale joue ses tickets…', E.gameOf('dropzone'));
    const [r] = await Promise.all([call({ type: 'cupall' }), sleep(900)]);
    if (!r) { box.classList.add('hidden'); return; }
    const rounds = r.result.rounds || [r.result.results], best = cupResults(rounds, r);
    track('cup_session', { rounds: rounds.length, n: rounds.flat().length, best: best.place });
  }
  function offlineCard(o) {
    const box = $('tg-cupres');
    box.classList.remove('fn'); box.innerHTML = `<div class="tp-cupcard"><small>Pendant ton absence</small><div class="tp-cupsub">Ton staff a bossé 💼</div><div class="tp-cupplace coin">+${F(o.gained)} ${I('coin')}</div>
      ${o.capped ? `<p class="tp-note">Max ${V.mods.offlineHours} h hors ligne.</p>` : ''}
      ${V.ads?.triple && V.ads.left ? `<button class="tp-big gold tp-adbtn" data-ad="triple"><span>📺 Tripler avec une pub</span><b>+${F(V.ads.triple.coins)} ${I('coin')}</b></button>` : ''}
      <div class="tp-row2"><button class="tp-btn green" data-cupok="1">${V.ads?.triple && V.ads.left ? 'Non merci' : 'Super !'}</button><button class="tp-btn gold" data-open="shop" data-tab="boosts">🚀 Boost ×2</button></div></div>`;
    if (V.ads?.triple) track('ad_offer', { kind: 'triple' });
    box.classList.remove('hidden');
  }

  // ── Événements ───────────────────────────────────────────────────────────────────
  let holdT = null, holdI = null;
  function stopHold() { clearTimeout(holdT); clearInterval(holdI); holdT = holdI = null; }
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest('#tg [data-level]');
    if (!b || b.disabled || !V) return;
    e.preventDefault();
    const fire = () => { const i = Number(b.dataset.level); if (!quick({ type: 'level', i, k: qty === 'max' || qty === 'next' ? qty : Number(qty) })) stopHold(); };
    fire();
    holdT = setTimeout(() => { holdI = setInterval(() => { if (b.disabled) return stopHold(); fire(); }, 110); }, 380); // appui long = achat en rafale
  });
  // Tour : le toucher simple passe par « click » (faire défiler n'achète jamais) ; un appui long achète en rafale
  let upHeld = false;
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest?.('#tg [data-up]'); upHeld = false; if (!b || b.disabled) return;
    const i = Number(b.dataset.up); stopHold();
    holdT = setTimeout(() => { upHeld = true; holdI = setInterval(() => { if (!upRoom(i)) stopHold(); }, 120); }, 420);
  });
  ['pointerup', 'pointercancel', 'blur'].forEach(ev => document.addEventListener(ev, stopHold, true));
  document.addEventListener('click', e => {
    const root = $('tg');
    if (!root || !root.contains(e.target) || !V) return;
    if (moved) return; // c'était un glisser sur le plan
    const t = e.target.closest('button, a, [data-act], [data-open], [data-player], [data-boost]');
    if (!t || t.dataset.level !== undefined) return;
    const d = t.dataset;
    tapLog(t, d);
    if (t.tagName === 'BUTTON') S('tap');
    // Achat en gemmes sans assez de gemmes : on le dit et on ouvre l'achat de gemmes
    { const need = d.gems !== undefined ? Number(d.gems) : t.id === 'tp-passbuy' ? V.pass.gems : 0;
      if (need && V && need > (V.state.gems || 0)) return needGems(need - (V.state.gems || 0)); }
    if (d.boost !== undefined) return boostRoom(Number(d.boost));
    if (d.up !== undefined) { if (upHeld) { upHeld = false; return; } upRoom(Number(d.up)); return; }
    if (t.id === 'tw-all') return boostAll();
    if (t.id === 'tw-qty') { const o = ['1', '10', 'next', 'max']; qty = o[(o.indexOf(String(qty)) + 1) % o.length]; return tick(); }
    if (d.page) { closePanel(); return; }
    if (t.id === 'tg-mclose' || d.act === 'close') return closePanel();
    if (d.open) { if (d.mkgo) mkTab = d.mkgo; if (d.tab) { if (d.open === 'top') topTab = d.tab; else shopTab = d.tab; } closeOffer(); $('tg-cupres').classList.add('hidden'); return openPanel(d.open, d.i !== undefined ? Number(d.i) : d.arg !== undefined ? ((d.open === 'events' || d.open === 'top' || d.open === 'team') ? d.arg : Number(d.arg)) : undefined); }
    if (d.player !== undefined) return openPanel('player', Number(d.player));
    if (d.setlang) return window.setLang?.(d.setlang);
    if (d.evolve !== undefined) { const e = E.evoInfo(V.state.players[Number(d.evolve)]); return marketAct({ type: 'evolve', player: Number(d.evolve), fodder: e ? fodderFor(V.state, e.fodder, E.playerOvr(V.state.players[Number(d.evolve)])).map(f => f.card) : [] }); }
    if (d.striptm) { const n = (V.state.teams || []).length; stripTeam = (stripTeam + Number(d.striptm) + n) % n; renderStrip(live(), layout); placeChrome(); return; }
    if (d.patch) { closePanel(); return showPatch(true); }
    if (d.act === 'run') { const i = Number(d.i); if (V.state.rooms[i].mgr) return openPanel('pole', i); quick({ type: 'run', i }); return; }
    if (d.act === 'open') { const i = Number(d.i); if (quick({ type: 'level', i, k: 1 })) { toast(`🎉 ${E.ROOMS[i].name} ouvert : ton local s'agrandit !`, 'success'); draw(); } return; }
    if (d.q) { qty = d.q; document.querySelectorAll('#tg .tp-qty button').forEach(b => b.classList.toggle('on', b.dataset.q === qty)); return tick(); }
    if (d.staff !== undefined) { const i = Number(d.staff); quick({ type: V.state.rooms[i].mgr ? 'ability' : 'hire', i }); return; }
    if (d.gear !== undefined) { quick({ type: 'gear', i: Number(d.i), j: Number(d.gear) }); return; }
    if (d.setup) { const it = E.SETUP.find(x => x.id === d.setup); if (quick({ type: 'setup', p: Number(d.p), id: it.id })) { soft(`${it.emoji} ${E.setupTierName(it, V.state.players[Number(d.p)].setup[it.id])} !`); renderPanel(true); } return; }
    if (d.train !== undefined) { if (quick({ type: 'train', p: Number(d.train) })) renderPanel(true); return; }
    if (d.trainmax !== undefined) { if (quick({ type: 'train', p: Number(d.trainmax), max: true })) renderPanel(true); return; }
    if (d.rename !== undefined) { const k = Number(d.rename), box = $('tp-renamebox'); if (box) { box.classList.toggle('hidden'); $('tp-rename')?.focus(); } return; }
    if (t.id === 'tp-renameok') { const k = Number(t.dataset.p), n = $('tp-rename').value; if (quick({ type: 'rename', p: k, name: n })) { renderPanel(true); draw(); } return; }
    if (d.defcat) { defCat = d.defcat; return renderPanel(true); }
    if (d.land) {
      t.disabled = true;
      call({ type: 'land', id: d.land }).then(r => { if (!r) return; closePanel(); cam.fitted = false; draw(true); const l = E.landOf(r.state); boom(); toast(r.result.fresh ? `🌍 Nouveau QG en ${l.name} ! Nouvelles villes, nouveau décor, et tout repart de zéro avec des ${l.coin}.` : `🌍 Retour en ${l.name}`, 'success'); });
      return;
    }
    if (d.acc === 'logout') { if (typeof logout === 'function') logout(); return; }
    if (d.toptab) { topTab = d.toptab; return renderTop(); }
    if (d.topmode) { topMode = d.topmode; return renderTop(); }
    if (d.topgame) { topGame = d.topgame; return renderTop(); }
    if (d.topland) { topLand = d.topland; return renderTop(); }
    if (d.mktab) { mkTab = d.mktab; mkShow = 24; return renderMarket(false); }
    if (d.fx) { FX.set(d.fx); mapKey = ''; draw(); t.parentElement.querySelectorAll('[data-fx]').forEach(b => b.classList.toggle('on', b.dataset.fx === d.fx)); track('fx', { v: d.fx }); return; }
    if (d.audio) { const on = !window.K13Audio?.get(d.audio); window.K13Audio?.set(d.audio, on); t.classList.toggle('on', on); track('audio', { k: d.audio, on }); return; }
    if (d.openpack) return openPack(d.openpack, d.cur);
    if (d.deal) return buyDeal();
    if (d.ad) return watchAd(d.ad);
    if (d.revagain) { if (lastPack) { track('pack_again', lastPack); return openPack(lastPack.id, lastPack.cur); } return; }
    if (d.revclose) return closeReveal();
    if (d.revteam) { closeReveal(); return openPanel('team'); }
    if (d.place) { if (quick({ type: 'place', card: Number(d.place) })) { boom(); toast('🪑 Joueur placé ! Ses prix de setup et d\'entraînement sont fixés.', 'success'); mkCards = null; renderPanel(true); draw(); } return; }
    if (d.tobench) { if (quick({ type: 'bench', p: Number(d.tobench) })) { toast('🪑 Joueur en réserve : sa place est libre.', 'success'); closePanel(); openPanel('team'); draw(); } return; }
    if (d.mkmore) { mkShow += 24; return renderMarket(false); }
    if (d.mkbuy) return marketAct({ type: 'buy', card: Number(d.mkbuy) });
    if (d.mklist) return marketAct({ type: 'list', card: Number(d.mklist), price: Number($(`mk-p-${d.mklist}`)?.value) });
    if (d.mkunlist) return marketAct({ type: 'list', card: Number(d.mkunlist), price: 0 });
    if (d.mkrel) { if (!t.classList.contains('sure')) { t.classList.add('sure'); t.textContent = 'Sûr ? Touche encore'; return; } return marketAct({ type: 'release', card: Number(d.mkrel) }); }
    if (d.gift !== undefined) {
      if (giftBusy) return;
      giftBusy = true; renderPanel(true);
      api('POST', '/api/user/gift', { choice: Number(d.gift) }).then(async r => {
        giftBusy = false;
        if (!r.ok) { soft(r.message || 'Cadeau indisponible.'); }
        else { giftShow = r; boom(); }
        if (typeof loadAll === 'function') await loadAll().catch(() => {});
        resync(); renderPanel(true);
      });
      return;
    }
    if (d.teamrename !== undefined) { $(`tp-tbox-${d.teamrename}`)?.classList.toggle('hidden'); return; }
    if (d.teamnameok !== undefined) { const ti = Number(d.teamnameok); if (quick({ type: 'teamname', team: ti, name: $(`tp-tname-${ti}`).value })) { renderPanel(true); draw(); } return; }
    if (d.newgame) { const g = E.gameOf(d.game); if (!E.gameUnlocked(V.state, g)) return soft(`${g.name} se débloque à ${g.poles} pôles ouverts.`); newGame = g.id; return renderPanel(true); }
    if (d.teamgamebox !== undefined) { $(`tp-gbox-${d.teamgamebox}`)?.classList.toggle('hidden'); return; }
    if (d.teamgame !== undefined) { const ti = Number(d.teamgame); if (quick({ type: 'teamgame', team: ti, game: d.game })) { toast(`🎮 ${V.state.teams[ti].name} joue maintenant à ${E.gameOf(d.game).name}`, 'success'); track('teamgame', { g: d.game }); renderPanel(true); } return; }
    if (d.match !== undefined) return playMatchUI(Number(d.match));
    if (t.id === 'tp-newteambtn') { if (quick({ type: 'newteam', name: $('tp-newteam')?.value || '', game: newGame })) { track('newteam', { g: newGame }); boom(); toast(`🎉 Nouvelle équipe : ${V.state.teams.at(-1).name} ! Une nouvelle salle de jeu s'ouvre`, 'success'); renderPanel(true); draw(); } return; }
    if (t.id === 'tp-recruit') { if (quick({ type: 'recruit', team: Number(t.dataset.team) })) { boom(); toast('🪑 Place débloquée ! Choisis ton joueur au mercato.', 'success'); openPanel('market'); draw(); } return; }
    if (d.cup !== undefined) return playCup(Number(d.cup));
    if (d.matchall !== undefined) return playAllMatchesUI(Number(d.matchall));
    if (d.social) {
      // On ouvre le réseau, et la récompense arrive quand on revient sur le jeu
      try { window.open(d.url, '_blank', 'noopener'); } catch { /* */ }
      t.disabled = true; track('social', { k: d.social });
      return sleep(1500).then(() => call({ type: 'social', id: d.social })).then(r => { if (r) { toast(`💎 +${r.result.gems} gemmes, merci !`, 'success'); const x = (V.socials || []).find(y => y.id === d.social); if (x) x.done = true; renderPanel(true); } else t.disabled = false; });
    }
    if (d.evcup !== undefined) return playCup(Number(d.evcup), true);
    if (d.cupgame) { cupGame = d.cupgame; renderPanel(true); return; }
    if (d.evtab) { evTab = d.evtab; if (evTab === 'event') resync(); renderPanel(true); $('tg-mbody').scrollTop = 0; return; }
    if (t.id === 'tp-evclaim') { t.disabled = true; call({ type: 'evclaim' }).then(r => { if (!r) { t.disabled = false; return; } const cards = r.result.claimed.flatMap(c => c.cards); track('event_claim', { n: cards.length, best: Math.max(...cards.map(c => c.ovr)) }); boom(); S('top1'); renderPanel(true); eventPacks(r.result.claimed.slice()); }); return; }
    if (t.id === 'tp-cupall') return playAll();
    if (t.closest && t.closest('#tg-goal')) { let g = null; try { g = JSON.parse($('tg-goal').dataset.goal || 'null'); } catch { /* */ } if (!g) return; track('goal', { k: g.open || 'cup' }); if (g.cup) return openPanel('cup'); if (g.open === 'pole' && layout?.portrait) { const f = $(`tg-room-${g.i}`); if (f) { f.scrollIntoView({ block: 'center', behavior: 'smooth' }); f.classList.remove('look'); void f.offsetWidth; f.classList.add('look'); } return; } if (g.tab) shopTab = g.tab; return openPanel(g.open, g.i !== undefined ? g.i : g.arg); }
    if (t.id === 'tg-cupbtn') return openPanel('cup');
    if (d.cupok) { $('tg-cupres').classList.add('hidden'); if (megaPending && megaPending.endsAt > Date.now()) { const m = megaPending; megaPending = null; setTimeout(() => showMega(m), 400); } else if (Math.random() < 0.35) setTimeout(() => offer('cup'), 500); return; }
    if (d.shoptab) { shopTab = d.shoptab; if (shopTab === 'packs') dealPeek(); return renderPanel(true); }
    if (d.claim) return call({ type: 'mission', id: Number(d.claim) }).then(r => { if (r) { soft(`🎯 +${F(r.result.gained)} 🪙${r.result.gems ? ` · +${r.result.gems} 💎` : ''}`); renderPanel(true); } });
    if (t.closest && t.closest('#tg-chest')) return openPanel('streak');
    if (d.streak) return claimStreak(d.streak === 'keep');
    if (d.gemshop) return call({ type: 'gemshop', item: d.gemshop, ...(d.tkp !== undefined ? { player: Number(d.tkp) } : {}) }).then(r => { if (!r) return; toast(r.result.boostUntil ? '🚀 Boost ×2 activé !' : r.result.player ? `🎟️ ${r.result.player} : +${r.result.tickets} tickets` : r.result.tickets ? `🎟️ +${r.result.tickets} tickets : toute l'équipe est prête à jouer` : `⏩ +${F(r.result.gained)} 🪙`, 'success'); if (r.result.tickets) renderPanel(true); });
    if (d.skin) return call({ type: 'skin', id: d.skin }).then(r => { if (r) { toast('✨ Skin débloqué !', 'success'); renderPanel(true); } });
    if (d.equip) return call({ type: 'equip', id: d.equip }).then(r => r && renderPanel(true));
    if (d.pass) return call({ type: 'pass', tier: Number(d.pass), track: d.track }).then(r => r && renderPanel(true));
    if (t.id === 'tp-passbuy') { call({ type: 'passbuy' }).then(r => { if (r) { boom(); toast('⭐ Pass premium activé !', 'success'); renderPanel(true); } }); return; }
    if (d.pack) return buyPack(d.pack);
    if (d.k13) {
      const it = V.k13.find(x => x.id === Number(d.k13)); if (!it) return;
      t.disabled = true;
      call({ type: 'k13buy', item: it.id }).then(r => {
        if (r) { k13Last = { item: r.result.item, result: r.result.result }; toast(r.result.result ? `✅ ${r.result.item} : ${r.result.result}` : `✅ ${r.result.item} acheté !`, 'success'); boom(); }
        renderPanel(true);
      });
      return;
    }
    if (t.id === 'tp-move') {
      // Pas de fenêtre du navigateur : 1er appui = « Sûr ? », 2e appui = on déménage
      if (!t.classList.contains('sure')) { t.classList.add('sure'); t.querySelector('span').textContent = 'Sûr ? Touche encore'; setTimeout(() => { t.classList.remove('sure'); const sp = t.querySelector('span'); if (sp) sp.textContent = 'Déménager'; }, 4000); return; }
      call({ type: 'move' }).then(r => { if (r) { closePanel(); toast(`🚚 Bienvenue à ${E.worldName(r.state)} ! +${r.result.stars} ★ · ${E.worldPerk(r.state).text}`, 'success'); boom(); cam.fitted = false; draw(true); } });
      return;
    }
    if (d.offer) { track('offer_click', { id: d.offer }); closeOffer(); const o = offers(live(), now()).find(x => x.id === d.offer); if (!o) return; if (o.pack) return buyPack(o.pack); if (o.gemshop) { shopTab = 'boosts'; return openPanel('shop'); } if (o.open) { shopTab = o.tab || shopTab; return openPanel(o.open); } return; }
    if (d.later) return closeOffer();
    if (d.tuto) { const st = V.state.tuto || 0; tutoStep(d.tuto === 'skip' || st >= TUTO.length - 1 ? E.TUTO_DONE : st + 1); return; }
    if (d.tutoreplay) { closePanel(); tutoStep(0); return; }
    if (t.id === 'tg-offerbtn') { const o = offers(live(), now())[0]; if (o) showOffer(o); return; }
    if (d.copy) { navigator.clipboard?.writeText(d.copy).then(() => toast('Code copié ✅', 'success')); return; }
    if (t.id === 'tg-zin') return zoomAt(1.2, root.clientWidth / 2, root.clientHeight / 2);
    if (t.id === 'tg-zout') return zoomAt(1 / 1.2, root.clientWidth / 2, root.clientHeight / 2);
    if (t.id === 'tg-zfit') { fit(); return applyCam(); }
  });
  document.addEventListener('change', e => {
    if (e.target.matches?.('#tg [data-mkrar]')) { mkRar = e.target.value; mkShow = 24; return renderMarket(false); }
    if (e.target.matches?.('#tg [data-mksort]')) { mkSort = e.target.value; mkShow = 24; return renderMarket(false); }
    const sel = e.target.closest('#tg [data-cupsel]');
    if (sel && V) { quick({ type: 'cuppref', p: Number(sel.dataset.cupsel), cup: sel.value }); document.querySelectorAll(`#tg [data-cupsel="${sel.dataset.cupsel}"]`).forEach(x => { x.value = sel.value; }); }
  });
  // Bulles d'aide : survol (ordinateur) ou appui long (téléphone) sur un bouton qui a data-tip
  let tipT = 0;
  function showTip(el) {
    const tip = $('tg-tip'), b = el.getBoundingClientRect(), root = $('tg').getBoundingClientRect();
    tip.textContent = el.dataset.tip; tip.classList.remove('hidden');
    const x = Math.min(Math.max(b.left - root.left + b.width / 2, 110), root.width - 110);
    const below = b.top - root.top < 120;
    tip.style.left = `${x}px`; tip.style.top = `${below ? b.bottom - root.top + 10 : b.top - root.top - 10}px`; tip.classList.toggle('below', below);
  }
  const hideTip = () => { clearTimeout(tipT); $('tg-tip')?.classList.add('hidden'); };
  document.addEventListener('pointerover', e => { const el = e.target.closest('#tg [data-tip]'); if (el && e.pointerType === 'mouse') showTip(el); });
  document.addEventListener('pointerout', e => { if (e.target.closest('#tg [data-tip]') && e.pointerType === 'mouse') hideTip(); });
  let tipXY = null;
  document.addEventListener('pointerdown', e => { const el = e.target.closest('#tg [data-tip]'); hideTip(); tipXY = [e.clientX, e.clientY]; if (el && e.pointerType !== 'mouse') tipT = setTimeout(() => showTip(el), 450); });
  // Un appui qui devient un glissement n'affiche pas la bulle
  document.addEventListener('pointermove', e => { if (tipXY && e.pointerType !== 'mouse' && Math.hypot(e.clientX - tipXY[0], e.clientY - tipXY[1]) > 8) { clearTimeout(tipT); tipXY = null; } });
  document.addEventListener('pointerup', () => { clearTimeout(tipT); setTimeout(hideTip, 1600); });

  // ── Offres (fenêtres d'achat) : au bon moment, jamais en boucle ─────────────────
  function offers(s, t) {
    if (!V) return [];
    const list = [];
    if (V.mega && V.mega.endsAt > Date.now()) list.push({ id: V.mega.id, mega: true, icon: 'chest', title: V.mega.name, price: eur(V.mega.price), pack: 'mega', endsAt: V.mega.endsAt, perks: flashPerks(V.mega) });
    if (V.flash && !V.flash.bought && V.flash.endsAt > Date.now()) list.push({ id: V.flash.id, flash: true, icon: 'boost', title: `⚡ ${V.flash.name}`, price: eur(V.flash.price), pack: 'flash', endsAt: V.flash.endsAt, perks: flashPerks(V.flash) });
    if (V.starter) list.push({ id: 'starter', icon: 'chest', title: 'Pack de départ', price: eur(V.starter.price), pack: 'starter', perks: [`${N(V.starter.gems)} gemmes`, 'Tenue Rookie exclusive', 'Une seule fois par compte'] });
    if (V.pass.live && !V.pass.premium) list.push({ id: 'pass', icon: 'pass', title: 'Pass saison premium', price: `${N(V.pass.gems)} gemmes`, open: 'pass', perks: ['Tenue Joueur pro tout de suite', `Skins, mascottes et boosts sur ${V.pass.rewards.length} paliers`, 'Gemmes à récupérer en jouant'] });
    if (!(s.boostUntil > t) && V.gemShop.x2_4h) list.push({ id: 'boost', icon: 'boost', title: 'Boost ×2', price: `${V.gemShop.x2_4h.gems} gemmes`, gemshop: 'x2_4h', perks: ['Toutes tes pièces doublées', 'Pendant 4 h, même hors ligne', 'Monte tes pôles 2× plus vite'] });
    if (V.packs.length) { const best = V.packs[Math.min(1, V.packs.length - 1)]; list.push({ id: 'gems', icon: 'gem', title: `${N(best.gems)} gemmes`, price: eur(best.price), pack: best.id, perks: ['Skins, pass, boosts', best.tag ? `${best.tag} de gemmes offertes` : document.body.classList.contains('in-app') ? 'Paiement sécurisé' : 'Paiement sécurisé Stripe'] }); }
    return list;
  }
  const OFFER_GAP = 10 * 60e3, OFFER_SAME = 6 * 3600e3;
  const ls = { get: k => { try { return Number(localStorage.getItem(k)) || 0; } catch { return 0; } }, set: (k, v) => { try { localStorage.setItem(k, String(v)); } catch {} } };
  function offer(reason) {
    if (!V || panel || !$('tg-cupres').classList.contains('hidden') || !$('page-tycoon')?.classList.contains('active')) return;
    if (Date.now() - ls.get('k13t-offer') < OFFER_GAP) return;
    const s = live(), list = offers(s, now());
    const pick = reason === 'poor' ? list.find(o => o.id === 'boost') : list.find(o => Date.now() - ls.get(`k13t-offer-${o.id}`) > OFFER_SAME);
    if (pick) showOffer(pick);
  }
  // Offre mega : grande carte, valeur barrée, compte à rebours à la seconde
  let megaShown = null, megaTimer = null, megaPending = null;
  function showMega(m) {
    megaShown = m.id;
    track('offer_show', { id: 'mega', reason: m.reason });
    const box = $('tg-offer');
    const have = V?.state?.coins || 0;
    box.innerHTML = `<div class="tp-offer mega${m.coins ? ' jackpot' : ''}"><div class="tp-offer-rib">⚡ OPPORTUNITÉ · <span id="tp-megaleft"></span></div>
      ${m.value > m.price * 1.5 ? `<div class="tp-megatag">×${(m.value / m.price).toFixed(1).replace('.0', '').replace('.', ',')} de valeur</div>` : ''}
      ${(m.packs || []).length ? `<div class="tp-megapacks">${m.packs.map(([id, k]) => `<span class="tp-dealpk">${packArt(E.packOf(id))}${k > 1 ? `<i>×${k}</i>` : ''}</span>`).join('')}</div>` : m.coins ? `<div class="tp-megacoins"><small>Tu as ${F(have)}</small><b>+${F(m.coins)}</b><span>${have > 0 ? `soit ×${N(Math.max(2, Math.round(m.coins / have)))} tes pièces` : 'pièces d\'un coup'}</span></div>` : `<div class="tp-offer-ico">${I('chest', 'big')}</div>`}<b class="tp-offer-t">${esc(m.name)}</b><small class="tp-megawhy">${esc(m.why)}</small>
      <ul>${flashPerks(m).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <div class="tp-megaprice"><small><span>Vaut</span> ${eur(m.value)} <span>au prix des gemmes</span></small><b>${eur(m.price)}</b></div>
      <button class="tp-big gold" data-offer="${m.id}"><span>J'en profite</span><b>${eur(m.price)}</b></button>
      <button class="tp-later" data-later="1">Non merci</button></div>`;
    box.classList.remove('hidden');
    clearInterval(megaTimer);
    const upd = () => { const ms = m.endsAt - Date.now(), el = $('tp-megaleft'); if (!el) return clearInterval(megaTimer); if (ms <= 0) { clearInterval(megaTimer); closeOffer(); return; } el.textContent = `${Math.floor(ms / 60e3)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`; };
    upd(); megaTimer = setInterval(upd, 1000);
  }
  function showOffer(o) {
    if (o.mega) return showMega(V.mega);
    track('offer_show', { id: o.id });
    ls.set('k13t-offer', Date.now()); ls.set(`k13t-offer-${o.id}`, Date.now());
    const box = $('tg-offer');
    box.innerHTML = `<div class="tp-offer${o.flash ? ' flash' : ''}"><div class="tp-offer-rib">${o.flash ? `OFFRE ÉCLAIR · ENCORE <span data-flashleft="${o.endsAt}">${left(o.endsAt - Date.now())}</span>` : 'OFFRE SPÉCIALE'}</div><div class="tp-offer-ico">${I(o.icon, 'big')}</div><b class="tp-offer-t">${esc(o.title)}</b>
      <ul>${o.perks.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <button class="tp-big gold" data-offer="${o.id}"><span>${o.pack ? 'Acheter' : 'Voir'}</span><b>${esc(o.price)}</b></button>
      <button class="tp-later" data-later="1">Plus tard</button></div>`;
    box.classList.remove('hidden');
  }
  // Achat livré : on montre exactement ce qui est arrivé dans le jeu
  function showDelivered(list) {
    const box = $('tg-offer');
    box.innerHTML = `<div class="tp-offer"><div class="tp-offer-rib">C'EST LIVRÉ !</div><div class="tp-offer-ico">${I('chest', 'big')}</div>
      ${list.map(d => `<b class="tp-offer-t">${esc(d.title)}</b><ul>${d.lines.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}
      ${list.some(d => d.packs?.length) ? '<button class="tp-big gold" id="tp-openpaid"><span>Ouvrir mes packs</span></button>' : '<button class="tp-big gold" data-later="1"><span>Merci !</span></button>'}</div>`;
    const btn = $('tp-openpaid');
    if (btn) btn.onclick = () => { closeOffer(); const packs = list.flatMap(d => (d.packs || []).map(p => ({ ...p, title: d.title }))); if (!packs.length) return draw(); window.K13Pack.open({ packs: packs.map(p => ({ pack: E.packOf(p.pack), cards: p.cards, title: esc(p.title) })), S, again: null, onTeam: best => window.K13Squad && window.K13Squad.open(best && best.game), onClose: () => draw() }); };
    box.classList.remove('hidden'); boom();
  }
  function closeOffer() { $('tg-offer')?.classList.add('hidden'); }
  // Paiement Stripe : nouvel onglet (ouvert tout de suite pour ne pas être bloqué par le navigateur)
  async function buyPack(pack) {
    track('buy_click', { pack });
    // Dans l'app mobile : achat intégré Apple / Google (Stripe est interdit dans les apps pour les biens virtuels)
    if (window.K13Native?.purchase) {
      const it = await api('POST', '/api/app/iap/intent', { pack });
      if (!it.ok) return soft(it.message || 'Achat indisponible.');
      const res = await window.K13Native.purchase(it.product);
      if (res === 'cancelled') return;
      if (res === 'unset') return soft('Les achats ne sont pas encore activés sur cette version de test.');
      if (res !== 'ok') return soft('Achat impossible pour le moment, réessaie.');
      toast('✅ Achat validé ! Ta livraison arrive dans quelques secondes.', 'success');
      [3e3, 8e3, 20e3, 60e3].forEach(ms => setTimeout(() => resync(), ms));
      return;
    }
    const w = window.open('about:blank', '_blank');
    const r = await req('POST', { type: 'buygems', pack });
    if (r.ok && r.url) {
      if (w) { w.location.href = r.url; toast('💳 Paiement ouvert dans un nouvel onglet. Tes gemmes arrivent dès qu\'il est validé.', 'success'); [15e3, 40e3, 90e3, 180e3].forEach(ms => setTimeout(() => resync(), ms)); }
      else location.href = r.url;
    } else { if (w) w.close(); soft(r.message || 'Paiement indisponible.'); }
  }

  setInterval(() => document.querySelectorAll('[data-dealleft]').forEach(el => { const ms = Number(el.dataset.dealleft) - Date.now(); el.textContent = mmss(ms); if (ms <= 0) { el.removeAttribute('data-dealleft'); if (panel?.kind === 'shop') renderPanel(true); } }), 1000);
  // Boutique des packs ouverte : le serveur décide s'il propose une offre (pas à chaque fois)
  let peekAt = 0;
  async function dealPeek() {
    if (!V || E.dealLive(V.state, now()) || Date.now() - peekAt < 60e3 || (V.state.tuto || 0) < E.TUTO_DONE) return;
    peekAt = Date.now();
    const r = await api('POST', '/api/user/tycoon/market', { type: 'dealpeek' });
    if (r.ok) { apply(r); mkCards = r.market.cards; if (E.dealLive(r.state, now()) && panel?.kind === 'shop') { track('deal_show', { id: r.state.packDeal.id }); renderPanel(true); } }
  }
  setInterval(() => document.querySelectorAll('[data-flashleft]').forEach(el => { const ms = Number(el.dataset.flashleft) - Date.now(); el.textContent = el.classList.contains('tp-flashleft') ? `Encore ${left(ms)}` : left(ms); if (ms <= 0 && V) { el.removeAttribute("data-flashleft"); resync(); } }), 30e3);
  // Retour sur l'onglet (après un paiement par exemple) : on se recale et on montre ce qui a été livré
  let lastVis = 0;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && V && Date.now() - lastVis > 5000) { lastVis = Date.now(); resync(); } });
  document.addEventListener('pointerdown', onDown);
  document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp);
  document.addEventListener('pointercancel', onUp);
  let wheelT = 0;
  function onWheel(e) {
    if (!layout || e.target.closest('.tg-modal, .tg-tower')) return;
    e.preventDefault();
    const box = $('tg').getBoundingClientRect();
    if (layout.portrait) { cam.y -= e.deltaY; applyCam(); return; }
    if (e.ctrlKey || (!e.shiftKey && Math.abs(e.deltaY) > 0 && Math.abs(e.deltaX) < 1 && e.deltaMode === 0 && Math.abs(e.deltaY) >= 50)) zoomAt(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - box.left, e.clientY - box.top);
    else { cam.x -= e.deltaX; cam.y -= e.deltaY; applyCam(); }
    clearTimeout(wheelT);
  }
  window.addEventListener('resize', () => { resetBox(); if (V && $('page-tycoon')?.classList.contains('active')) { cam.fitted = false; draw(true); } });
  if (window.ResizeObserver) new ResizeObserver(() => resetBox()).observe(document.getElementById('tg') || document.body);

  // Pack de bienvenue : dès le choix du premier jeu, on fait ouvrir un vrai pack (offert, une seule fois)
  let welcomeBusy = false;
  async function welcomePack() {
    if (welcomeBusy || !V || V.state.welcomePack || !window.K13Pack) return;
    welcomeBusy = true;
    try {
      clearTimeout(Q.t);
      for (let k = 0; k < 60 && (Q.busy || Q.list.length); k++) { if (!Q.busy) await flush(); else await sleep(80); }
      const r = await api('POST', '/api/user/tycoon/market', { type: 'welcome' });
      if (!r.ok) return;
      apply(r); draw(); mkCards = r.market.cards;
      const p = r.market.pack;
      track('welcome_pack', {});
      if (!p || !p.cards || !p.cards.length) return p && p.full ? toast(`🎁 Pack de bienvenue : réserve pleine, +${p.gems} 💎`, 'success') : null;
      window.K13Pack.open({ pack: E.packOf(p.id), cards: p.cards, S, again: null, title: '🎁 Pack de bienvenue<small>Tes premiers pros, offerts</small>',
        onTeam: best => window.K13Squad && window.K13Squad.open(best && best.game),
        onClose: () => window.K13Squad && window.K13Squad.render() });
    } finally { welcomeBusy = false; }
  }
  // Pont pour l'écran d'équipe (tycoon-squad.js)
  if (window.K13Squad) window.K13Squad.init({
    get V() { return V; }, live, now, quick, api, soft, S, track, boom, toast: (m, t) => toast(m, t),
    openPanel: (k, a) => (k === 'shop' ? window.Tycoon.panel('shop', a) : openPanel(k, a)),
    welcomePack,
    async marketCall(a) {
      clearTimeout(Q.t);
      for (let k = 0; k < 60 && (Q.busy || Q.list.length); k++) { if (!Q.busy) await flush(); else await sleep(80); }
      const r = await api('POST', '/api/user/tycoon/market', a);
      if (!r.ok) { soft(r.message || 'Action impossible.'); return null; }
      apply(r); draw(); mkCards = r.market.cards; toast(r.market.message, 'success');
      return r;
    },
  });
  window.Tycoon = {
    // Aperçus pour les tests d'affichage
    _preview: {
      patch: () => showPatch(true),
      mega: () => showMega({ id: 'test', name: 'Jackpot de pièces', why: "Un coup d'accélérateur énorme, maintenant.", price: 4.99, value: 19.99, coins: 1e9, perks: [], gems: 500, reason: 'test', endsAt: Date.now() + 9e5 }),
      offer: () => showOffer({ id: 'test', flash: true, endsAt: Date.now() + 3e5, icon: 'gem', title: 'Offre éclair', perks: ['500 gemmes', '×2 pendant 24 h', 'Skin exclusif'], price: '2,99 €' }),
      delivered: () => showDelivered([{ title: 'Offre éclair', lines: ['+500 gemmes', '×2 pendant 24 h'] }]),
    },
    async open() {

      const root = $('tg');
      if (!root.dataset.wheel) {
        root.addEventListener('wheel', onWheel, { passive: false });
        // Le cadre du jeu ne défile jamais (un focus ou un scrollIntoView pourrait le décaler)
        root.addEventListener('scroll', () => { if (root.scrollTop || root.scrollLeft) { root.scrollTop = 0; root.scrollLeft = 0; } });
        root.dataset.wheel = '1';
      }
      document.querySelectorAll('#tg [data-ico]').forEach(el => { el.innerHTML = I(el.dataset.ico); });
      cam.fitted = false;
      if (!(await load())) return;
      clearInterval(loop); clearInterval(sync);
      loop = setInterval(() => { if (window.K13Pack?.isOpen()) return; /* en pause pendant l'ouverture d'un pack */ bonusTick(); tick(); if (V) { const s = live(); const L = computeLayout(s); if (structKey(s) + JSON.stringify([L.portrait, L.shown]) !== mapKey) draw(); else renderPanel(false); } }, 250);
      sync = setInterval(async () => {
        if (Q.busy || Q.list.length || holdI || window.K13Pack?.isOpen()) return;
        const r = await req('GET');
        if (r.ok && !Q.busy && !Q.list.length) { apply(r); await loadAssets(); draw(); }
      }, 45000);
      return true;
    },
    close() { clearInterval(loop); clearInterval(sync); loop = sync = null; closePanel(); closeOffer(); },
    panel(kind, tab) { if (V) { if (typeof tab === 'number' || kind === 'events' || kind === 'top') return openPanel(kind, tab); if (tab) shopTab = tab; openPanel(kind); } else pendingPanel = [kind, tab]; },
    resync: () => resync(),
    // Amène un élément du plan au centre de l'écran (tests, tuto)
    reveal(sel) { const el = document.querySelector(sel); if (!el) return false; const b = el.getBoundingClientRect(), root = $('tg').getBoundingClientRect(); if (layout?.portrait) { $('tg-world').scrollTop += (b.top + b.height / 2) - (root.top + root.height / 2); return true; } cam.y += (root.top + root.height / 2) - (b.top + b.height / 2); if (!layout?.portrait) cam.x += (root.left + root.width / 2) - (b.left + b.width / 2); applyCam(); return true; },
    hidePanel: () => closePanel(),
    patch: () => showPatch(true),
    bonus: () => spawnBonus(),
  };
}());
