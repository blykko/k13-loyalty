/* Jouer : la fenêtre des tournois (tous les jeux d'un coup d'œil, un bouton pour tout lancer), les matchs animés,
 * les résultats, l'event du soir et la rivale de la semaine. Ouvert par tycoon.js, qui lui prête ses outils (init).
 *   K13Play.html(s) / event(s) / rival(s)   contenu des fenêtres        K13Play.sig(kind, s)   quand les redessiner
 *   K13Play.click(t, d)                     vrai si le toucher est traité  K13Play.play(team, one)  lance les tournois
 */
(function () {
  'use strict';
  const E = window.TycoonEngine, A = window.TycoonArt;
  const $ = id => document.getElementById(id);
  const F = n => E.fmt(n), N = n => fmtNum(Math.floor(n));
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const LG = window.K13_LANG || 'fr', WL = /^(fr|es|pt)$/.test(LG) ? ['V', 'D'] : ['W', 'L'], DH = { fr: ['\u00a0j', '\u00a0h'], de: ['\u00a0T', '\u00a0Std.'], ja: ['日', '時間'], ko: ['일', '시간'], zh: ['天', '小时'], zht: ['天', '小時'] }[LG] || ['\u00a0d', '\u00a0h'];
  let U = null, game = null, busy = false; // game = null : tous les jeux ; sinon la fiche d'un jeu
  const I = k => window.K13Icon(k);
  const mult = x => `PR ×${String(x).replace('.', ',')}`;
  const plural = (n, a, b) => `${N(n)} ${n > 1 ? b : a}`;
  const days = ms => { const h = Math.max(0, Math.floor(ms / 36e5)); return h >= 24 ? `${Math.floor(h / 24)}${DH[0]} ${h % 24}${DH[1]}` : h >= 1 ? `${h}${DH[1]}` : U.mins(ms); };
  const pips = n => `<span class="pg-pips" aria-label="${n} tickets">${Array.from({ length: E.TICKET_MAX }, (_, k) => `<i${k < n ? ' class="on"' : ''}></i>`).join('')}</span>`;

  // ── Une équipe : prochain tournoi, difficulté, tickets ──────────────────────────────────────────
  function teamView(s, g, t) {
    const ti = E.teamIdxOf(s, g.id), pl = ti < 0 ? [] : E.teamPlayers(s, ti);
    if (ti < 0 || !E.fullTeam(s, ti)) return { g, ti, pl, tk: { n: 0 }, plan: E.fillPlan(s, ti) }; // incomplète : elle ne joue pas
    const ch = E.chemistry(s, ti), pr = pl.reduce((a, p) => a + E.prOf(p, t), 0) / pl.length;
    const R = pl.reduce((a, p) => a + E.ratingOf(p, s), 0) / pl.length + ch.bonus + ch.coach; // même calcul que le moteur
    const star = pl.reduce((a, p) => (E.prOf(p, t) > E.prOf(a, t) ? p : a), pl[0]);
    const cup = g.format === 'cups' ? E.CUPS.find(c => c.id === E.defaultCup(star, t, s)) : E.bestCup(R, pr), d = R - cup.diff;
    return { g, ti, pl, full: true, R, cup, d, lv: d > 15 ? 'easy' : d > -5 ? 'even' : 'hard', tk: E.tickets(s.teams[ti], t) };
  }
  const LV = { easy: 'Facile', even: 'Équilibré', hard: 'Difficile' };
  const levelBar = v => `<div class="tp-lvl ${v.lv}"><div class="tp-lvlrow"><span>Ton niveau <b>${Math.round(v.R)}</b></span><span class="tp-lvltag">${LV[v.lv]}</span><span>Tournoi <b>${Math.round(v.cup.diff)}</b></span></div><div class="tp-lvlbar"><i style="left:${Math.max(4, Math.min(96, 50 + v.d * 1.6))}%"></i></div></div>`;
  const nextIn = (tk, t) => (tk.next ? `+1 dans ${U.mins(tk.next - t)}` : 'Tickets au max');
  // Équipe incomplète : ses places, et le bouton qui la complète (réserve, recrues gratuites si on est bloqué, sinon recruter)
  const seats = pl => `<span class="pg-seats" aria-label="${pl.have} joueurs sur ${pl.seats}">${Array.from({ length: pl.seats }, (_, k) => `<i${k < pl.have ? ' class="on"' : ''}></i>`).join('')}</span>`;
  const missTxt = pl => `Il manque ${plural(pl.missing, 'joueur', 'joueurs')}`;
  const fillBtn = v => (v.plan.bench || (v.plan.free && v.plan.have) ? `<button class="tp-btn green" data-pfill="${v.ti}">Compléter</button>` : `<button class="tp-btn" data-open="team" data-arg="${v.g.id}">Recruter</button>`);
  // Aucune équipe complète : celle qu'on complète en un toucher (celle qui a déjà le plus de monde)
  const bestFill = s => s.teams.map((_, ti) => ({ ti, g: E.teamGame(s, ti), plan: E.fillPlan(s, ti) })).filter(x => x.plan.missing && x.plan.bench + x.plan.free >= x.plan.missing).sort((a, b) => b.plan.have - a.plan.have || a.plan.missing - b.plan.missing)[0];
  const fillBig = x => `<button class="tp-big gold pg-all" data-pfill="${x.ti}"><span>Compléter ton équipe ${esc(x.g.name)}<small>${x.plan.free ? `${plural(x.plan.free, 'recrue gratuite', 'recrues gratuites')} pour jouer tout de suite` : 'avec les joueurs de ta réserve'}</small></span><b>${I('team')}</b></button>`;
  function fill(ti) {
    const s0 = U.live(), p = E.fillPlan(s0, ti), g = E.teamGame(s0, ti);
    if (!U.quick({ type: 'fill', team: ti, free: p.free > 0 })) return;
    U.S('buy'); U.track('fill', { g: g.id, n: p.bench, free: p.free });
    toast(E.fullTeam(U.live(), ti) ? `✅ ${g.name} : équipe au complet !` : `${g.name} : il manque encore ${plural(p.missing - p.bench, 'joueur', 'joueurs')}.`, 'success');
    U.renderPanel(true);
  }
  const refill = (s, t, ti) => { const it = U.V.gemShop?.tickets_team; return it ? E.refillCost(s, it.gems, t, ti) : { gems: 0, teams: [] }; };

  // ── Fenêtre « Jouer » : tous les jeux ────────────────────────────────────────────────────────────
  function listHTML(s) {
    const t = U.now(), ready = E.readyTeams(s, t), tk = E.teamTickets(s, t), next = E.nextTicketAt(s, t), rf = refill(s, t);
    const full = s.teams.some((_, k) => E.fullTeam(s, k)), rank = v => (v.full ? 2 : v.pl.length ? 1 : 0), bf = full ? null : bestFill(s);
    const cards = E.GAMES.map(g => teamView(s, g, t)).sort((a, b) => rank(b) - rank(a)).map(v => {
      const g = v.g;
      if (!v.full) return `<div class="pg-card off" style="--c:${g.color}" data-open="team" data-arg="${g.id}"><span class="pg-ico">${g.emoji}</span><div class="pg-main"><b>${esc(g.name)}</b><small>${missTxt(v.plan)}</small><div class="pg-row">${seats(v.plan)}</div></div>${fillBtn(v)}</div>`;
      return `<div class="pg-card" style="--c:${g.color}" data-pgame="${g.id}"><span class="pg-ico">${g.emoji}</span>
        <div class="pg-main"><b>${esc(g.name)}</b><small><span>${esc(E.cupName(v.cup.id, g.id))}</span></small><div class="pg-row">${pips(v.tk.n)}<span class="pg-lv ${v.lv}">${LV[v.lv]}</span></div></div>
        ${v.tk.n ? `<button class="tp-btn gold pg-go" data-play="${v.ti}">Jouer</button>` : `<span class="pg-wait">${esc(nextIn(v.tk, t))}</span>`}</div>`;
    }).join('');
    return `${bf ? fillBig(bf) : `<button class="tp-big gold pg-all" id="tp-playall" ${ready.length ? '' : 'disabled'}><span>${ready.length ? 'Tout jouer' : 'Plus de ticket'}<small>${ready.length ? `${plural(ready.length, 'équipe', 'équipes')} · ${plural(tk, 'tournoi', 'tournois')}` : next ? `Prochain ticket dans ${U.mins(next - t)}` : ''}</small></span><b>${I('cup')}</b></button>`}
      ${!ready.length && rf.gems ? `<button class="tp-big pg-refill" data-gemshop="tickets_team" data-gems="${rf.gems}"><span>Recharger toutes les équipes</span><b>${rf.gems} ${I('gem')}</b></button>` : ''}
      ${E.brokenRooms(s).map(k => U.repairRow(s, k)).join('')}
      ${rivalMini(s)}
      <div class="pg-list">${cards}</div>
      <p class="tp-note">Chaque équipe a ses tickets : 1 toutes les 15 min, ${E.TICKET_MAX} au maximum. Un ticket = un tournoi joué par toute l'équipe. Une équipe joue seulement au complet.</p>`;
  }
  // ── La fiche d'un jeu ─────────────────────────────────────────────────────────────────────────────
  const FMT = { cups: 'Cash cups', bracket: 'Bracket', league: 'Ligue', lobby: 'Lobby de 8' };
  function gameHTML(s) {
    const t = U.now(), g = E.gameOf(game), v = teamView(s, g, t), gs = (s.gameStats || {})[g.id];
    const head = `<div class="pg-back"><button class="tp-btn" data-pgame="">‹ Tous les jeux</button><button class="tp-btn" data-open="top" data-arg="${g.id}">🏆 Classement</button></div>
      <div class="tp-ghead" style="--c:${g.color}"><span>${g.emoji}</span><div><b>${esc(g.name)}</b><small>${esc(g.genre)} · ${esc(g.desc)}</small></div></div>`;
    if (!v.full) return `${head}<div class="tp-empty"><b>${missTxt(v.plan)} pour jouer</b>${seats(v.plan)}<small>Une équipe joue seulement au complet : ouvre un pack ou achète des joueurs ${esc(g.name)} au mercato.</small><div class="tp-emptybtns">${v.plan.bench || (v.plan.free && v.plan.have) ? `<button class="tp-btn green" data-pfill="${v.ti}">Compléter</button>` : ''}<button class="tp-btn" data-open="team" data-arg="${g.id}">Mon équipe ${esc(g.name)}</button><button class="tp-btn" data-open="shop" data-tab="packs">Ouvrir un pack</button></div></div>`;
    const fmt = g.format === 'bracket' ? `${g.teams} équipes · BO${g.bo}` : g.format === 'league' ? `${g.teams} équipes · BO${g.bo} · 7 matchs` : g.format === 'lobby' ? `${g.lobby} joueurs` : `${N(v.cup.players)} joueurs`, rf = refill(s, t, v.ti);
    return `${head}
      <div class="tp-next"><small>Prochain tournoi</small><b>${esc(E.cupName(v.cup.id, g.id))}</b><span>${FMT[g.format]} · ${fmt} · ${mult(v.cup.mult)}</span></div>${levelBar(v)}
      ${E.brokenOf(s, v.ti) ? U.repairRow(s, v.ti) : U.roomLine(s, v.ti)}
      <div class="pg-tk"><div><b>${v.tk.n}/${E.TICKET_MAX} ${I('ticket')}</b>${pips(v.tk.n)}<small>${esc(nextIn(v.tk, t))}</small></div>${rf.gems ? `<button class="tp-btn" data-gemshop="tickets_team" data-tkteam="${v.ti}" data-gems="${rf.gems}">Recharger · ${rf.gems} ${I('gem')}</button>` : ''}</div>
      <div class="pg-btns"><button class="tp-big gold" data-play="${v.ti}" ${v.tk.n ? '' : 'disabled'}><span>${v.tk.n ? 'Jouer tous les tickets' : 'Plus de ticket'}</span>${v.tk.n ? `<b>${v.tk.n}</b>` : ''}</button><button class="tp-big" data-play="${v.ti}" data-one="1" ${v.tk.n ? '' : 'disabled'}><span>1 tournoi</span></button></div>
      <div class="tp-sect">Ton équipe</div>
      <div class="tp-roster">${v.pl.map(p => { const k = s.players.indexOf(p), pr = E.prOf(p, t); return `<div class="tp-pcard cup" data-open="player" data-arg="${k}">${A.portrait({ ...U.lookOf(s, p), bg: '#ffe9a8' }, 46)}<span><b>${esc(p.name)} · ${E.prFmt(pr)} PR</b><small>${U.traitTag(p)} Niveau ${E.ratingOf(p, s).toFixed(0)}</small>${g.format === 'cups' && E.cupsFor(pr).length > 1 ? U.cupSelect(s, k) : ''}</span></div>`; }).join('')}</div>
      ${gs ? `<p class="tp-note"><span>${plural(gs.played, 'tournoi joué', 'tournois joués')}</span> · <span>${plural(gs.wins, 'titre', 'titres')}</span> · <span>meilleure place : ${gs.best}</span></p>` : ''}
      <details class="tp-prtable"><summary>Comment marche le PR ?</summary><p class="tp-note">Le PR d'un joueur = ses ${E.PR_CUPS} derniers tournois : les plus vieux s'effacent. Les grosses cups rapportent plus (×1 → ×8) mais le niveau est plus dur. En « Auto », chaque joueur joue la cup qui lui rapporte le plus à son niveau. Pour monter : meilleure note, matériel de la salle, entraînement, alchimie et coach. PR de base par place :</p><div>${U.V.prTable.map(([pl, x]) => `<span>Top ${N(pl)}</span><b>${N(x)}</b>`).join('')}</div></details>`;
  }
  const html = s => (game ? gameHTML(s) : listHTML(s));

  // ── Rivale de la semaine ─────────────────────────────────────────────────────────────────────────
  const emblem = (r, w = 46) => `<svg class="rv-emb" viewBox="0 0 48 54" width="${w}" height="${Math.round(w * 1.125)}" aria-hidden="true"><path d="M24 2 L45 9 V28 Q45 44 24 52 Q3 44 3 28 V9Z" fill="${r.c[0]}" stroke="#0d0820" stroke-width="3" stroke-linejoin="round"/><path d="M24 4 L43 10.4 V28 Q43 42.4 24 49.8Z" fill="${r.c[1]}" opacity=".6"/><path d="M8 13 Q15 9 23 7.6" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".55"/><text x="24" y="35" text-anchor="middle" font-size="22">${r.emoji}</text></svg>`;
  const capLook = r => ({ ...A.worker(r.id.length * 7 + r.id.charCodeAt(0), { shirt: r.c[0], shirt2: r.c[1], cap: r.c[0], headset: 1, neon: r.c[0] }) });
  const pct = (a, b) => Math.max(0, Math.min(100, a / Math.max(1, b) * 100));
  // La course : ta ligne en haut, la sienne en bas, l'arrivée à droite
  const race = (r, from) => `<div class="rv-race"><div class="rv-lane me"><i style="${from !== undefined ? `--f:${pct(from, r.goal)}%;` : ''}width:${pct(r.pts, r.goal)}%"></i><b>${N(Math.min(r.pts, 1e9))}</b></div><div class="rv-lane it" style="--c:${r.c[0]}"><i style="width:${pct(r.their, r.goal)}%"></i><b>${N(r.their)}</b></div><span class="rv-goal">🏁 ${N(r.goal)}</span></div>`;
  const rivalNow = s => E.rivalInfo(s, U.now());
  function rivalMini(s) {
    const r = rivalNow(s); if (!r) return '';
    const due = r.due.length, st = due ? 'Récompense à récupérer !' : r.won ? 'Battue ! Nouvelle rivale lundi.' : `Encore ${N(r.goal - r.pts)} points · fin dans ${days(r.end - U.now())}`;
    return `<button class="rv-mini${due ? ' due' : ''}" data-open="events" data-arg="rivale" style="--a:${r.c[0]};--b:${r.c[1]}">${emblem(r, 42)}<span><small>Rivale de la semaine</small><b>${esc(r.name)}</b>${race(r)}<small>${esc(st)}</small></span></button>`;
  }
  function rivalHTML(s) {
    const r = rivalNow(s), t = U.now();
    if (!r) return '<div class="tp-empty"><b>Ta première rivale arrive bientôt</b><small>Finis le tuto et joue un tournoi : une orga à battre t\'attendra chaque semaine.</small></div>';
    const due = r.due[0], last = s.rivalLast, lastR = last && E.RIVALS.find(x => x.id === last.id), n = r.rec.streak + (r.won ? 0 : 1);
    const say = r.won ? 'Bien joué. On reviendra plus forts.' : r.pts === 0 ? r.say : r.pts < r.their ? 'Alors, on traîne ?' : 'Profite, ça ne va pas durer.';
    const rw = x => `${E.packOf(x.pack).name} + ${x.gems} 💎`;
    return `<div class="rv-hero" style="--a:${r.c[0]};--b:${r.c[1]}">${emblem(r, 74)}<div><small>Rivale de la semaine</small><b>${esc(r.name)}</b><span>${r.won ? 'Battue !' : `Fin dans ${days(r.end - t)}`}</span></div></div>
      <div class="rv-cap">${A.portrait({ ...capLook(r), bg: r.c[1] }, 54)}<p><b>${esc(r.cap)}</b><span>${esc(say)}</span></p></div>
      ${due ? `<button class="tp-big gold" id="rv-claim"><span>Récupérer ta récompense<small>${esc(rw(E.rivalReward(due.n)))}</small></span><b>🎁</b></button>` : ''}
      <div class="rv-box"><div class="rv-legend"><span class="me">Toi</span><span class="it" style="--c:${r.c[0]}">${esc(r.name)}</span></div>${race(r)}
        <p>${r.won ? 'Tu es arrivé le premier. Une nouvelle rivale arrive lundi.' : `Arrive à <b>${N(r.goal)}</b> points avant elle : chaque tournoi en rapporte, selon ta place.`}</p></div>
      ${r.won || !E.readyTeams(s, t).length ? '' : `<button class="tp-big gold" id="tp-playall"><span>Tout jouer<small>${plural(E.readyTeams(s, t).length, 'équipe prête', 'équipes prêtes')}</small></span><b>${I('cup')}</b></button>`}
      <h4>Points par tournoi</h4><div class="rv-pts">${[['p1', '1er'], ['p10', 'Top 10'], ['p100', 'Top 100'], ['p1k', 'Top 1 000'], ['', 'Autre']].map(([c, l], k) => `<span><i class="tp-fnbadge ${c}">+${E.DUEL_PTS[k]}</i><small>${l}</small></span>`).join('')}</div>
      <p class="tp-note">Jeux d'équipe : même principe, selon le tour atteint. Seul ton meilleur joueur compte dans chaque tournoi.</p>
      <h4>Récompenses</h4><div class="rv-rew">${[1, 2, 3, 4].map(k => { const x = E.rivalReward(k); return `<div class="${k === Math.min(4, n) && !r.won ? 'cur' : ''}${k <= r.rec.streak && (k < 4 || r.rec.streak >= 4) ? ' done' : ''}"><small>${k === 4 ? '4e et plus' : k === 1 ? '1re battue' : `${k} d'affilée`}</small>${U.packArt(E.packOf(x.pack), 'sm')}<b>+${x.gems} ${I('gem')}</b></div>`; }).join('')}</div>
      <p class="tp-note"><span>Série en cours : ${plural(r.rec.streak, 'rivale battue', 'rivales battues')}.</span> <span>Chaque victoire d'affilée rend la suivante plus forte, et mieux récompensée.</span> <span>Elle s'adapte à ton orga et à ton rythme : si tu progresses, elle progresse aussi.</span></p>
      ${lastR ? `<p class="tp-note">Semaine dernière : ${esc(lastR.name)}, ${last.won ? 'battue' : 'perdu'} (${N(last.pts)} / ${N(last.goal)}).</p>` : ''}`;
  }
  async function claimRival() {
    const r = await U.call({ type: 'rivalclaim' }); if (!r) return;
    const x = r.result, who = E.RIVALS.find(v => v.id === x.id) || {};
    U.track('rival', { k: 'claim', n: x.n }); U.boom(); U.S('top1');
    toast(`🏆 ${who.name} : +${x.gems + (x.pack.full ? x.pack.gems : 0)} 💎`, 'success');
    $('tg-cupres').classList.add('hidden');
    if (x.pack.cards.length) { U.closePanel(); window.K13Pack.open({ pack: E.packOf(x.pack.pack), cards: x.pack.cards, S: U.S, again: null, title: `🏆 Rivale battue<small>${esc(who.name || '')}</small>`, onTeam: b => window.K13Squad && window.K13Squad.open(b && b.game) }); } else U.renderPanel(true);
  }

  // ── Event du soir ────────────────────────────────────────────────────────────────────────────────
  function eventHTML(s) {
    const t = U.now(), ev = E.eventInfo(t), X = U.V.event || {}, th = ev.theme;
    const me = X.day === ev.day ? X.me : null, top = X.day === ev.day ? X.top || [] : [], pend = X.pending || [], left = E.EVENT_PLAYS - E.evPlays(s, ev.day), np = E.eventPlayers(s).length;
    const status = ev.live
      ? `<div class="tp-evlive"><i class="tp-evdotlive"></i><b>EN DIRECT</b><span>Fin dans <b id="ev-left">${U.hm(ev.end - t)}</b></span></div>`
      : `<div class="tp-evsoon"><span>Prochain event</span><b id="ev-left">${t < ev.start ? U.hm(ev.start - t) : '—'}</b><small>Tous les soirs à 18 h 30 (heure de Paris), pendant 1 h</small></div>`;
    const emo = ['✨', '💸', '⚔️', '👑', '🔥', '🚀', '🏆'][E.EVENT_THEMES.indexOf(th)] || '🔥';
    return `<div class="tp-evhero"><span class="tp-evemo">${emo}</span><div><b>${esc(th)}</b><small><span>Chaque soir, une cup spéciale : 1 h pour grimper au classement.</span> <span>Top 1 : un Pack Légende.</span></small></div></div>
      ${status}
      ${pend.length ? `<button class="tp-big gold tp-evclaim" id="tp-evclaim"><span>🎁 Récupérer ta récompense d'event</span><b>${pend.length > 1 ? `${pend.length} events` : 'Prête'}</b></button>` : ''}
      ${ev.live ? (np ? `<div class="pg-btns"><button class="tp-big gold" data-event="all" ${left > 0 ? '' : 'disabled'}><span>${left > 0 ? 'Jouer toutes les manches' : 'Manches terminées'}<small>${plural(np, 'joueur', 'joueurs')} · gratuit</small></span><b>${left > 0 ? left : '✓'}</b></button>${left > 1 ? '<button class="tp-big" data-event="one"><span>1 manche</span></button>' : ''}</div>` : '<p class="tp-note tp-warn">Il te faut une équipe au complet pour jouer l\'event. <a href="#" data-open="cup">Compléter une équipe</a></p>') : ''}
      <div class="tp-evme"><div><b>${me ? `#${N(me.rank)}` : '—'}</b><small>ta place${X.total ? ` sur ${N(X.total)}` : ''}</small></div><div><b>${me ? N(me.points) : 0}</b><small>points</small></div><div><b>${ev.live || left < E.EVENT_PLAYS ? `${E.EVENT_PLAYS - left}/${E.EVENT_PLAYS}` : `${E.EVENT_PLAYS}`}</b><small>manches</small></div></div>
      <h4>Récompenses</h4>
      <div class="tp-evrw">${(X.rewards || E.EVENT_REWARDS.map(r => ({ rank: r.rank === Infinity ? null : r.rank, label: r.label }))).map(r => `<div><b>${r.rank ? (r.rank === 1 ? '🥇 1er' : `Top ${N(r.rank)}`) : 'Tout le monde'}</b><span>${esc(r.label)}</span></div>`).join('')}</div>
      <h4>Classement du soir</h4>
      <div class="tp-evtop">${top.map((x, n) => `<div class="${x.me ? 'me' : ''}"><b>${n + 1}</b><span>${esc(x.name)}</span><b>${N(x.points)}</b></div>`).join('') || '<p class="tp-note">Personne n\'a encore joué ce soir.</p>'}</div>
      <p class="tp-note"><span>${E.EVENT_PLAYS} manches gratuites par soir : tous les joueurs de tes équipes complètes jouent ensemble, tous jeux confondus.</span> <span>Points de chaque joueur : top 1 = 120, top 10 = 60, top 100 = 30, top 1000 = 15, sinon 8.</span></p>`;
  }

  // ── Résultats ────────────────────────────────────────────────────────────────────────────────────
  // Une couleur par niveau de place, la même partout (et le même barème de points pour la rivale)
  const cls = (place, of) => ['p1', 'p10', 'p100', 'p1k', ''][E.DUEL_PTS.indexOf(E.duelPoints(place, of))];
  const short = n => (n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 9950 ? 1 : 0).replace('.', ',').replace(',0', '')}k`);
  const badge = (pl, of, showOf) => `<i class="tp-fnbadge ${cls(pl, of)}">#${N(pl)}${showOf ? `<small>/${of}</small>` : ''}</i>`;
  const RND = n => (n === 1 ? 'Finale' : n === 2 ? 'Demies' : n === 3 ? 'Quarts' : `1/${Math.pow(2, n - 1)}`);
  const path = m => (m.format === 'bracket' ? `<div class="tp-bracket">${m.rounds.map(x => `<span class="${x.won ? 'w' : 'l'}"><small>${RND(x.r)}</small><b>${x.score}</b></span>`).join('')}</div>` : m.format === 'league' ? `<div class="tp-bracket">${m.rounds.slice(1).map(x => `<span class="${x.won ? 'w' : 'l'}"><small>M${x.m}</small><b>${WL[x.won ? 0 : 1]}</b></span>`).join('')}</div>` : '');
  // Tout ce qu'un jeu a rapporté : un « ticket » = un tournoi (sa meilleure place), et le bilan de chaque joueur
  function sum(gr) {
    const g = E.gameOf(gr.game), by = {}, tk = [], add = (p, name, place, of, pr, usd, total) => { const o = by[p] = by[p] || { p, name, n: 0, best: Infinity, of, pr: 0, usd: 0, wins: 0 }; o.n++; if (place < o.best) { o.best = place; o.of = of; } o.pr += pr; o.usd += usd; o.total = total; if (place === 1) o.wins++; };
    let list;
    if (gr.rounds) {
      list = gr.rounds.flat();
      for (const rd of gr.rounds) { rd.forEach(x => add(x.p, x.name, x.place, x.players, x.pr, x.prize, x.prTotal)); tk.push({ place: rd[0].place, of: rd[0].players, name: rd[0].cupName, mult: rd[0].mult, rows: rd.map(x => ({ name: x.name, place: x.place, of: x.players, pr: x.pr, prize: x.prize })), best: rd[0], round: rd }); }
    } else {
      list = gr.matches;
      for (const m of gr.matches) {
        for (const w of m.who) add(w.p, w.name, m.place, m.teams, m.pr, Math.round(m.prize / m.who.length), w.prTotal);
        const row = { name: g.size === 1 ? m.players[0] : m.teamName, place: m.place, of: m.teams, pr: m.pr, prize: m.prize }, last = tk[tk.length - 1];
        if (last && last.k === m.tk && m.tk !== undefined || (last && gr.one && g.size === 1)) { last.rows.push(row); last.all.push(m); if (m.place < last.place) { last.place = m.place; last.best = m; } } else tk.push({ k: m.tk, place: m.place, of: m.teams, name: m.cupName, mult: m.mult, rows: [row], best: m, all: [m] });
      }
    }
    const T = k => list.reduce((t, x) => t + (x[k] || 0), 0), top = tk.reduce((a, x) => (x.place < a.place || (x.place === a.place && x.mult > a.mult) ? x : a), tk[0]);
    // PR : celui de chaque joueur (en équipe, chacun touche le PR du tournoi)
    return { g, team: gr.team, tk, top, players: Object.values(by).sort((a, b) => a.best - b.best), pr: Object.values(by).reduce((t, o) => t + o.pr, 0), usd: T('prize'), coins: T('coins'), fans: T('fans'), wins: tk.filter(x => x.place === 1).length };
  }
  const prs = (s, t) => s.players.map(p => E.prOf(p, t));
  const evo = d => (d ? `<i class="rs-evo ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'} ${N(Math.abs(d))}</i>` : '');
  const chips = (x, d0 = 0) => `<div class="rs-chips">${x.tk.map((k, i) => `<i class="tp-fnbadge ${cls(k.place, k.of)}" style="--d:${(d0 + i * 0.05).toFixed(2)}s">${k.place === 1 ? '🏆' : '#'}${short(k.place)}</i>`).join('')}</div>`;
  const playersHTML = (x, st) => `<div class="tp-fnplayers">${x.players.map(o => { const p = st.players[o.p]; return `<div class="tp-fnp">${p ? A.portrait({ ...U.lookOf(st, p), bg: 'transparent' }, 40) : '<i></i>'}<span><b>${esc(o.name)}</b><small>${plural(o.n, 'tournoi', 'tournois')}${o.wins ? ` · ${plural(o.wins, 'titre', 'titres')}` : ''}</small><small class="tp-fntot"><span>${E.prFmt(o.total)} PR</span>${evo(o.d)}</small></span>${badge(o.best, o.of, x.g.format !== 'cups')}<span class="tp-fnv"><b>+${N(o.pr)}</b><small>PR</small></span></div>`; }).join('')}</div>`;
  const detailHTML = x => x.tk.map((k, i) => `<div class="tp-fnround"><div class="tp-fnrh"><b>Tournoi ${i + 1}</b><small><span>${esc(k.name)}</span> · ${mult(k.mult)}</small></div>${x.g.format === 'bracket' || x.g.format === 'league' ? path(k.best) : ''}${k.rows.map(r => `<div class="tp-fnrow">${badge(r.place, r.of, x.g.format !== 'cups')}<span>${esc(r.name)}</span><span>+${N(r.pr)} PR</span><span class="usd">${r.prize ? E.usd(r.prize) : '—'}</span></div>`).join('')}</div>`).join('');
  function countUp(el, to, fmt, ms) { if (!el) return; const t0 = performance.now(); const f = () => { if (!el.isConnected) return; const q = Math.min(1, (performance.now() - t0) / ms); el.textContent = fmt(to * (1 - Math.pow(1 - q, 3))); if (q < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }
  const gains = () => `<div class="tp-fngains"><div>${I('pr')}<b id="fn-pr">0</b><small>PR</small></div><div>${I('usd')}<b id="fn-usd">$0</b><small>earnings</small></div><div>${I('coin')}<b id="fn-coin">0</b><small>pièces</small></div><div>❤️<b id="fn-fans">0</b><small>fans</small></div></div>`;
  function rivalStrip(rv, st) {
    const r = rv && rivalNow(st); if (!r || !rv.gained) return '';
    if (rv.now) return `<div class="rs-rival won" style="--a:${r.c[0]};--b:${r.c[1]}">${emblem(r, 46)}<span><b>${esc(r.name)} : battue !</b><small>Tu as atteint ${N(r.goal)} points avant elle.</small></span><button class="tp-btn gold" id="rv-claim">🎁 Récompense</button></div>`;
    return `<div class="rs-rival" style="--a:${r.c[0]};--b:${r.c[1]}">${emblem(r, 40)}<span><b>${r.won ? `${esc(r.name)} : déjà battue` : `Contre ${esc(r.name)}`}</b>${race(r, rv.pts - rv.gained)}</span><em>+${N(rv.gained)}</em></div>`;
  }
  // Écran unique : un seul jeu (sa meilleure place en grand) ou tous les jeux (une ligne par jeu)
  function show(games, r, o = {}) {
    const box = $('tg-cupres'), st = r.state, L = games.map(sum).map(x => { for (const p of x.players) p.d = o.before ? Math.round(p.total - (o.before[p.p] || 0)) : 0; return x; }), one = L.length === 1 ? L[0] : null, T = k => L.reduce((t, x) => t + x[k], 0), n = L.reduce((t, x) => t + x.tk.length, 0);
    const best = L.reduce((a, x) => (E.duelPoints(x.top.place, x.top.of) > E.duelPoints(a.top.place, a.top.of) ? x : a), L[0]), wins = T('wins'), pts = E.duelPoints(best.top.place, best.top.of);
    const title = pts === 25 ? (one ? 'VICTOIRE !' : plural(wins, 'TITRE GAGNÉ !', 'TITRES GAGNÉS !')) : pts === 15 ? 'GROS PARCOURS' : pts === 10 ? 'BIEN JOUÉ' : pts === 6 ? 'PAS MAL' : 'ÇA VIENDRA';
    const again = o.again || (one && r.result.one && E.teamTk(st, one.team, r.now) > 0 ? `<button class="tp-big" data-play="${one.team}" data-one="1"><span>Rejouer</span></button>` : '');
    const news = U.news(); // paliers de PR et badges gagnés pendant ces tournois
    box.classList.add('fn');
    box.innerHTML = `<div class="tp-fn rs ${cls(best.top.place, best.top.of)}${one ? '' : ' all'}" style="--c:${one ? one.g.color : '#ffd23f'}">
      <div class="tp-fnhead"><small>${o.head || (one ? `${one.g.emoji} ${esc(one.g.name)} · ${plural(n, 'tournoi', 'tournois')}` : `${plural(L.length, 'jeu', 'jeux')} · ${plural(n, 'tournoi', 'tournois')}`)}</small>
        ${one ? `<div class="tp-fnplace"><span>#</span>${N(one.top.place)}${one.g.format !== 'cups' ? `<em>/${one.top.of}</em>` : ''}</div>` : ''}<b class="tp-fntitle">${title}</b>${one ? `<small>${n > 1 ? '<span>Meilleure place</span> · ' : ''}<span>${esc(one.top.name)}</span></small>` : ''}</div>
      ${gains()}
      <div class="tp-fnscroll">${news.length ? `<div class="rs-news"><i>🎉</i><div>${news.map(x => `<span>${esc(x).replace(/🪙/gu, I('coin')).replace(/💎/gu, I('gem'))}</span>`).join('')}</div></div>` : ''}${o.banner ? `<div class="tp-evgain">${o.banner}</div>` : ''}${rivalStrip(r.result.rival, st)}
        ${one ? `${one.tk.length > 1 ? `<h4>Tes tournois</h4>${chips(one)}` : ''}<h4>Tes joueurs</h4>${playersHTML(one, st)}
          ${one.tk.length > 1 ? `<details class="rs-more"><summary>Tournoi par tournoi</summary>${detailHTML(one)}</details>` : detailHTML(one)}`
        : L.map((x, i) => `<details class="rs-game" style="--c:${x.g.color};--d:${(i * 0.22).toFixed(2)}s"><summary><div class="rs-gh"><span>${x.g.emoji}</span><b>${esc(x.g.name)}</b><em>+${N(x.pr)} PR</em></div>${chips(x, i * 0.22 + 0.1)}</summary>${playersHTML(x, st)}${detailHTML(x)}</details>`).join('')}
        ${L.some(x => x.players.some(p => p.d < 0)) ? `<p class="tp-note">Le PR d'un joueur = ses ${E.PR_CUPS} derniers tournois. Quand un vieux bon résultat s'efface, son total peut baisser ▼.</p>` : ''}
      </div>
      <div class="tp-fnbtns${again ? ' two' : ''}">${again}<button class="tp-big gold" data-cupok="1"><span>Continuer</span></button></div></div>`;
    const ms = one ? 900 : 400 + L.length * 260;
    countUp($('fn-pr'), T('pr'), v => `+${N(v)}`, ms); countUp($('fn-usd'), T('usd'), v => E.usd(Math.round(v)), ms); countUp($('fn-coin'), T('coins'), v => `+${F(v)}`, ms); countUp($('fn-fans'), T('fans'), v => `+${N(Math.round(v))}`, ms);
    if (!one) L.forEach((_, i) => setTimeout(() => U.S('tick', i * 4), i * 220 + 100));
    if (news.length) setTimeout(() => U.S('notify'), 900); U.S(pts === 25 ? 'top1' : pts >= 10 ? 'win' : 'lose'); if (pts >= 15 || r.result.rival?.now) U.boom();
  }

  // ── Lancer ───────────────────────────────────────────────────────────────────────────────────────
  // Ce que la scène doit raconter : le meilleur tournoi de la série
  function story(x, s0) {
    const k = x.top, mate = (id, place) => { const p = s0.players[id]; return { id, name: p.name, look: U.lookOf(s0, p), ...(place ? { place } : {}) }; }, pts = E.duelPoints(k.place, k.of);
    const d = { place: k.place, of: k.of, cls: cls(k.place, k.of), good: pts >= 10, stamp: k.place === 1 ? (x.g.format === 'cups' ? 'TOP 1' : 'CHAMPIONS') : `#${N(k.place)}` };
    if (k.round) d.mates = k.round.slice(0, 5).map(m => mate(m.p, m.place));
    else if (x.g.format === 'lobby') d.mates = k.all.map(m => mate(m.who[0].p, m.place));
    else { d.mates = k.best.who.map(w => mate(w.p)); d.rounds = x.g.format === 'league' ? k.best.rounds.slice(1) : k.best.rounds; }
    return d;
  }
  // team absent = toutes les équipes prêtes ; one = un seul tournoi
  async function play(team, one) {
    if (busy || !U.V) return;
    const s0 = U.live(), t = U.now(), ready = team === undefined ? E.readyTeams(s0, t) : [team], box = $('tg-cupres');
    if (!ready.length || !E.teamTk(s0, ready[0], t)) { const nx = E.nextTicketAt(s0, t); if (team !== undefined && !E.fullTeam(s0, team) || !nx) { U.soft(team === undefined ? 'Complète d\'abord une équipe pour jouer.' : `Équipe incomplète : ${missTxt(E.fillPlan(s0, team)).toLowerCase()} pour jouer.`); return U.openPanel('cup'); } return U.soft(`Prochain ticket dans ${U.mins(nx - t)}`); }
    busy = true;
    try {
      U.closePanel();
      if (ready.length > 1) {
        // Tous les jeux : pas d'attente, un récap où tout tombe ligne par ligne
        box.classList.add('fn'); box.innerHTML = `<div class="tp-fn rs-load"><div><b>EN GAME</b><small>${plural(ready.length, 'équipe', 'équipes')} en jeu</small><div class="rs-lg">${ready.map((ti, k) => { const g = E.teamGame(s0, ti); return `<span style="--c:${g.color};--k:${k}">${g.emoji}</span>`; }).join('')}</div></div></div>`;
        box.classList.remove('hidden'); U.S('cup');
        const [r] = await Promise.all([U.call({ type: 'play' }), sleep(650)]);
        if (!r) return box.classList.add('hidden');
        U.track('play', { n: r.result.games.length, t: r.result.games.reduce((a, g) => a + g.played, 0) });
        return show(r.result.games, r, { before: prs(s0, t) });
      }
      const ti = ready[0], g = E.teamGame(s0, ti), v = teamView(s0, g, t), rv = rivalNow(s0);
      const m = window.K13Match.open(box, { game: g, title: E.cupName(v.cup.id, g.id), mates: v.pl.map(p => ({ id: s0.players.indexOf(p), name: p.name, look: U.lookOf(s0, p) })), opp: rv && !rv.won ? rv.name : null });
      const [r] = await Promise.all([U.call({ type: 'play', team: ti, one: !!one }), sleep(window.K13Match.on() ? 0 : 500)]);
      if (!r) { m.stop(); return box.classList.add('hidden'); }
      r.result.one = !!one; if (one) r.result.games[0].one = true;
      const x = sum(r.result.games[0]), t0 = performance.now(), before = prs(s0, t);
      U.track('play', { g: g.id, t: r.result.games[0].played, best: x.top.place });
      await m.run(story(x, s0));
      if (window.K13Match.on() && performance.now() - t0 < 1500) U.track('match_skip', { g: g.id });
      show(r.result.games, r, { before });
    } finally { busy = false; }
  }
  // Event du soir : une manche ou toutes, avec tous les joueurs
  async function playEvent(all) {
    if (busy) return; busy = true;
    try {
      const box = $('tg-cupres'), s0 = U.live(); U.closePanel();
      const m = window.K13Match.open(box, { game: E.gameOf('dropzone'), title: E.eventInfo(U.now()).theme, card: 'EVENT DU SOIR', mates: E.eventPlayers(s0).slice(0, 5).map(id => ({ id, name: s0.players[id].name, look: U.lookOf(s0, s0.players[id]) })) });
      const [r] = await Promise.all([U.call({ type: 'event', all }), sleep(window.K13Match.on() ? 0 : 500)]);
      if (!r) { m.stop(); return box.classList.add('hidden'); }
      const X = r.result; U.track('event_cup', { pts: X.evPoints, left: X.evLeft });
      const gr = { game: 'dropzone', team: 0, rounds: X.rounds, played: X.rounds.length }, x = sum(gr);
      await m.run(story(x, s0));
      show([gr], r, { before: prs(s0, r.now), head: `🔥 ${esc(E.eventInfo(r.now).theme)} · ${plural(X.rounds.length, 'manche', 'manches')}`, banner: `🔥 +${N(X.evPoints)} points d'event${r.event?.me ? ` · tu es ${r.event.me.rank === 1 ? '1er' : `${N(r.event.me.rank)}e`}` : ''}`,
        again: X.evLeft > 0 ? `<button class="tp-big" data-event="one"><span>Encore 1 manche</span><b>${X.evLeft}</b></button>` : '<button class="tp-big" data-open="events" data-arg="event"><span>Classement</span></button>' });
    } finally { busy = false; }
  }

  // ── Liens avec le jeu ────────────────────────────────────────────────────────────────────────────
  function click(t, d) {
    if (t.id === 'tp-playall') { play(); return true; }
    if (d.pfill !== undefined) { fill(Number(d.pfill)); return true; }
    if (d.play !== undefined) { play(Number(d.play), d.one !== undefined); return true; }
    if (d.event) { playEvent(d.event === 'all'); return true; }
    if (d.pgame !== undefined) { game = d.pgame || null; U.renderPanel(true); $('tg-mbody').scrollTop = 0; return true; }
    if (t.id === 'rv-claim') { t.disabled = true; claimRival().finally(() => { t.disabled = false; }); return true; }
    return false;
  }
  function sig(kind, s) {
    const t = U.now(), tk = (s.teams || []).map((x, k) => [E.teamPlayers(s, k).length, E.tickets(x, t).n]), res = (s.bench || []).length;
    if (kind === 'cup') return [game, res, tk, s.players.map(p => [p.name, p.team, p.stats.cups, p.train]), s.teams.map((_, k) => [E.brokenOf(s, k)?.id, E.roomPts(s, k)]), s.rival && [s.rival.pts, s.rival.won, (s.rivalDue || []).length], Math.floor((E.nextTicketAt(s, t) || 0) / 6e4)];
    if (kind === 'event') { const ev = E.eventInfo(t); return [ev.live, ev.day, JSON.stringify(U.V.event?.top), U.V.event?.me, U.V.event?.pending, E.evPlays(s, ev.day), E.eventPlayers(s).length]; }
    return [s.rival, s.rivalDue, tk.map(x => x[1] > 0)];
  }
  window.K13Play = {
    init(u) { U = u; }, html, event: eventHTML, rival: rivalHTML, sig, click, play, playEvent, claimRival, emblem,
    open(g) { game = g && E.GAMES.some(x => x.id === g) ? g : null; }, get game() { return game; }, _show: show, _sum: sum,
  };
}());
