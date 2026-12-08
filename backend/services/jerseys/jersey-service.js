'use strict';
/**
 * Orchestration des commandes de maillots : événement Stripe → commande en base → acheteur
 * → points et rôle → Google Sheet → message staff.
 *
 * Toutes les dépendances sont injectées (voir index.js) : ce module ne connaît ni l'API Stripe,
 * ni Google, ni Discord, ce qui permet de le tester avec des doublures.
 * Chaque étape est marquée en base une fois faite : rejouer un événement ne refait rien deux fois.
 * Les logs ne contiennent que la référence de commande, jamais de donnée personnelle.
 */
const PAID_EVENTS = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);

function createJerseyService({ store, loadOrder, matchBuyer, reward, sheet, notifier, getUser, log = console }) {
  const discordLabel = (row, parsed) => parsed.discordHint || getUser(row.user_id)?.discord_username || '';

  // Google Sheet puis message staff ; renvoie les erreurs sans interrompre l'autre étape
  async function finish(row, parsed) {
    const errors = [];
    if (sheet && !row.sheet_synced) {
      try {
        await sheet.appendOrder(parsed, discordLabel(row, parsed));
        if (row.status !== 'paid') await sheet.setStatus(row.stripe_session_id, row.status);
        row = store.update(row.id, { sheet_synced: 1 });
      } catch (e) { errors.push(`Sheet : ${e.message}`); }
    }
    if (!row.staff_notified) {
      try {
        if (await notifier.orderPaid(row, parsed.items)) row = store.update(row.id, { staff_notified: 1 });
      } catch (e) { errors.push(`Discord : ${e.message}`); }
    }
    for (const err of errors) log.warn(`[Maillots] commande ${row.order_ref} : ${err}`);
    return { row, errors };
  }

  async function processSession(sessionId) {
    const parsed = await loadOrder(sessionId);
    if (!parsed.isJersey) return { status: 'ignored' };
    if (!parsed.paid) return { status: 'unpaid' };

    let row = store.insertIfNew(parsed);
    if (!row.user_id && !row.discord_id) {
      const buyer = await matchBuyer({ discordHint: parsed.discordHint, email: parsed.email });
      row = store.update(row.id, { user_id: buyer.userId, discord_id: buyer.discordId });
    }
    row = await reward(row);
    const done = await finish(row, parsed);
    log.log(`[Maillots] commande ${row.order_ref} : ${row.jersey_count} maillot(s), ${row.user_id ? 'membre rattaché' : 'à rattacher'}`);
    // Une erreur renvoyée à Stripe → il rejouera l'événement plus tard (les étapes faites sont sautées)
    if (done.errors.length) throw new Error(done.errors.join(' ; '));
    return { status: 'processed', order: done.row };
  }

  async function processRefund(charge) {
    const row = charge.payment_intent && store.byPaymentIntent(charge.payment_intent);
    if (!row) return { status: 'ignored' };
    const status = charge.refunded ? 'refunded' : 'partially_refunded';
    if (row.status === status) return { status: 'unchanged' };
    const updated = store.update(row.id, { status });
    if (sheet && row.sheet_synced) await sheet.setStatus(row.stripe_session_id, status);
    await notifier.orderRefunded(updated).catch(e => log.warn(`[Maillots] remboursement ${row.order_ref} non signalé : ${e.message}`));
    log.log(`[Maillots] commande ${row.order_ref} : ${status}`);
    return { status: 'refund', order: updated };
  }

  // Rattache une commande à un compte K13 Loyalty puis donne points et rôle
  async function linkUser(orderId, userId) {
    const row = store.byId(orderId);
    if (!row) throw new Error('Commande introuvable');
    if (row.user_id) throw new Error('Commande déjà rattachée');
    const user = getUser(userId);
    if (!user) throw new Error('Membre introuvable');
    const linked = store.update(row.id, { user_id: user.id, discord_id: row.discord_id || user.discord_id || null });
    log.log(`[Maillots] commande ${row.order_ref} rattachée au membre #${user.id}`);
    return reward(linked);
  }

  // À la connexion d'un membre : rattache ses commandes en attente (même ID Discord ou même e-mail)
  async function onUserLogin(userId) {
    const user = getUser(userId);
    if (!user) return [];
    const orders = store.unlinkedFor(user);
    const out = [];
    for (const o of orders) out.push(await linkUser(o.id, user.id));
    return out;
  }

  // Relance les étapes non terminées d'une commande (rôle, Sheet, message staff)
  async function retry(orderId) {
    let row = store.byId(orderId);
    if (!row) throw new Error('Commande introuvable');
    row = await reward(row);
    const needsStripe = (sheet && !row.sheet_synced) || !row.staff_notified;
    if (!needsStripe) return { row, errors: [] };
    return finish(row, await loadOrder(row.stripe_session_id));
  }

  async function retryUnfinished() {
    for (const o of store.unfinished()) {
      if (!sheet && o.staff_notified && (o.role_given || !o.discord_id)) continue;
      try { await retry(o.id); } catch (e) { log.warn(`[Maillots] relance ${o.order_ref} : ${e.message}`); }
    }
  }

  return {
    async handleEvent(event) {
      if (PAID_EVENTS.has(event.type)) return processSession(event.data.object.id);
      if (event.type === 'charge.refunded') return processRefund(event.data.object);
      return { status: 'ignored' };
    },
    linkUser, onUserLogin, retry, retryUnfinished,
    list: () => store.list(),
    countUnlinked: () => store.countUnlinked(),
  };
}

module.exports = { createJerseyService };
