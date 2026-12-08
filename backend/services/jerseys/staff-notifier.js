'use strict';
/**
 * Message court dans le salon staff pour chaque commande de maillots.
 * Jamais de nom, d'adresse, d'e-mail ni de téléphone : le détail est dans le Google Sheet privé.
 */
const { EmbedBuilder } = require('discord.js');

const COLORS = { ok: 0x059669, pending: 0xD97706, ko: 0xDC2626 };
const euros = cents => (cents / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });

function buyerLine(order) {
  if (order.user_id && order.discord_id) return `<@${order.discord_id}> · +${order.pointsLabel} pts crédités`;
  if (order.discord_id) return `<@${order.discord_id}> · pas de compte K13 Loyalty : points en attente`;
  return '⚠️ Non rattaché : à faire dans l\'admin (Maillots)';
}

function paidEmbed(order, { points, adminUrl }) {
  const sizes = order.items.map(i => `${i.quantity}× ${i.size || '?'}`).join(', ');
  const linked = !!order.user_id;
  return new EmbedBuilder()
    .setColor(linked ? COLORS.ok : COLORS.pending)
    .setTitle(`👕 Commande maillot ${order.order_ref}`)
    .addFields(
      { name: 'Maillots', value: `${order.jersey_count} (${sizes || '–'})`, inline: true },
      { name: 'Montant', value: euros(order.amount_cents), inline: true },
      { name: 'Acheteur', value: buyerLine({ ...order, pointsLabel: points.toLocaleString('fr-FR') }) })
    .setDescription(adminUrl ? `Détail dans le Google Sheet · ${adminUrl}/admin#jerseys` : 'Détail dans le Google Sheet')
    .setTimestamp(new Date(`${order.created_at.replace(' ', 'T')}Z`));
}

function refundEmbed(order) {
  return new EmbedBuilder()
    .setColor(COLORS.ko)
    .setTitle(`↩️ Commande maillot ${order.order_ref} remboursée`)
    .setDescription(order.points_awarded || order.role_given
      ? 'Les points et le rôle déjà donnés ne sont pas retirés automatiquement : à faire à la main si besoin.'
      : 'Aucune récompense n\'avait été donnée.')
    .setTimestamp();
}

/**
 * @param {() => Promise<object|null>} getChannel  salon staff (null si bot ou salon indisponible)
 */
function createStaffNotifier({ getChannel, points, adminUrl = () => '' }) {
  async function send(embed) {
    const channel = await getChannel();
    if (!channel) return false;
    await channel.send({ embeds: [embed], allowedMentions: { parse: [] } });
    return true;
  }
  return {
    orderPaid: (order, items) => send(paidEmbed({ ...order, items }, { points, adminUrl: adminUrl() })),
    orderRefunded: order => send(refundEmbed(order)),
  };
}

module.exports = { createStaffNotifier, paidEmbed };
