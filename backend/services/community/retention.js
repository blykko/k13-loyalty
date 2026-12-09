'use strict';
/**
 * Arrivées, départs, activité et rétention : enregistrement des événements du serveur et calcul des
 * statistiques (admin onglet Communauté, commande /stats, graphiques).
 */
const T = require('../time');

const H = 3600e3, D = 24 * H;
const iso = d => new Date(d).toISOString();
const day = d => T.parisDate(new Date(d));
const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : null);

function createRetention({ store, now = () => new Date() }) {
  return {
    // ── Enregistrement ──────────────────────────────────────────────────────
    recordMessage(discordId) { store.addActivity(discordId, T.parisDate(now()), { messages: 1 }); },
    recordVocal(discordId, seconds) { if (seconds > 0) store.addActivity(discordId, T.parisDate(now()), { vocal: Math.round(seconds) }); },

    onJoin({ discordId, joinedAt, accountCreated, inviterId = null, inviteCode = null }) {
      store.addEvent({ discord_id: discordId, type: 'join', at: iso(joinedAt || now()), account_created: accountCreated ? iso(accountCreated) : null, inviter_id: inviterId, invite_code: inviteCode });
    },
    // joinedAt : date d'arrivée connue de Discord (sinon celle enregistrée) ; renvoie l'ancienneté en secondes
    onLeave({ discordId, joinedAt = null, wasGrinder = false }) {
      const at = now();
      const join = store.lastJoin(discordId);
      const start = joinedAt ? new Date(joinedAt) : join ? new Date(join.at) : null;
      const tenure = start ? Math.max(0, Math.round((at - start) / 1000)) : null;
      store.addEvent({ discord_id: discordId, type: 'leave', at: iso(at), joined_at: start ? iso(start) : null, tenure_seconds: tenure, was_grinder: wasGrinder, inviter_id: join?.inviter_id || null, path: join?.path || null });
      return tenure;
    },

    // ── Statistiques sur `days` jours ───────────────────────────────────────
    stats({ days = 30, members = null, grinders = null } = {}) {
      const end = now(), start = new Date(end - days * D);
      const events = store.eventsBetween(iso(start), iso(+end + 1));
      const joins = events.filter(e => e.type === 'join'), leaves = events.filter(e => e.type === 'leave');
      // Toutes les sorties après chaque arrivée (même hors période) pour la rétention des cohortes
      const allLeaves = store.eventsBetween(iso(start), iso(new Date(+end + 1)), 'leave');
      const leftAfter = (j, ms) => allLeaves.some(l => l.discord_id === j.discord_id && l.at >= j.at && new Date(l.at) - new Date(j.at) <= ms);
      const cohort = ms => {
        const eligible = joins.filter(j => end - new Date(j.at) >= ms);
        return { eligible: eligible.length, stayed: eligible.filter(j => !leftAfter(j, ms)).length, rate: pct(eligible.filter(j => !leftAfter(j, ms)).length, eligible.length) };
      };

      // Activation : message ou vocal le jour d'arrivée ou le lendemain (jour de Paris)
      const activity = store.activityBetween(day(start), day(end));
      const activeFirstDay = joins.filter(j => {
        const d0 = day(j.at), d1 = day(+new Date(j.at) + D);
        const a = store.activityBetween(d0, d1, [j.discord_id]).get(j.discord_id);
        return a.messages + a.vocal > 0;
      }).length;

      const buckets = [['< 1 h', H], ['< 24 h', D], ['< 7 j', 7 * D], ['< 30 j', 30 * D], ['30 j et +', Infinity]];
      const byTenure = buckets.map(([label, max], i) => ({ label, count: leaves.filter(l => {
        const t = (l.tenure_seconds ?? Infinity) * 1000, min = i ? buckets[i - 1][1] : 0;
        return t >= min && t < max;
      }).length }));

      // Par invitant : arrivées et part partie en moins de 7 jours
      const inviters = new Map();
      for (const j of joins) {
        const k = j.inviter_id || (j.invite_code ? `code:${j.invite_code}` : 'inconnu');
        const r = inviters.get(k) || { key: k, inviterId: j.inviter_id, code: j.invite_code, joins: 0, left7: 0 };
        r.joins++; if (leftAfter(j, 7 * D)) r.left7++;
        inviters.set(k, r);
      }
      const quests = store.questsBetween(iso(start), iso(end));
      const tickets = store.ticketsBetween(iso(start), iso(end));
      const answered = tickets.filter(t => t.first_staff_at);
      const series = [];
      for (let t = +start; t <= +end; t += D) {
        const d = day(t);
        series.push({ date: d, joins: joins.filter(e => day(e.at) === d).length, leaves: leaves.filter(e => day(e.at) === d).length });
      }
      const totals = store.dailyTotals(day(start), day(end));
      return {
        days, from: iso(start), to: iso(end),
        members, grinders,
        joins: joins.length, leaves: leaves.length, net: joins.length - leaves.length,
        leftWithin24h: leaves.filter(l => l.tenure_seconds != null && l.tenure_seconds < 86400).length,
        leftWithin7d: leaves.filter(l => l.tenure_seconds != null && l.tenure_seconds < 7 * 86400).length,
        grinderLeaves: leaves.filter(l => l.was_grinder).length,
        retention: { d1: cohort(D), d7: cohort(7 * D), d30: cohort(30 * D) },
        activation: { active: activeFirstDay, rate: pct(activeFirstDay, joins.length) },
        welcome: { quests: quests.length, applied: quests.filter(q => q.applied).length, later: quests.filter(q => q.path === 'later' && !q.applied).length, completed: quests.filter(q => q.applied).length, chosePath: quests.filter(q => q.applied || q.path === 'later').length },
        paths: [
          { path: 'applied', count: quests.filter(q => q.applied).length },
          { path: 'later', count: quests.filter(q => q.path === 'later' && !q.applied).length },
          { path: 'none', count: quests.filter(q => !q.applied && q.path !== 'later').length },
        ],
        byTenure,
        inviters: [...inviters.values()].sort((a, b) => b.joins - a.joins).slice(0, 15).map(r => ({ ...r, left7Rate: pct(r.left7, r.joins) })),
        activeMembers: activity.size,
        tickets: { created: tickets.length, open: store.openTickets().length, avgFirstResponseHours: answered.length ? Math.round(answered.reduce((s, t) => s + (new Date(t.first_staff_at) - new Date(t.created_at)), 0) / answered.length / H * 10) / 10 : null },
        series,
        activitySeries: totals.map(t => ({ date: t.date, messages: t.messages, vocalHours: Math.round(t.vocal / 360) / 10, members: t.members })),
      };
    },
  };
}

module.exports = { createRetention };
