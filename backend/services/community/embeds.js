'use strict';
/**
 * Style commun des messages du bot (repris de l'embed « Salons Grind K13 » du serveur) :
 * barre turquoise, titre court, intro, sections « emoji + **titre** » suivies de listes en citation (> - …),
 * phrase de fin, pied de page K13 Esport avec le logo.
 */
const { EmbedBuilder } = require('discord.js');

const COLORS = { turquoise: 0x21D4C6, green: 0x22C55E, red: 0xEF4444, amber: 0xF59E0B, blue: 0x3B82F6, grey: 0x64748B, gold: 0xF2B84B };

const logo = () => {
  try { const u = require('../notify').siteUrl(); return u ? `${u}/img/k13-logo.png` : null; } catch { return null; }
};

// Liste en citation : > - ligne
const quote = lines => lines.filter(l => l !== null && l !== undefined && l !== '').map(l => `> - ${l}`).join('\n');
const section = ({ icon = '', title, lines = [], text = '' }) => [`${icon ? `${icon} ` : ''}**${title}**`, lines.length ? quote(lines) : text].filter(Boolean).join('\n');

function k13Embed({ color = COLORS.turquoise, title, url, intro, sections = [], outro, footer = 'K13 Esport', image, thumbnail, author, timestamp } = {}) {
  const e = new EmbedBuilder().setColor(color);
  if (title) e.setTitle(String(title).slice(0, 256));
  if (url) e.setURL(url);
  const desc = [intro, ...sections.filter(Boolean).map(section), outro].filter(Boolean).join('\n\n');
  if (desc) e.setDescription(desc.slice(0, 4096));
  if (footer !== null) e.setFooter({ text: footer, ...(logo() ? { iconURL: logo() } : {}) });
  if (image) e.setImage(image);
  if (thumbnail) e.setThumbnail(thumbnail);
  if (author) e.setAuthor(author);
  if (timestamp) e.setTimestamp(timestamp === true ? new Date() : new Date(timestamp));
  return e;
}

module.exports = { k13Embed, quote, section, COLORS };
