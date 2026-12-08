'use strict';
/**
 * Compta côté Discord : /depense, /recette, /compta (staff, réponses éphémères) et récap mensuel
 * (salon staff) avec graphiques.
 */
const { EmbedBuilder, AttachmentBuilder, SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { DEPENSES, RECETTES, MANUAL_RECETTES, label } = require('./categories');
const { ComptaError } = require('./compta-service');
const { euros, monthSummary } = require('./summary');
const charts = require('../charts');

const choices = (map, keys = Object.keys(map)) => keys.map(k => ({ name: map[k], value: k }));
const COMMANDS = [
  new SlashCommandBuilder().setName('depense').setDescription('Enregistre une dépense de l\'asso (staff)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName('montant').setDescription('Montant en euros (ex. 49,90)').setRequired(true).setMaxLength(15))
    .addStringOption(o => o.setName('categorie').setDescription('Catégorie').setRequired(true).addChoices(...choices(DEPENSES)))
    .addStringOption(o => o.setName('description').setDescription('Ce qui a été payé').setRequired(true).setMaxLength(200))
    .addAttachmentOption(o => o.setName('justificatif').setDescription('Facture ou ticket (PDF, PNG, JPEG)'))
    .addStringOption(o => o.setName('date').setDescription('Date (JJ/MM/AAAA, défaut : aujourd\'hui)').setMaxLength(10)),
  new SlashCommandBuilder().setName('recette').setDescription('Enregistre une recette hors Stripe : sponsor, subvention… (staff)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName('montant').setDescription('Montant en euros').setRequired(true).setMaxLength(15))
    .addStringOption(o => o.setName('categorie').setDescription('Catégorie').setRequired(true).addChoices(...choices(RECETTES, MANUAL_RECETTES)))
    .addStringOption(o => o.setName('description').setDescription('Origine (ex. Sponsor Acme, subvention FDVA)').setRequired(true).setMaxLength(200))
    .addStringOption(o => o.setName('date').setDescription('Date (JJ/MM/AAAA, défaut : aujourd\'hui)').setMaxLength(10)),
  new SlashCommandBuilder().setName('compta').setDescription('Solde et chiffres du mois (staff, réponse privée)')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(o => o.setName('mois').setDescription('Mois AAAA-MM (défaut : mois en cours)').setMaxLength(7))
    .addIntegerOption(o => o.setName('annuler').setDescription('N° d\'une opération manuelle à supprimer')),
];

function summaryEmbed(s, { title } = {}) {
  const lines = Object.entries(s.depensesBy).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${label('depense', k)} : ${euros(v)}`);
  const rec = Object.entries(s.recettesBy).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${label('recette', k)} : ${euros(v)}`);
  return new EmbedBuilder().setColor(s.solde >= 0 ? 0x12AAAA : 0xDC2626)
    .setTitle(title || `💶 Compta · ${s.monthLabel}`)
    .addFields(
      { name: 'Solde du mois', value: euros(s.solde), inline: true },
      { name: 'Recettes (nettes)', value: euros(s.recettes), inline: true },
      { name: 'Dépenses', value: euros(s.depenses), inline: true },
      { name: 'Recettes par catégorie', value: rec.join('\n') || '—' },
      { name: 'Dépenses par catégorie', value: lines.join('\n') || '—' },
      { name: 'Solde cumulé', value: euros(s.cumul), inline: true },
      { name: 'Frais Stripe déduits', value: euros(s.frais), inline: true },
    );
}

async function recapImages(all, s) {
  const months = Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(Number(s.month.slice(0, 4)), Number(s.month.slice(5)) - 6 + i, 1)).toISOString().slice(0, 7));
  const sums = months.map(m => monthSummary(all, m));
  return [
    new AttachmentBuilder(await charts.pieChart({ title: `Dépenses de ${s.monthLabel}`, items: Object.entries(s.depensesBy).map(([k, v]) => ({ name: label('depense', k), value: v / 100 })) }), { name: 'depenses.png' }),
    new AttachmentBuilder(await charts.barChart({ title: 'Recettes et dépenses sur 6 mois (€)', labels: sums.map(x => x.monthLabel.replace(/ \d+$/, '').slice(0, 4)),
      series: [{ name: 'Recettes', values: sums.map(x => x.recettes / 100) }, { name: 'Dépenses', values: sums.map(x => x.depenses / 100) }] }), { name: 'mois.png' }),
  ];
}

function createDiscordCompta({ service, store, channelId, roleIds, getClient, fetchFile }) {
  const isStaff = i => roleIds.some(r => i.member?.roles?.cache?.has?.(r)) || i.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
  const ephemeral = content => ({ content, flags: MessageFlags.Ephemeral });
  const who = i => i.user?.username || 'Discord';

  const notifier = {
    async recap(s) {
      const cl = getClient();
      if (!cl?.isReady() || !channelId) throw new Error('bot non connecté ou salon manquant');
      const files = await recapImages(store.all(), s);
      const embed = summaryEmbed(s, { title: `💶 Récap compta · ${s.monthLabel}` }).setImage('attachment://depenses.png');
      await (await cl.channels.fetch(channelId)).send({ embeds: [embed], files });
    },
  };

  async function handle(i) {
    if (!i.isChatInputCommand?.() || !['depense', 'recette', 'compta'].includes(i.commandName)) return false;
    if (!isStaff(i)) { await i.reply(ephemeral('⛔ Réservé au staff.')); return true; }
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const o = i.options;
      if (i.commandName === 'depense') {
        const att = o.getAttachment('justificatif');
        const receipt = att ? await fetchFile(att.url) : null;
        const e = await service.addDepense({ amount: o.getString('montant'), category: o.getString('categorie'), label: o.getString('description'), date: o.getString('date'), receipt, by: who(i) });
        await i.editReply(`✅ Dépense n°${e.id} : ${euros(e.net_cents)} · ${label('depense', e.category)} · ${e.label}${e.receipt ? ' · justificatif enregistré' : ' · ⚠️ sans justificatif'}`);
      } else if (i.commandName === 'recette') {
        const e = await service.addRecette({ amount: o.getString('montant'), category: o.getString('categorie'), label: o.getString('description'), date: o.getString('date'), by: who(i) });
        await i.editReply(`✅ Recette n°${e.id} : ${euros(e.net_cents)} · ${label('recette', e.category)} · ${e.label}`);
      } else {
        const cancel = o.getInteger('annuler');
        if (cancel) {
          const e = await service.remove(cancel);
          return await i.editReply(`🗑️ Opération n°${e.id} supprimée (${euros(e.net_cents)} · ${e.label}).`).then(() => true);
        }
        const month = o.getString('mois');
        if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new ComptaError('Mois : format AAAA-MM.');
        await i.editReply({ embeds: [summaryEmbed(service.month(month || undefined))] });
      }
    } catch (e) {
      if (!(e instanceof ComptaError) && !e.user) console.warn('[Compta] commande :', e.message);
      await i.editReply(e instanceof ComptaError || e.user ? `⚠️ ${e.message}` : '⚠️ Erreur, réessaie.').catch(() => {});
    }
    return true;
  }

  return { commands: COMMANDS, handle, notifier };
}

module.exports = { createDiscordCompta, COMMANDS, summaryEmbed, recapImages };
