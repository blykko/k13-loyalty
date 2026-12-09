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

function createGrinders({ store, config, guild, now = () => new Date() }) {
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

  return {
    game, score,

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
      const link = channelId && guildId ? `https://discord.com/channels/${guildId}/${channelId}` : '';
      const dm = config.render(`grinder.dm.${l}`, { membre: member.name, jeu: g.label, lien: link });
      return { member, game: g, welcome, dm };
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
    inactiveDm(memberId, gameId, days) {
      const g = game(gameId);
      return config.render('grinder.inactive.dm', { membre: `<@${memberId}>`, jours: days, absences: g.absences ? `<#${g.absences}>` : '#absences' });
    },
    tierLabel,
  };
}

module.exports = { createGrinders };
