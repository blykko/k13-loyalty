'use strict';
/**
 * Grinders K13 (Fortnite, Brawl Stars) : validation, activité, classement hebdo, paliers proposés au staff,
 * alertes de décrochage. Le serveur Discord est vu à travers un adaptateur `guild` (voir discord-adapter.js)
 * pour pouvoir tester sans Discord.
 */
const T = require('../time');
const { GAMES } = require('./defaults');

const D = 86400e3;
const iso = d => new Date(d).toISOString();

function createGrinders({ store, config, guild, loyalty = { reward: () => false, isLinked: () => false }, jersey = null, now = () => new Date() }) {
  const S = () => config.settings();

  function game(g) {
    const s = S();
    if (g === 'fortnite') return { id: g, label: GAMES[g], role: s.roles.grinderFortnite, tiers: s.roles.tiersFortnite, absences: s.channels.absencesFortnite };
    if (g === 'brawlstars') return { id: g, label: GAMES[g], role: s.roles.grinderBrawl, tiers: s.roles.tiersBrawl, absences: s.channels.absencesBrawl };
    throw new Error(`Jeu inconnu : ${g}`);
  }
  const score = a => {
    const s = S().grind;
    return Math.round((a.vocal / 3600) * s.scoreVocalHour + a.messages * s.scoreMessage);
  };
  // Palier actuel = plus haut rôle de palier détenu (1 = premier palier, 0 = aucun)
  const tierOfMember = (m, g) => g.tiers.reduce((t, r, i) => (m.roles.has(r) ? i + 1 : t), 0);
  const tierLabel = (g, n) => (n ? `palier ${n}${g.tiers[n - 1] ? ` (<@&${g.tiers[n - 1]}>)` : ''}` : 'aucun palier');

  // Lundi (heure de Paris) de la semaine d'une date
  const weekOf = d => {
    const day = T.parisDate(new Date(d)), noon = new Date(`${day}T12:00:00Z`);
    return T.parisDate(new Date(+noon - ((noon.getUTCDay() + 6) % 7) * D));
  };
  const prevWeek = w => T.parisDate(new Date(+new Date(`${w}T12:00:00Z`) - 7 * D));
  // Série : semaines validées d'affilée en remontant depuis `from`
  const streakFrom = (id, g, from) => {
    const done = new Set(store.weeksOf(id, g).map(w => w.week));
    let n = 0, w = from;
    while (done.has(w)) { n++; w = prevWeek(w); }
    return n;
  };
  const bar = (v, max, len = 10) => { const f = Math.max(0, Math.min(len, Math.round((v / (max || 1)) * len))); return `${'▰'.repeat(f)}${'▱'.repeat(len - f)}`; };

  return {
    game, score, weekOf, bar,

    // Validation par le staff (/grinder ou bouton de candidature)
    async accept({ memberId, gameId, lang = 'fr', channelId = null, guildId = '' }) {
      const g = game(gameId);
      if (!g.role) throw new Error(`Aucun rôle grinder ${g.label} configuré.`);
      const member = await guild.member(memberId);
      if (!member) throw new Error('Membre introuvable sur le serveur.');
      await guild.addRole(memberId, g.role);
      store.upsertTier(memberId, g.id, { updated_at: iso(now()) });
      const l = lang === 'en' ? 'en' : 'fr';
      const welcome = config.render(`grinder.welcome.${g.id}.${l}`, { membre: `<@${memberId}>` });
      const lb = S().channels.grindLeaderboard;
      const link = channelId && guildId ? `https://discord.com/channels/${guildId}/${channelId}` : lb ? `<#${lb}>` : '';
      const dm = config.render(`grinder.dm.${l}`, { membre: member.name, jeu: g.label, lien: link });
      // MP : bienvenue + K13 Loyalty (points chaque semaine) + maillot (si les commandes sont ouvertes)
      const extra = [loyalty.isLinked?.(memberId) ? null : config.text('grinder.loyalty')].filter(Boolean);
      const dmPayload = { content: [dm, ...extra].join('\n\n'), ...(await this.push(memberId, 'grinder-accepte', { embed: true })) };
      const welcomePayload = { content: welcome, allowedMentions: { users: [memberId] }, components: jersey ? jersey.buttons('grinder-accueil') : [] };
      return { member, game: g, welcome, dm, dmPayload, welcomePayload };
    },

    // Mise en avant du site et du maillot dans un message (rien de plus si déjà acheteur ou commandes fermées)
    async push(memberId, source, { embed = false, site = true } = {}) {
      if (!jersey) return { components: [] };
      const owns = jersey.live() ? await jersey.owns(memberId) : true;
      const e = embed && !owns ? jersey.embed() : null;
      return { embeds: e ? [e] : [], components: jersey.buttons(source, { jersey: !owns, site }) };
    },

    // Activité des grinders d'un jeu sur `days` jours (du plus actif au moins actif)
    async report(gameId, days = 7) {
      const g = game(gameId);
      const members = await guild.membersWithRole(g.role);
      const to = T.parisDate(now()), from = T.parisDate(new Date(+now() - (days - 1) * D));
      const act = store.activityBetween(from, to, members.map(m => m.id));
      return members.map(m => {
        const a = act.get(m.id);
        return { id: m.id, name: m.name, messages: a.messages, vocal: a.vocal, score: score(a), last: store.lastActive(m.id), tier: tierOfMember(m, g) };
      }).sort((a, b) => b.score - a.score || b.vocal - a.vocal);
    },

    // Paliers : propose au staff une montée d'un palier quand le score sur 30 jours dépasse le seuil
    async tierProposals(gameId) {
      const g = game(gameId), th = S().grind.tierThresholds;
      const rows = await this.report(gameId, 30);
      const out = [];
      for (const r of rows) {
        if (r.tier >= g.tiers.length) continue;
        const next = r.tier + 1;
        const need = th[next - 1] ?? th[th.length - 1];
        if (!r.score || r.score < need) continue;
        const t = store.tierOf(r.id, g.id);
        if (t?.proposed_tier === next && t.proposed_at && now() - new Date(t.proposed_at) < 14 * D) continue;
        store.upsertTier(r.id, g.id, { proposed_tier: next, proposed_at: iso(now()) });
        out.push({ ...r, game: g.id, next, need, label: tierLabel(g, next) });
      }
      return out;
    },
    async promote(memberId, gameId, tier) {
      const g = game(gameId);
      const role = g.tiers[tier - 1];
      if (!role) throw new Error(`Palier ${tier} non configuré pour ${g.label}.`);
      for (const r of g.tiers) if (r !== role) await guild.removeRole(memberId, r).catch(() => {});
      await guild.addRole(memberId, role);
      store.upsertTier(memberId, g.id, { tier, updated_at: iso(now()), proposed_tier: null });
      const member = await guild.member(memberId);
      return { dm: config.render('grinder.tier.dm', { membre: member?.name || '', jeu: g.label, palier: `palier ${tier}` }) };
    },

    // Grinders sans activité depuis X jours, hors absence déclarée récente ; une alerte par période
    async inactive(gameId) {
      const g = game(gameId), s = S().grind;
      const members = await guild.membersWithRole(g.role);
      const limit = T.parisDate(new Date(+now() - s.inactiveDays * D));
      const absent = g.absences ? await guild.recentAuthors(g.absences, new Date(+now() - s.absenceDays * D)) : new Set();
      const out = [];
      for (const m of members) {
        if (absent.has(m.id)) continue;
        const last = store.lastActive(m.id);
        const tier = store.tierOf(m.id, g.id);
        // Référence : dernière activité, sinon validation comme grinder, sinon début du suivi par le bot
        const tracking = store.getKV('community_tracking_since');
        const accepted = tier?.updated_at ? T.parisDate(new Date(tier.updated_at)) : null;
        const ref = [last, accepted, tracking].filter(Boolean).sort().pop() || null;
        if (!ref || ref > limit) continue; // pas assez de recul pour juger
        if (tier?.alerted_at && now() - new Date(tier.alerted_at) < s.inactiveDays * D) continue;
        store.upsertTier(m.id, g.id, { alerted_at: iso(now()) });
        out.push({ id: m.id, name: m.name, last, days: Math.round((now() - new Date(`${ref}T12:00:00Z`)) / D) });
      }
      return out;
    },
    // Fin de semaine : chaque grinder qui atteint l'objectif valide sa semaine → points + série (bonus toutes les X semaines)
    async validateWeek(gameId) {
      const s = S().grind, g = game(gameId);
      const week = weekOf(now());
      const members = await guild.membersWithRole(g.role);
      const act = store.activityBetween(week, T.parisDate(now()), members.map(m => m.id));
      const out = [];
      for (const m of members) {
        const sc = score(act.get(m.id));
        if (sc < s.weeklyMinScore || store.weekDone(m.id, g.id, week)) continue;
        const streak = streakFrom(m.id, g.id, prevWeek(week)) + 1;
        const bonus = s.streakEvery && streak % s.streakEvery === 0 ? s.streakBonus : 0;
        const pts = s.weeklyReward + bonus;
        const paid = pts > 0 && loyalty.reward(m.id, pts, `Semaine grind ${g.label}${bonus ? ` + série de ${streak}` : ''}`);
        store.addWeek(m.id, g.id, week, sc, paid ? pts : 0, iso(now()));
        out.push({ id: m.id, name: m.name, score: sc, streak, bonus, points: paid ? pts : 0, linked: paid });
      }
      return { week, validated: out.sort((a, b) => b.score - a.score), total: members.length };
    },

    // Ma progression : semaine en cours, série, rang, palier suivant
    async me(memberId, gameId) {
      const s = S().grind, g = game(gameId), th = s.tierThresholds;
      const m = await guild.member(memberId);
      if (!m || !g.role || !m.roles.has(g.role)) return null;
      const week = weekOf(now()), today = T.parisDate(now());
      const members = await guild.membersWithRole(g.role);
      const act = store.activityBetween(week, today, members.map(x => x.id));
      const ranking = members.map(x => ({ id: x.id, sc: score(act.get(x.id)) })).sort((a, b) => b.sc - a.sc);
      const mine = act.get(memberId), weekScore = score(mine);
      const doneThisWeek = !!store.weekDone(memberId, g.id, week) || weekScore >= s.weeklyMinScore;
      const streak = streakFrom(memberId, g.id, store.weekDone(memberId, g.id, week) ? week : prevWeek(week));
      const month = (await this.report(gameId, 30)).find(r => r.id === memberId) || { score: 0 };
      const tier = tierOfMember(m, g), next = tier < g.tiers.length ? tier + 1 : null;
      const need = next ? th[next - 1] ?? th[th.length - 1] : null;
      const weeks = store.weeksOf(memberId, g.id);
      return {
        game: g.label, weekScore, min: s.weeklyMinScore, done: doneThisWeek, rank: ranking.findIndex(r => r.id === memberId) + 1, of: ranking.length,
        streak, nextBonusIn: s.streakEvery ? s.streakEvery - (streak % s.streakEvery) : null, streakBonus: s.streakBonus, weeklyReward: s.weeklyReward,
        vocal: mine.vocal, messages: mine.messages, tier, next, need, monthScore: month.score, weeksValidated: weeks.length,
        pointsEarned: weeks.reduce((t, w) => t + (w.points || 0), 0), bar, linked: loyalty.isLinked ? !!loyalty.isLinked(memberId) : null,
      };
    },

    inactiveDm(memberId, gameId, days) {
      const g = game(gameId);
      return config.render('grinder.inactive.dm', { membre: `<@${memberId}>`, jours: days, absences: g.absences ? `<#${g.absences}>` : '#absences' });
    },
    tierLabel,
  };
}

module.exports = { createGrinders };
