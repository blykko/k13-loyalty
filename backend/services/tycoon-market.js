'use strict';
/**
 * Mercato du K13 Tycoon : des cartes de joueurs façon FIFA (note /99, 5 stats), chacune en UN seul exemplaire.
 *  - Libre : n'importe qui l'achète au jeu, au prix de la carte.
 *  - Possédée : le joueur est dans l'orga du membre (il garde ses cups, son PR, son entraînement).
 *    Le membre peut la mettre en vente à son prix ; un autre membre l'achète, le vendeur touche le prix moins 5 %.
 *  - Libérer : le joueur repart au mercato du jeu, le membre récupère 50 % du prix de la carte.
 * Tout se paie en earnings ($) du jeu : aucune gemme ni argent réel ne passe d'un membre à l'autre.
 */
const E = require('../../frontend/public/js/tycoon-engine');
const { dbGet, dbAll, dbRun } = require('../models/db');

const TAX = 0.05, RELEASE = 0.5, LIST_MIN = 0.5, LIST_MAX = 50;
const T = () => require('./tycoon');

// Joueurs de départ (l'admin les modifie, en ajoute ou en retire dans l'onglet Tycoon)
const SEED = [
  ['Pruzen', 'K13', 97, [98, 96, 97, 95, 99]], ['Firen', 'K13', 96, [95, 97, 96, 96, 95]],
  ['Vexa', '', 89, [91, 88, 90, 86, 88]], ['Kalyo', '', 87, [85, 90, 88, 86, 84]], ['Snipz', '', 85, [92, 80, 82, 84, 86]],
  ['Ryzon', '', 84, [83, 86, 85, 82, 83]], ['Mélo', '', 82, [80, 84, 83, 82, 80]], ['Tokaz', '', 81, [84, 78, 80, 81, 82]],
  ['Nova', '', 78, [79, 77, 78, 76, 80]], ['Jinx', '', 76, [74, 78, 77, 75, 76]], ['Orka', '', 75, [77, 73, 74, 76, 74]],
  ['Lumen', '', 73, [72, 75, 73, 71, 74]], ['Zeffo', '', 72, [74, 70, 71, 72, 73]], ['Pixl', '', 70, [69, 72, 70, 70, 69]],
  ['Brizz', '', 68, [70, 66, 67, 68, 69]], ['Kayou', '', 66, [65, 68, 66, 65, 66]], ['Tilou', '', 64, [66, 62, 63, 64, 65]], ['Mixo', '', 62, [60, 64, 62, 61, 63]],
];
let seeded = false;
function seed() {
  if (seeded) return; seeded = true;
  if (dbGet('SELECT COUNT(*) AS n FROM tycoon_cards').n) return;
  for (const [name, club, ovr, st] of SEED) dbRun('INSERT INTO tycoon_cards (name, club, ovr, stats) VALUES (?,?,?,?)', [name, club, ovr, JSON.stringify(Object.fromEntries(E.CARD_STATS.map(([k], i) => [k, st[i]])))]);
}

function parse(row) {
  if (!row) return null;
  let stats = {}; try { stats = JSON.parse(row.stats || '{}'); } catch {}
  return { id: row.id, name: row.name, club: row.club || '', ovr: row.ovr, stats, rarity: row.rarity || E.cardRarity(row.ovr), price: row.price > 0 ? row.price : E.cardPrice(row.ovr), owner_id: row.owner_id || null, list_price: row.list_price || null, active: !!row.active };
}
const card = id => parse(dbGet('SELECT * FROM tycoon_cards WHERE id=?', [Number(id)]));
const nameOf = id => { const u = dbGet('SELECT username, discord_username FROM users WHERE id=?', [id]); return u ? u.discord_username || u.username : '?'; };

function list(userId) {
  seed();
  const rows = dbAll('SELECT c.*, u.username, u.discord_username FROM tycoon_cards c LEFT JOIN users u ON u.id=c.owner_id WHERE c.active=1 ORDER BY c.ovr DESC, c.id');
  return rows.map(r => ({ ...parse(r), owner: r.owner_id ? (r.discord_username || r.username) : null, mine: r.owner_id === userId }));
}

// Charge une partie et l'avance jusqu'à maintenant (mêmes bonus que le jeu)
async function open(userId, now) {
  const t = T(), c = t.settings(), b = await t.bonusesOf(userId), h = t.hypeOf(userId, c);
  const s = t.load(userId, now);
  E.settle(s, now, t.modsFor(b, c, h.bonus));
  return s;
}
const fail = m => { throw new E.GameError(m); };

