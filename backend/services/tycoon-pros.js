'use strict';
/**
 * Vrais joueurs pros des 6 jeux du Tycoon : pseudo, nationalité, rôle et note (pas de photo, pas de nom d'équipe).
 * Les notes et les stats sont celles du jeu (inventées), comme dans les jeux de foot.
 * Correspondances : Drop Zone = Fortnite, Nitro League = Rocket League, Board Brawl = TFT,
 * Clutch Protocol = Valorant, Lanes = League of Legends, Frontline = Call of Duty.
 * Une carte par joueur : elle arrive au mercato, puis dans les packs Or et mieux (80+).
 * Format : [pseudo, nationalité, rôle, note] ; rôles : igl, fragger, support, flex.
 * Sources : résultats et rosters 2025 (FNCS Global Championship, RLCS Worlds, VALORANT Champions, LoL Worlds,
 * CDL 2025-26, TFT Tactician's Crown).
 */
const PROS = {
  dropzone: [
    ['Peterbot', 'us', 'fragger', 94], ['Queasy', 'rs', 'fragger', 94], ['Merstach', 'lv', 'igl', 93], ['Pollo', 'us', 'igl', 91],
    ['MrSavage', 'no', 'fragger', 90], ['Fredoxie', 'fr', 'fragger', 90], ['K1nG', 'br', 'fragger', 90], ['Japko', 'pl', 'igl', 89],
    ['Clix', 'us', 'fragger', 89], ['Veno', 'gb', 'fragger', 88], ['Reet', 'us', 'fragger', 87], ['Acorn', 'us', 'support', 87],
    ['Ark', 'us', 'fragger', 87], ['Phzin', 'br', 'igl', 87], ['Bugha', 'us', 'fragger', 86], ['Ajerss', 'us', 'igl', 86],
    ['Cooper', 'us', 'support', 86], ['Cadu', 'br', 'fragger', 86], ['EpikWhale', 'us', 'fragger', 85], ['Sxhool', 'us', 'igl', 85],
    ['Fazer', 'br', 'support', 85], ['Koyota', 'jp', 'fragger', 85], ['Salko', 'us', 'support', 84], ['Tisco', 'br', 'igl', 84],
    ['Stryker', 'br', 'support', 84], ['Gabzera', 'br', 'fragger', 84], ['Scarpa', 'br', 'flex', 83], ['WeY', 'br', 'support', 83],
    ['Rise', 'jp', 'igl', 83], ['yuma', 'jp', 'support', 83],
  ],
  nitro: [
    ['zen', 'fr', 'fragger', 94], ['Vatira', 'fr', 'fragger', 93], ['BeastMode', 'us', 'fragger', 92], ['Atomic', 'us', 'flex', 91],
    ['Daniel', 'us', 'igl', 91], ['Trk511', 'sa', 'fragger', 91], ['Atow', 'fr', 'support', 90], ['M0nkey M00n', 'fr', 'igl', 90],
    ['Rw9', 'sa', 'igl', 90], ['ApparentlyJack', 'gb', 'igl', 89], ['Kiileerrz', 'sa', 'support', 89], ['Firstkiller', 'us', 'fragger', 89],
    ['ExoTiiK', 'fr', 'support', 88], ['Joreuz', 'nl', 'support', 88], ['yANXNZ', 'br', 'fragger', 88], ['Nwpo', 'sa', 'flex', 87],
    ['Lostt', 'br', 'support', 86], ['DRUFINHO', 'br', 'igl', 86], ['kv1', 'br', 'fragger', 86], ['swiftt', 'br', 'flex', 85],
    ['Superlachie', 'au', 'igl', 85], ['Motta', 'br', 'support', 84], ['Amphis', 'au', 'flex', 84],
  ],
  board: [
    ['Dishsoap', 'us', 'igl', 91], ['Huanmie', 'cn', 'fragger', 90], ['Flancy', 'cn', 'igl', 89], ['Setsuko', 'us', 'fragger', 89],
    ['LituChuan', 'cn', 'flex', 88], ['k3soju', 'us', 'igl', 88], ['Binteum', 'kr', 'fragger', 88], ['XunGe', 'cn', 'support', 87],
    ['Ningli', 'cn', 'fragger', 87], ['Milala', 'us', 'flex', 87], ['Dr Oh', 'kr', 'igl', 87], ['LiShao', 'cn', 'support', 86],
    ['Rereplay', 'us', 'fragger', 86], ['Dmen', 'kr', 'flex', 86], ['Jip Pok', 'kr', 'support', 85], ['Vclf', 'br', 'igl', 84],
    ['GVidigal', 'br', 'fragger', 84], ['DobZ', 'br', 'support', 83], ['Korumau7', 'jp', 'flex', 83],
  ],
  clutch: [
    ['aspas', 'br', 'fragger', 93], ['Alfajer', 'tr', 'fragger', 92], ['ZmjjKK', 'cn', 'fragger', 92], ['Chronicle', 'ru', 'flex', 91],
    ['kaajak', 'pl', 'fragger', 91], ['trent', 'us', 'flex', 91], ['something', 'ru', 'fragger', 91], ['MiniBoo', 'lt', 'fragger', 90],
    ['mada', 'ca', 'fragger', 90], ['leaf', 'us', 'fragger', 90], ['f0rsakeN', 'id', 'igl', 90], ['Jinggg', 'sg', 'fragger', 90],
    ['BuZz', 'kr', 'fragger', 90], ['crashies', 'us', 'support', 89], ['benjyfishy', 'gb', 'flex', 89], ['Wo0t', 'tr', 'fragger', 89],
    ['nAts', 'ru', 'support', 89], ['zekken', 'us', 'fragger', 89], ['jawgemo', 'us', 'fragger', 89], ['s0m', 'us', 'support', 89],
    ['d4v41', 'my', 'flex', 89], ['iZu', 'kr', 'fragger', 89], ['Meteor', 'kr', 'fragger', 89], ['MaKo', 'kr', 'igl', 89],
    ['CHICHOO', 'cn', 'fragger', 89], ['Jemkin', 'ru', 'fragger', 89], ['Boaster', 'gb', 'igl', 88], ['RieNs', 'tr', 'support', 88],
    ['kamo', 'pl', 'fragger', 88], ['paTiTek', 'pl', 'flex', 88], ['N4RRATE', 'us', 'fragger', 88], ['valyn', 'us', 'igl', 88],
    ['Ethan', 'us', 'igl', 88], ['brawk', 'us', 'flex', 88], ['stax', 'kr', 'igl', 88], ['Smoggy', 'cn', 'flex', 88],
    ['whz', 'cn', 'fragger', 88], ['Boo', 'lt', 'igl', 87], ['johnqt', 'ma', 'igl', 87], ['skuba', 'us', 'support', 87],
    ['carpe', 'kr', 'flex', 87], ['freeing', 'kr', 'fragger', 87], ['HYUNMIN', 'kr', 'flex', 87], ['BeYn', 'kr', 'support', 87],
    ['nobody', 'cn', 'igl', 87], ['Knight', 'cn', 'flex', 87], ['monyet', 'id', 'fragger', 87], ['trexx', 'ru', 'support', 86],
    ['Zellsis', 'us', 'flex', 86], ['Flickless', 'be', 'fragger', 86], ['artzin', 'br', 'fragger', 86], ['cortezia', 'br', 'flex', 86],
    ['Flashback', 'kr', 'fragger', 86], ['Jieni7', 'cn', 'support', 86], ['Levius', 'cn', 'support', 86], ['rushia', 'cn', 'flex', 86],
    ['xffero', 'id', 'support', 86], ['bang', 'us', 'support', 85], ['Cloud', 'ru', 'igl', 85], ['westside', 'pl', 'fragger', 85],
    ['ara', 'ro', 'flex', 85], ['xenom', 'br', 'support', 85], ['Verno', 'us', 'igl', 85], ['nephh', 'sg', 'igl', 85],
    ['Kushy', 'id', 'flex', 85], ['GRUBINHO', 'pl', 'support', 84],
  ],
  lanes: [
    ['Faker', 'kr', 'fragger', 94], ['Chovy', 'kr', 'fragger', 94], ['Keria', 'kr', 'support', 93], ['Ruler', 'kr', 'fragger', 93],
    ['Kiin', 'kr', 'flex', 92], ['Canyon', 'kr', 'igl', 92], ['Viper', 'kr', 'fragger', 92], ['Knight', 'cn', 'fragger', 92],
    ['Oner', 'kr', 'igl', 91], ['Gumayusi', 'kr', 'fragger', 91], ['Zeus', 'kr', 'flex', 91], ['Bin', 'cn', 'flex', 91],
    ['Caps', 'dk', 'fragger', 91], ['Zeka', 'kr', 'fragger', 90], ['Bdd', 'kr', 'fragger', 90], ['Kanavi', 'kr', 'igl', 90],
    ['JackeyLove', 'cn', 'fragger', 90], ['Elk', 'cn', 'fragger', 90], ['Doran', 'kr', 'flex', 89], ['Peanut', 'kr', 'igl', 89],
    ['Delight', 'kr', 'support', 89], ['369', 'cn', 'flex', 89], ['Tarzan', 'kr', 'igl', 89], ['Hope', 'cn', 'fragger', 89],
    ['Hans Sama', 'fr', 'fragger', 89], ['TheShy', 'cn', 'flex', 89], ['Rookie', 'kr', 'fragger', 89], ['ShowMaker', 'kr', 'fragger', 89],
    ['Duro', 'kr', 'support', 88], ['PerfecT', 'kr', 'flex', 88], ['Cuzz', 'kr', 'igl', 88], ['deokdam', 'kr', 'fragger', 88],
    ['Creme', 'cn', 'fragger', 88], ['On', 'cn', 'support', 88], ['Shanks', 'cn', 'fragger', 88], ['BrokenBlade', 'de', 'flex', 88],
    ['Upset', 'de', 'fragger', 88], ['Caliste', 'fr', 'fragger', 88], ['Aiming', 'kr', 'fragger', 88], ['Crisp', 'cn', 'support', 87],
    ['Beichuan', 'cn', 'igl', 87], ['Flandre', 'cn', 'flex', 87], ['Kael', 'kr', 'support', 87], ['Mikyx', 'si', 'support', 87],
    ['Canna', 'kr', 'flex', 87], ['Inspired', 'pl', 'igl', 87], ['Lucid', 'kr', 'igl', 87], ['Peter', 'kr', 'support', 86],
    ['SkewMond', 'fr', 'igl', 86], ['Labrov', 'gr', 'support', 86], ['Razork', 'es', 'igl', 86], ['Yike', 'se', 'igl', 86],
    ['Vladi', 'gr', 'fragger', 86], ['Targamas', 'be', 'support', 86], ['Bwipo', 'be', 'flex', 86], ['Quad', 'kr', 'fragger', 86],
    ['BeryL', 'kr', 'support', 86], ['Elyoya', 'es', 'igl', 86], ['Supa', 'es', 'fragger', 86], ['Blaber', 'us', 'igl', 86],
    ['Oscarinin', 'es', 'flex', 85], ['Poby', 'kr', 'fragger', 85], ['Massu', 'us', 'fragger', 85], ['Busio', 'us', 'support', 85],
    ['Alvaro', 'es', 'support', 85], ['Zven', 'dk', 'fragger', 84], ['Thanatos', 'kr', 'flex', 84],
  ],
  frontline: [
    ['Shotzzy', 'us', 'fragger', 93], ['Dashy', 'ca', 'fragger', 92], ['Huke', 'us', 'flex', 91], ['HyDra', 'fr', 'fragger', 91],
    ['Simp', 'us', 'fragger', 91], ['Mercules', 'us', 'support', 90], ['aBeZy', 'us', 'fragger', 90], ['Kenny', 'us', 'flex', 89],
    ['Pred', 'au', 'fragger', 89], ['Snoopy', 'us', 'igl', 88], ['Drazah', 'us', 'flex', 88], ['Cellium', 'us', 'igl', 88],
    ['Scrap', 'us', 'support', 87], ['Abuzah', 'us', 'support', 87], ['CleanX', 'gb', 'fragger', 87], ['04', 'us', 'flex', 86],
    ['Purj', 'us', 'support', 86], ['Cammy', 'ca', 'flex', 86], ['KiSMET', 'us', 'support', 86], ['Insight', 'us', 'igl', 86],
    ['MettalZ', 'es', 'fragger', 86], ['Kremp', 'us', 'flex', 86], ['Nastie', 'us', 'fragger', 85], ['Exnid', 'us', 'flex', 85],
    ['ReeaL', 'us', 'support', 85], ['SupeR', 'es', 'flex', 85], ['RenKoR', 'es', 'igl', 85], ['Traixx', 'es', 'support', 85],
    ['SlasheR', 'us', 'igl', 85],
  ],
};
// Stats du jeu : une stat forte selon le rôle, une stat faible, le reste autour de la note
// (VIS, CON, EDT, QI, CLT dans l'ordre de E.CARD_STATS)
const STRONG = { fragger: [0, 4], igl: [3, 1], support: [1, 3], flex: [2, 0] };
function hash(s) { let h = 2166136261; for (const ch of s) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function statsFor(name, role, ovr) {
  const [a, b] = STRONG[role] || STRONG.flex, h = hash(name), weak = [0, 1, 2, 3, 4].filter(i => i !== a && i !== b)[h % 3];
  return [0, 1, 2, 3, 4].map(i => Math.max(40, Math.min(99, ovr + (i === a ? 4 : i === b ? 2 : i === weak ? -6 : ((h >> (i * 3)) % 5) - 2))));
}
const LIST = Object.entries(PROS).flatMap(([game, l]) => l.map(([name, nat, role, ovr]) => ({ name, game, nat, role, ovr, stats: statsFor(name, role, ovr) })));
module.exports = { PROS, LIST, statsFor };
