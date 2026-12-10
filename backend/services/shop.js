'use strict';
const crypto  = require('crypto');
const { dbGet, dbRun, dbAll } = require('../models/db');
const discord = require('./discord');
const stripe  = require('./stripe');

const PROMO_VALIDITY_DAYS = 30;

function parseExtra(item) {
  try { return JSON.parse(item.extra || '{}'); } catch { return {}; }
}

const MAX_SHIELDS = 3;
function getItems() {
  return dbAll('SELECT id,name,description,type,cost_points,stock,extra FROM shop_items WHERE active=1 ORDER BY cost_points')
    .map(({ extra, ...i }) => ({ ...i, emoji: parseExtra({ extra }).emoji || null }));
}

function randomCode(tier) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  const suffix = Array.from(bytes, b => chars[b % chars.length]).join('');
  return `K13-${tier.toUpperCase()}-${suffix}`;
}

// Paiement : en points (ancien système) ou fourni par l'appelant (pièces du K13 Tycoon)
function pointsPayment(userId, item) {
  return {
    enough: user => user.points >= item.cost_points,
    missing: user => `Il te faut ${item.cost_points} pts. Tu en as ${user.points}.`,
    debit: () => {
      const d = dbRun('UPDATE users SET points=points-? WHERE id=? AND points>=?', [item.cost_points, userId, item.cost_points]);
      if (d.changes) require('./challenges').logPoints(userId, -item.cost_points, 'shop', item.name);
      return !!d.changes;
    },
    refund: () => {
      dbRun('UPDATE users SET points=points+? WHERE id=?', [item.cost_points, userId]);
      require('./challenges').logPoints(userId, item.cost_points, 'shop', `Remboursement ${item.name}`);
    },
  };
}

async function purchase(userId, itemId, payment = null) {
  const user = dbGet('SELECT * FROM users WHERE id=?', [userId]);
  const item = dbGet('SELECT * FROM shop_items WHERE id=? AND active=1', [itemId]);
  if (!user || !item) return { ok: false, message: 'Article introuvable.' };
  if (item.stock === 0) return { ok: false, message: 'Stock épuisé.' };
  const pay = payment || pointsPayment(userId, item);
  if (!pay.enough(user)) return { ok: false, message: pay.missing(user) };

  const extra = parseExtra(item);

  // Vérifications AVANT de débiter les points
  let roleId = null;
  if (item.type === 'discord_role') {
    roleId = extra.role_id || process.env[extra.role_env] || '';
    if (!roleId) return { ok: false, message: 'Ce rôle n\'est pas encore configuré. Contacte un admin.' };
    if (!user.discord_id) return { ok: false, message: 'Connecte ton Discord pour recevoir le rôle.' };
    if (!(await discord.checkGuildMember(user.discord_id).catch(() => false)))
      return { ok: false, message: 'Rejoins d\'abord le serveur Discord K13 pour recevoir le rôle.' };
  }

  if (item.type === 'streak_shield' && (user.streak_shields || 0) >= MAX_SHIELDS)
    return { ok: false, message: `Tu as déjà ${MAX_SHIELDS} protections de série en réserve (le maximum).` };

  // Débit atomique (évite le double achat par double-clic)
  if (!pay.debit()) return { ok: false, message: 'Solde insuffisant.' };
  if (item.stock > 0) {
    const st = dbRun('UPDATE shop_items SET stock=stock-1 WHERE id=? AND stock>0', [itemId]);
    if (!st.changes) { pay.refund(); return { ok: false, message: 'Stock épuisé.' }; }
  }
  const refund = () => {
    pay.refund();
    if (item.stock > 0) dbRun('UPDATE shop_items SET stock=stock+1 WHERE id=?', [itemId]);
  };

  let result = null;

  // ── Code promo (Stripe si configuré, sinon local) ────────────────────────
  if (item.type === 'promo_code') {
    const tier     = extra.tier || 'bronze';
    const discount = extra.discount || 5;
    let code = randomCode(tier);
    if (stripe.isStripeConfigured()) {
      try {
        code = (await stripe.createPromoCode(discount, code, PROMO_VALIDITY_DAYS)).code;
      } catch (e) {
        console.warn('[Stripe] Génération code échouée, fallback local:', e.message);
      }
    }
    dbRun(`INSERT INTO promo_codes (code,user_id,discount,tier,expires_at) VALUES (?,?,?,?,datetime('now','+${PROMO_VALIDITY_DAYS} days'))`,
      [code, userId, discount, tier]);
    result = code;
  }

  // ── Rôle Discord ──────────────────────────────────────────────────────────
  if (item.type === 'discord_role') {
    const ok = await discord.assignRole(user.discord_id, roleId).catch(() => false);
    if (!ok) {
      refund();
      return { ok: false, message: 'Impossible d\'attribuer le rôle (tu as été remboursé). Contacte un admin.' };
    }
    result = 'Rôle attribué sur Discord !';
  }

  // ── Protection de série : ajoutée à la réserve, consommée par le /daily ──────
  if (item.type === 'streak_shield') {
    dbRun('UPDATE users SET streak_shields=MIN(?, streak_shields+1) WHERE id=?', [MAX_SHIELDS, userId]);
    const n = dbGet('SELECT streak_shields FROM users WHERE id=?', [userId]).streak_shields;
    result = `🧊 ${n} protection${n > 1 ? 's' : ''} de série en réserve.`;
  }

  // ── Récompense "manuelle" (live, vidéo, emote…) : traitée par l'admin ────────
  const status = item.type === 'product' ? 'pending' : 'completed';
  if (item.type === 'product') result = 'Commande enregistrée : un admin te contacte sur Discord.';

  const order = dbRun('INSERT INTO shop_orders (user_id,item_id,status,result) VALUES (?,?,?,?)', [userId, itemId, status, result]);
  if (status === 'pending') require('./notify').notifyOrder(order.lastInsertRowid).catch(() => {});
  // Le rang dépend des points cumulés : un achat ne fait pas perdre de palier.

  return { ok: true, message: '✅ Achat confirmé !', result, item: item.name, type: item.type };
}

module.exports = { getItems, purchase, parseExtra, MAX_SHIELDS };
