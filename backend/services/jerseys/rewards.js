'use strict';
/**
 * Récompense de l'acheteur d'un maillot : points K13 Loyalty + rôle Discord, une seule fois par commande.
 * Les drapeaux points_awarded / role_given de la commande garantissent l'idempotence.
 */
function createRewarder({ store, addPoints, assignRole, points, roleId }) {
  return async function reward(order) {
    let current = order;
    if (current.status === 'refunded') return current;

    // Points : vérification et marquage sans « await » entre les deux → pas de double crédit
    if (current.user_id && !current.points_awarded && points > 0) {
      addPoints(current.user_id, points, 'jersey', `Achat maillot K13 (commande ${current.order_ref})`);
      current = store.update(current.id, { points_awarded: 1 });
    }

    if (current.discord_id && !current.role_given && roleId) {
      let ok = false;
      try { ok = await assignRole(current.discord_id, roleId); } catch (e) { console.warn('[Maillots] rôle non attribué :', e.message); }
      if (ok) current = store.update(current.id, { role_given: 1 });
    }
    return current;
  };
}

module.exports = { createRewarder };
