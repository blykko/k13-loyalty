'use strict';
/**
 * Pronos pendant les cups : X heures avant chaque compétition du planning, un message avec un bouton par
 * réponse (« meilleure place K13 : Top 10 / 50 / 100 / 500 / au-delà ») ; clôture au début de la cup ;
 * résolution automatique quand les tops sont saisis dans le Studio (ou à la main avec /prono resoudre).
 * Bonne réponse = points K13 Loyalty pour les membres dont le compte est lié.
 */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const { PRONO_CHOICES, PRONO_MAX } = require('./defaults');
const { k13Embed, COLORS } = require('./embeds');

const H = 3600e3;
const iso = d => new Date(d).toISOString();
const hhmm = d => new Date(d).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
const dayLabel = d => new Date(d).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' });

function answerFor(place) {
  for (const k of Object.keys(PRONO_MAX)) if (place <= PRONO_MAX[k]) return k;
  return 'plus';
}

function createPronos({ store, config, guild, loyalty, upcomingCups = () => [], resultFor = () => null, openHours = 6, now = () => new Date() }) {
  const S = () => config.settings();

  function buttons(p, disabled = false) {
    const choices = S().pronos.choices.filter(c => PRONO_CHOICES[c]);
    const counts = Object.fromEntries(choices.map(c => [c, 0]));
    for (const v of store.votes(p.id)) if (v.choice in counts) counts[v.choice]++;
    return [new ActionRowBuilder().addComponents(choices.map(c => new ButtonBuilder()
      .setCustomId(`k13c:prono:${p.id}:${c}`).setLabel(`${PRONO_CHOICES[c]} · ${counts[c]}`)
      .setStyle(p.answer === c ? ButtonStyle.Success : ButtonStyle.Secondary).setDisabled(disabled)))];
  }
  const question = p => config.render('prono.question', { cup: p.cup, heure: `${dayLabel(p.starts_at)} à ${hhmm(p.starts_at)}`, points: S().pronos.reward.toLocaleString('fr-FR') });
  // Carte du prono : question, infos, puis statut (ouvert / clôturé / résultat)
  function embed(p, extra = null) {
    const votes = store.votes(p.id).length;
    const status = { open: '🟢 Pronos ouverts jusqu\'au début de la cup', closed: '🔒 Pronos clôturés, résultat après la cup', resolved: '✅ Résultat tombé', cancelled: '🚫 Annulé' }[p.status];
    return k13Embed({
      color: { open: COLORS.turquoise, closed: COLORS.grey, resolved: COLORS.green }[p.status] || COLORS.grey,
      title: `🔮 Prono · ${p.cup}`, intro: question(p),
      sections: [{ icon: '📌', title: 'Infos', lines: [`🕖 Début : ${dayLabel(p.starts_at)} à ${hhmm(p.starts_at)}`, `💎 Bonne réponse : **${S().pronos.reward.toLocaleString('fr-FR')} pts** K13 Loyalty`, `🗳️ ${votes} vote(s)`, status] }],
      outro: extra || undefined, footer: `K13 Esport · prono n°${p.id}`,
    });
  }

  return {
    answerFor,
    async create({ eventId = null, cup, startsAt }) {
      const s = S();
      if (!s.channels.pronos) throw new Error('Aucun salon de pronos configuré.');
      if (eventId != null && store.pronoForEvent(eventId)) return store.pronoForEvent(eventId);
      const id = store.addProno({ event_id: eventId, cup, starts_at: iso(startsAt), channel_id: s.channels.pronos, created_at: iso(now()) });
      const p = store.prono(id);
      const msg = await guild.send(s.channels.pronos, { embeds: [embed(p)], components: buttons(p) });
      store.setProno(id, { message_id: msg.id });
      return store.prono(id);
    },

    // Vote (modifiable jusqu'à la clôture)
    async vote(pronoId, discordId, choice) {
      const p = store.prono(pronoId);
      if (!p) throw new Error('Prono introuvable.');
      if (p.status !== 'open' || now() >= new Date(p.starts_at)) throw new Error('Les pronos sont clôturés pour cette cup.');
      if (!PRONO_CHOICES[choice]) throw new Error('Choix inconnu.');
      store.vote(p.id, discordId, choice, iso(now()));
      return { prono: p, components: buttons(p), embeds: [embed(store.prono(p.id))], linked: loyalty.isLinked(discordId) };
    },

    async close(p) {
      store.setProno(p.id, { status: 'closed' });
      const done = store.prono(p.id);
      if (p.message_id) await guild.editMessage(p.channel_id, p.message_id, { embeds: [embed(done, config.render('prono.closed', { cup: p.cup, votes: store.votes(p.id).length }))], components: buttons(done, true) }).catch(() => {});
    },

    async resolve(pronoId, bestPlace) {
      const p = store.prono(pronoId);
      if (!p) throw new Error('Prono introuvable.');
      if (p.status === 'resolved') throw new Error('Prono déjà résolu.');
      if (p.status === 'open') await this.close(p);
      const place = Math.max(1, Math.round(Number(bestPlace)));
      if (!Number.isFinite(place)) throw new Error('Place invalide.');
      const answer = answerFor(place), reward = S().pronos.reward;
      store.setProno(p.id, { status: 'resolved', answer, best_place: place, resolved_at: iso(now()) });
      let winners = 0;
      for (const v of store.votes(p.id)) {
        if (v.choice !== answer) continue;
        winners++;
        if (!v.rewarded && reward && loyalty.reward(v.discord_id, reward, `Prono ${p.cup}`)) store.markVoteRewarded(p.id, v.discord_id);
      }
      const done = store.prono(p.id);
      const text = config.render('prono.result', { cup: p.cup, place, reponse: PRONO_CHOICES[answer], gagnants: winners, points: reward.toLocaleString('fr-FR') });
      if (p.message_id) {
        await guild.editMessage(p.channel_id, p.message_id, { embeds: [embed(done, text)], components: buttons(done, true) }).catch(() => {});
        await guild.send(p.channel_id, { embeds: [k13Embed({ color: COLORS.green, title: `✅ Résultat du prono · ${p.cup}`, intro: text })], reply: { messageReference: p.message_id, failIfNotExists: false } }).catch(() => {});
      }
      return { prono: done, winners };
    },

    async cancel(pronoId) {
      const p = store.prono(pronoId);
      if (!p) throw new Error('Prono introuvable.');
      store.setProno(p.id, { status: 'cancelled' });
      if (p.message_id) await guild.deleteMessage(p.channel_id, p.message_id).catch(() => {});
    },

    // Toutes les 10 minutes : ouverture X h avant, clôture au départ, résolution avec les tops du Studio
    async tick() {
      const s = S(), out = { created: 0, closed: 0, resolved: 0 };
      if (!s.pronos.enabled || !s.channels.pronos) return out;
      for (const cup of upcomingCups()) {
        const start = new Date(cup.startsAt);
        if (start <= now() || start - now() > openHours * H || store.pronoForEvent(cup.eventId)) continue;
        await this.create({ eventId: cup.eventId, cup: cup.name, startsAt: start }).then(() => out.created++).catch(e => console.warn('[Pronos]', e.message));
      }
      for (const p of store.pronos('open')) if (now() >= new Date(p.starts_at)) { await this.close(p); out.closed++; }
      for (const p of store.pronos('closed')) {
        const top = p.event_id != null ? resultFor(p.event_id) : null;
        if (top) { await this.resolve(p.id, top).then(() => out.resolved++).catch(e => console.warn('[Pronos]', e.message)); continue; }
        // Sans résultat 3 jours après : annulé pour ne pas laisser traîner
        if (now() - new Date(p.starts_at) > 72 * H) store.setProno(p.id, { status: 'cancelled' });
      }
      return out;
    },
  };
}

module.exports = { createPronos, answerFor };
