'use strict';
/**
 * Accès à la table jersey_orders. La clé unique stripe_session_id garantit
 * qu'une session Stripe ne crée qu'une seule commande, même si le webhook est rejoué.
 */
// Créée au démarrage par models/db.js. Statuts : paid, refunded, partially_refunded
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS jersey_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stripe_session_id TEXT NOT NULL UNIQUE,
    payment_intent TEXT,
    order_ref TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'paid',
    amount_cents INTEGER NOT NULL DEFAULT 0,
    jersey_count INTEGER NOT NULL DEFAULT 0,
    email TEXT,
    discord_hint TEXT,
    discord_id TEXT,
    user_id INTEGER,
    points_awarded INTEGER NOT NULL DEFAULT 0,
    role_given INTEGER NOT NULL DEFAULT 0,
    sheet_synced INTEGER NOT NULL DEFAULT 0,
    staff_notified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS ix_jersey_orders_pi ON jersey_orders(payment_intent);
`;

const UPDATABLE =new Set(['status', 'payment_intent', 'discord_id', 'user_id', 'points_awarded', 'role_given', 'sheet_synced', 'staff_notified']);

function createOrderStore({ dbGet, dbAll, dbRun }) {
  const byId = id => dbGet('SELECT * FROM jersey_orders WHERE id=?', [id]);
  return {
    byId,
    bySession: sessionId => dbGet('SELECT * FROM jersey_orders WHERE stripe_session_id=?', [sessionId]),
    byPaymentIntent: pi => dbGet('SELECT * FROM jersey_orders WHERE payment_intent=?', [pi]),

    // Crée la commande si elle n'existe pas encore ; renvoie la ligne en base dans tous les cas
    insertIfNew(order) {
      dbRun(`INSERT OR IGNORE INTO jersey_orders
        (stripe_session_id,payment_intent,order_ref,amount_cents,jersey_count,email,discord_hint,created_at)
        VALUES (?,?,?,?,?,?,?,?)`,
      [order.sessionId, order.paymentIntent, order.ref, order.amountCents, order.jerseyCount,
        order.email || null, order.discordHint, order.createdAt.replace('T', ' ').slice(0, 19)]);
      return dbGet('SELECT * FROM jersey_orders WHERE stripe_session_id=?', [order.sessionId]);
    },

    update(id, fields) {
      const keys = Object.keys(fields).filter(k => UPDATABLE.has(k));
      if (!keys.length) return byId(id);
      dbRun(`UPDATE jersey_orders SET ${keys.map(k => `${k}=?`).join(',')}, updated_at=datetime('now') WHERE id=?`,
        [...keys.map(k => fields[k]), id]);
      return byId(id);
    },

    list(limit = 200) {
      return dbAll(`SELECT o.id,o.order_ref,o.status,o.amount_cents,o.jersey_count,o.discord_hint,o.discord_id,o.user_id,
          o.points_awarded,o.role_given,o.sheet_synced,o.created_at,u.username,u.discord_username
        FROM jersey_orders o LEFT JOIN users u ON u.id=o.user_id ORDER BY o.created_at DESC LIMIT ?`, [limit]);
    },
    countUnlinked: () => dbGet("SELECT COUNT(*) AS c FROM jersey_orders WHERE user_id IS NULL AND status!='refunded'").c,
    // Commandes sans membre qui correspondent à ce compte (même ID Discord ou même e-mail)
    unlinkedFor(user) {
      return dbAll(`SELECT * FROM jersey_orders WHERE user_id IS NULL AND status!='refunded'
        AND ((discord_id IS NOT NULL AND discord_id=?) OR (email IS NOT NULL AND email=?))`,
      [user.discord_id || '', (user.email || '').toLowerCase()]);
    },
    // Commandes dont une étape a échoué (Sheet, rôle, message staff) : relancées au démarrage
    unfinished: () => dbAll(`SELECT * FROM jersey_orders WHERE sheet_synced=0 OR staff_notified=0
      OR (discord_id IS NOT NULL AND role_given=0 AND status!='refunded')`),
  };
}

module.exports = { createOrderStore, SCHEMA };
