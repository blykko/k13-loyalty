'use strict';
/**
 * Module « Studio de publication » : assemble les briques avec les vraies dépendances.
 * Aucun service payant : textes tirés de la banque K13, X par lien pré-rempli, Instagram par l'API Graph (gratuite).
 *
 * .env (VPS uniquement) :
 *   STUDIO_CHANNEL_ID        active le module : salon Discord où les CM valident les posts
 *   STUDIO_ROLE_IDS          rôles autorisés, séparés par des virgules (défaut : CM X, CM TikTok, marketing)
 *   INSTAGRAM_USER_ID        compte Instagram pro (optionnel : sans lui, l'affiche se poste à la main)
 *   INSTAGRAM_ACCESS_TOKEN   jeton longue durée de la page Facebook liée (secret)
 */
const crypto = require('crypto');
const path = require('path');
const fetch = require('node-fetch');
const { dbGet, dbAll, dbRun } = require('../../models/db');
const { loadBank } = require('./captions');
const { createCaptionEngine } = require('./caption-engine');
const { renderPoster } = require('./poster');
const { renderPlanning } = require('../planning/planning-render');
const { createPostStore } = require('./post-store');
const { createStudioFiles } = require('./files');
const { createStudioService } = require('./studio-service');
const { createDiscordStudio } = require('./discord-studio');
const { xIntentUrl, createInstagramPublisher } = require('./publishers');

// CM TWITTER, CM TIKTOK, Chargé de Marketing, Directeur Marketing
const DEFAULT_ROLES = ['1272993358213677117', '1230843818996273152', '1272995517084733500', '1239669055552487604'];
const UPLOADS = path.join(__dirname, '../../../frontend/public/uploads');
const MAX_DOWNLOAD = 8 * 1024 * 1024;

const config = () => ({
  channelId: process.env.STUDIO_CHANNEL_ID || '',
  roleIds: [...(process.env.STUDIO_ROLE_IDS ? process.env.STUDIO_ROLE_IDS.split(',').map(s => s.trim()).filter(Boolean) : DEFAULT_ROLES),
    process.env.DISCORD_ADMIN_ROLE_ID].filter(Boolean),
  instagramUserId: process.env.INSTAGRAM_USER_ID || '',
  instagramToken: process.env.INSTAGRAM_ACCESS_TOKEN || '',
});
const isEnabled = () => !!config().channelId;
const siteUrl = () => require('../notify').siteUrl();

// Lien public vers X, signé : /studio/x/<id>/<signature> redirige vers x.com avec le texte du post
const sign = id => crypto.createHmac('sha256', process.env.SESSION_SECRET || 'k13-studio').update(`studio:${id}`).digest('hex').slice(0, 20);
const checkSignature = (id, sig) => typeof sig === 'string' && sig.length === 20 && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(id)));

// Image envoyée sur Discord (/studio fond:) : téléchargée depuis le CDN Discord uniquement
async function fetchImage(url) {
  if (!/^https:\/\/(cdn|media)\.discordapp\.(com|net)\//.test(url)) throw new Error('Image de fond : lien Discord attendu.');
  const res = await fetch(url, { size: MAX_DOWNLOAD });
  if (!res.ok) throw new Error('Image de fond introuvable.');
  return res.buffer();
}

function build() {
  const c = config();
  const files = createStudioFiles({ root: UPLOADS, publicUrl: siteUrl });
  // Images des cartes du planning (module Planning)
  const planningFiles = createStudioFiles({ root: UPLOADS, publicUrl: siteUrl, folder: 'planning' });
  const render = (data, opts) => (data.kind === 'planning' ? renderPlanning(data.week, { readImage: planningFiles.read }) : renderPoster(data, opts));
  const xLink = post => `${siteUrl()}/studio/x/${post.id}/${sign(post.id)}`;
  const instagram = c.instagramUserId && c.instagramToken
    ? createInstagramPublisher({ userId: c.instagramUserId, accessToken: c.instagramToken }) : null;

  // Le service et Discord se référencent : le notifier est branché après coup
  const notifier = { send: p => discord.notifier.send(p), refresh: p => discord.notifier.refresh(p) };
  const service = createStudioService({
    store: createPostStore({ dbGet, dbAll, dbRun }),
    captions: createCaptionEngine({ bank: loadBank() }),
    render,
    files,
    notifier,
    instagram,
    xLink,
  });
  const discord = createDiscordStudio({
    service,
    channelId: c.channelId,
    roleIds: c.roleIds,
    getClient: () => require('../discord-bot').getClient(),
    links: { image: p => files.read(p.image), x: xLink, admin: () => `${siteUrl()}/admin.html#studio` },
    fetchImage,
  });
  return { service, discord };
}

let instance = null;
const get = () => {
  if (!isEnabled()) return null;
  instance ||= build();
  return instance;
};

function logStatus() {
  if (!isEnabled()) return console.log('[Studio] Module désactivé (STUDIO_CHANNEL_ID manquant)');
  const c = config();
  console.log(`[Studio] Module actif : validation dans le salon ${c.channelId}, Instagram ${c.instagramUserId && c.instagramToken ? 'automatique' : 'manuel'}`);
}

// Redirection publique vers X avec le texte validé
function xRedirect(id, sig) {
  const studio = get();
  if (!studio || !checkSignature(id, sig)) return null;
  let post;
  try { post = studio.service.get(id); } catch { return null; }
  return post.status !== 'refused' ? xIntentUrl(post.caption) : null;
}

module.exports = { get, isEnabled, logStatus, config, xRedirect, sign, checkSignature };
