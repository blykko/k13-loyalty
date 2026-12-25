'use strict';
// Reset d'ouverture (une seule fois, avant la sortie) : toutes les parties d'Esport Tycoon repartent de zéro.
// Ceux qui ont payé pendant la bêta reçoivent l'équivalent en gemmes dans leur nouvelle partie.
// Gardés : comptes, connexions, réglages, joueurs pros, historique des paiements, points K13.
const { dbGet, dbAll, dbRun, dbBackup } = require('../models/db');
const E = require('../../frontend/public/js/tycoon-engine');
const KEY = 'tycoon_launch_reset', CONFIRM = 'RESET BETA';

// Équivalent d'un paiement : les euros au prix du premier pack de la boutique (500 gemmes = 4,99 €), et jamais moins que les
// gemmes achetées (les gros packs en donnaient plus). Achats de test (0 €) et remboursés : rien.
const worth = p => Math.max(p.gems || 0, Math.ceil(p.amount_cents * 500 / 499));
function preview() {
  const T = require('./tycoon'), st = T.settings().starter, by = new Map();
  for (const p of dbAll("SELECT p.*, u.username, u.discord_username FROM tycoon_purchases p JOIN users u ON u.id=p.user_id WHERE p.status='paid' AND p.amount_cents>0 ORDER BY p.created_at")) {
    const r = by.get(p.user_id) || { user_id: p.user_id, name: p.discord_username || p.username, cents: 0, n: 0, gems: 0, starter: false };
    r.cents += p.amount_cents; r.n++; r.gems += worth(p);
    if (!p.flash && p.gems === st.gems && p.amount_cents === st.price) r.starter = true;
    by.set(p.user_id, r);
  }
  let done = null; try { done = JSON.parse(dbGet('SELECT value FROM app_settings WHERE key=?', [KEY])?.value || 'null'); } catch { /* */ }
  const open = require('./ouverture').at();
  return { players: dbGet('SELECT COUNT(*) AS n FROM tycoon').n, buyers: [...by.values()].sort((a, b) => b.cents - a.cents), done, open, locked: !!open && Date.now() >= open, confirm: CONFIRM };
}
// Déconnecte les membres (jamais les admins). keepApp : garde ceux qui jouent dans l'app (compte app_accounts)
function logoutAll({ keepApp = false } = {}) {
  let app = new Set(), n = 0;
  if (keepApp) try { app = new Set(dbAll('SELECT user_id FROM app_accounts').map(r => r.user_id)); } catch { /* table absente : aucun compte de l'app */ }
  for (const r of dbAll('SELECT sid, data FROM sessions')) {
    let d = {}; try { d = JSON.parse(r.data); } catch { /* session illisible : supprimée */ }
    if (d.isAdmin || (keepApp && (!d.userId || app.has(d.userId)))) continue;
    dbRun('DELETE FROM sessions WHERE sid=?', [r.sid]); n++;
  }
  return n;
}
// Fermeture du site avant l'ouverture : une seule déconnexion générale, au premier démarrage
function logoutOnClose() {
  if (!require('./ouverture').closed() || dbGet("SELECT 1 AS x FROM app_settings WHERE key='site_closed_logout'")) return;
  const n = logoutAll({ keepApp: true });
  dbRun("INSERT INTO app_settings (key,value) VALUES ('site_closed_logout',?)", [JSON.stringify({ at: Date.now(), n })]);
  console.log(`[Fermeture] ${n} membre(s) déconnecté(s) du site`);
}
function run(confirmText, now = Date.now()) {
  if (confirmText !== CONFIRM) throw new Error(`Tape ${CONFIRM} pour confirmer.`);
  const p = preview();
  // Le jeu est ouvert au public : plus jamais de reset
  if (p.open && now >= p.open) throw new Error('Le jeu est ouvert : le reset n\'est plus possible.');
  const backup = dbBackup(14, 'avant-reset-tycoon');
  if (!backup) throw new Error('Sauvegarde impossible : rien n\'a été effacé.');
  const T = require('./tycoon'), st = T.settings().starter;
  dbRun('UPDATE tycoon_cards SET owner_id=NULL, list_price=NULL, active=0 WHERE owner_id IS NOT NULL');
  for (const t of ['tycoon', 'tycoon_fans', 'tycoon_events', 'tycoon_event_scores', 'tycoon_transfers', 'tycoon_admin_log']) dbRun(`DELETE FROM ${t}`);
  try { dbRun('DELETE FROM app_iap_intents WHERE used_by IS NULL'); } catch { /* table créée au premier achat dans l'app */ }
  T._clearCache();
  let gems = 0;
  for (const b of p.buyers) {
    const s = T.load(b.user_id, now), lines = [`${b.gems.toLocaleString('fr-FR')} gemmes`];
    s.gems = (s.gems || 0) + b.gems; gems += b.gems;
    if (b.starter) { E.grantCosmetic(s, st.cos); lines.push(`Tenue ${E.COS_BY_ID[st.cos]?.name || 'Rookie'}`); }
    s.delivered = [{ t: now, title: 'Merci d\'avoir soutenu la bêta !', lines, tuto: true }]; // montré après le tuto
    T.save(b.user_id, s);
  }
  const loggedOut = logoutAll();
  const out = { at: now, loggedOut, backup: require('path').basename(backup), players: p.players, buyers: p.buyers.length, gems };
  dbRun('INSERT INTO app_settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', [KEY, JSON.stringify(out)]);
  console.log('[Reset] Tycoon, ouverture :', JSON.stringify(out));
  return out;
}
module.exports = { preview, run, worth, logoutAll, logoutOnClose, CONFIRM };
