/* K13 Tycoon : ton orga K13 vue de dessus (2D cartoon).
 * Le serveur fait foi : chaque achat s'applique tout de suite à l'écran (même moteur), puis part au serveur
 * en paquet. Si le serveur refuse ou si la connexion coupe, on se recale sur sa version, sans jamais bloquer. */
(function () {
  'use strict';
  const E = window.TycoonEngine, A = window.TycoonArt;
  const $ = id => document.getElementById(id);
  const F = n => E.fmt(n);
  const N = n => fmtNum(Math.floor(n));
  const plur = (n, w) => `${N(n)} ${w}${n > 1 ? 's' : ''}`;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let V = null, offset = 0, loop = null, sync = null, qty = '1', jersey = null, shopTab = 'packs';
  let k13Last = null;
  let ASSETS = {}, assetsV = -1, mapKey = '', panel = null, layout = null, pendingPanel = null, offerT = 0;
  const cam = { x: 0, y: 0, z: 1, fitted: false };

  // Animations : « calmes » par défaut (rien ne bouge sans raison, fluide sur les petites configs) ; complètes au choix
  const FX = { get: () => 'calm', set: v => { try { localStorage.setItem('k13-fx', v); } catch { /* */ } FX.apply(); }, apply: () => document.documentElement.classList.toggle('calm', FX.get() !== 'full') };
  FX.apply();
  const lite = () => !!window.K13Gfx?.lite; // graphismes « fluide » (tycoon-gfx.js)
  let rev = 0; // change à chaque action et à chaque réponse du serveur : le reste du temps, rien à recalculer
  const now = () => Date.now() + offset;
  // L'état à l'instant présent, pour l'affichage (à lire seulement). Avant, toute la partie était recopiée à chaque
  // appel, plusieurs fois par seconde : c'était la première cause de saccades sur téléphone.
  const live = () => { const s = E.view(V.state); E.settle(s, now(), V.mods); return s; };
  const mins = ms => { const m = Math.ceil(ms / 60e3); return m >= 60 ? `${Math.floor(m / 60)}\u00a0h\u00a0${String(m % 60).padStart(2, '0')}` : `${m}\u00a0min`; }; // espaces insécables : une durée ne se coupe pas en deux lignes
  const RAR = { commun: '#94a3b8', rare: '#3b82f6', 'épique': '#a855f7', 'légendaire': '#f59e0b', exclusif: '#21d4c6' };
  const KIND_ICO = { outfit: '👕', theme: '🏠', neon: '💡', mascot: '🐾' };
  const boom = () => { if (typeof confetti === 'function') confetti(); };
  const S = (n, a) => { try { window.K13Audio && window.K13Audio.sfx(n, a); } catch { /* */ } };
  // Icône : image de l'admin si elle existe, sinon l'icône dessinée du jeu
  const I = (k, cls = '') => { const u = ASSETS[`icon:${k}`]; return u ? `<img class="ic ${cls}" src="${esc(u)}" alt="">` : `<span class="ic ${cls}">${A.icon(k) || '•'}</span>`; };
  window.K13Icon = I;
  // La zone de jeu ne doit jamais défiler (un focus ou un scrollIntoView la décalait : fenêtres coupées, tuto mal placé)
  // (iOS fait aussi défiler les blocs « overflow:hidden » quand on touche un menu déroulant : on les remet en place)
  // Un bloc déjà reconnu comme défilant n'est plus jamais interrogé : sinon chaque pas de défilement forçait une mise en page
  const mayScroll = new WeakMap();
  document.addEventListener('scroll', e => {
    const t = e.target; if (!t || t.nodeType !== 1) return;
    let ok = mayScroll.get(t);
    if (ok === undefined) { const c = getComputedStyle(t), o = c.overflowX + c.overflowY; ok = t.id !== 'tg' && (/auto|scroll/.test(o) || !/hidden|clip/.test(o) || !t.closest('#tg')); mayScroll.set(t, ok); }
    if (!ok && (t.scrollTop || t.scrollLeft)) { t.scrollTop = 0; t.scrollLeft = 0; }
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
  const flashPerks = f => [...(f.packs || []).map(([id, k]) => `${k} × ${E.packOf(id).name}`), f.coins && `${F(f.coins)} pièces d'un coup`, f.gems && `${N(f.gems)} gemmes`, f.tickets && 'Tickets pleins pour toutes tes équipes', f.boost && `Boost ×2 pendant ${f.boost} h`, f.warp && `${f.warp} h de revenus en pièces`, f.cosName && `Skin « ${f.cosName} »`].filter(Boolean);
  const outfitColors = s => (E.COS_BY_ID[s.cos.eq.outfit] || E.COS_BY_ID['outfit:k13']).colors;
  const neonColor = s => { const c = (E.COS_BY_ID[s.cos.eq.neon] || {}).colors || ['#22d3ee']; return c.length > 1 ? '#a855f7' : c[0]; };
  const lookOf = (s, p) => ({ ...p.look, shirt: outfitColors(s)[0], shirt2: outfitColors(s)[1] || '#111827', cap: outfitColors(s)[0], headset: s.players && s.players.includes(p) && E.setupLvl(s, p.team || 0, 'headset') >= 1 ? 1 : 0, neon: neonColor(s) });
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
    track('session', { w: innerWidth, h: innerHeight, touch: matchMedia('(pointer:coarse)').matches ? 1 : 0, tuto: r.state.tuto, cups: r.state.stats.cups, poles: E.openPoles(r.state), lite: lite() ? 1 : 0 });
    if (r.hypeGift) setTimeout(() => toast(`⚡ Bonus : +${F(r.hypeGift.coins)} pièces`, 'success'), 600);
    await loadAssets();
    window.K13Load?.step(0.92, 'Tes joueurs arrivent…');
    draw(true);
    if (pendingPanel) { const [k, tab] = pendingPanel; pendingPanel = null; if (tab) shopTab = tab; openPanel(k); }
    clearTimeout(offerT); offerT = setTimeout(() => offer('load'), 40e3);
    setTimeout(() => { if (!r.delivered && $('tg-offer').classList.contains('hidden') && $('tg-modal').classList.contains('hidden')) showEarly() || showPatch(); }, 1500);
    return true;
  }
  async function loadAssets() {
    if (!V || V.assetsV === assetsV) return;
    const r = await api('GET', '/api/user/tycoon/assets');
    if (r.ok) { ASSETS = r.assets || {}; assetsV = V.assetsV; document.querySelectorAll('#tg [data-ico]').forEach(el => { el.innerHTML = I(el.dataset.ico); }); }
  }
  let saleSeen = false;
  function apply(r) { if (!saleSeen) { saleSeen = true; setTimeout(() => window.K13Native?.warmStore?.(), 1500); } if (window.K13Native?.noSale) Object.assign(r, { packs: [], starter: null, flash: null, mega: null }); if (r.ads !== undefined) window.K13Ads?.init(r.ads); patchCheck(r); if (r.mega && r.mega.id !== megaShown && r.mega.endsAt > r.now) setTimeout(() => { if (V?.mega?.id === r.mega.id && $('tg-cupres').classList.contains('hidden') && !fullscreen()) showMega(r.mega); else megaPending = r.mega; }, 900); V = r; rev++; offset = r.now - Date.now(); if (window.K13Match?.running() || $('tg-cupres').querySelector('.rs-load')) later.push(...(r.unlocked || [])); else for (const u of r.unlocked || []) celebrate(u); if (typeof updateBalance === 'function' && r.balance !== undefined) updateBalance(r.balance); window.K13Notif?.sync(); if (window.K13Squad) setTimeout(() => window.K13Squad.render(), 0); }
  // Écran d'équipe ou ouverture de pack : aucune offre ne vient par-dessus (elle attend le retour au QG)
  const fullscreen = () => document.body.classList.contains('sq-open') || !!window.K13Pack?.isOpen?.() || !!window.K13Start?.isOpen();
  // Fin du tuto en cours de partie : le message d'accès anticipé arrive au premier moment calme
  setInterval(() => { if (V?.early && !fullscreen() && ['tg-cupres', 'tg-offer', 'tg-modal'].every(id => $(id).classList.contains('hidden'))) showEarly(); }, 4000);
  setInterval(() => { if (megaPending && V && !fullscreen() && ['tg-cupres', 'tg-offer'].every(id => $(id).classList.contains('hidden'))) { const m = megaPending; megaPending = null; if (m.endsAt > now() + 30e3) showMega(m); } }, 2500);
  const later = []; // nouvelles reçues pendant un match : annoncées avec les résultats
  const newsTxt = u => (u.type === 'promo' ? `${N(u.pr)} PR atteints !` : `${u.pr ? `${N(u.pr)} PR : ` : ''}${u.text}`);
  const news = () => later.splice(0).map(newsTxt);
  function celebrate(u) {
    S('notify');
    toast(`🎉 ${newsTxt(u)}`, 'success'); if (u.type === 'promo') boom();
  }
  let lastSoft = 0, poorHits = [];
  // Petit message du jeu. ok : bonne nouvelle (pas de son d'erreur, bord vert)
  function soft(msg, ok) {
    if (ok && window.K13Pop) return window.K13Pop.msg(msg); // bonne nouvelle : texte flottant, sans bandeau
    S('error');
    if (/Pas assez de pièces/.test(msg)) { poorHits = poorHits.filter(t => Date.now() - t < 30e3).concat(Date.now()); if (poorHits.length >= 4) { poorHits = []; offer('poor'); } } if (Date.now() - lastSoft < 1200) return; lastSoft = Date.now(); const o = $('tg-soft'); if (/[🪙💎]/u.test(msg)) o.innerHTML = esc(msg).replace(/🪙/gu, I('coin')).replace(/💎/gu, I('gem')); else o.textContent = msg; o.classList.toggle('ok', !!ok); o.classList.remove('hidden'); clearTimeout(soft.t); soft.t = setTimeout(() => o.classList.add('hidden'), Math.min(4200, 1100 + String(msg).length * 32)); } // le temps de lire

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
    rev++;
    if (res && res.tiers && res.tiers.length) setTimeout(() => { for (const x of res.tiers) { toast(`⭐ ${E.ROOMS[a.i].name} : palier ${x.name} ! Production ×${String(E.TIER_X).replace('.', ',')} · +${x.gems} 💎`, 'success'); track('tier', { i: a.i, tier: x.tier }); } S('top1'); boom(); draw(); }, 0);
    Q.list.push(a); clearTimeout(Q.t); Q.t = setTimeout(flush, 160);
    S(a.type === 'level' || a.type === 'train' || a.type === 'setup' || a.type === 'repair' || a.type === 'gear' ? 'level' : a.type === 'hire' || a.type === 'recruit' || a.type === 'place' ? 'buy' : 'tap');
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
    { id: '2026-12-31', title: 'Une salle, un matériel', items: [
      ['🖥️', 'Matériel par salle', 'PC, écrans, chaises… : tu équipes la salle une seule fois, toute l\'équipe en profite. Il reste là quand un joueur part. Tes anciens achats sont gardés : le meilleur de chaque objet.'],
      ['⭐', 'La note compte plus', 'Le niveau d\'un joueur vient d\'abord de sa note : un 95 reste devant un 60, même avec un matériel moyen.'],
      ['🔧', 'Pannes', 'À force de jouer, un objet peut tomber en panne. Répare-le en un toucher avec tes pièces.'],
    ] },
    { id: '2026-12-25', title: 'Équipes au complet et jeu bien plus fluide', items: [
      ['👥', 'Équipe au complet', 'Comme en vrai, une équipe joue seulement quand toutes ses places sont prises. « Compléter » place tes meilleurs joueurs d\'un coup.'],
      ['📖', 'Tous les joueurs', 'Dans « Équipe », la liste complète de chaque jeu : ceux que tu as, ceux en vente, et dans quels packs trouver les autres.'],
      ['⚡', 'Bien plus fluide', 'Le jeu s\'ouvre plus vite et demande beaucoup moins au téléphone. Réglage « Graphismes » dans « Mon compte ».'],
      ['🎴', 'Ouverture des packs', 'Tes cartes sortent vraiment du pack, et leur dos a changé.'],
      ['🏠', 'Ton QG', 'Les boutons du bas ont leur rangée : plus rien ne recouvre les étages. Tes thèmes et ta mascotte se voient enfin sur téléphone.'],
      ['🔴', 'Moins de pastilles', 'Elles s\'allument seulement pour une récompense à prendre, ou une nouveauté que tu peux te payer.'],
    ] },
    { id: '2026-12-24', title: 'Matchs animés et rivale de la semaine', items: [
      ['🎬', 'Matchs animés', 'Ton meilleur tournoi se joue sous tes yeux : largage, buts, bombe, zones… Pressé ? Touche « Passer », ou coupe-les dans « Mon compte ».'],
      ['🏆', 'Tout jouer', 'Un bouton lance tous les tournois de toutes tes équipes, et un seul écran te montre les résultats.'],
      ['🎟️', 'Tickets d\'équipe', 'Les tickets sont ceux de l\'équipe, plus ceux de chaque joueur : 1 toutes les 15 min, 8 au maximum.'],
      ['🥊', 'Rivale de la semaine', 'Chaque lundi, une orga à battre. Arrive à l\'objectif avant elle : un pack et des gemmes, de mieux en mieux à chaque victoire d\'affilée.'],
      ['📈', 'PR jusqu\'à 200 000', 'Le PR monte plus haut, et un joueur avec beaucoup de PR se revend bien plus cher.'],
      ['🌙', 'Nouveau look', 'Ton QG en étages sur téléphone, un style nuit partout, et le boost d\'un manager en un seul toucher.'],
      ['🔔', 'Rappels', 'Dans l\'app : sois prévenu quand tes tickets sont pleins et avant l\'event du soir.'],
    ] },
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
  // Accès anticipé (avant l'ouverture du 16 janvier) : on prévient que les parties repartiront de zéro. Une fois par appareil.
  function showEarly() {
    if (!V?.early || (V.state.tuto || 0) < E.TUTO_DONE) return false;
    try { if (localStorage.getItem('k13t-early')) return false; localStorage.setItem('k13t-early', '1'); } catch { return false; }
    const box = $('tg-offer');
    box.innerHTML = `<div class="tp-offer patch"><div class="tp-offer-rib">ACCÈS ANTICIPÉ</div><b class="tp-offer-t">Tu joues avant tout le monde !</b>
      <ul class="tp-patch"><li><span>🔄</span><span><b>Remise à zéro le 16 janvier</b><small>À l'ouverture, toutes les parties repartent de zéro.</small></span></li>
      <li><span>💎</span><span><b>Achats rendus en gemmes</b><small>Tes achats te seront rendus en gemmes dans ta nouvelle partie.</small></span></li></ul>
      <button class="tp-big gold" data-later="1"><span>J'ai compris</span></button></div>`;
    box.classList.remove('hidden');
    return true;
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
    if (!V || bonusEl || !$('tg-cupres').classList.contains('hidden') || document.visibilityState !== 'visible' || !$('page-tycoon')?.classList.contains('active')) return;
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
    // Tout le trajet est donné d'avance (il ondule un peu) : le téléphone l'anime seul, le jeu n'a rien à calculer
    const ltr = Math.random() < 0.5, y0 = 150 + Math.random() * span, y1 = 150 + Math.random() * span;
    const x0 = ltr ? -110 : box.width + 20, x1 = ltr ? box.width + 20 : -110, T = 9000, n = 36;
    const way = Array.from({ length: n + 1 }, (_, k) => ({ transform: `translate(${(x0 + (x1 - x0) * k / n).toFixed(1)}px, ${(y0 + (y1 - y0) * k / n + Math.sin(k / n * T / 220) * 10).toFixed(1)}px)` }));
    let got = false; const run = el.animate(way, { duration: T, easing: 'linear', fill: 'both' });
    const done = () => { if (bonusEl !== el) return; el.remove(); bonusEl = null; bonusNext = Date.now() + BONUS_GAP + Math.random() * 60e3; };
    run.onfinish = () => { if (!got) done(); };
    el.addEventListener('click', async e => {
      e.stopPropagation();
      if (got) return;
      got = true; run.pause();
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
    return JSON.stringify([layout?.portrait, s.land, s.moves, s.rep, s.cos.eq, assetsV, s.rooms.map(r => [r.lvl > 0, E.furniture(r.lvl), r.gear, r.mgr]), s.players.map(p => [p.name, p.team, p.look]), (s.teams || []).map((t, k) => [t.name, t.seats, E.SETUP.map(x => E.setupLvl(s, k, x.id)), E.brokenOf(s, k)?.id]), Math.min(6, s.stats.wins || 0), !!E.recruitInfo(s), E.recruitInfo(s)?.cost]);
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
  const TW = { keys: [], drawn: [], shown: -1, refs: [], tops: null, vh: 0, y: 0, at: 0, raf: 0 }; // y : position du défilement (tenue à jour par l'écouteur, jamais relue : ça forcerait une mise en page)
  // Pendant que ça défile, le jeu ne touche à rien : le téléphone garde tout son temps pour le défilement
  const scrolling = () => performance.now() - TW.at < 180;
  function towerDraw(s, L) {
    const w = $('tg-world'), st = $('tg-strip');
    if (!w.classList.contains('tg-tower')) {
      $('tg').appendChild(st); w.className = 'tg-world tg-tower'; w.removeAttribute('style');
      w.innerHTML = `<div class="tw-sky"></div><header class="tw-roof" id="tw-roof"></header><section class="tw-house" id="tw-house"></section><div class="tw-floors" id="tw-floors"></div><footer class="tw-ground"></footer>`;
      $('tw-house').appendChild(st);
      TW.keys = []; TW.drawn = []; TW.refs = []; TW.shown = -1;
      if (!w.dataset.scroll) { w.dataset.scroll = '1'; w.addEventListener('scroll', () => { TW.y = w.scrollTop; TW.at = performance.now(); towerAsk(); }, { passive: true }); }
      if (window.ResizeObserver) { const ro = new ResizeObserver(() => { TW.tops = null; towerAsk(); }); ro.observe($('tw-house')); ro.observe(w); }
    }
    const nx = s.rooms.findIndex(r => !r.lvl), wl = A.worldLook(s.moves, s.land);
    setHTML2($('tw-roof'), `<svg class="tw-city" viewBox="0 0 390 74" preserveAspectRatio="xMidYMax slice" aria-hidden="true">${Array.from({ length: 24 }, (_, k) => { const h = 14 + ((k * 53) % 40); return `<rect x="${k * 17 - 4}" y="${74 - h}" width="15" height="${h}" fill="#241a4d"/>${[0, 1, 2].map(j => (k * 7 + j * 5) % 3 ? `<rect x="${k * 17 - 1 + (j % 2) * 6}" y="${78 - h + j * 9}" width="3" height="3.5" fill="#ffd76a" opacity=".7"/>` : '').join('')}`; }).join('')}<g class="tw-lm" transform="translate(338 74) scale(.42)">${A.landmark(s.moves, 0, 0, s.land)}</g></svg>
      <div class="tw-sign"><span class="tw-flag">${A.flag(s.land || 'fr', 26)}</span><b>${esc(E.worldName(s))}</b>${s.rep ? `<i>★ ${s.rep}</i>` : ''}</div>
      <button class="tw-move hidden" id="tw-move" data-open="move">${I('move')}<span><b>Déménager</b><small id="tw-moven"></small></span></button>`);
    w.style.setProperty('--sky', wl.lawn);
    const box = $('tw-floors');
    if (TW.shown !== L.shown) {
      for (let i = box.children.length; i < L.shown; i++) { const d = document.createElement('section'); d.className = 'tw-floor'; d.dataset.f = i; box.appendChild(d); }
      while (box.children.length > L.shown) box.lastChild.remove();
      TW.shown = L.shown; TW.refs.length = Math.min(TW.refs.length, L.shown);
    }
    [...box.children].forEach((el, i) => {
      const r = s.rooms[i], R = E.ROOMS[i], k = r.lvl ? 'on' : i === nx ? 'plot' : 'off';
      if (TW.keys[i] === k) return;
      TW.keys[i] = k; TW.drawn[i] = ''; TW.tops = null;
      el.id = `tg-room-${i}`; el.style.setProperty('--c', R.color); el.className = `tw-floor ${k}`;
      el.innerHTML = r.lvl ? `<div class="tw-scene tg-tap" data-act="run" data-i="${i}"><div class="tw-art"></div><div class="tw-hint"><span>👆 Touche pour lancer</span></div><div class="tw-fl"></div></div>
        <button class="tw-mgr tg-mgr" data-boost="${i}" aria-label="Manager"><span class="tw-mi"></span><b></b></button>
        <div class="tw-cyc"><i></i></div>
        <div class="tw-bar"><button class="tw-info" data-open="pole" data-i="${i}"><b>${R.emoji} ${esc(R.name)}</b><span class="tw-mile"><i></i></span><small><span class="tw-lv"></span><span class="tw-rt"></span></small></button>
          <button class="tw-up" data-up="${i}"><small></small><b></b></button></div>`
        : `<button class="tw-plot tg-plotbtn" data-act="open" data-i="${i}"><span class="tw-plote">${R.emoji}</span><span class="tw-plott"><small>Prochain étage</small><b>${esc(R.name)}</b></span><span class="tw-plotc"></span></button>`;
      const q = c => el.querySelector(c);
      // Tout ce qui change est repéré une fois pour toutes : plus aucune recherche dans la page pendant le jeu
      TW.refs[i] = r.lvl ? { el, art: q('.tw-art'), lv: q('.tw-lv'), rt: q('.tw-rt'), mile: q('.tw-mile i'), cyc: q('.tw-cyc i'), up: q('.tw-up'), mgr: q('.tw-mgr'), fl: q('.tw-fl'), vis: false, on: null, ab: null, bar: '', mw: '', mp: '' } : { el, plot: q('.tw-plotc') };
    });
    towerAsk();
  }
  const twPct = v => `${Math.max(0, Math.min(100, Math.round(v * 100)))}%`;
  const setT = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };
  // Positions des étages : mesurées une fois (nouvel étage, changement de taille), jamais pendant le jeu
  function towerMeasure() {
    const w = $('tg-world'), box = $('tw-floors'); if (!box) return false;
    const off = box.offsetTop; TW.vh = w.clientHeight; TW.y = w.scrollTop;
    TW.tops = [...box.children].map(el => [off + el.offsetTop, el.offsetHeight]);
    return TW.vh > 0;
  }
  // Dessine les étages proches de l'écran, un par image au plus : jamais un gros blocage d'un coup.
  // Les étages très loin sont vidés (mémoire du téléphone).
  function towerAsk() { if (!TW.raf) TW.raf = requestAnimationFrame(towerPaint); }
  function towerPaint() {
    TW.raf = 0;
    if (!V || !layout?.portrait || !$('tw-floors')) return;
    if (!TW.tops && !towerMeasure()) { TW.tops = null; return; }
    const s = V.state, y = TW.y, vh = TW.vh, neon = neonColor(s), todo = [], look = { theme: s.cos.eq.theme, mascot: s.cos.eq.mascot };
    TW.tops.forEach(([top, h], i) => {
      const r = TW.refs[i], p = s.rooms[i]; if (!r || !r.art || !p.lvl) return;
      const d = top > y + vh ? top - y - vh : top + h < y ? y - top - h : 0; // distance à l'écran
      if (d > vh * 3) { if (TW.drawn[i]) { TW.drawn[i] = ''; r.art.textContent = ''; } return; }
      if (d > vh * 1.6) return;
      const key = `${E.furniture(p.lvl)}|${p.gear}|${p.mgr ? 1 : 0}|${neon}|${look.theme}|${i ? '' : look.mascot}`;
      if (TW.drawn[i] !== key) todo.push([d, i, key]);
    });
    if (!todo.length) return;
    todo.sort((x, z) => x[0] - z[0]);
    const t0 = performance.now(); let n = 0;
    for (const [d, i, key] of todo) {
      if (n && (d > 0 || performance.now() - t0 > 7)) break;
      TW.drawn[i] = key; TW.refs[i].art.innerHTML = window.K13Rooms.scene(i, s.rooms[i], E.ROOMS[i], neon, look); n++;
    }
    if (n < todo.length) towerAsk();
  }
  // Fenêtre ouverte par-dessus, match, pack : la tour se met au repos (plus une seule animation derrière)
  function towerRest() { for (const r of TW.refs) if (r && r.vis) { r.vis = false; r.el.classList.remove('vis'); r.cyc.style.animation = 'none'; r.bar = ''; } }
  // Les chiffres et boutons d'un étage (niveau, production, prix, manager)
  function towerText(s, t, mods, r, i, p, on, ab, rate, boost) {
    const R = E.ROOMS[i]; r.txt = true;
    const tr = E.tierOf(p.lvl), nm = E.nextMilestone(p.lvl), pm = [0, ...E.SPEED_AT, ...E.PROFIT_AT].filter(x => x <= p.lvl).reduce((c, d) => Math.max(c, d), 0);
    setT(r.lv, `Niv. ${p.lvl}${nm ? `/${nm}` : ''}${tr ? ` ★${tr}` : ''}`);
    setT(r.rt, on ? `${F(rate)}/s` : 'En pause');
    const mw = nm ? twPct((p.lvl - pm) / (nm - pm)) : '100%'; if (r.mw !== mw) { r.mw = mw; r.mile.style.width = mw; }
    // Amélioration directe
    const k = qtyOf(s, i), c = E.cost(s, i, k), up = r.up, max = p.lvl >= E.MAX_LEVEL;
    if (up.disabled !== max) up.disabled = max;
    up.classList.toggle('ok', !max && c <= s.coins);
    setT(up.firstChild, max ? 'Niveau' : `Améliorer${k > 1 ? ` ×${k}` : ''}`); setHTML2(up.lastChild, max ? 'MAX' : `${F(c)} ${I('coin')}`);
    // Manager : recruter, booster, en cours, en recharge
    const m = r.mgr, st = !p.mgr ? (R.mgr <= s.coins ? 'hire can' : 'hire') : ab ? 'run' : p.abReady > t ? 'wait' : 'go';
    if (m.dataset.st !== st) { m.dataset.st = st; m.className = `tw-mgr tg-mgr ${st}`; m.firstChild.innerHTML = !p.mgr ? '👔' : ab ? '🔥' : st === 'wait' ? '⏳' : BOLT; }
    setHTML2(m.lastChild, !p.mgr ? `${F(R.mgr)}` : ab ? mmss(p.ab - t) : st === 'wait' ? mins(p.abReady - t) : `×${boost}`);
    const mp = ab ? twPct((p.ab - t) / (E.ABILITY.ms * (E.worldPerk(s).abilityMs || 1))) : st === 'wait' ? twPct(1 - (p.abReady - t) / E.ABILITY.cooldown) : '100%';
    if (r.mp !== mp) { r.mp = mp; m.style.setProperty('--p', mp); }
  }
  function towerTick(s, t, mods, dt, full) {
    if (!TW.tops && !towerMeasure()) { TW.tops = null; return; }
    if (scrolling()) return;
    const y = TW.y, vh = TW.vh, boost = E.worldPerk(s).abilityX || E.ABILITY.x;
    let ready = 0;
    for (const p of s.rooms) if (p.lvl && p.mgr && p.abReady <= t) ready++;
    TW.refs.forEach((r, i) => {
      if (!r || !TW.tops[i]) return;
      const [top, h] = TW.tops[i], p = s.rooms[i];
      if (!r.art) { if (full && r.plot) { const k = E.cost(s, i, 1); setHTML2(r.plot, `${F(k)} ${I('coin')}`); r.el.firstChild.classList.toggle('ok', k <= s.coins); } return; }
      const vis = top < y + vh && top + h > y, near = top < y + vh * 2 && top + h > y - vh, txt = (full && near) || (vis && !r.vis) || !r.txt;
      if (r.vis !== vis) { r.vis = vis; r.el.classList.toggle('vis', vis); if (!vis) { r.cyc.style.animation = 'none'; r.bar = ''; } }
      if (!p.lvl || !(vis || txt)) return;
      const on = E.working(p, t), ab = p.ab > t, cyc = Math.round(E.cycle(s, i) * 1000), rate = E.ratePerSec(s, i, mods, t) * (ab ? boost : 1);
      if (txt) towerText(s, t, mods, r, i, p, on, ab, rate, boost);
      if (!vis) return;
      if (r.on !== on) { r.on = on; r.el.classList.toggle('idle', !on); }
      if (r.ab !== ab) { r.ab = ab; r.el.classList.toggle('boosted', ab); }
      // La barre du live avance toute seule (animation du navigateur, fluide), le jeu ne la pousse plus à la main
      const bar = !on ? 'off' : cyc < 700 ? 'full' : `${cyc}`;
      if (r.bar !== bar) { r.bar = bar; r.cyc.style.animation = !on || bar === 'full' ? 'none' : `twCyc ${cyc}ms linear -${Math.round(t % cyc)}ms infinite`; r.cyc.style.transform = bar === 'full' ? 'scaleX(1)' : ''; }
      if (on && dt) {
        acc[i] = (acc[i] || 0) + rate * dt; acc[`t${i}`] = (acc[`t${i}`] || 0) + dt;
        if (acc[`t${i}`] >= Math.max(lite() ? 3.2 : 1.8, cyc / 1000)) { towerFloat(r.el, acc[i]); acc[i] = 0; acc[`t${i}`] = 0; }
      }
    });
    if (!full) return;
    const rg = E.repGain(s), mv = $('tw-move'); if (mv) { const on = rg >= 1 && E.openPoles(s) >= 4; mv.classList.toggle('hidden', !on); $('tw-roof').classList.toggle('mv', on); setT($('tw-moven'), `+${rg} ★`); }
    $('tw-all').classList.toggle('hidden', ready < 2);
    setT($('tw-qty').firstElementChild, { 1: '×1', 10: '×10', next: 'Palier', max: 'Max' }[qty] || '×1');
    // Pas de rangée pendant le tuto : le QG prend toute la place
    { const bar = (s.tuto || 0) >= E.TUTO_DONE, b = $('tg-bar'); if (b.classList.contains('hidden') === bar) { b.classList.toggle('hidden', !bar); $('tg-world').classList.toggle('hasbar', bar); TW.tops = null; towerAsk(); } else if ($('tg-world').classList.contains('hasbar') !== bar) $('tg-world').classList.toggle('hasbar', bar); }
  }
  function towerFloat(el, amount, cls = '') {
    const f = el.querySelector('.tw-fl'); if (!f || f.children.length > (lite() ? 0 : 1) + (cls ? 2 : 0) || !(amount > 0 || cls)) return;
    const e = document.createElement('span'); e.className = cls; e.style.left = `${18 + Math.random() * 48}%`; e.textContent = cls ? amount : `+${F(amount)}`;
    f.appendChild(e); setTimeout(() => e.remove(), 1300);
  }
  // Bouton d'un étage qui ne peut pas répondre : il fait « non », sans message (le prix ou l'attente est déjà écrit dessus)
  const refuse = b => { b.classList.remove('hit', 'no'); void b.offsetWidth; b.classList.add('no'); S('error'); };
  // Le manager : un toucher suffit (recruter, ou lancer le boost ×3). Au téléphone, la réponse s'affiche dans la salle.
  function boostRoom(i) {
    const s = live(), p = s.rooms[i], t = now(), R = E.ROOMS[i], el = $(`tg-room-${i}`), b = el && el.querySelector('.tw-mgr');
    const no = msg => (b ? refuse(b) : soft(msg));
    if (!p.lvl) return;
    if (!p.mgr) { if (R.mgr > s.coins) return no(`${R.mgrName} coûte ${F(R.mgr)} pièces : il fera tourner la salle tout seul.`); if (quick({ type: 'hire', i })) { S('buy'); if (b) towerFloat(el, `👔 ${R.mgrName}`, 'lvl'); else toast(`👔 ${R.mgrName} recruté : ${R.name} tourne tout seul !`, 'success'); draw(); } return; }
    if (p.ab > t) return no(`Boost en cours : encore ${mmss(p.ab - t)}.`);
    if (p.abReady > t) return no(`${R.mgrName} se repose : prêt dans ${mins(p.abReady - t)}.`);
    const x = E.worldPerk(s).abilityX || E.ABILITY.x, len = mins(E.ABILITY.ms * (E.worldPerk(s).abilityMs || 1));
    if (quick({ type: 'ability', i })) { S('win'); if (b) towerFloat(el, `×${x} · ${len}`, 'lvl'); else soft(`⚡ ${R.name} : production ×${x} pendant ${len} !`, true); window.K13Native?.haptic?.('success'); }
  }
  function boostAll() {
    const s = V.state, t = now(); let n = 0; E.settle(s, t, V.mods);
    s.rooms.forEach((p, i) => { if (!p.lvl || !p.mgr || p.abReady > t) return; try { E.act(s, { type: 'ability', i }, t); Q.list.push({ type: 'ability', i }); n++; } catch { /* pas prêt */ } });
    if (!n) return;
    rev++; clearTimeout(Q.t); Q.t = setTimeout(flush, 160); S('top1'); boom(); const x = E.worldPerk(s).abilityX || E.ABILITY.x, seen = TW.refs.filter(r => r && r.vis);
    if (seen.length) seen.forEach(r => towerFloat(r.el, `×${x}`, 'lvl')); else toast(`⚡ ${n} salles boostées : production ×${x} !`, 'success');
    track('tap', { k: 'boostall', n }); tick();
  }
  function upRoom(i) {
    const s = live(), k = qtyOf(s, i), c = E.cost(s, i, k);
    if (c > s.coins) { const b = document.querySelector(`#tg-room-${i} .tw-up`); if (b) refuse(b); else soft(`Il manque ${F(c - s.coins)} pièces pour améliorer ${E.ROOMS[i].name}.`); return false; }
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
      rooms += box(g.x, g.y, g.w, g.h, '', `<g class="tg-room gaming">${A.gamingRoom({ w: g.w, h: g.h, th, setup: E.setupOf(s, g.team), broken: !!E.brokenOf(s, g.team), players: ids.map(k => s.players[k]), ids, team: g.team, teamName: (s.teams || [])[g.team]?.name, outfit: outfitColors(s), neon, wins: g.team ? 0 : s.stats.wins || 0, mascotId: g.team ? null : s.cos.eq.mascot, door: g.door, img: ASSETS['room:gaming'],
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
  let stripKey = '', stripTeam = 0, stripPick = false; // stripPick : équipe choisie avec les flèches
  function renderStrip(s, L) {
    const st = $('tg-strip');
    $('tg').classList.toggle('portrait', !!L.portrait);
    if (!L.portrait) { st.classList.add('hidden'); stripKey = ''; return; }
    st.classList.remove('hidden');
    const nt = (s.teams || []).length;
    if (!(stripTeam < nt)) stripTeam = 0;
    // Tant que le joueur n'a pas choisi : une équipe qui a des joueurs, pas une équipe vide
    if (!stripPick && !E.teamPlayers(s, stripTeam).length) stripTeam = Math.max(0, (s.teams || []).findIndex((_, k) => E.teamPlayers(s, k).length));
    const tm = stripTeam, ri = E.recruitInfo(s, tm), key = JSON.stringify([tm, s.players.map(p => [p.name, p.look, p.team, p.ovr, p.icon]), E.setupOf(s, tm), s.cos.eq, ri && [ri.team, ri.cost, ri.poles], (s.teams || []).map(t => [t.name, t.seats])]);
    if (key === stripKey) return;
    stripKey = key;
    const free = Math.max(0, E.seatsOf(s, tm) - E.teamPlayers(s, tm).length);
    const nav = nt > 1 ? `<div class="tg-stripnav"><button data-striptm="-1" aria-label="Équipe précédente">◀</button><b>${E.teamGame(s, tm).emoji} ${esc(s.teams[tm].name)}</b><button class="tg-sttk" id="tg-sttk" data-open="cup" data-game="${E.teamGame(s, tm).id}"></button><button data-striptm="1" aria-label="Équipe suivante">▶</button></div>` : '';
    st.classList.toggle('teams', nt > 1);
    st.innerHTML = nav + '<div class="tg-striprow">' + s.players.map((p, k) => ((p.team || 0) !== tm ? '' : `<button class="tg-sp tg-player ${E.cardRarity(E.playerOvr(p))}${p.icon ? ' icon' : ''}" data-player="${k}"><b>${esc(p.name)}</b>${A.deskPlayer({ ...p, setup: E.setupOf(s, tm) }, outfitColors(s), neonColor(s), 58)}<small id="tg-spr-${k}">PR</small></button>`)).join('')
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
  let lastTick = 0, slow = 0, seenRev = -1, seenAt = 0;
  const STILL_AT = 12;
  // « Que faire maintenant ? » : une seule chose claire à faire, touche-la et le jeu t'y emmène
  function goalOf(s, t) {
    const ready = E.readyTeams(s, t), n = ready.length, tk = E.teamTickets(s, t), full = s.teams.some((_, k) => E.fullTeam(s, k));
    if ((s.rivalDue || []).length) return { ico: 'chest', txt: 'Rivale battue : récupère ta récompense', short: 'Ta récompense', open: 'events', arg: 'rivale' };
    if (!full) return { ico: 'team', txt: 'Complète une équipe pour jouer des tournois', short: 'Complète ton équipe', open: 'cup' };
    const f = fillable(s);
    if (f) return { ico: 'team', txt: `Place ${f.p.name} dans ton équipe ${E.gameOf(f.g).name}`, short: `Place ${f.p.name}`, open: 'team', arg: f.g };
    { const k = E.brokenRooms(s)[0]; if (k !== undefined && E.repairCost(s) <= s.coins) { const it = E.brokenOf(s, k), g = E.teamGame(s, k); return { ico: 'coin', txt: `Répare ${it.emoji} ${E.itemLow(it)} : salle ${g.name}`, short: `Répare ${it.emoji} ${E.itemLow(it)}`, open: 'room', arg: k }; } }
    if (tk && tk >= n * 4) return { ico: 'cup', txt: `Tout jouer · ${n} équipe${n > 1 ? 's' : ''} prête${n > 1 ? 's' : ''}`, short: n > 1 ? `Tout jouer · ${n} équipes` : `Joue tes ${tk} tickets`, cup: 1 };
    // Au début seulement : quoi faire de ses pièces (ensuite, les boutons verts des salles suffisent)
    if ((s.stats.cups || 0) < 25) { const up = s.rooms.map((r, i) => ({ r, i })).filter(x => x.r.lvl > 0 && E.cost(s, x.i, 1) <= s.coins).sort((x, y) => x.r.lvl - y.r.lvl)[0]; if (up) return { ico: 'coin', txt: `Améliore ${E.ROOMS[up.i].name} (+ de pièces)`, short: `Améliore ${E.ROOMS[up.i].name}`, open: 'pole', i: up.i }; }
    if (V.chestReady) return { ico: 'chest', txt: 'Ouvre ton coffre du jour', short: 'Ouvre ton coffre du jour', open: 'streak' };
    const nx = s.rooms.findIndex(r => !r.lvl);
    if (nx > 0) return { ico: 'coin', txt: `Prochain pôle : ${E.ROOMS[nx].name}`, short: `Prochain étage : ${E.ROOMS[nx].name}`, open: 'pole', i: nx };
    return null;
  }
  function goalTick(s, t) {
    const el = $('tg-goal'); if (!el) return;
    const busy = (s.tuto || 0) < E.TUTO_DONE || (!layout?.portrait && ['tg-modal', 'tg-offer', 'tg-cupres'].some(id => !$(id).classList.contains('hidden')));
    const g = busy ? null : goalOf(s, t);
    el.classList.toggle('hidden', !g);
    if (!g) return;
    const h = `<span class="tg-goalk">À faire</span>${I(g.ico)}<b class="l">${esc(g.txt)}</b><b class="s">${esc(g.short || g.txt)}</b><i>›</i>`;
    if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
    el.dataset.goal = JSON.stringify(g);
  }
  // Fenêtre, équipe, match ou résultats plein écran (téléphone) : le QG est caché derrière, on ne le met plus à jour
  const covered = () => !!layout?.portrait && (!!panel || document.body.classList.contains('sq-open') || !$('tg-cupres').classList.contains('hidden'));
  let wasCovered = false;
  // Scène plein écran par-dessus (équipe, match, résultats, pack) : ce qui est caché dessous n'est plus dessiné du tout.
  // « content-visibility » ne coûte rien à poser ; « visibility » obligeait à recalculer tout le QG (50 ms à chaque fois).
  const CV = !!(window.CSS && CSS.supports && CSS.supports('content-visibility', 'hidden'));
  const behind = (el, on) => { if (!el) return; if (CV) el.style.contentVisibility = on ? 'hidden' : ''; else el.style.visibility = on ? 'hidden' : ''; };
  let coverKey = '0000';
  function cover() {
    const box = $('tg-cupres'), pk = $('tg').classList.contains('kp-on'), sq = document.body.classList.contains('sq-open'), full = !box.classList.contains('hidden') && box.classList.contains('fn'), res = full && !!layout?.portrait;
    const over = sq && !!panel && !!layout?.portrait; // fiche ou boutique ouverte depuis l'équipe : elle la recouvre
    const key = [pk, sq, res, over].map(Number).join(''); if (key === coverKey) return; coverKey = key;
    behind($('tg-world'), pk || sq || res); behind($('tg-squad'), pk || res || over); behind($('tg-modal'), pk || res);
    const ts = document.getElementById('toast'); if (ts) ts.dataset.at = full ? 'top' : '';
    seenAt = 0; if (!pk) tick();
  }
  { const mo = new MutationObserver(cover), o = { attributes: true, attributeFilter: ['class'] }; mo.observe($('tg-cupres'), o); mo.observe($('tg'), o); mo.observe(document.body, o); }
  // Quatre fois par seconde, seulement ce qui bouge vraiment (pièces, salles à l'écran). Le reste (boutons, pastilles, prix) :
  // une fois par seconde, ou tout de suite si une action vient de changer la partie.
  function tick() {
    if (!V || !layout) return null;
    const s = live(), t = now(), mods = V.mods, dt = lastTick ? Math.min(2, (t - lastTick) / 1000) : 0, hid = covered();
    lastTick = t; slow = (slow + 1) % 4;
    if (hid !== wasCovered) { wasCovered = hid; if (hid) towerRest(); else seenAt = 0; }
    const full = rev !== seenRev || t - seenAt >= 1000;
    if (full) { seenRev = rev; seenAt = t; }
    if (!hid) {
      const c = $('tg-coins'), v = F(s.coins); if (c.textContent !== v) { c.textContent = v; fitText(c); }
      if (full) hudTick(s, t, mods);
      if (layout.portrait) towerTick(s, t, mods, dt, full); else mapTick(s, t, mods, dt);
    }
    if (full || !layout.portrait) updatePanel(s, t);
    if ((s.tuto || 0) < E.TUTO_DONE || !$('tg-tcard').classList.contains('hidden')) tuto(s, t);
    return s;
  }
  // PR d'un joueur : 90 tournois à additionner, recalculé seulement s'il a rejoué (ou une fois par minute)
  const prMemo = new WeakMap();
  function prQ(p, t) { const k = `${p.cups.length}|${(p.cups[p.cups.length - 1] || {}).t}|${Math.floor(t / 60e3)}`, h = prMemo.get(p); if (h && h[0] === k) return h[1]; const v = E.prOf(p, t); prMemo.set(p, [k, v]); return v; }
  function hudTick(s, t, mods) {
    goalTick(s, t);
    setT($('tg-ips'), `${F(E.incomePerSec(s, mods, t))}/s${s.rep && !layout.portrait ? ` · ★${s.rep}` : ''}`);
    setT($('tg-gems'), N(s.gems));
    const land = E.landOf(s);
    if ($('tg-flag').dataset.land !== land.id) { $('tg-flag').dataset.land = land.id; $('tg-flag').innerHTML = A.flag(land.id, 18); $('tg').style.setProperty('--land', land.color); $('tg').style.setProperty('--hue', `${land.hue || 0}deg`); $('tg-landflag').innerHTML = A.flag(land.id, 26); }
    setT($('tg-usd'), E.usd(s.earnings));
    setT($('tg-fans'), fansFmt(s.fans));
    setT($('tg-pr'), E.prFmt(Math.max(0, ...s.players.map(p => prQ(p, t)))));
    if (layout.portrait) s.players.forEach((p, k) => { const e = $(`tg-spr-${k}`); if (e) setT(e, `${E.prFmt(prQ(p, t))} PR`); });
    else s.players.forEach((p, k) => { const e = $(`tg-pprt-${k}`); if (e) setT(e, `${E.prFmt(prQ(p, t))} PR`); });
    { const b = $('tg-sttk'); if (b) { const fu = E.fullTeam(s, stripTeam), n = E.teamTk(s, stripTeam, t); b.classList.toggle('off', fu && !n); b.classList.toggle('miss', !fu); setHTML2(b, fu ? `${n}/${E.TICKET_MAX} ${I('ticket')}` : `${E.teamPlayers(s, stripTeam).length}/${E.seatsOf(s, stripTeam)} ${I('team')}`); } }
    setHTML('tg-boost', `${I('boost')}<b>${s.boostUntil > t ? mins(s.boostUntil - t) : '×2'}</b>`);
    $('tg-boost').classList.toggle('on', s.boostUntil > t);
    const rg = E.repGain(s);
    $('tg-move').classList.toggle('hidden', !(rg >= 1 && E.openPoles(s) >= 4));
    setHTML('tg-move', `${I('move')}<b>+${rg}★</b>`);
    const top = offers(s, t)[0];
    $('tg-offerbtn').classList.toggle('hidden', !top);
    if (top) setHTML('tg-offerbtn', `<span class="tg-offi">${I(top.icon)}</span><span class="tg-offt"><b>${esc(top.title)}</b><small>${esc(top.price)}</small></span>`);
    adBubble(s, t);
    const ri = E.recruitInfo(s);
    document.querySelector('.tg-recruit')?.classList.toggle('ok', !!ri && E.openPoles(s) >= ri.poles && ri.cost <= s.coins);
    $('tg-passbtn').classList.toggle('hidden', !V.pass.live);
    { const P = V.pass, f = P.live ? `${P.tier}/${P.rewards.length}` : ''; setT($('tg-passn'), f); }
    badges(s, t);
  }
  // ── Pastilles : seulement ce que le joueur peut prendre MAINTENANT et gratuitement, ou une nouveauté pas encore vue.
  // Jamais pour les réseaux, ni pour ce qu'il ne peut pas se payer ; et une pastille déjà vue ne revient pas.
  const seen = { get() { try { return JSON.parse(localStorage.getItem('et-seen') || '{}'); } catch { return {}; } }, set(k, v) { const o = seen.get(); o[k] = v; try { localStorage.setItem('et-seen', JSON.stringify(o)); } catch { /* */ } } };
  // Le meilleur pack que ses earnings permettent (rien si la réserve est pleine)
  const bestPack = s => E.PACKS.reduce((a, pk, k) => ((s.bench || []).length + pk.n <= E.BENCH_MAX && pk.price.earn && E.packWallet(s, 'earn') >= E.packPrice(s, pk, 'earn') ? k + 1 : a), 0);
  const newLands = () => (V.lands || []).filter(l => l.unlocked && !l.started).map(l => l.id);
  function markSeen(kind) { if (!V) return; if (kind === 'shop') seen.set('pack', bestPack(live())); if (kind === 'lands') seen.set('lands', newLands()); seenAt = 0; }
  function badges(s, t) {
    const put = (id, on) => $(id)?.classList.toggle('hidden', !on), done = (s.tuto || 0) >= E.TUTO_DONE, sn = seen.get();
    // Jouer : doré quand une équipe peut jouer ; sinon, le temps avant le prochain ticket
    const rdy = E.readyTeams(s, t).length, nxt = rdy ? 0 : E.nextTicketAt(s, t);
    setT($('tg-cupn'), nxt ? mins(nxt - t) : ''); put('tg-cupn', !!nxt);
    $('tg-cupbtn').classList.toggle('ready', rdy > 0);
    // Série : le coffre du jour attend
    { const st = V.streak || {}, ch = $('tg-chest'), n = st.claimed ? st.streak : st.risk ? st.streak : Math.max(0, st.next - 1); ch.classList.remove('hidden'); ch.classList.toggle('ready', !!V.chestReady); ch.classList.toggle('risk', !!st.risk); setT($('tg-chestl'), n > 0 ? `Série ${n}` : 'Série'); put('dot-chest', done && !!V.chestReady); }
    // Équipe : une place vide qu'un joueur de la réserve peut prendre tout de suite
    put('dot-team', done && !!fillable(s));
    // Boutique : un meilleur pack que d'habitude est à portée de ses earnings, tant qu'il n'est pas allé voir
    const bp = bestPack(s); if (bp < (sn.pack || 0)) seen.set('pack', bp);
    put('dot-packs', done && bp > (sn.pack || 0));
    // Events : une récompense à prendre
    put('dot-defis', (V.event?.pending || []).length > 0 || (s.rivalDue || []).length > 0);
    const P = V.pass;
    put('dot-pass', P.live && P.rewards.some(r => r.tier <= P.tier && ((r.free && !P.claimedFree.includes(r.tier)) || (P.premium && r.prem && !P.claimedPrem.includes(r.tier)))));
    put('dot-lands', done && newLands().some(l => !(sn.lands || []).includes(l)));
    // Event du soir : affiché seulement pendant l'heure où on peut jouer, s'il reste des manches
    const pill = $('tg-evpill'), ev = E.eventInfo(t);
    if (pill) { const on = ev.live && done && E.evPlays(s, ev.day) < E.EVENT_PLAYS; pill.classList.toggle('hidden', !on); pill.classList.toggle('live', on); if (on) setT(pill, `🔥 ${hm(ev.end - t)}`); }
  }
  // Une place vide d'une équipe + un joueur de la réserve qui peut la prendre : { p, g, ti } ou null
  function fillable(s) {
    for (const p of s.bench || []) {
      if (p.role === 'coach') continue;
      const g = p.game || 'dropzone', ti = (s.teams || []).findIndex(x => (x.game || 'dropzone') === g);
      if (ti >= 0 && E.seatsOf(s, ti) > E.teamPlayers(s, ti).length) return { p, g, ti };
    }
    return null;
  }
  function mapTick(s, t, mods, dt) {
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
  // Le chiffre rétrécit s'il est trop long pour sa case
  function fitText(el) { const v = el.textContent.length > 7 ? '0.82em' : ''; if (el.style.fontSize !== v) el.style.fontSize = v; }
  const htmlCache = {};
  const htmlOf = new WeakMap();
  function setHTML2(el, h) { if (htmlOf.get(el) !== h) { htmlOf.set(el, h); el.innerHTML = h; } }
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
  // Dans l'ordre où on découvre le jeu : l'équipe qu'on vient d'ouvrir, son premier tournoi, puis le QG qui paie tout.
  // kind « info » : bouton Suivant ; kind « do » : passe tout seul quand le joueur a fait l'action
  const TUTO = [
    { kind: 'info', sel: '.tg-player', phone: '#tg-strip', title: s => `Ton équipe ${E.teamGame(s, myTeam(s)).name}`, text: s => (E.fullTeam(s, myTeam(s)) ? 'Elle est au complet : elle peut déjà jouer des tournois.' : 'Il lui manque des joueurs : ouvre ton pack offert.'), btn: s => (E.fullTeam(s, myTeam(s)) ? '' : 'Ouvrir mon pack') },
    { kind: 'do', sel: '#tg-cupbtn', title: 'Ton premier tournoi', text: 'Touche « Jouer ». Un tournoi coûte 1 ticket 🎟️, et les tickets reviennent tout seuls.', done: s => s.stats.cups > 0 },
    { kind: 'do', sel: '#tg-room-0 .tg-tap', title: 'Ton QG rapporte des pièces', text: 'Touche ton studio stream : le live démarre et les pièces tombent.', done: s => s.rooms[0].mgr || s.rooms[0].lvl > 1 || E.working(s.rooms[0], now()) },
    { kind: 'do', sel: '#tg-room-0 .tg-lvl', phone: '#tg-room-0 .tw-up', title: 'Améliore le studio', text: 'Touche « Améliorer » : plus de viewers, plus de pièces à chaque live. Monte-le au niveau 3.', inPanel: { kind: 'pole', sel: '#pp-buy', text: 'Touche « Améliorer » : plus de viewers, plus de pièces à chaque live. Monte-le au niveau 3.' }, wait: s => (E.cost(s, 0, 1) > s.coins ? `Attends d'avoir ${F(E.cost(s, 0, 1))} pièces (relance le live en attendant).` : ''), done: s => s.rooms[0].lvl >= 3 || s.rooms[0].mgr },
    { kind: 'do', sel: '#tg-room-0 .tg-mgr', title: 'Recrute un manager', text: 'Il relance le live tout seul, même quand tu n\'es pas là. Ensuite, le même bouton lance son boost ×3.', inPanel: { kind: 'pole', sel: '#pp-staff', text: 'Recrute-le ici. Ton QG tournera même quand tu dors.' }, wait: s => (E.ROOMS[0].mgr > s.coins ? `Il coûte ${F(E.ROOMS[0].mgr)} pièces : améliore et relance le studio en attendant.` : ''), done: s => s.rooms[0].mgr },
    { kind: 'do', sel: '.tg-plotbtn', title: 'Ouvre un 2e étage', text: 'Chaque étage rapporte des pièces en plus.', wait: s => (E.cost(s, 1, 1) > s.coins ? `Il faut ${F(E.cost(s, 1, 1))} pièces : ton studio les gagne tout seul.` : ''), done: s => s.rooms[1].lvl > 0 },
    { kind: 'info', sel: '.tg-dock', title: 'Le menu', text: 'Équipe : tes joueurs. Boutique : les packs, pour monter une équipe dans chaque jeu. Events : le rendez-vous du soir et ta rivale.' },
    { kind: 'info', title: 'À toi de jouer 🚀', text: 'Fais grandir ton QG, complète tes équipes et grimpe au classement. Perdu ? La ligne au-dessus du menu te dit quoi faire.' },
  ];
  let tutoScrolled = -1;
  function tutoStep(n) { if (quick({ type: 'tuto', step: n })) { track('tuto', { step: n }); tutoScrolled = -1; if (n >= E.TUTO_DONE && layout?.portrait) $('tg-world').scrollTo({ top: 0, behavior: 'smooth' }); } }
  function tuto(s, t) {
    const card = $('tg-tcard'), spot = $('tg-spot');
    const st = s.tuto === undefined ? 0 : s.tuto;
    const hide = () => { card.classList.add('hidden'); spot.classList.add('hidden'); };
    const d0 = TUTO[st];
    // Dans une fenêtre : le tuto ne continue que si l'étape s'y passe (ex. bouton Améliorer du studio)
    const inP = panel && d0?.inPanel && panel.kind === d0.inPanel.kind;
    if (window.K13Start?.isOpen() || window.K13Pack?.isOpen() || window.K13Squad?.isOpen()) return hide(); // choix du jeu, pack ou équipe à l'écran
    if (st >= E.TUTO_DONE || (panel && !inP) || !$('tg-cupres').classList.contains('hidden') || !$('tg-offer').classList.contains('hidden')) return hide();
    const d = inP ? { ...d0, ...d0.inPanel } : d0;
    if (!d) return tutoStep(E.TUTO_DONE);
    const str = x => (typeof x === 'function' ? x(s) : x);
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
    // Vieux moteurs Android : dans une fenêtre (style « zoom »), les positions sont données avant réduction
    if (r && inP) { const k = $('tg-mbody').getBoundingClientRect().width / $('tg-modal').clientWidth; if (k > 1.05) r = { left: r.left / k, top: r.top / k, right: r.right / k, bottom: r.bottom / k, width: r.width / k, height: r.height / k }; }
    if (r && (r.width < 2 || r.bottom < root.top || r.top > root.bottom)) r = null;
    if (r) {
      const pad = 8;
      Object.assign(spot.style, { left: `${r.left - root.left - pad}px`, top: `${r.top - root.top - pad}px`, width: `${r.width + 2 * pad}px`, height: `${r.height + 2 * pad}px` });
      spot.classList.remove('hidden', 'full');
    } else { spot.classList.remove('hidden'); spot.classList.add('full'); }
    const wait = d.wait ? d.wait(s) : '', special = d.btn ? d.btn(s) : '';
    const key = `${st}|${wait}|${inP ? 1 : 0}|${special}`;
    if (card.dataset.key !== key) {
      card.dataset.key = key;
      card.innerHTML = `<div class="tg-tdots">${TUTO.map((_, k) => `<i class="${k < st ? 'on' : k === st ? 'cur' : ''}"></i>`).join('')}</div>
        <b>${esc(str(d.title))}</b><p>${esc(str(d.text))}</p>${wait ? `<p class="tg-twait">⏳ ${esc(wait)}</p>` : ''}
        <div class="tg-tbtns"><button type="button" class="tg-tskip" data-tuto="skip">${st === TUTO.length - 1 ? '' : 'Passer le tuto'}</button>${d.kind === 'info' ? `<button type="button" class="tp-btn gold" data-tuto="${special ? 'pack' : 'next'}">${special || (st === TUTO.length - 1 ? 'C\'est parti !' : 'Suivant')}</button>` : '<span class="tg-tdo">👆 À toi !</span>'}</div>`;
    }
    card.classList.remove('hidden');
    // La carte va là où elle ne cache pas la cible : en bas si la cible est en haut, et inversement
    const atTop = r && (r.top + r.height / 2 - root.top) > root.height * (inP ? 0.62 : 0.5);
    card.classList.toggle('top', !!atTop); card.classList.toggle('mid', !r);
  }

  // ── Panneaux ─────────────────────────────────────────────────────────────────────
  function openPanel(kind, arg) { track('panel', { kind }); openPanel_(kind, arg); if (kind === 'shop') { window.K13Native?.warmStore?.(); if (shopTab === 'packs') dealPeek(); } }
  function openPanel_(kind, arg) {
    if (kind === 'market' && window.K13Squad) { closePanel(); return window.K13Squad.open(undefined, 'market'); }
    if (kind === 'team' && window.K13Squad) { closePanel(); return window.K13Squad.open(typeof arg === 'string' ? arg : undefined); }
    if ((kind === 'events' && arg === 'pass')) { kind = 'pass'; arg = undefined; } else if (kind === 'defis' || kind === 'missions' || kind === 'reseaux') { evTab = 'reseaux'; kind = 'events'; } else if (kind === 'events' && typeof arg === 'string') evTab = arg;
    if (kind === 'events' && evTab === 'event') resync();
    if (kind === 'rewards') { kind = 'top'; arg = undefined; topMode = 'rewards'; topTab = 'pr'; } else if (kind === 'top') { topTab = typeof arg === 'string' ? arg : 'pr'; if (arg === undefined) topMode = topMode === 'rewards' ? 'orgs' : topMode; }
    markSeen(kind); unmountDefis(); panel = { kind, arg }; $('tg-modal').classList.remove('hidden'); cover(); if (covered()) { wasCovered = true; towerRest(); } renderPanel(true); $('tg-mbody').scrollTop = 0; if (kind === 'events' && evTab === 'defis' && typeof loadAll === 'function') loadAll().catch(() => {}); }
  // En sortant d'une fenêtre : une offre limitée toutes les 15 à 20 min environ (le serveur décide)
  let offerAskAt = 0;
  function closePanel() {
    const was = !!panel;
    unmountDefis(); panel = null; gemGoal = 0; $('tg-modal').classList.add('hidden');
    if (was) { cover(); if (window.K13Squad?.isOpen()) window.K13Squad.render(); seenAt = 0; tick(); }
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
      ${window.K13App ? '<div id="tp-acc-save"></div>' : ''}
      <h4>Langue</h4><div class="tp-langs">${Object.entries(window.K13_LANGS || { fr: 'Français', en: 'English' }).map(([k, l]) => `<button data-setlang="${k}" class="${(window.K13_LANG || 'fr') === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <h4>Son</h4><div class="tp-tabs tp-lang"><button data-audio="sfx" class="${window.K13Audio?.get('sfx') ? 'on' : ''}">🔊 Bruitages</button><button data-audio="music" class="${window.K13Audio?.get('music') ? 'on' : ''}">🎵 Musique</button></div>
      <h4>Graphismes</h4><div class="tp-tabs tp-lang">${[['auto', 'Auto'], ['low', 'Fluides'], ['high', 'Complets']].map(([k, l]) => `<button data-setgfx="${k}" class="${window.K13Gfx?.mode === k ? 'on' : ''}">${l}</button>`).join('')}</div>
      <h4>Matchs animés</h4><div class="tp-tabs tp-lang"><button data-setmatch="1" class="${window.K13Match?.on() ? 'on' : ''}">Montrer</button><button data-setmatch="0" class="${window.K13Match?.on() ? '' : 'on'}">Résultat direct</button></div>
      <div id="tp-acc-notif"></div>
      <p class="tp-note"><button class="tp-btn" data-patch="1">📰 Voir les nouveautés</button></p>
      ${window.K13App ? '<div id="tp-acc-app"></div>' : `<h4>Comptes liés</h4><div class="tp-acc-slot" id="tp-acc-links"></div>
      <h4>Parrainage</h4><div class="tp-acc-slot" id="tp-acc-ref"></div>
      <h4>Réglages</h4><div class="tp-acc-slot" id="tp-acc-settings"></div>
      <p class="tp-note"><a href="/leaderboard" target="_blank">Classement du site</a></p>`}`;
    window.K13Notif?.mount($('tp-acc-notif'));
    // App mobile : sauvegarde Apple / Google, déconnexion, suppression du compte (gérés par app-shell.js)
    if (window.K13App) { window.K13App.mountAccount($('tp-acc-save'), $('tp-acc-app')); return; }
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
  function renderPanel(force, view) {
    if (!panel || !V) return;
    const s = view || live();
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
      room: () => { head.innerHTML = '🖥️ <span>Matériel</span>'; body.innerHTML = roomHTML(s, Number(panel.arg) || 0); },
      team: () => { head.innerHTML = `${I('team')} Ton équipe`; body.innerHTML = teamHTML(s); },
      recruit: () => { head.innerHTML = `${I('team')} Débloquer une place`; body.innerHTML = recruitHTML(s); },
      cup: () => { head.innerHTML = `${I('cup')} Jouer`; body.innerHTML = window.K13Play.html(s); },
      hype: () => { head.innerHTML = `${I('hype')} Bonus Hype`; body.innerHTML = hypeHTML(); },
      events: () => { head.innerHTML = `${I('event')} Events`; if (evTab === 'defis') evTab = 'reseaux'; if (evTab === 'reseaux' && !(V.socials || []).length) evTab = 'event'; body.innerHTML = evTabs(s) + (evTab === 'event' ? window.K13Play.event(s) : evTab === 'rivale' ? window.K13Play.rival(s) : evTab === 'pass' ? passHTML() : socialsHTML()); },
      missions: () => { head.innerHTML = `${I('defis')} Défis`; body.innerHTML = missionsHTML(s); mountDefis(); },
      defis: () => { head.innerHTML = `${I('defis')} Défis`; body.innerHTML = missionsHTML(s); mountDefis(); },
      move: () => { head.innerHTML = `${I('move')} Déménager`; body.innerHTML = moveHTML(s); fitLandmark(); },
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
    if (k === 'player') { const p = s.players[panel.arg]; return p ? [p.name, E.setupOf(s, p.team || 0), E.brokenOf(s, p.team || 0)?.id, p.train, p.stats.cups, E.tickets(s.teams[p.team || 0], now()).n, E.fullTeam(s, p.team || 0)] : 0; }
    if (k === 'cup') return window.K13Play.sig('cup', s);
    if (k === 'room') return [panel.arg, E.setupOf(s, Number(panel.arg)), E.brokenOf(s, Number(panel.arg))?.id];
    if (k === 'recruit') return [E.totalSeats(s), panel.arg];
    if (k === 'team') return [s.players.map(p => [p.name, p.team, p.stats.cups, p.train]), (s.teams || []).map(t => [t.name, t.game]), E.newTeamInfo(s) && E.openPoles(s), newGame, (s.bench || []).length];
    if (k === 'missions' || k === 'defis') return [s.missions.map(m => m.id), defSig()];
    if (k === 'events') return [evTab, evTab === 'event' || evTab === 'rivale' ? window.K13Play.sig(evTab, s) : evTab === 'pass' ? [s.pass] : [s.missions.map(m => m.id), defSig()]];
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
    const t = now(), pr = E.prOf(p, t), cup = E.cupFor(pr), R = E.ratingOf(p, s), rt = p.team || 0;
    const hist = [...p.cups].reverse().slice(0, 6);
    E.ensureTraits(p);
    return `<div class="tp-player"><div class="tp-face tp-facecard">${window.K13Cards.card({ id: p.card || k + 1, name: p.name, ovr: E.playerOvr(p), nat: p.nat, role: p.role, game: p.game, look: p.look }, { w: 104, mini: true, cls: 'hov' })}</div>
        <div class="tp-player-main"><div class="tp-name"><b>${esc(p.name)}</b>${p.card > 0 ? '' : `<button class="tp-ico" data-rename="${k}" title="Renommer">✏️</button>`}</div>
          ${p.card > 0 ? '' : `<div class="tp-renamebox hidden" id="tp-renamebox"><input id="tp-rename" maxlength="16" value="${esc(p.name)}"/><button class="tp-btn green" id="tp-renameok" data-p="${k}">OK</button></div>`}
          <span class="tp-chip">Accès jusqu'à : ${esc(E.cupName(cup.id, p.game))}</span>
          <div class="tp-rating"><span>Niveau</span><b>${R.toFixed(1).replace('.', ',')}</b><small>/100</small></div><div class="tp-bar"><i style="width:${R}%"></i></div></div></div>
      <div class="tp-tracker"><div>${I('pr')}<b>${E.prFmt(pr)}</b><small>PR (${E.PR_CUPS} cups)</small></div><div>${I('usd')}<b>${E.usd(p.earnings)}</b><small>Earnings</small></div><div>${I('cup')}<b>${p.stats.cups}</b><small>cups · ${p.stats.wins} top 1</small></div></div>
      ${evoHTML(s, k)}
      ${p.card && s.players.length > 1 ? `<button class="tp-btn tp-tobench" data-tobench="${k}">🪑 Mettre en réserve (libère sa place)</button>` : ''}
      <div class="tp-cuprow">${cupSelect(s, k)}</div>
      ${E.fullTeam(s, p.team || 0) ? `<button class="tp-big gold" data-play="${p.team || 0}" id="pl-cup"><span>Jouer avec son équipe<small id="pl-next"></small></span><b id="pl-tk"></b></button>`
        : `<button class="tp-big gold" data-open="team" data-arg="${E.teamGame(s, p.team || 0).id}"><span>Compléter l'équipe<small>Il manque ${plur(E.fillPlan(s, p.team || 0).missing, 'joueur')} pour jouer</small></span><b>${I('team')}</b></button>`}
      <p class="tp-note">PR = ses ${E.PR_CUPS} dernières cups. À son niveau actuel (${R.toFixed(0)}), il peut viser environ <b>${E.prFmt(E.targetPR(R))} PR</b> : améliore-le pour aller plus haut.${E.prDropNext(p) ? ` À la prochaine cup, une vieille cup de <b>${N(E.prDropNext(p))} PR</b> s'efface.` : ''}</p>
      <h4>D'où vient son niveau</h4><div class="tp-lvsrc">${[['Sa note', E.talentPts(p)], ['Matériel', E.roomPts(s, rt)], ['Entraînement et expérience', Math.max(0, R - E.talentPts(p) - E.roomPts(s, rt))]].map(([l, v]) => `<span><b>+${v.toFixed(1).replace('.', ',')}</b><small>${l}</small></span>`).join('')}</div>
      ${roomLine(s, rt)}
      <div class="tp-train">${I('train')}<div><b>Entraînement ${p.train}/${E.TRAIN.max}</b><small>Aim, build, stratégie : +0,2 de niveau</small></div>${p.train >= E.TRAIN.max ? '<span class="tp-max">MAX</span>' : `<button class="tp-btn green" data-train="${k}">${F(E.trainCost(p.train, s, k))} ${I('coin')}</button><button class="tp-btn gold tp-trmax" data-trainmax="${k}">Max</button>`}</div>
      ${hist.length ? `<h4>Dernières cups</h4><div class="tp-hist">${hist.map(c => `<div><span>${esc(E.cupName(c.cup, c.game || p.game))}</span><b>#${N(c.place)}${c.of ? `/${c.of}` : ""}</b><span>+${N(c.pr)} PR</span><span class="usd">${c.prize ? E.usd(c.prize) : '—'}</span></div>`).join('')}</div>` : ''}`;
  }
  // ── Matériel d'une salle : partagé par toute l'équipe ; de temps en temps, un objet tombe en panne ──
  const lvPts = v => v.toFixed(1).replace('.', ',');
  const roomLine = (s, t) => { const br = E.brokenOf(s, t); return `<button class="tp-roomline${br ? ' ko' : ''}" data-open="room" data-arg="${t}"><span class="ico">${br ? '🔧' : '🖥️'}</span><span><b>${br ? `${esc(br.name)} en panne` : 'Matériel de la salle'}</b><small>${br ? `-${lvPts(E.itemPts(s, t, br))} de niveau pour toute l'équipe` : `+${lvPts(E.roomPts(s, t))} de niveau pour toute l'équipe`}</small></span><i>›</i></button>`; };
  const repairRow = (s, t) => { const br = E.brokenOf(s, t); return br ? `<div class="tp-broken">${SI(br)}<div><b>${esc(br.name)} en panne</b><small>${E.teamGame(s, t).emoji} ${esc(E.teamGame(s, t).name)}</small><small>-${lvPts(E.itemPts(s, t, br))} de niveau pour toute l'équipe</small></div><button class="tp-btn gold" data-repair="${t}">🔧 Réparer · ${F(E.repairCost(s))} ${I('coin')}</button></div>` : ''; };
  function roomHTML(s, t) {
    const g = E.teamGame(s, t), n = E.teamPlayers(s, t).length, br = E.brokenOf(s, t), R = E.roomPts(s, t);
    const tabs = s.teams.map((_, k) => k).filter(k => k === t || E.teamPlayers(s, k).length);
    return `${tabs.length > 1 ? `<div class="tp-roomtabs">${tabs.map(k => { const x = E.teamGame(s, k); return `<button data-roomt="${k}" class="${k === t ? 'on' : ''}">${x.emoji} ${esc(x.name)}${E.brokenOf(s, k) ? ' <i>🔧</i>' : ''}</button>`; }).join('')}</div>` : ''}
      <div class="tp-roomtop" style="--c:${g.color}"><span>${g.emoji}</span><div><b>Salle ${esc(g.name)}</b><small>Un seul matériel pour toute l'équipe. Il reste là quand un joueur part.</small><div class="tp-bar"><i style="width:${R / E.ROOM_PTS * 100}%"></i></div></div><div class="pt"><b>+${lvPts(R)}</b><small>niveau</small></div></div>
      ${repairRow(s, t)}
      ${n ? '' : '<p class="tp-note">Place d\'abord un joueur dans cette équipe.</p>'}
      <div class="tp-setup">${E.SETUP.map(it => { const l = E.setupLvl(s, t, it.id), ko = br === it; return `<div class="tp-it${ko ? ' ko' : ''}">${SI(it)}<b>${l ? esc(E.setupTierName(it, l)) : `Sans ${E.itemLow(it)}`}</b><span class="tp-dots small">${Array.from({ length: E.SETUP_MAX }, (_, k) => `<i class="${k < l ? 'on' : ''}"></i>`).join('')}</span>${ko ? '<span class="tp-max ko">En panne</span>' : l >= E.SETUP_MAX ? '<span class="tp-max">MAX</span>' : `<button class="tp-btn green" data-setup="${it.id}" data-t="${t}" ${n ? '' : 'disabled'}>${F(E.setupCost(it, l, s, t))} ${I('coin')}</button>`}</div>`; }).join('')}</div>
      <p class="tp-note">À force de jouer, un objet peut tomber en panne : il ne compte plus tant qu'il n'est pas réparé. Tout repart de zéro quand tu déménages.</p>`;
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
      : `<button class="tp-big gold" data-streak="go"><span>Ouvrir le coffre du jour<small>${esc(streakLbl(E.streakReward(st.next)))} + ${V.chestMinutes} min de revenus</small></span><b>${I('chest')}</b></button>`;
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
  function gameChips(s, cur, attr) {
    return E.GAMES.map(g => { const ok = E.gameUnlocked(s, g); return `<button class="tp-gchip${g.id === cur ? ' on' : ''}${ok ? '' : ' locked'}" style="--c:${g.color}" ${attr} data-game="${g.id}"><span>${g.emoji}</span><b>${esc(g.name)}</b><small>${ok ? `${esc(g.genre)} · ${g.size === 1 ? 'solo' : `${g.size}v${g.size}`}` : `🔒 ${g.poles} pôles`}</small></button>`; }).join('');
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
        <div class="tp-roster">${ids.map(k => { const p = s.players[k]; return `<button class="tp-pcard${p.icon ? ' icon' : ''}" data-open="player" data-arg="${k}">${A.portrait({ ...lookOf(s, p), bg: p.icon ? '#fde68a' : '#ffe9a8' }, 56)}<span><b><i class="tp-ovr ${E.cardRarity(E.playerOvr(p))}">${E.playerOvr(p)}</i> ${esc(p.name)}${p.icon ? ' ✨' : ''}${p.card ? ' <i class="tp-cardtag">MERCATO</i>' : ''}</b><small>${traitTag(p)} Niveau ${E.ratingOf(p, s).toFixed(1).replace('.', ',')}</small></span><span class="tp-pr"><b>${E.prFmt(E.prOf(p, t))}</b><small>PR</small></span></button>`; }).join('')}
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
  const cupSelect = (s, k) => { const p = s.players[k], pr = E.prOf(p, now()), cur = E.defaultCup(p, now(), s);
    return `<select class="tp-sel" data-cupsel="${k}"><option value="" ${p.cupPref ? '' : 'selected'}>Auto : ${esc(E.cupName(p.cupPref ? E.bestCup(E.ratingOf(p, s), pr).id : cur, p.game))}</option>${E.CUPS.map(c => `<option value="${c.id}" ${c.id === p.cupPref ? 'selected' : ''} ${pr >= c.minPR ? '' : 'disabled'}>${esc(E.cupName(c.id, p.game))} · PR ×${String(c.mult).replace('.', ',')}${pr >= c.minPR ? '' : ` (${E.prFmt(c.minPR)} PR)`}</option>`).join('')}</select>`; };
  // Mise à jour sur place (sans reconstruire le panneau)
  function updatePanel(s, t) {
    if (!panel) return;
    document.querySelectorAll('#tg-mbody [data-repair]').forEach(b => { const c = E.repairCost(s); b.disabled = c > s.coins; setHTML2(b, `🔧 Réparer · ${F(c)} ${I('coin')}`); });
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
      const s2 = { ...s, rooms: s.rooms.map((x, j) => (j === i ? { ...x, lvl: Math.min(E.MAX_LEVEL, r.lvl + k) } : x)) };
      $('pp-gain').textContent = `+${F(E.ratePerSec(s2, i, V.mods, t) - E.ratePerSec(s, i, V.mods, t))} /s`;
      $('pp-buy').disabled = c > s.coins || r.lvl >= E.MAX_LEVEL;
      const ti = E.tierOf(r.lvl), nt = E.nextTier(r.lvl), pt = ti ? E.TIER_AT[ti - 1] : 0;
      setHTML2($('pp-tier'), `<span class="tp-stars">${E.TIER_NAMES.map((n, j) => `<i class="${j < ti ? 'on' : ''}" title="${n}">★</i>`).join('')}</span><span class="tp-tiertxt">${nt ? `<span>Palier ${E.TIER_NAMES[ti]} au niveau ${nt}</span> <small>×${String(E.TIER_X).replace('.', ',')} production · +${E.TIER_GEMS[ti]} 💎</small>` : '<span>Palier Diamant atteint</span>'}</span><span class="tp-tierbar"><i style="width:${nt ? Math.floor((r.lvl - pt) / (nt - pt) * 100) : 100}%"></i></span>`);
      const st = $('pp-staff'), staff = (h, off, cls, note) => { setHTML2(st, h); st.disabled = off; const c = `tp-btn ${cls}`.trim(); if (st.className !== c) st.className = c; setHTML2($('pp-stxt'), note); };
      if (!r.mgr) staff(`Recruter · ${F(R.mgr)} ${I('coin')}`, R.mgr > s.coins, 'green', 'Lance le pôle tout seul, même hors ligne');
      else if (r.ab > t) staff(`⚡ ×3 · ${mins(r.ab - t)}`, true, '', 'Coup de boost en cours');
      else if (r.abReady > t) staff(`Prêt dans ${mins(r.abReady - t)}`, true, '', 'Coup de boost ×3 en recharge');
      else staff(`${BOLT}<span>Boost ×3 (5 min)</span>`, false, 'gold', 'Production ×3 pendant 5 min');
      r.gear.forEach((g, j) => {
        setHTML2($(`pp-gd-${j}`), Array.from({ length: E.GEAR_MAX }, (_, n) => `<i class="${n < g ? 'on' : ''}"></i>`).join(''));
        const b = $(`pp-g-${j}`);
        if (g >= E.GEAR_MAX) { setHTML2(b, 'MAX'); b.disabled = true; } else { const gc = E.gearCost(i, j, g); setHTML2(b, `${F(gc)} ${I('coin')}`); b.disabled = gc > s.coins; }
      });
    } else if (panel.kind === 'events') {
      const el = $('ev-left'); if (el) { const ev = E.eventInfo(t); el.textContent = ev.live ? hm(ev.end - t) : hm(ev.start - t); }
    } else if (panel.kind === 'player') {
      const p = s.players[panel.arg]; if (!p) return;
      if ($('pl-cup')) {
        const tk = E.tickets(s.teams[p.team || 0], t);
        setHTML2($('pl-tk'), `${tk.n}/${E.TICKET_MAX} ${I('ticket')}`); $('pl-cup').disabled = !tk.n;
        setT($('pl-next'), tk.next ? `Prochain ticket dans ${mins(tk.next - t)}` : 'Tickets au max');
      }
      const tr = document.querySelector('#tg-mbody [data-train]'); if (tr) { const c = E.trainCost(p.train, s, panel.arg); tr.disabled = c > s.coins; setHTML2(tr, `${F(c)} ${I('coin')}`); }
      const tm = document.querySelector('#tg-mbody [data-trainmax]'); if (tm) { const m = E.trainMax(s, panel.arg); tm.disabled = !m.n; setHTML2(tm, m.n ? `Max +${m.n} · ${F(m.total)} ${I('coin')}` : 'Max'); }
    } else if (panel.kind === 'room') {
      const k = Number(panel.arg) || 0, n = E.teamPlayers(s, k).length;
      document.querySelectorAll('#tg-mbody [data-setup]').forEach(b => { const it = E.SETUP.find(x => x.id === b.dataset.setup), c = E.setupCost(it, E.setupLvl(s, k, it.id), s, k); b.disabled = !n || c > s.coins; setHTML2(b, `${F(c)} ${I('coin')}`); });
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
    const evDot = (V.event?.pending || []).length > 0;
    return `<div class="tp-tabs tp-evtabs">${[['event', '🔥', 'Event du soir', evDot], ['rivale', '🥊', 'Rivale', (s.rivalDue || []).length > 0], ...((V.socials || []).length ? [['reseaux', '💎', 'Réseaux', false]] : [])].map(([k, e, l, d]) => `<button data-evtab="${k}" class="${evTab === k ? 'on' : ''}"><span>${e}</span> <span>${l}</span>${d ? '<i class="tp-tabdot"></i>' : ''}</button>`).join('')}</div>`;
  }
  // Réseaux du jeu : suivre = des gemmes (une fois par réseau)
  const SOC = { tiktok: ['TikTok', '#111', 'Suivre'], x: ['X', '#000', 'Suivre'], instagram: ['Instagram', '#d6249f', 'Suivre'], youtube: ['YouTube', '#ff0000', "S'abonner"], twitch: ['Twitch', '#9146ff', 'Suivre'], discord: ['Discord', '#5865f2', 'Rejoindre'] };
  function socialsHTML() {
    const L = V.socials || [];
    if (!L.length) return '<p class="tp-note">Bientôt : suis le jeu sur ses réseaux pour gagner des gemmes.</p>';
    return `<p class="tp-note">Suis le jeu sur ses réseaux : +${V.socialGems} ${I('gem')} par réseau, une seule fois.</p><div class="tp-socials">${L.map(x => { const [n, c, verb] = SOC[x.id] || [x.id, '#333', 'Suivre']; return `<div class="tp-soc${x.done ? ' done' : ''}"><span class="tp-socico" style="background:${c}">${window.K13Logos.svg(x.id)}</span><b>${esc(n)}</b>${x.done ? `<span class="tp-socok">✓ +${V.socialGems} ${I('gem')}</span>` : `<button class="tp-btn gold" data-social="${x.id}" data-url="${esc(x.url)}">${verb} · +${V.socialGems} ${I('gem')}</button>`}</div>`; }).join('')}</div>`;
  }
  function missionsHTML(s) {
    return `<div class="tp-defis-top">${I('hype')}<span>Chaque défi K13 te donne de la <b>Hype</b> : des pièces tout de suite et un bonus sur le PR de tes joueurs.</span></div>
      <h4>Missions du QG</h4>${s.missions.map(m => `<div class="tp-mission"><div><b>${esc(E.missionLabel(m, s))}</b><div class="tp-bar"><i data-mfill="${m.id}"></i></div><small data-mtxt="${m.id}"></small></div>
        <button class="tp-btn green" data-claim="${m.id}" disabled>${m.warp} min ${I('coin')}</button></div>`).join('')}
      ${giftHTML()}
      <h4>Défis K13</h4>${defisRealHTML()}`;
  }
  // Vue d'une ville : ses immeubles la nuit et son monument (écran « Déménager »)
  function cityView(moves, land) {
    const B = (k, x, w, h, c) => `<rect x="${x}" y="${132 - h}" width="${w}" height="${h}" rx="2" fill="${c}"/>${Array.from({ length: Math.floor(h / 13) }, (_, j) => [0, 1].map(q => ((k * 7 + j * 5 + q * 3) % 4 ? `<rect x="${x + 4 + q * (w / 2 - 1)}" y="${138 - h + j * 12}" width="5" height="6" rx="1" fill="#ffd76a" opacity=".75"/>` : '')).join('')).join('')}`;
    return `<svg class="tp-city" viewBox="0 0 340 132" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><defs><linearGradient id="tpsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1f63"/><stop offset=".65" stop-color="#6a45b8"/><stop offset="1" stop-color="#ff9f6b"/></linearGradient></defs><rect width="340" height="132" fill="url(#tpsky)"/>
      ${Array.from({ length: 15 }, (_, k) => B(k, k * 24 - 8, 22, 26 + ((k * 53) % 42), '#33246f')).join('')}<g id="tp-lm">${A.landmark(moves, 0, 0, land)}</g></svg>`;
  }
  // Le monument prend la place prévue, quelle que soit sa taille d'origine
  function fitLandmark() {
    const g = $('tp-lm'); if (!g || !g.getBBox) return;
    const b = g.getBBox(); if (!(b.width > 0 && b.height > 0)) return;
    const k = Math.min(104 / b.height, 118 / b.width);
    g.setAttribute('transform', `translate(${(262 - (b.x + b.width / 2) * k).toFixed(1)} ${(129 - (b.y + b.height) * k).toFixed(1)}) scale(${k.toFixed(3)})`);
  }
  function moveHTML(s) {
    const g = E.repGain(s), n = (s.moves || 0) + 1, city = E.worldName(s, n);
    return `<div class="tp-cityc">${cityView(n, s.land)}<div><small>Prochaine ville</small><b>${esc(city)}</b></div></div>
      <div class="tp-perk">${I('star')}<span><b>Bonus de ${esc(city)}</b><small>${esc(E.worldPerk({ moves: n }).text)}</small></span></div>
      <div class="tp-tracker two"><div>${I('star')}<b>${s.rep || 0} → ${(s.rep || 0) + g}</b><small>étoiles</small></div><div>${I('coin')}<b>×${E.repMult(s.rep).toFixed(2).replace('.', ',')} → ×${E.repMult((s.rep || 0) + g).toFixed(2).replace('.', ',')}</b><small>pièces, pour toujours</small></div></div>
      <div class="tp-keep"><p class="ok"><b>Tu gardes</b><span>Tes joueurs et leur PR, tes gemmes, tes earnings et tes skins.</span></p><p class="no"><b>Repart de zéro</b><span>Tes étages, tes managers, tes pièces, le matériel des salles et l'entraînement.</span></p></div>
      <button class="tp-big gold" id="tp-move" ${g >= 1 ? '' : 'disabled'}><span>Déménager</span><b>+${g} ★</b></button>
      <p class="tp-note"><span>Plus tu gagnes de pièces avant de déménager, plus tu reçois d'étoiles.</span> <span>${g < 1 ? `Il faut avoir gagné ${F(E.moveNeed(s))} pièces dans cette ville (tu en es à ${F(s.runEarned || 0)}).` : `Le prochain déménagement demandera ${F(E.moveNeed({ moves: n }))} pièces.`}</span></p>`;
  }
  function passHTML() {
    const P = V.pass;
    if (!P.live) return '<p class="tp-note">Pas de saison en cours, la prochaine arrive bientôt.</p>';
    const days = Math.max(0, Math.ceil((new Date(`${P.to}T23:59:59`) - new Date()) / 86400e3));
    const rw = r => (!r ? '—' : r.gems ? `💎 ${r.gems}` : r.cos ? `${KIND_ICO[E.COS_BY_ID[r.cos]?.kind] || '✨'} ${esc(E.COS_BY_ID[r.cos]?.name || '')}` : r.warp ? `⏩ ${r.warp} min` : r.boost ? `🚀 ×2 ${r.boost} h` : r.tickets ? `🎟️ +${r.tickets} tickets / équipe` : '—');
    const cell = (r, t, track) => {
      if (!r) return '<div class="tp-tier empty"></div>';
      const claimed = (track === 'prem' ? P.claimedPrem : P.claimedFree).includes(t), ok = t <= P.tier && (track === 'free' || P.premium);
      return `<div class="tp-tier ${track} ${claimed ? 'claimed' : ok ? 'ready' : 'locked'}">${rw(r)}${ok && !claimed ? `<button data-pass="${t}" data-track="${track}">Prendre</button>` : claimed ? '<i>✓</i>' : ''}</div>`;
    };
    return `<div class="tp-pass-top"><div><b>Palier ${P.tier} / ${P.tiers}</b><small>Fin dans ${plur(days, 'jour')} · cup = 15 XP, mission = 100 XP, coffre = 100 XP</small></div>
        ${P.premium ? '<span class="tp-tag gold">Premium</span>' : `<button class="tp-btn gold" id="tp-passbuy">Premium · ${N(P.gems)} ${I('gem')}</button>`}</div>
      <div class="tp-bar big"><i style="width:${P.tier >= P.tiers ? 100 : Math.floor((P.xp - P.tierStart) / Math.max(1, P.tierNext - P.tierStart) * 100)}%"></i></div>
      <div class="tp-pass-grid"><div></div><div class="tp-pass-h">Gratuit</div><div class="tp-pass-h prem">⭐ Premium</div>
        ${P.rewards.map(r => `<div class="tp-pass-t${r.tier === P.tier + 1 ? ' next' : ''}">${r.tier}</div>${cell(r.free, r.tier, 'free')}${cell(r.prem, r.tier, 'prem')}`).join('')}</div>
      <p class="tp-legal">Le pass premium est cosmétique et confort : il ne donne ni PR ni récompense réelle.</p>`;
  }
  function skinPreview(c) {
    if (c.secret) return '<div class="tp-prev q">?</div>';
    if (c.kind === 'outfit') return `<div class="tp-prev">${A.portrait({ skin: 1, hair: 1, hairColor: 0, shirt: c.colors[0], shirt2: c.colors[1] || '#111827', cap: c.colors[0], headset: 1, bg: '#e0f2fe' }, 76)}</div>`;
    if (c.kind === 'theme' && layout?.portrait) { const h = window.K13Rooms.scene(20 + Object.keys(E.COS_BY_ID).indexOf(c.id), { lvl: 60, mgr: false, gear: [1, 1, 0] }, E.ROOMS[0], c.colors[1], { theme: c.id }); return `<div class="tp-prev room">${h}</div>`; }
    if (c.kind === 'theme') { const th = A.theme(c.id); return `<div class="tp-prev"><svg viewBox="0 0 80 60" width="88" height="66"><rect width="80" height="60" fill="${th.wallTop}"/><rect width="80" height="20" fill="${th.wall}"/><rect y="20" width="80" height="40" fill="${A.mix('#8b5cf6', th.mixTo, th.tint)}"/><rect x="0" y="0" width="80" height="60" fill="none" stroke="#2a2040" stroke-width="4"/><rect x="0" y="0" width="5" height="60" fill="${th.side}"/><rect x="75" y="0" width="5" height="60" fill="${th.side}"/></svg></div>`; }
    if (c.kind === 'neon') { const col = c.colors.length > 1 ? 'url(#tp-rgb)' : c.colors[0]; return `<div class="tp-prev dark"><svg viewBox="0 0 80 40" width="88" height="44"><defs><linearGradient id="tp-rgb"><stop offset="0" stop-color="#ff0000"/><stop offset=".5" stop-color="#00ff00"/><stop offset="1" stop-color="#0000ff"/></linearGradient></defs><text x="40" y="28" text-anchor="middle" font-size="22" font-family="Lilita One" fill="${col}" >GG</text><rect x="8" y="34" width="64" height="3" rx="1.5" fill="${col}"/></svg></div>`; }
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
      return tabs + `<h4>⭐ À la une aujourd'hui</h4><div class="tp-skins feat">${V.cosmetics.filter(c => c.featured).map(skinCard).join('')}</div>`
        + [['outfit', 'Tenues de l\'équipe'], ['theme', 'Thèmes du local'], ['neon', 'Néons'], ['mascot', 'Mascottes']].map(([k, l]) => `<h4>${KIND_ICO[k]} ${l}</h4><div class="tp-skins">${V.cosmetics.filter(c => c.kind === k && (c.src !== 'jersey' || c.owned)).map(skinCard).join('')}</div>`).join('');
    }
    if (shopTab === 'boosts') {
      const ipsNow = E.incomePerSec(V.state, V.mods, now());
      const coinRow = ([id, it]) => `<div class="tp-li"><span class="tp-emo">${I('coin')}</span><span class="tp-li-main"><b>+${F(Math.max(30, ipsNow * it.hours * 3600))} pièces</b><small>${esc(it.label)} · ${it.hours < 1 ? `${it.hours * 60} min` : `${it.hours} h`} de revenus, tout de suite</small></span><button class="tp-btn gold" data-gemshop="${id}" data-gems="${it.gems}">${it.gems} ${I('gem')}</button></div>`;
      const all = Object.entries(V.gemShop);
      const adRow = V.ads ? `<div class="tp-li tp-adli"><span class="tp-emo">📺</span><span class="tp-li-main"><b>Regarder une pub</b><small>+${V.ads.shopMinutes} min de revenus en pièces · encore ${plur(V.ads.left, 'pub')} aujourd'hui</small></span><button class="tp-btn green" data-ad="shop" ${V.ads.left ? '' : 'disabled'}>Gratuit</button></div>` : '';
      return tabs + adRow
        + all.filter(([, it]) => it.kind === 'tickets').map(([id, it]) => { const r = E.refillCost(s, it.gems, now()); return `<h4>${I('ticket')} Tickets</h4><div class="tp-li"><span class="tp-emo">${I('ticket')}</span><span class="tp-li-main"><b>Recharger toutes les équipes</b><small>${r.teams.length ? `+${r.tickets} tournois à jouer tout de suite` : 'Tes équipes ont déjà tous leurs tickets'}</small></span>${r.teams.length ? `<button class="tp-btn gold" data-gemshop="${id}" data-gems="${r.gems}">${r.gems} ${I('gem')}</button>` : '<span class="tp-max">PLEIN</span>'}</div>`; }).join('')
        + `<h4>${I('coin')} Acheter des pièces</h4>` + all.filter(([, it]) => it.kind === 'warp').sort((x, y) => x[1].gems - y[1].gems).map(coinRow).join('')
        + `<h4>${I('boost')} Boosts</h4>` + all.filter(([, it]) => it.kind !== 'warp' && it.kind !== 'tickets').map(([id, it]) => `<div class="tp-li"><span class="tp-emo">${I(it.kind === 'x2' ? 'boost' : 'coin')}</span><span class="tp-li-main"><b>${esc(it.label)}</b><small>${it.kind === 'x2' ? 'Toutes tes pièces doublées' : `${it.hours} h de pièces tout de suite`}</small></span><button class="tp-btn gold" data-gemshop="${id}" data-gems="${it.gems}">${it.gems} ${I('gem')}</button></div>`).join('')
        + '<p class="tp-note">Les boosts accélèrent tes pièces, jamais ton PR ni tes tickets.</p>'
        ;
    }
    return tabs + `<div class="tp-gembal">${I('gem')} ${N(s.gems)} gemmes</div>${gemGoal > (s.gems || 0) ? `<p class="tp-gemmiss"><span>Il te manque ${N(gemGoal - (s.gems || 0))}</span> ${I('gem')}</p>` : ''}
      ${V.flash && !V.flash.bought ? `<button class="tp-starter flash" data-pack="flash"><span class="tp-emo">${I('boost')}</span><span><b>⚡ ${esc(V.flash.name)} · offre éclair</b><small>${flashPerks(V.flash).map(x => `<span>${esc(x)}</span>`).join(' · ')}</small><small class="tp-flashleft" data-flashleft="${V.flash.endsAt}">Encore ${left(V.flash.endsAt - Date.now())}</small></span><b class="tp-price">${eur(V.flash.price)}</b></button>` : V.flash?.bought ? `<p class="tp-note">⚡ Offre éclair déjà prise : la suivante arrive dans ${left(V.flash.endsAt - Date.now())}.</p>` : ''}
      ${V.early && (V.starter || V.packs.length) ? '<p class="tp-note early">Accès anticipé : les parties repartent de zéro le 16 janvier. Tes achats te seront rendus en gemmes.</p>' : ''}
      ${V.starter ? `<button class="tp-starter" data-pack="starter"><span class="tp-emo">${I('chest')}</span><span><b>Pack de départ</b><small>${V.starter.gems} 💎 + tenue Rookie exclusive · une seule fois</small></span><b class="tp-price">${(V.starter.price / 100).toFixed(2).replace('.', ',')} €</b></button>` : ''}
      ${V.packs.length ? `<div class="tp-packs">${V.packs.map((p, gi) => `<button class="tp-pack" data-pack="${p.id}">${p.tag ? `<em>${esc(p.tag)}</em>` : ''}<span class="tp-gemico gx">${I('gem').repeat(Math.min(5, gi * 2 + 1))}</span><b>${N(p.gems)}</b><span class="tp-price">${(p.price / 100).toFixed(2).replace('.', ',')} €</span></button>`).join('')}</div>` : ''}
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
  // Contenu et taux d'un pack : montrés dans la boutique et dans les offres en euros (Apple exige les taux avant l'achat)
  const packSub = pk => [pk.n === 1 ? '1 joueur' : `${pk.n} joueurs`, pk.min ? `1 garanti ${pk.min}${pk.max && pk.max < 95 ? `-${pk.max}` : '+'}` : '', pk.iconChance ? `${pct(pk.iconChance)} d'Icône` : ''].filter(Boolean).join(' · ');
  const packOdds = pk => `<div class="tp-pkodds">${RAR_ORDER.filter(r => pk.odds[r]).map(r => `<span class="${r}">${RAR_LBL[r]} <b>${pct(pk.odds[r])}</b></span>`).join('')}</div>`;
  // ── Packs : façon FIFA (taux affichés), cartes rangées dans la réserve ─────────────
  const pct = x => `${(x * 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} %`;
  const curLbl = (cur, pr) => (cur === 'earn' ? `${I('usd')} ${E.usd(pr)}` : `${N(pr)} ${I('gem')}`);
  const RAR_ORDER = ['icone', 'legende', 'or', 'argent', 'bronze'];
  function packArt(pk, size = '') {
    return `<div class="tp-pkart ${pk.id} ${size}"><i class="tp-pkshine"></i><span class="tp-pkbrand">PRO</span><b class="${pk.min ? '' : 'word'}">${pk.min ? `${pk.min}+` : esc(pk.name.replace('Pack ', ''))}</b><small>${pk.n === 1 ? '1 joueur' : `${pk.n} joueurs`}</small></div>`;
  }
  // ── Pubs récompensées : pièces ×3 au retour, boost ×2 gratuit, pièces dans la boutique ──
  let adBusy = false, adSeen = '';
  // Le ×2 arrive au compteur de boost, les pièces au solde : rien d'autre par-dessus le jeu
  async function watchAd(kind) {
    if (adBusy || !V?.ads) return;
    if (!V.ads.left) return soft('Plus de pub aujourd\'hui : reviens demain !');
    adBusy = true; track('ad_show', { kind }); closeAds();
    try {
      const res = await window.K13Ads.reward(kind);
      if (res === 'cancelled') return track('ad_skip', { kind, why: 'cancel' });
      if (res === 'unavailable') { track('ad_skip', { kind, why: window.K13Native?.adError || 'none' }); return soft('Pas de pub disponible pour le moment, réessaie un peu plus tard.'); }
      if (res !== 'viewed') { track('ad_skip', { kind, why: 'dismissed' }); return soft('Pub fermée avant la fin : pas de récompense.'); }
      track('ad_done', { kind });
      const r = await adReward(kind);
      if (!r) return;
      const x = r.result; apply(r); draw(); S('top1'); window.K13Native?.haptic?.('success');
      $('tg-cupres').classList.add('hidden');
      if (panel) renderPanel(true);
      window.K13Ads.done();
      window.K13Pop.win([x.kind === 'x2' ? { k: 'boost', n: `×2 · ${x.minutes} min` } : { k: 'coin', n: F(x.gained) }]);
    } finally { adBusy = false; window.K13Ads.done(); }
  }
  // Pub vue = récompense due. Au retour dans l'app le réseau met parfois une seconde à revenir : on insiste.
  // Le même numéro est renvoyé à chaque essai, le serveur ne paie donc qu'une fois.
  async function adReward(kind) {
    const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`; let r = null;
    clearTimeout(Q.t);
    for (let k = 0; k < 60 && (Q.busy || Q.list.length); k++) { if (!Q.busy) await flush(); else await sleep(80); }
    for (let k = 0; k < 6; k++) {
      r = await req('POST', { type: 'ad', kind, id });
      if (r.ok || !/Connexion perdue|Réponse invalide|Doucement|quelques secondes/.test(r.message || '')) break;
      await sleep(600 + k * 700);
    }
    if (r.ok) return r;
    track('ad_skip', { kind, why: `serveur ${String(r.message || '').slice(0, 40)}` }); soft(r.message || 'Action impossible.'); return null;
  }
  const adCoins = () => E.incomePerSec(V.state, V.mods, now()) * V.ads.shopMinutes * 60;
  // Petit bouton toujours visible au QG tant qu'il reste des pubs : ×2, ou des pièces quand le ×2 tourne déjà
  function adBubble(s, t) {
    const b = $('tg-adbub'); if (!b) return;
    const on = !!(V.ads && V.ads.left && (s.tuto || 0) >= E.TUTO_DONE && window.K13Ads?.ready()), kind = s.boostUntil > t ? 'shop' : 'x2';
    b.classList.toggle('hidden', !on);
    if (!on) return;
    if (adSeen !== kind) { adSeen = kind; $('tg-adtxt').innerHTML = kind === 'x2' ? '×2' : `+${I('coin')}`; track('ad_offer', { kind }); }
  }
  const closeAds = () => { const x = $('tg-adsheet'); if (!x) return false; x.remove(); return true; };
  function openAds() {
    if (!V?.ads?.left || adBusy) return;
    closeAds(); S('tap');
    const s = live(), t = now(), A2 = V.ads, left = s.boostUntil > t ? mins(s.boostUntil - t) : '';
    const el = document.createElement('div'); el.id = 'tg-adsheet'; el.className = 'ad-sheet';
    const row = (kind, ic, title, sub) => `<button class="ad-row ${kind}" data-ad="${kind}">${I(ic)}<span><b>${title}</b><small>${sub}</small></span><em><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z"/></svg></em></button>`;
    el.innerHTML = `<div class="ad-box"><button class="tg-x" data-adclose="1" aria-label="Fermer">✕</button><h3>Bonus gratuits</h3><p>Regarde une courte pub et choisis ta récompense.</p>
      ${row('x2', 'boost', 'Toutes tes pièces ×2', left ? `+${A2.boostMinutes} min · encore ${left} en cours` : `Pendant ${A2.boostMinutes} min`)}
      ${row('shop', 'coin', `+${F(adCoins())} pièces`, 'Tout de suite')}
      <small class="ad-left">Encore ${plur(A2.left, 'pub')} aujourd'hui</small></div>`;
    el.addEventListener('click', e => { if (e.target === el || e.target.closest('[data-adclose]')) closeAds(); });
    $('tg').appendChild(el);
  }
  // Achat trop cher en gemmes : on ouvre les gemmes, avec ce qu'il manque écrit sous le solde (pas de message par-dessus l'écran)
  let gemGoal = 0;
  function needGems(miss) {
    track('gems_short', { miss });
    gemGoal = (V.state.gems || 0) + miss; shopTab = 'gems';
    if (panel?.kind === 'shop') { renderPanel(true); $('tg-mbody').scrollTop = 0; } else openPanel('shop');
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
        const sub = packSub(pk);
        return `<div class="tp-pkr ${pk.id}">${packArt(pk, 'sm')}<div class="tp-pkinfo"><b>${esc(pk.name)}</b><small>${sub}</small>
          ${packOdds(pk)}${full ? '<small class="tp-pkwarn">Réserve pleine</small>' : ''}</div>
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
      <p class="tp-note">Ils ne jouent pas : place-les sur une place libre (leur prix d'entraînement sera fixé à ce moment-là), vends-les au mercato ou revends-les au jeu.</p>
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
      ${E.freeSeats(V.state) ? `<p class="tp-seatnote ok">🪑 ${plur(E.freeSeats(V.state), 'place')} libre${E.freeSeats(V.state) > 1 ? 's' : ''} : achète un joueur pour la remplir.</p>` : `<p class="tp-seatnote">🪑 Aucune place libre. Débloque une place avec des pièces dans « Équipe », ou mets un joueur en vente (sa chaise se libère).</p>`}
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
    return `<div class="tp-evo ${r}"><div class="tp-evohead">${chip(ovr, r)}<span class="tp-evoarrow">→</span>${chip(e.to, e.rTo)}<div><b>Évolution${e.rTo !== e.rFrom ? ` : devient ${esc(RAR_LBL[e.rTo])}` : ''}</b><small>+${E.EVO_STEP} de note et de niveau, son prix d'entraînement ne change pas.</small></div></div>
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
          <span class="tp-landmain"><b>${esc(l.name)}</b><small><i class="tp-coinc"></i>${esc(l.coin)} · ${esc((E.CITIES[l.id] || [])[0] || '')} → ${esc((E.CITIES[l.id] || []).slice(-1)[0] || '')}${l.started ? ` · ${fansFmt(l.fans)} fans · ${plur(l.moves, 'déménagement')}` : ''}</small>
            ${l.unlocked ? '' : `${l.days && l.days.need ? `<small class="tp-needl">📅 Coffres du jour ouverts : ${Math.min(l.days.have, l.days.need)} / ${l.days.need}</small><div class="tp-bar"><i style="width:${Math.min(100, l.days.have / l.days.need * 100)}%"></i></div>` : ''}<small>Record de pièces dans une seule ville (sans déménager) :</small>${need.map(n => `<small class="tp-needl">${A.flag(n.land, 16)} ${F(Math.min(n.have, n.need))} / ${F(n.need)}</small><div class="tp-bar"><i style="width:${Math.min(100, Math.log10(Math.max(1, n.have)) / Math.log10(n.need) * 100)}%"></i></div>`).join('')}`}</span>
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
  function board(list, { val, sub, nat, pod: podSub = sub }) {
    if (!list.length) return '<p class="tp-note">Personne ici pour l\'instant : à toi de prendre la 1re place !</p>';
    const pod = list.slice(0, 3), rest = list.slice(3);
    const podium = `<div class="tp-podium">${[1, 0, 2].filter(k => pod[k]).map(k => { const x = pod[k]; return `<div class="tp-pod p${k + 1}${x.me ? ' me' : ''}"><span class="tp-podav">${avatar(x, nat && x.nat)}</span><b>${esc(x.name)}</b><small>${podSub(x)}</small><em>${val(x)}</em><i>${medal(k + 1)}</i></div>`; }).join('')}</div>`;
    return podium + (rest.length ? `<div class="tp-rows">${rest.map(x => `<div class="tp-row${x.me ? ' me' : ''}"><span class="tp-rk">${x.pos}</span>${avatar(x, nat && x.nat)}<span class="tp-rmain"><b>${esc(x.name)}</b><small>${sub(x)}</small></span><b class="tp-rval">${val(x)}</b></div>`).join('')}</div>` : '');
  }
  function setTop(html) {
    const b = $('tg-mbody'); if (panel?.kind !== 'top') return;
    b.innerHTML = html;
    const g = b.querySelector('.tp-topgames'), on = g && g.querySelector('.on'); // le jeu ou le pays choisi reste visible dans la rangée
    if (on) g.scrollLeft = on.offsetLeft - (on.offsetParent === g ? 0 : g.offsetLeft) - (g.clientWidth - on.offsetWidth) / 2;
  }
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
        ${board(r.top, { nat: true, val: x => `${E.prFmt(x.pr)}`, sub: x => `${esc(x.org || '')} · ${x.ovr} · ${esc(E.roleOf(x.role).name)}`, pod: x => esc(x.org || '') })}
        ${mineOut.length ? `<h4>Tes autres joueurs</h4><div class="tp-rows">${mineOut.map(x => `<div class="tp-row me"><span class="tp-rk">${N(x.pos)}</span>${avatar(x, x.nat)}<span class="tp-rmain"><b>${esc(x.name)}</b><small>${x.ovr} · ${esc(E.roleOf(x.role).name)}</small></span><b class="tp-rval">${E.prFmt(x.pr)}</b></div>`).join('')}</div>` : ''}
        <p class="tp-note">Les meilleurs joueurs du monde dans ce jeu, toutes orgas confondues. PR = leurs 90 dernières cups.</p>`);
    }
    const gm = topGame === 'all' ? null : topGame;
    const r = await api('GET', `/api/user/tycoon/leaderboard${gm ? `?game=${gm}` : ''}`);
    if (!r.ok || seq !== topSeq) return;
    const gamesOf = x => (x.games || []).map(id => E.gameOf(id).emoji).join(' ') || 'Aucun jeu classé';
    setTop(`${topMain()}${topGames(true)}${meCard(r.rank, r.total, `${E.prFmt(r.me ? r.me.pr : 0)} PR`, gm ? `PR ${E.gameOf(gm).name}` : 'PR de ton orga', '')}
      ${board(r.top, { val: x => E.prFmt(x.pr), sub: x => (gm ? `${x.star ? `${esc(x.star)} · ` : ''}${plur(x.team || 1, 'joueur')}` : gamesOf(x)) })}
      <p class="tp-note">${gm ? `PR de l'orga dans ce jeu = ses 5 meilleurs joueurs.` : `PR d'une orga = jeu par jeu, ses 5 meilleurs joueurs, additionnés : plus ton orga est forte dans de nombreux jeux, plus elle monte.`} Un joueur qui ne joue plus perd son PR petit à petit après 7 jours.</p>`);
  }
  async function renderFans(seq = ++topSeq) {
    const land = topLand || V.state.land || 'fr';
    setTop(`${topMain()}<p class="tp-note">Chargement…</p>`);
    const r = await api('GET', `/api/user/tycoon/fans?country=${land}`);
    if (!r.ok || seq !== topSeq) return;
    const mine = r.top.find(x => x.me);
    setTop(`${topMain()}<div class="tp-topgames">${E.COUNTRIES.map(c => `<button data-topland="${c.id}" class="${c.id === land ? 'on' : ''}">${A.flag(c.id, 22)} ${esc(c.name || '')}</button>`).join('')}</div>
      ${meCard(r.rank || (mine && mine.pos), r.total, fansFmt(mine ? mine.fans : land === (V.state.land || 'fr') ? V.state.fans || 0 : 0), 'Tes fans ici', '')}
      ${board(r.top, { val: x => fansFmt(x.fans), sub: () => '' })}
      <p class="tp-note">Les fans arrivent avec les bons résultats en cup, et partent si ton orga ne joue plus (−5 % par jour après 24 h sans cup).</p>`);
  }

  // (Tournois, matchs animés, résultats, event du soir et rivale : tycoon-play.js)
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
    const t = e.target.closest('button, a, summary, [data-act], [data-open], [data-player], [data-boost], [data-pgame]');
    if (!t || t.dataset.level !== undefined) return;
    const d = t.dataset;
    tapLog(t, d);
    if (t.tagName === 'BUTTON') S('tap');
    // Achat en gemmes sans assez de gemmes : on ouvre l'achat de gemmes, avec ce qu'il manque
    { const need = d.gems !== undefined ? Number(d.gems) : t.id === 'tp-passbuy' ? V.pass.gems : 0;
      if (need && V && need > (V.state.gems || 0)) return needGems(need - (V.state.gems || 0)); }
    if (window.K13Play.click(t, d)) { if (t.tagName === 'A') e.preventDefault(); return; }
    if (d.boost !== undefined) return boostRoom(Number(d.boost));
    if (d.up !== undefined) { if (upHeld) { upHeld = false; return; } upRoom(Number(d.up)); return; }
    if (t.id === 'tw-all') return boostAll();
    if (t.id === 'tw-qty') { const o = ['1', '10', 'next', 'max']; qty = o[(o.indexOf(String(qty)) + 1) % o.length]; seenAt = 0; return tick(); }
    if (d.page) { closePanel(); return; }
    if (t.id === 'tg-mclose' || d.act === 'close') return closePanel();
    if (d.open) { if (d.mkgo) mkTab = d.mkgo; if (d.tab) { if (d.open === 'top') topTab = d.tab; else shopTab = d.tab; } closeOffer(); $('tg-cupres').classList.add('hidden'); if (t.tagName === 'A') e.preventDefault(); if (d.open === 'cup') window.K13Play.open(d.game); return openPanel(d.open, d.i !== undefined ? Number(d.i) : d.arg !== undefined ? ((d.open === 'events' || d.open === 'top' || d.open === 'team') ? d.arg : Number(d.arg)) : undefined); }
    if (d.player !== undefined) return openPanel('player', Number(d.player));
    if (d.setlang) return window.setLang?.(d.setlang);
    if (d.evolve !== undefined) { const e = E.evoInfo(V.state.players[Number(d.evolve)]); return marketAct({ type: 'evolve', player: Number(d.evolve), fodder: e ? fodderFor(V.state, e.fodder, E.playerOvr(V.state.players[Number(d.evolve)])).map(f => f.card) : [] }); }
    if (d.striptm) { const n = (V.state.teams || []).length; stripPick = true; stripTeam = (stripTeam + Number(d.striptm) + n) % n; renderStrip(live(), layout); placeChrome(); return; }
    if (d.patch) { closePanel(); return showPatch(true); }
    if (d.act === 'run') { const i = Number(d.i); if (V.state.rooms[i].mgr) return openPanel('pole', i); quick({ type: 'run', i }); return; }
    if (d.act === 'open') { const i = Number(d.i); if (quick({ type: 'level', i, k: 1 })) { toast(`🎉 ${E.ROOMS[i].name} ouvert : ton local s'agrandit !`, 'success'); draw(); } return; }
    if (d.q) { qty = d.q; document.querySelectorAll('#tg .tp-qty button').forEach(b => b.classList.toggle('on', b.dataset.q === qty)); return tick(); }
    if (d.staff !== undefined) { const i = Number(d.staff); quick({ type: V.state.rooms[i].mgr ? 'ability' : 'hire', i }); return; }
    if (d.gear !== undefined) { quick({ type: 'gear', i: Number(d.i), j: Number(d.gear) }); return; }
    if (d.setup) { const it = E.SETUP.find(x => x.id === d.setup), k = Number(d.t); if (quick({ type: 'setup', team: k, id: it.id })) { soft(`${it.emoji} ${E.setupTierName(it, E.setupLvl(V.state, k, it.id))} !`, true); renderPanel(true); } return; }
    if (d.repair !== undefined) { const k = Number(d.repair), it = E.brokenOf(V.state, k); if (it && quick({ type: 'repair', team: k })) { S('buy'); soft(`🔧 ${it.name} : réparé !`, true); track('repair', { id: it.id }); renderPanel(true); draw(); } return; }
    if (d.roomt !== undefined) { S('tap'); panel.arg = Number(d.roomt); return renderPanel(true); }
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
    if (d.notif) return window.K13Notif.click(d.notif);
    if (d.setgfx) { window.K13Gfx.set(d.setgfx); t.parentNode.querySelectorAll('[data-setgfx]').forEach(b => b.classList.toggle('on', b === t)); track('gfx', { m: d.setgfx }); return; }
    if (d.setmatch) { const on = d.setmatch === '1'; window.K13Match.set(on); t.parentNode.querySelectorAll('[data-setmatch]').forEach(b => b.classList.toggle('on', b === t)); track('audio', { k: 'match', on }); return; }
    if (d.audio) { const on = !window.K13Audio?.get(d.audio); window.K13Audio?.set(d.audio, on); t.classList.toggle('on', on); track('audio', { k: d.audio, on }); return; }
    if (d.openpack) return openPack(d.openpack, d.cur);
    if (d.deal) return buyDeal();
    if (d.ad) return watchAd(d.ad);
    if (d.adopen) return openAds();
    if (d.revagain) { if (lastPack) { track('pack_again', lastPack); return openPack(lastPack.id, lastPack.cur); } return; }
    if (d.revclose) return closeReveal();
    if (d.revteam) { closeReveal(); return openPanel('team'); }
    if (d.place) { if (quick({ type: 'place', card: Number(d.place) })) { boom(); toast('🪑 Joueur placé !', 'success'); mkCards = null; renderPanel(true); draw(); } return; }
    if (d.tobench) { const g = V.state.players[Number(d.tobench)]?.game; if (quick({ type: 'bench', p: Number(d.tobench) })) { toast('🪑 Joueur en réserve : sa place est libre.', 'success'); closePanel(); openPanel('team', g); draw(); } return; }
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
    if (t.id === 'tp-newteambtn') { if (quick({ type: 'newteam', name: $('tp-newteam')?.value || '', game: newGame })) { track('newteam', { g: newGame }); boom(); toast(`🎉 Nouvelle équipe : ${V.state.teams[V.state.teams.length - 1].name} ! Une nouvelle salle de jeu s'ouvre`, 'success'); renderPanel(true); draw(); } return; }
    if (t.id === 'tp-recruit') { if (quick({ type: 'recruit', team: Number(t.dataset.team) })) { boom(); toast('🪑 Place débloquée ! Choisis ton joueur au mercato.', 'success'); openPanel('market'); draw(); } return; }
    if (d.social) {
      // On ouvre le réseau, et la récompense arrive quand on revient sur le jeu
      try { window.open(d.url, '_blank', 'noopener'); } catch { /* */ }
      t.disabled = true; track('social', { k: d.social });
      return sleep(1500).then(() => call({ type: 'social', id: d.social })).then(r => { if (r) { toast(`💎 +${r.result.gems} gemmes, merci !`, 'success'); const x = (V.socials || []).find(y => y.id === d.social); if (x) x.done = true; renderPanel(true); } else t.disabled = false; });
    }
    if (d.evtab) { evTab = d.evtab; if (evTab !== 'reseaux') resync(); renderPanel(true); $('tg-mbody').scrollTop = 0; return; }
    if (t.id === 'tp-evclaim') { t.disabled = true; call({ type: 'evclaim' }).then(r => { if (!r) { t.disabled = false; return; } const cards = r.result.claimed.flatMap(c => c.cards); track('event_claim', { n: cards.length, best: Math.max(...cards.map(c => c.ovr)) }); boom(); S('top1'); renderPanel(true); eventPacks(r.result.claimed.slice()); }); return; }
    if (t.closest && t.closest('#tg-goal')) { let g = null; try { g = JSON.parse($('tg-goal').dataset.goal || 'null'); } catch { /* */ } if (!g) return; track('goal', { k: g.open || 'cup' }); if (g.cup) return window.K13Play.play(); if (g.open === 'pole' && layout?.portrait) { const f = $(`tg-room-${g.i}`); if (f) { f.scrollIntoView({ block: 'center', behavior: 'smooth' }); f.classList.remove('look'); void f.offsetWidth; f.classList.add('look'); } return; } if (g.tab) shopTab = g.tab; return openPanel(g.open, g.i !== undefined ? g.i : g.arg); }
    if (t.id === 'tg-cupbtn') {
      const s = V.state, ti = myTeam(s);
      if (s.tuto === 1 && !(s.stats.cups > 0) && E.teamTk(s, ti, now())) return window.K13Play.play(ti, true); // tuto : le premier tournoi démarre tout de suite
      window.K13Play.open(); return openPanel('cup');
    }
    if (d.cupok) { $('tg-cupres').classList.add('hidden'); if (window.K13Notif?.afterPlay()) return; if (megaPending && megaPending.endsAt > now()) { const m = megaPending; megaPending = null; setTimeout(() => showMega(m), 400); } else if (Math.random() < 0.35) setTimeout(() => offer('cup'), 500); return; }
    if (d.shoptab) { shopTab = d.shoptab; gemGoal = 0; if (shopTab === 'packs') dealPeek(); return renderPanel(true); }
    if (d.claim) return call({ type: 'mission', id: Number(d.claim) }).then(r => { if (r) { soft(`🎯 +${F(r.result.gained)} 🪙${r.result.gems ? ` · +${r.result.gems} 💎` : ''}`, true); renderPanel(true); } });
    if (t.closest && t.closest('#tg-chest')) return openPanel('streak');
    if (d.streak) return claimStreak(d.streak === 'keep');
    if (d.gemshop) return call({ type: 'gemshop', item: d.gemshop, ...(d.tkteam !== undefined ? { team: Number(d.tkteam) } : {}) }).then(r => { if (!r) return; toast(r.result.boostUntil ? '🚀 Boost ×2 activé !' : r.result.team ? `🎟️ ${r.result.team} : tickets pleins` : r.result.tickets ? '🎟️ Toutes tes équipes sont prêtes à jouer' : `⏩ +${F(r.result.gained)} 🪙`, 'success'); if (r.result.tickets) renderPanel(true); });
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
    if (d.tuto === 'pack') { t.disabled = true; welcomePack().finally(() => { t.disabled = false; }); return; }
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
    if (V.mega && V.mega.endsAt > now()) list.push({ id: V.mega.id, mega: true, icon: 'chest', title: V.mega.name, price: eur(V.mega.price), pack: 'mega', endsAt: V.mega.endsAt, perks: flashPerks(V.mega) });
    if (V.flash && !V.flash.bought && V.flash.endsAt > now()) list.push({ id: V.flash.id, flash: true, icon: 'boost', title: `⚡ ${V.flash.name}`, price: eur(V.flash.price), pack: 'flash', endsAt: V.flash.endsAt, perks: flashPerks(V.flash) });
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
    if ((V.state.tuto || 0) < E.TUTO_DONE || fullscreen()) return; // jamais d'offre pendant le tuto, ni par-dessus l'équipe ou un pack
    if (Date.now() - ls.get('k13t-offer') < OFFER_GAP) return;
    const s = live(), list = offers(s, now());
    const pick = reason === 'poor' ? list.find(o => o.id === 'boost') : list.find(o => Date.now() - ls.get(`k13t-offer-${o.id}`) > OFFER_SAME);
    if (pick) showOffer(pick);
  }
  // Offre mega : grande carte, valeur barrée, compte à rebours à la seconde
  let megaShown = null, megaTimer = null, megaPending = null;
  function showMega(m) {
    if (showEarly()) { megaPending = m; return; } // l'accès anticipé d'abord, l'offre ensuite
    megaShown = m.id; window.K13Native?.warmStore?.();
    track('offer_show', { id: 'mega', reason: m.reason });
    const box = $('tg-offer');
    const have = V?.state?.coins || 0;
    box.innerHTML = `<div class="tp-offer mega${m.coins ? ' jackpot' : ''}"><div class="tp-offer-rib">⚡ OPPORTUNITÉ · <span id="tp-megaleft"></span></div>
      ${m.value > m.price * 1.5 ? `<div class="tp-megatag">×${(m.value / m.price).toFixed(1).replace('.0', '').replace('.', ',')} de valeur</div>` : ''}
      ${(m.packs || []).length ? `<div class="tp-megapacks">${m.packs.map(([id, k]) => `<span class="tp-dealpk">${packArt(E.packOf(id))}${k > 1 ? `<i>×${k}</i>` : ''}</span>`).join('')}</div>` : m.coins ? `<div class="tp-megacoins"><small>Tu as ${F(have)}</small><b>+${F(m.coins)}</b><span>${have > 0 ? `soit ×${N(Math.max(2, Math.round(m.coins / have)))} tes pièces` : 'pièces d\'un coup'}</span></div>` : `<div class="tp-offer-ico">${I('chest', 'big')}</div>`}<b class="tp-offer-t">${esc(m.name)}</b><small class="tp-megawhy">${esc(m.why)}</small>
      <ul>${flashPerks(m).map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      ${(m.packs || []).length ? `<div class="tp-megaodds">${m.packs.map(([id]) => E.packOf(id)).map(pk => `<div><b>${esc(pk.name)}</b><small>${packSub(pk)}</small>${packOdds(pk)}</div>`).join('')}</div>` : ''}
      ${V.early ? '<p class="tp-note early">Accès anticipé : les parties repartent de zéro le 16 janvier. Tes achats te seront rendus en gemmes.</p>' : ''}
      <div class="tp-megaprice"><small><span>Vaut</span> ${eur(m.value)} <span>au prix des gemmes</span></small><b>${eur(m.price)}</b></div>
      <button class="tp-big gold" data-offer="${m.id}"><span>J'en profite</span><b>${eur(m.price)}</b></button>
      <button class="tp-later" data-later="1">Non merci</button></div>`;
    box.classList.remove('hidden');
    clearInterval(megaTimer);
    const upd = () => { const ms = m.endsAt - now(), el = $('tp-megaleft'); if (!el) return clearInterval(megaTimer); if (ms <= 0) { clearInterval(megaTimer); closeOffer(); return; } el.textContent = `${Math.floor(ms / 60e3)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`; };
    upd(); megaTimer = setInterval(upd, 1000);
  }
  function showOffer(o) {
    if (o.mega) return showMega(V.mega);
    track('offer_show', { id: o.id }); window.K13Native?.warmStore?.();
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
    if (paying) { paying.done = true; paying = null; }
    const box = $('tg-offer');
    box.innerHTML = `<div class="tp-offer"><div class="tp-offer-rib">C'EST LIVRÉ !</div><div class="tp-offer-ico">${I('chest', 'big')}</div>
      ${list.map(d => `<b class="tp-offer-t">${esc(d.title)}</b><ul>${d.lines.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`).join('')}
      ${list.some(d => d.packs?.length) ? '<button class="tp-big gold" id="tp-openpaid"><span>Ouvrir mes packs</span></button>' : '<button class="tp-big gold" data-later="1"><span>Merci !</span></button>'}</div>`;
    const btn = $('tp-openpaid');
    if (btn) btn.onclick = () => { closeOffer(); const packs = list.flatMap(d => (d.packs || []).map(p => ({ ...p, title: d.title }))); if (!packs.length) return draw(); window.K13Pack.open({ packs: packs.map(p => ({ pack: E.packOf(p.pack), cards: p.cards, title: esc(p.title) })), S, again: null, onTeam: best => window.K13Squad && window.K13Squad.open(best && best.game), onClose: () => draw() }); };
    box.classList.remove('hidden'); boom();
  }
  function closeOffer() { paying = null; $('tg-offer')?.classList.add('hidden'); }
  // Écran d'attente d'un achat : affiché dès l'appui, jusqu'à la fenêtre d'Apple / Google puis jusqu'à la livraison
  let paying = null;
  function payWait(title, sub) {
    const box = $('tg-offer');
    box.innerHTML = `<div class="tp-offer tp-pay"><div class="tp-payring">${I('gem', 'big')}</div><b class="tp-offer-t">${esc(title)}</b><p>${esc(sub)}</p><button class="tp-later hidden" data-later="1">Fermer</button></div>`;
    box.classList.remove('hidden');
    const btn = box.querySelector('.tp-later'); // sortie de secours si le téléphone ne répond plus
    setTimeout(() => btn.classList.remove('hidden'), 30e3);
  }
  async function buyInApp(pack) {
    if (paying) return;
    const me = paying = {}, mine = () => paying === me, store = window.K13Native.platform === 'ios' ? 'Apple' : 'Google';
    const stop = msg => { if (!mine()) return; closeOffer(); if (msg) soft(msg); };
    payWait('Ouverture du paiement…', `${store} prépare ton achat, un instant.`);
    try {
      const it = await api('POST', '/api/app/iap/intent', { pack });
      if (!it.ok) return stop(it.message || 'Achat indisponible.');
      if (!mine()) return; // fermé entre-temps
      const res = await window.K13Native.purchase(it.product);
      if (res === 'cancelled') return stop();
      if (res === 'unset') return stop('Les achats ne sont pas encore activés sur cette version de test.');
      if (res !== 'ok') return stop('Achat impossible pour le moment, réessaie.');
      if (me.done) return; // déjà livré pendant que la fenêtre se fermait
      paying = me; payWait('Paiement validé !', 'On prépare ta livraison…');
      // La livraison remplace cet écran (showDelivered) dès que le serveur a reçu la confirmation
      for (const ms of [800, 1200, 1500, 2000, 2500, 3000, 4000, 5000]) { await sleep(ms); if (!mine()) return; await resync().catch(() => {}); if (!mine()) return; }
      stop(); toast('✅ Achat validé ! Ta livraison arrive dans quelques secondes.', 'success');
      [10e3, 30e3, 60e3].forEach(ms => setTimeout(() => resync(), ms));
    } catch { stop('Achat impossible pour le moment, réessaie.'); }
    finally { if (mine()) paying = null; }
  }
  // Paiement Stripe : nouvel onglet (ouvert tout de suite pour ne pas être bloqué par le navigateur)
  async function buyPack(pack) {
    track('buy_click', { pack });
    // Dans l'app mobile : achat intégré Apple / Google (Stripe est interdit dans les apps pour les biens virtuels)
    if (window.K13Native?.purchase) return buyInApp(pack);
    const w = window.open('about:blank', '_blank');
    const r = await req('POST', { type: 'buygems', pack });
    if (r.ok && r.url) {
      if (w) { w.location.href = r.url; toast('💳 Paiement ouvert dans un nouvel onglet. Tes gemmes arrivent dès qu\'il est validé.', 'success'); [15e3, 40e3, 90e3, 180e3].forEach(ms => setTimeout(() => resync(), ms)); }
      else location.href = r.url;
    } else { if (w) w.close(); soft(r.message || 'Paiement indisponible.'); }
  }

  setInterval(() => (panel ? document.querySelectorAll('[data-dealleft]') : []).forEach(el => { const ms = Number(el.dataset.dealleft) - Date.now(); el.textContent = mmss(ms); if (ms <= 0) { el.removeAttribute('data-dealleft'); if (panel?.kind === 'shop') renderPanel(true); } }), 1000);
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
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && V && !adBusy && Date.now() - lastVis > 5000) { lastVis = Date.now(); resync(); } });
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
  // Le jeu peut avoir été dessiné avant que sa zone ait sa taille (page en train d'apparaître) : on recadre dès qu'elle l'a
  if (window.ResizeObserver) new ResizeObserver(() => { const flat = BOX && (BOX.height < 60 || BOX.width < 60); resetBox(); if (flat && V && layout) { cam.fitted = false; draw(true); } }).observe(document.getElementById('tg') || document.body);

  // Échauffement, pendant l'écran de chargement : la fenêtre « Jouer » et une carte sont mises en page une fois, cachées. Le
  // téléphone a alors chargé polices et emojis, et la première fenêtre ouverte ne se fige plus. Puis les fonds de cartes, au calme.
  function warm() {
    try {
      const s = live(), d = document.createElement('div'); d.setAttribute('aria-hidden', 'true');
      d.style.cssText = 'position:absolute;inset:0;overflow:hidden;visibility:hidden;pointer-events:none;z-index:-1';
      d.innerHTML = `<div class="tg-card"><div class="tg-mbody">${window.K13Play.html(s)}</div></div>${window.K13Cards.card({ id: 1, name: 'Aé', ovr: 80, game: 'dropzone' }, { w: 104, mini: true })}`;
      d.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
      $('tg').appendChild(d); void d.offsetWidth; d.remove();
    } catch { /* jamais bloquant */ }
    (window.requestIdleCallback || (f => setTimeout(f, 1500)))(() => { for (const t of ['bronze-m', 'argent-m', 'or-m', 'legende-m', 'icone-m', 'bronze', 'argent', 'or', 'legende', 'icone']) { const i = new Image(); i.src = `/img/app/cards/${t}.webp`; if (i.decode) i.decode().catch(() => {}); } }, { timeout: 6000 });
  }
  // Nouveau joueur : il choisit son jeu, puis ouvre le pack de ses coéquipiers (même jeu, équipe complète tout de suite)
  const isNew = s => !(s.stats.cups > 0) && (s.tuto || 0) < E.TUTO_DONE;
  const myTeam = s => Math.max(0, E.teamIdxOf(s, s.startGame || 'dropzone'));
  function startFlow() {
    const s = V.state; if (!isNew(s) || !window.K13Start) return;
    if (s.startGame) { if (!s.welcomePack) welcomePack(); return; }
    window.K13Start.open(async g => {
      if (!V.state.startGame && !quick({ type: 'startgame', game: g })) return;
      stripTeam = 0; stripPick = false; track('startgame', { g }); await welcomePack();
    });
  }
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
      const p = r.market.pack, g = p && p.starter ? E.gameOf(p.starter) : null;
      track('welcome_pack', { g: g ? g.id : '' });
      if (!p || !p.cards || !p.cards.length) return p && p.full ? toast(`🎁 Pack de bienvenue : réserve pleine, +${p.gems} 💎`, 'success') : null;
      if (g) window.K13Pack.open({ pack: { id: 'or', name: 'Équipe', sub: g.name, emo: g.emoji, col: [A.mix(g.color, '#ffffff', 0.62), g.color, A.mix(g.color, '#0b0719', 0.62)] }, cards: p.cards, S,
        title: `Ton équipe ${esc(g.name)}<small>Tes coéquipiers, offerts</small>`, done: { label: `C'est parti !` }, onClose: () => { seenAt = 0; tick(); } });
      else window.K13Pack.open({ pack: E.packOf(p.id), cards: p.cards, S, again: null, title: '🎁 Pack de bienvenue<small>Un Pack Or offert</small>',
        onTeam: best => window.K13Squad && window.K13Squad.open(best && best.game),
        onClose: () => window.K13Squad && window.K13Squad.render() });
    } finally { welcomeBusy = false; }
  }
  // Pont pour les tournois (tycoon-play.js)
  window.K13Notif?.init({ get V() { return V; }, live, now, track, openPanel: (k, a) => openPanel(k, a) });
  window.K13Play.init({ get V() { return V; }, live, now, call, quick, soft, S, track, boom, mins, hm, lookOf, traitTag, cupSelect, packArt, news, roomLine, repairRow, closePanel, openPanel: (k, a) => openPanel(k, a), renderPanel: f => renderPanel(f) });
  // Pont pour l'écran d'équipe (tycoon-squad.js)
  if (window.K13Squad) window.K13Squad.init({
    get V() { return V; }, live, now, quick, api, soft, S, track, boom, roomLine, toast: (m, t) => toast(m, t),
    openPanel: (k, a) => (k === 'shop' ? window.Tycoon.panel('shop', a) : openPanel(k, a)),
    welcomePack, closePanel: () => { if (panel) closePanel(); }, get covered() { return !!panel; }, packArt,
    async marketCall(a) {
      clearTimeout(Q.t);
      for (let k = 0; k < 60 && (Q.busy || Q.list.length); k++) { if (!Q.busy) await flush(); else await sleep(80); }
      const r = await api('POST', '/api/user/tycoon/market', a);
      if (!r.ok) { soft(r.message || 'Action impossible.'); return null; }
      apply(r); draw(); mkCards = r.market.cards; toast(r.market.message, 'success');
      return r;
    },
  });
  window.addEventListener('k13-sale', () => { closeOffer(); resync(); }); // pays sans vente en euros (Belgique) : la boutique se redessine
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
      startFlow();
      clearInterval(loop); clearInterval(sync);
      // En pause pendant l'ouverture d'un pack ou un match : toute la puissance du téléphone est pour l'animation
      let drawnRev = rev, n = 0;
      loop = setInterval(() => {
        if (window.K13Pack?.isOpen() || window.K13Start?.isOpen() || window.K13Match?.running() || document.visibilityState !== 'visible') return;
        const s = tick(); if (!s) return;
        if (++n % 4 === 0) bonusTick();
        if (rev !== drawnRev || n % 40 === 0) { drawnRev = rev; draw(); } else if (panel && n % 4 === 0) renderPanel(false, s);
      }, 250);
      sync = setInterval(async () => {
        if (Q.busy || Q.list.length || holdI || window.K13Pack?.isOpen()) return;
        const r = await req('GET');
        if (r.ok && !Q.busy && !Q.list.length) { apply(r); await loadAssets(); draw(); }
      }, 45000);
      return true;
    },
    close() { clearInterval(loop); clearInterval(sync); loop = sync = null; closePanel(); closeOffer(); },
    // Résolu quand le jeu peut être montré : polices chargées, salles à l'écran dessinées, chiffres en place
    async drawn() {
      const frame = () => Promise.race([new Promise(r => requestAnimationFrame(r)), sleep(120)]);
      try { await Promise.race([document.fonts.ready, sleep(1200)]); } catch { /* */ }
      for (let k = 0; k < 40; k++) {
        await frame();
        if (!layout?.portrait || (TW.tops && TW.tops.every(([top], i) => top > TW.vh || !TW.refs[i]?.art || TW.drawn[i]))) break;
      }
      placeChrome(); seenAt = 0; tick(); warm(); await frame();
    },
    panel(kind, tab) { if (V) { if (typeof tab === 'number' || kind === 'events' || kind === 'top') return openPanel(kind, tab); if (tab) shopTab = tab; openPanel(kind); } else pendingPanel = [kind, tab]; },
    resync: () => resync(),
    // Amène un élément du plan au centre de l'écran (tests, tuto)
    reveal(sel) { const el = document.querySelector(sel); if (!el) return false; const b = el.getBoundingClientRect(), root = $('tg').getBoundingClientRect(); if (layout?.portrait) { $('tg-world').scrollTop += (b.top + b.height / 2) - (root.top + root.height / 2); return true; } cam.y += (root.top + root.height / 2) - (b.top + b.height / 2); if (!layout?.portrait) cam.x += (root.left + root.width / 2) - (b.left + b.width / 2); applyCam(); return true; },
    hidePanel: () => closePanel(),
    // « Retour » d'Android : ferme ce qui est au-dessus, une couche à la fois (faux = il n'y a plus rien à fermer)
    back() {
      if (!V) return false;
      if (adBusy || closeAds()) return true;
      if (window.K13Pack?.isOpen()) { window.K13Pack.back(); return true; }
      const box = $('tg-cupres');
      if (!box.classList.contains('hidden')) { if (window.K13Match?.running()) window.K13Match.stop(); else (box.querySelector('[data-cupok]') || box.querySelector('[data-revclose]'))?.click(); return true; }
      if (!$('tg-offer').classList.contains('hidden')) { if (!paying) closeOffer(); return true; }
      if (window.K13Squad?.isOpen() && !panel) { window.K13Squad.back(); return true; }
      if (panel) { if (panel.kind === 'cup' && window.K13Play.game) { window.K13Play.open(); renderPanel(true); } else closePanel(); return true; }
      return false;
    },
    patch: () => showPatch(true),
    bonus: () => spawnBonus(),
  };
}());
