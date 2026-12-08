'use strict';
/**
 * Sources gratuites et sans clé du digest d'idées :
 *  - fortnite-api.com : actualités Battle Royale (en français), version du jeu, nouveaux cosmétiques ;
 *  - Google Trends (flux RSS France) : on ne garde que les tendances liées au jeu vidéo
 *    (les autres sujets, souvent sensibles ou sans rapport, sont écartés).
 */
const fetch = require('node-fetch');

const getJson = async (http, url) => {
  const res = await http(url, { headers: { 'User-Agent': 'K13-Loyalty' }, timeout: 15000 });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();

async function fortniteNews({ http = fetch } = {}) {
  const data = (await getJson(http, 'https://fortnite-api.com/v2/news/br?language=fr')).data || {};
  return (data.motds || []).map(m => ({ title: clean(m.title), body: clean(m.body).slice(0, 220) })).filter(m => /[a-zà-ÿ]{3}/i.test(m.title)).slice(0, 5);
}

// « ++Fortnite+Release-44.00-CL-61084164 » → « 44.00 » ; nouveaux cosmétiques (tenues d'abord)
async function fortniteNew({ http = fetch } = {}) {
  const data = (await getJson(http, 'https://fortnite-api.com/v2/cosmetics/new?language=fr')).data || {};
  const version = (String(data.build || '').match(/Release-(\d+\.\d+)/) || [])[1] || null;
  const order = { outfit: 0, pickaxe: 1, glider: 2, emote: 3, backpack: 4 };
  const items = (data.items?.br || [])
    .map(x => ({ name: clean(x.name), type: x.type?.value || '', typeLabel: x.type?.displayValue || '', rarity: x.rarity?.displayValue || '' }))
    .filter(x => x.name && x.name !== 'TBD' && x.name !== 'null')
    .sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9));
  return { version, count: items.length, items: items.slice(0, 8) };
}

const GAMING = /fortnite|epic games|battle royale|\bskin|saison|gaming|gamer|jeu vid[ée]o|esport|e-sport|twitch|stream|playstation|\bps5|xbox|nintendo|switch 2|steam|minecraft|roblox|valorant|league of legends|\blol\b|warzone|call of duty|gta|rocket league|apex|overwatch|zevent|kameto|karmine|vitality|squeezie|inoxtag|gotaga|mrbeast|ninja|\blan\b|manette|console|patch/i;

// Flux RSS Google Trends (France), filtré sur le jeu vidéo
async function gamingTrends({ http = fetch } = {}) {
  const res = await http('https://trends.google.com/trending/rss?geo=FR', { headers: { 'User-Agent': 'K13-Loyalty' }, timeout: 15000 });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const xml = await res.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m => ({
    title: clean((m[1].match(/<title>([\s\S]*?)<\/title>/) || [])[1]).replace(/<!\[CDATA\[|\]\]>/g, ''),
    traffic: clean((m[1].match(/<ht:approx_traffic>([\s\S]*?)<\/ht:approx_traffic>/) || [])[1]),
    news: [...m[1].matchAll(/<ht:news_item_title>([\s\S]*?)<\/ht:news_item_title>/g)].map(x => clean(x[1])).join(' '),
  }));
  return items.filter(t => GAMING.test(`${t.title} ${t.news}`)).slice(0, 5).map(({ title, traffic }) => ({ title, traffic }));
}

module.exports = { fortniteNews, fortniteNew, gamingTrends, GAMING };
