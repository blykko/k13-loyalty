'use strict';
/**
 * Retrouve l'acheteur d'un maillot :
 *   1. pseudo ou ID Discord saisi au paiement → membre du serveur → compte K13 Loyalty
 *   2. sinon e-mail de la commande = e-mail Discord vérifié d'un compte K13 Loyalty
 * Renvoie { userId, discordId } : discordId seul suffit pour le rôle, userId est requis pour les points.
 */
const DISCORD_ID = /^\d{17,20}$/;

// « @Pseudo », « <@123> » ou « pseudo#0 » → forme comparable
const normalizeHint = hint => String(hint || '').trim().replace(/^<@!?(\d+)>$/, '$1').replace(/^@/, '').replace(/#0$/, '').trim();

/**
 * @param {object} deps
 * @param {(discordId:string)=>object|undefined} deps.userByDiscordId
 * @param {(name:string)=>object|undefined}      deps.userByDiscordName  nom affiché enregistré (insensible à la casse)
 * @param {(email:string)=>object|undefined}     deps.userByEmail
 * @param {(name:string)=>Promise<string|null>}  deps.findGuildMemberId  recherche du pseudo sur le serveur Discord
 */
function createBuyerMatcher({ userByDiscordId, userByDiscordName, userByEmail, findGuildMemberId }) {
  async function discordIdFromHint(hint) {
    if (!hint) return null;
    if (DISCORD_ID.test(hint)) return hint;
    const known = userByDiscordName(hint);
    if (known?.discord_id) return known.discord_id;
    try { return await findGuildMemberId(hint); } catch { return null; }
  }

  return async function resolve({ discordHint, email }) {
    const discordId = await discordIdFromHint(normalizeHint(discordHint));
    let user = discordId ? userByDiscordId(discordId) : undefined;
    if (!user && email) user = userByEmail(email.toLowerCase());
    return { userId: user?.id ?? null, discordId: discordId || user?.discord_id || null };
  };
}

module.exports = { createBuyerMatcher, normalizeHint };