async function act(userId, a = {}) {
  seed();
  const now = Date.now(), t = T();
  const c = card(a.card);
  if (!c || !c.active) fail('Joueur introuvable au mercato.');

  if (a.type === 'buy') {
    if (c.owner_id === userId) fail('Ce joueur est déjà dans ton orga.');
    const price = c.owner_id ? c.list_price : c.price;
    if (c.owner_id && !price) fail(`${c.name} n'est pas à vendre.`);
    const s = await open(userId, now);
    const team = E.freeTeam(s, a.team);
    if (team < 0) fail('Toutes tes équipes sont pleines : crée une équipe ou libère un joueur.');
    if ((s.earnings || 0) < price) fail(`Il te faut ${E.usd(price)} d'earnings.`);
    // Le vendeur : on retire le joueur de son orga (il part avec ses cups et son entraînement) et on le paie
    let moved = null;
    if (c.owner_id) {
      const seller = await open(c.owner_id, now);
      const idx = seller.players.findIndex(p => p.card === c.id);
      if (idx >= 0) {
        if (seller.players.length <= 1) fail(`${c.name} est le dernier joueur de son orga : il ne peut pas partir.`);
        moved = E.removePlayer(seller, idx);
      }
      seller.earnings = (seller.earnings || 0) + Math.floor(price * (1 - TAX));
      t.save(c.owner_id, seller);
    }
    s.earnings -= price;
    const p = E.addCardPlayer(s, c, team, now, moved);
    t.save(userId, s);
    dbRun('UPDATE tycoon_cards SET owner_id=?, list_price=NULL WHERE id=?', [userId, c.id]);
    dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,?,?)', [c.id, c.owner_id, userId, price]);
    if (c.owner_id) notifySale(c, c.owner_id, userId, price);
    return { message: `${p.name} rejoint ${s.teams[team].name} !`, player: s.players.length - 1 };
  }

  if (c.owner_id !== userId) fail('Ce joueur n\'est pas dans ton orga.');

  if (a.type === 'list') {
    if (a.price === null || a.price === undefined || a.price === '' || Number(a.price) === 0) {
      dbRun('UPDATE tycoon_cards SET list_price=NULL WHERE id=?', [c.id]);
      return { message: `${c.name} n'est plus à vendre.` };
    }
    const price = Math.round(Number(a.price));
    if (!(price >= c.price * LIST_MIN && price <= c.price * LIST_MAX)) fail(`Prix entre ${E.usd(Math.ceil(c.price * LIST_MIN))} et ${E.usd(Math.floor(c.price * LIST_MAX))}.`);
    dbRun('UPDATE tycoon_cards SET list_price=? WHERE id=?', [price, c.id]);
    return { message: `${c.name} est en vente à ${E.usd(price)}.` };
  }

  if (a.type === 'release') {
    const s = await open(userId, now);
    const idx = s.players.findIndex(p => p.card === c.id);
    if (idx >= 0) E.removePlayer(s, idx);
    const back = Math.floor(c.price * RELEASE);
    s.earnings = (s.earnings || 0) + back;
    t.save(userId, s);
    dbRun('UPDATE tycoon_cards SET owner_id=NULL, list_price=NULL WHERE id=?', [c.id]);
    dbRun('INSERT INTO tycoon_transfers (card_id, from_id, to_id, price) VALUES (?,?,NULL,?)', [c.id, userId, back]);
    return { message: `${c.name} repart au mercato : +${E.usd(back)}.` };
  }
  fail('Action inconnue.');
}

function notifySale(c, sellerId, buyerId, price) {
  try {
    const n = require('./notify');
    if (!n.ready()) return;
    const { EmbedBuilder } = require('discord.js');
    n.dmUser(sellerId, new EmbedBuilder().setColor(0x22c55e).setTitle(`💸 ${c.name} a été vendu`)
      .setDescription(`${nameOf(buyerId)} l'a acheté au mercato du K13 Tycoon : +${E.usd(Math.floor(price * (1 - TAX)))} d'earnings pour ton orga.`)
      .setURL(n.siteUrl() || null));
  } catch {}
}

// ── Admin ───────────────────────────────────────────────────────────────────────
function adminList() {
  seed();
  return dbAll('SELECT c.*, u.username, u.discord_username FROM tycoon_cards c LEFT JOIN users u ON u.id=c.owner_id ORDER BY c.active DESC, c.ovr DESC').map(r => ({ ...parse(r), owner: r.owner_id ? (r.discord_username || r.username) : null, autoPrice: !(r.price > 0) }));
}
function adminSaveCard(input = {}) {
  seed();
  const name = String(input.name || '').replace(/[^\p{L}\p{N} _.\-]/gu, '').trim().slice(0, 16);
  if (name.length < 2) fail('Pseudo : 2 à 16 caractères.');
  const stats = Object.fromEntries(E.CARD_STATS.map(([k]) => [k, Math.max(1, Math.min(99, Math.round(Number(input.stats?.[k]) || 50)))]));
  const ovr = Math.max(40, Math.min(99, Math.round(Number(input.ovr) || Object.values(stats).reduce((x, y) => x + y, 0) / E.CARD_STATS.length)));
  const price = Number(input.price) > 0 ? Math.round(Number(input.price)) : null;
  const club = String(input.club || '').trim().slice(0, 12);
  const active = input.active === false ? 0 : 1;
  if (input.id) {
    const old = card(input.id);
    if (!old) fail('Carte introuvable.');
    dbRun('UPDATE tycoon_cards SET name=?, club=?, ovr=?, stats=?, price=?, active=? WHERE id=?', [name, club, ovr, JSON.stringify(stats), price, active, old.id]);
    return card(old.id);
  }
  const r = dbRun('INSERT INTO tycoon_cards (name, club, ovr, stats, price, active) VALUES (?,?,?,?,?,?)', [name, club, ovr, JSON.stringify(stats), price, active]);
  return card(r.lastInsertRowid || dbGet('SELECT MAX(id) AS id FROM tycoon_cards').id);
}
// Retirer une carte : elle sort du mercato ; si un membre l'a, le joueur reste dans son orga mais redevient un joueur normal
async function adminRemoveCard(id) {
  const c = card(id);
  if (!c) fail('Carte introuvable.');
  if (c.owner_id) {
    const t = T(), s = t.load(c.owner_id, Date.now());
    for (const p of s.players) if (p.card === c.id) delete p.card;
    t.save(c.owner_id, s);
  }
  dbRun('DELETE FROM tycoon_cards WHERE id=?', [c.id]);
  return { ok: true };
}

module.exports = { list, act, adminList, adminSaveCard, adminRemoveCard, TAX, RELEASE, LIST_MIN, LIST_MAX, _seed: () => { seeded = false; seed(); } };
