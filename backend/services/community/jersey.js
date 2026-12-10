'use strict';
/**
 * Mise en avant du maillot auprès des grinders (MP d'acceptation, semaine validée, « Ma progression », classement, site).
 * Rien n'est montré avant la date d'ouverture des commandes (jersey.opensOn) : pas de fuite du nouveau site ni du visuel.
 */
const { ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const T = require('../time');
const { k13Embed, COLORS } = require('./embeds');

function createJersey({ config, guild, soldSince = () => 0, ownsOrder = () => false, siteUrl = () => '', now = () => new Date() }) {
  const S = () => config.settings();
  const J = () => S().jersey;
  const fmt = n => Number(n || 0).toLocaleString('fr-FR');

  const api = {
    // Commandes ouvertes ? (activé + date d'ouverture passée + pas fermées)
    live() {
      const j = J(), today = T.parisDate(now());
      return !!(j.enabled && j.url && (!j.opensOn || today >= j.opensOn) && (!j.closesOn || today <= j.closesOn));
    },
    // Maillots vendus cette saison : base saisie à la main + commandes Stripe depuis la date de départ
    sold() { const j = J(); return (Number(j.soldBase) || 0) + (Number(soldSince(j.countFrom || '1970-01-01')) || 0); },
    goal() { return Number(J().goal) || 0; },
    // Déjà acheteur : commande payée liée à son Discord, ou rôle Ultra (donné à l'achat)
    async owns(discordId) {
      if (ownsOrder(discordId)) return true;
      const ultra = S().roles.ultra;
      if (!ultra) return false;
      const m = await guild.member(discordId).catch(() => null);
      return !!m?.roles?.has?.(ultra);
    },
    // Lien suivi (on sait d'où viennent les ventes)
    url(source = 'discord', u = J().url) {
      try { const x = new URL(u); x.searchParams.set('utm_source', 'discord'); x.searchParams.set('utm_medium', 'bot'); x.searchParams.set('utm_campaign', source); return x.toString(); } catch { return u; }
    },
    siteLink(source = 'grinder') { const s = siteUrl(); return s ? `${s}/?src=${encodeURIComponent(source)}` : ''; },
    progressLine() {
      const j = J();
      if (!j.showCount || !api.goal()) return '';
      return config.render('jersey.count', { vendus: fmt(api.sold()), objectif: fmt(api.goal()) });
    },
    // 2 boutons : K13 Loyalty (le jeu) + la boutique K13 (le maillot quand les commandes sont ouvertes)
    buttons(source, { jersey = true, site = true } = {}) {
      const b = [];
      const link = site && api.siteLink(source);
      if (link) b.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(link).setLabel('Jouer sur K13 Loyalty').setEmoji('🎮'));
      if (jersey && api.live()) b.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(api.url(source)).setLabel(J().button || 'Commander mon maillot').setEmoji('👕'));
      else if (J().shopUrl) b.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(api.url(source, J().shopUrl)).setLabel('Boutique K13').setEmoji('🛍️'));
      return b.length ? [new ActionRowBuilder().addComponents(...b)] : [];
    },
    // Carte maillot (avec le visuel) : null tant que les commandes ne sont pas ouvertes
    embed(key = 'jersey.pitch') {
      if (!api.live()) return null;
      const j = J();
      const reward = Number(process.env.JERSEY_REWARD_POINTS) || 20000;
      return k13Embed({
        color: COLORS.turquoise, title: `👕 ${j.title}${j.price ? ` · ${j.price}` : ''}`,
        intro: config.render(key, { points: fmt(reward) }),
        outro: api.progressLine() || undefined,
        image: j.image || undefined,
      });
    },
    // Données pour le site (rien tant que ce n'est pas ouvert)
    async publicInfo(discordId) {
      if (!api.live()) return { live: false };
      const j = J();
      return {
        live: true, title: j.title, price: j.price, image: j.image || null, url: api.url('site'),
        points: Number(process.env.JERSEY_REWARD_POINTS) || 20000,
        sold: j.showCount ? api.sold() : null, goal: j.showCount ? api.goal() : null,
        owned: discordId ? await api.owns(discordId) : false,
        text: config.text('jersey.site'),
      };
    },
  };
  return api;
}

module.exports = { createJersey };
