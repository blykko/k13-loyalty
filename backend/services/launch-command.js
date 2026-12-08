'use strict';
/**
 * /lancer : déclenche tout de suite ce que les modules font d'habitude à date fixe (admin uniquement).
 *  - mode « Aperçu privé » (défaut) : tout est rendu dans des réponses visibles par toi seul, rien n'est
 *    envoyé ni enregistré côté Discord → test visuel sans déranger personne ;
 *  - mode « Envoyer pour de vrai » : publication immédiate dans les salons configurés, pour la semaine
 *    ou le mois en cours.
 * Modules : planning, gameday et résultats (pilote du Studio), sponsors, contrats, compta, idées (ou tout).
 */
const { AttachmentBuilder, SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const T = require('./time');

const MODULES = { planning: 'Planning', studio: 'Gameday et résultats', sponsors: 'Rapports sponsors', contrats: 'Contrats', compta: 'Compta', idees: 'Idées de contenu' };
const ENV = { planning: 'PLANNING_CHANNEL_ID', studio: 'STUDIO_CHANNEL_ID', sponsors: 'SPONSOR_REPORT_CHANNEL_ID', contrats: 'CONTRACTS_CHANNEL_ID', compta: 'COMPTA_CHANNEL_ID', idees: 'IDEAS_CHANNEL_ID' };

const COMMAND = new SlashCommandBuilder().setName('lancer').setDescription('Lance un module tout de suite : aperçu privé ou envoi réel (admin)')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addStringOption(o => o.setName('module').setDescription('Module à lancer').setRequired(true)
    .addChoices({ name: 'Tout', value: 'tout' }, ...Object.entries(MODULES).map(([value, name]) => ({ name, value }))))
  .addStringOption(o => o.setName('mode').setDescription('Aperçu privé (défaut) ou envoi réel dans les salons')
    .addChoices({ name: 'Aperçu privé (rien n\'est envoyé)', value: 'apercu' }, { name: 'Envoyer pour de vrai', value: 'envoyer' }));

const file = (buf, name) => new AttachmentBuilder(buf, { name });
const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// Chaque module : run (envoi réel) → texte ; preview → message éphémère { content, embeds, files }
const RUNNERS = {
  planning: {
    async run(m, cfg) { const w = await m.service.post(); return `Planning du ${w.period} publié dans <#${cfg.channelId}>.`; },
    async preview(m) {
      const { weekMessage } = require('./planning/discord-planning');
      const w = m.service.week();
      return { content: `🗓️ Aperçu du planning ${w.period} (message des casters + visuel)`, embeds: weekMessage(w).embeds, files: [file(await m.service.preview(), 'planning.png')] };
    },
  },
  studio: {
    async run(m) {
      const r = await m.autopilot.tick();
      return `${r.gamedays} gameday(s) proposé(s), ${r.asked} demande(s) de tops, ${r.published} publication(s) programmée(s) faite(s) (gameday 3 h avant chaque cup du planning).`;
    },
    // Prochaine cup du planning (ou une cup d'exemple) : affiche + texte du gameday et des résultats
    async preview(m, cfg, { today }) {
      const { guessCup, guessFormat } = require('./studio/autopilot');
      const W = require('./planning/week');
      const e = require('./planning').get()?.service.eventsBetween(today, addDays(today, 13)).find(x => x.start)
        || { name: 'Performance Evaluation', date: today, start: '18:00', end_time: '23:00', yes: [] };
      const base = { cup: guessCup(e.name), format: guessFormat(e.name), cupName: e.name, date: `${e.date}T12:00:00Z` };
      const gameday = m.service.draft({ ...base, kind: 'gameday', time: W.timeLabel(e.start, e.end_time), cast: m.autopilot.castOf(e) });
      const players = (m.library.people('player').length ? m.library.people('player') : [{ name: 'Joueur 1' }, { name: 'Joueur 2' }])
        .slice(0, 4).map((p, k) => ({ name: p.name, handle: p.handle || '', place: [12, 74, 158, 1108][k] }));
      const result = m.service.draft({ ...base, kind: 'result', players });
      return {
        content: `🎬 Aperçu du pilote pour **${e.name}** (${W.dayLabel(e.date)}) : gameday proposé 3 h avant avec ping de la com, publié 1 h avant.\n\n**Gameday**\n${gameday.caption}\n\n**Résultats** (places d'exemple)\n${result.caption}`.slice(0, 1990),
        files: [file(await m.render(gameday.data), 'gameday.png'), file(await m.render(result.data), 'resultats.png')],
      };
    },
  },
  sponsors: {
    async run(m, cfg, { month }) {
      const list = await m.service.generateAll(month, { post: true });
      return `${list.length} rapport(s) de ${list[0]?.report.monthLabel || month} (mois en cours) déposé(s) dans <#${cfg.channelId}>.`;
    },
    async preview(m, cfg, { month }) {
      const first = m.service.sponsors().find(s => s.active);
      const r = await m.service.generate(first?.id || null, month);
      return { content: `📊 Aperçu du rapport ${r.report.monthLabel}${first ? ` · ${first.name}` : ' (K13 général)'} : mois en cours, chiffres partiels`, files: [file(await m.service.readFile(r.pdf), r.pdf), file(await m.service.readFile(r.html), r.html)] };
    },
  },
  contrats: {
    async run(m) {
      const r = await m.service.tick();
      return r.sent.length || r.asked.length
        ? `${r.sent.length} rappel(s) envoyé(s), ${r.asked.length} date(s) demandée(s) au staff.`
        : 'Aucun rappel dû aujourd\'hui (rappels à J-60, J-30, J-7 et J-0, déjà envoyés sinon).';
    },
    async preview(m, cfg, { today }) {
      // Contrat fictif : le visuel d'un rappel sans montrer de vrai contrat
      const { buildReminder } = require('./contracts/discord-contracts');
      const fake = days => ({ person: 'Exemple Test', end_date: addDays(today, days), daysLeft: days, message_url: null });
      const n = m.service.list().length;
      return { content: `📄 Aperçu des rappels (contrat fictif). ${n} contrat(s) suivi(s) : \`/contrats\` pour la liste.`, embeds: [buildReminder(fake(30), 30), buildReminder(fake(7), 7), buildReminder(fake(0), 0)] };
    },
  },
  compta: {
    async run(m, cfg) {
      const added = await m.service.syncStripe();
      await m.discord.notifier.recap(m.service.month());
      return `${added} mouvement(s) Stripe ajouté(s), récap du mois en cours envoyé dans <#${cfg.channelId}>.`;
    },
    async preview(m) {
      const { summaryEmbed, recapImages } = require('./compta/discord-compta');
      const s = m.service.month();
      return { content: '💶 Aperçu du récap compta (mois en cours, sans synchro Stripe)', embeds: [summaryEmbed(s, { title: `💶 Récap compta · ${s.monthLabel}` }).setImage('attachment://depenses.png')], files: await recapImages(m.service.all(), s) };
    },
  },
  idees: {
    async run(m, cfg) { const d = await m.service.post({ force: true }); return `Digest de la semaine envoyé dans <#${cfg.channelId}>${d.errors.length ? ` (sources en panne : ${d.errors.join(', ')})` : ''}.`; },
    async preview(m) {
      const { digestEmbed } = require('./ideas/discord-ideas');
      const d = await m.service.build({ seed: Date.now() });
      return { content: `💡 Aperçu du digest${d.errors.length ? ` (sources en panne : ${d.errors.join(', ')})` : ''}`, embeds: [digestEmbed(d)] };
    },
  },
};

/** @param modules { clé: { get(), config() } } (les vrais modules par défaut) */
function createLauncher({ modules, adminRoleIds = [], now = () => new Date() } = {}) {
  const isAdmin = i => i.memberPermissions?.has(PermissionFlagsBits.Administrator) || adminRoleIds.some(r => i.member?.roles?.cache?.has?.(r));

  async function handle(i) {
    if (!i.isChatInputCommand?.() || i.commandName !== 'lancer') return false;
    if (!isAdmin(i)) { await i.reply({ content: '⛔ Réservé aux admins.', flags: MessageFlags.Ephemeral }); return true; }
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    const which = i.options.getString('module');
    const real = i.options.getString('mode') === 'envoyer';
    const today = T.parisDate(now());
    const ctx = { today, month: today.slice(0, 7) };
    const lines = [];
    for (const key of which === 'tout' ? Object.keys(MODULES) : [which]) {
      const mod = modules[key];
      const m = mod?.get();
      if (!m) { lines.push(`⏸️ **${MODULES[key]}** : désactivé (\`${ENV[key]}\` manquant dans le .env)`); continue; }
      try {
        if (real) lines.push(`✅ **${MODULES[key]}** : ${await RUNNERS[key].run(m, mod.config(), ctx)}`);
        else { await i.followUp({ ...(await RUNNERS[key].preview(m, mod.config(), ctx)), flags: MessageFlags.Ephemeral }); lines.push(`👁️ **${MODULES[key]}** : aperçu ci-dessous`); }
      } catch (e) {
        console.warn(`[Lancer] ${key} :`, e.message);
        lines.push(`⚠️ **${MODULES[key]}** : ${e.message}`);
      }
    }
    await i.editReply(`${real ? '🚀 Envoi réel' : '👁️ Aperçu privé : rien n\'a été envoyé'}\n${lines.join('\n')}`.slice(0, 1990));
    return true;
  }
  return { command: COMMAND, handle };
}

// Instance avec les vrais modules
const realModules = () => Object.fromEntries([['planning', './planning'], ['studio', './studio'], ['sponsors', './sponsors'], ['contrats', './contracts'], ['compta', './compta'], ['idees', './ideas']]
  .map(([k, p]) => [k, { get: () => require(p).get(), config: () => require(p).config() }]));
let instance = null;
const get = () => (instance ||= createLauncher({ modules: realModules(), adminRoleIds: (process.env.DISCORD_ADMIN_ROLE_ID || '').split(',').map(s => s.trim()).filter(Boolean) }));

module.exports = { createLauncher, get, COMMAND, RUNNERS, MODULES };
