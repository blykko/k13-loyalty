'use strict';
/**
 * Banque d'idées de posts (gratuite, sans IA) : modèles par plateforme, complétés avec l'actualité de la
 * semaine. Un modèle n'est proposé que si toutes ses variables sont connues.
 *
 * Variables : {news} titre d'une actu Fortnite · {version} version du jeu · {skin} nouvelle tenue
 *             {competition} compétition de la semaine · {jour} son jour · {result} dernier résultat K13
 *             {joueur} joueur K13 récent · {trend} tendance gaming du moment
 * Une idée = une plateforme, un format (ce qu'on filme / écrit) et une accroche à adapter.
 */
const T = (id, platform, format, hook) => ({ id, platform, format, hook });

const BANK = [
  // ── TikTok ─────────────────────────────────────────────────────────────────
  T('tt-news-react', 'TikTok', 'Réaction face cam à l\'actu (15-30 s)', 'On réagit à « {news} » : bonne ou mauvaise nouvelle pour la compét ?'),
  T('tt-news-test', 'TikTok', 'Test en jeu filmé, verdict à la fin', '« {news} » : on a testé pour vous, voici le verdict K13'),
  T('tt-version-tier', 'TikTok', 'Tier list rapide sur fond de gameplay', 'Tier list des armes de la {version} selon nos joueurs'),
  T('tt-version-meta', 'TikTok', 'Clip « 3 choses à savoir » en texte à l\'écran', '3 changements de la {version} qui vont changer vos games de cup'),
  T('tt-skin-combo', 'TikTok', 'Transition vestiaire → gameplay', 'Le meilleur combo avec {skin} ? On vous montre le nôtre'),
  T('tt-skin-vote', 'TikTok', 'Sondage en commentaire', '{skin} : skin tryhard ou skin chill ? Dites-le en commentaire'),
  T('tt-comp-pov', 'TikTok', 'POV préparation (warm-up, échauffement, vocal)', 'POV : il te reste 1 h avant la {competition}'),
  T('tt-comp-prono', 'TikTok', 'Pronostic face cam', '{jour}, {competition} : on vise quoi ? Pronostic en direct'),
  T('tt-result-clip', 'TikTok', 'Meilleur clip de la game, sous-titré', 'Le moment où on a fait {result}'),
  T('tt-result-story', 'TikTok', 'Storytime avec clips', 'Comment on a fini {result} (on y croyait plus)'),
  T('tt-player-day', 'TikTok', 'Une journée avec un joueur', 'Une journée dans la vie de {joueur}, joueur K13'),
  T('tt-player-setup', 'TikTok', 'Visite du setup', 'Le setup de {joueur} : souris, sensi, réglages'),
  T('tt-player-tips', 'TikTok', 'Astuce en 20 s', 'L\'astuce de {joueur} que personne n\'utilise en cup'),
  T('tt-trend-fn', 'TikTok', 'Reprise d\'une tendance avec gameplay', '{trend}, version Fortnite par K13'),
  T('tt-community', 'TikTok', 'Montage des meilleurs clips de la commu', 'Vos meilleurs clips de la semaine : envoyez-les sur le Discord'),
  T('tt-funny', 'TikTok', 'Bloopers de la semaine', 'Les fails de la semaine chez K13 (on assume)'),
  T('tt-challenge', 'TikTok', 'Défi entre joueurs', 'Défi : un kill seulement à la pioche, qui tient le plus longtemps ?'),
  T('tt-qna', 'TikTok', 'Réponse vidéo à un commentaire', 'On répond à vos questions sur l\'équipe K13'),

  // ── X ──────────────────────────────────────────────────────────────────────
  T('x-news-opinion', 'X', 'Tweet d\'avis + sondage', '« {news} »\n\nBonne nouvelle pour la scène compét ? 👇'),
  T('x-version-poll', 'X', 'Sondage 4 choix', '{version} : la meilleure nouveauté pour vous ?'),
  T('x-version-thread', 'X', 'Thread court (3-4 tweets)', 'Ce qui change pour la compét avec la {version} 🧵'),
  T('x-skin-poll', 'X', 'Sondage 2 choix', '{skin} : tu le prends ou pas ?'),
  T('x-comp-hype', 'X', 'Annonce avec visuel du planning', '{jour} : {competition} 🔥 On compte sur vous en live !'),
  T('x-comp-prono', 'X', 'Question à la commu', '{competition} {jour} : quel top pour K13 ? Les pronos les plus proches gagnent un rôle Discord'),
  T('x-result-recap', 'X', 'Récap en un tweet', '{result} ✅ Merci pour le soutien, on continue'),
  T('x-result-clip', 'X', 'Clip 20 s + texte court', 'Le play qui nous a donné {result} 👀'),
  T('x-player-spot', 'X', 'Mise en avant d\'un joueur', 'Petite dédicace à {joueur} cette semaine 💚'),
  T('x-player-question', 'X', 'Question posée par un joueur', '{joueur} vous pose la question : meilleure arme de la saison ?'),
  T('x-trend', 'X', 'Réaction à la tendance', '{trend} : vous en pensez quoi ?'),
  T('x-community-rt', 'X', 'Appel à la commu', 'Postez votre meilleur clip de la semaine en réponse, on RT les meilleurs'),
  T('x-throwback', 'X', 'Throwback (ancien clip ou photo)', 'Throwback : il y a un an chez K13…'),
  T('x-loyalty', 'X', 'Rappel K13 Loyalty', 'Vous gagnez des points K13 rien qu\'en regardant les lives : le lien est en bio'),
  T('x-gm', 'X', 'Tweet d\'engagement simple', 'Votre plus grosse victoire de la semaine ? Racontez 👇'),

  // ── Instagram ──────────────────────────────────────────────────────────────
  T('ig-news-carousel', 'Instagram', 'Carrousel 4-5 slides', '« {news} » expliqué en 5 slides'),
  T('ig-version-carousel', 'Instagram', 'Carrousel « avant / après »', '{version} : ce qui change, slide par slide'),
  T('ig-skin-story', 'Instagram', 'Story sondage', 'Story : {skin}, oui ou non ?'),
  T('ig-skin-reel', 'Instagram', 'Reel vestiaire', 'Nos joueurs testent {skin} en game'),
  T('ig-comp-story', 'Instagram', 'Story compte à rebours', 'Compte à rebours : {competition} {jour}'),
  T('ig-comp-post', 'Instagram', 'Visuel planning de la semaine', 'Le programme de la semaine, avec {competition} {jour}'),
  T('ig-result-post', 'Instagram', 'Affiche résultat (Studio)', '{result} 🏆 Affiche à générer dans le Studio'),
  T('ig-result-reel', 'Instagram', 'Reel des meilleurs moments', 'Les 30 secondes qui nous ont donné {result}'),
  T('ig-player-portrait', 'Instagram', 'Portrait photo + 3 questions', 'Portrait : {joueur} (main, objectif de la saison, rituel avant une cup)'),
  T('ig-player-reel', 'Instagram', 'Reel « 3 réglages »', 'Les réglages de {joueur} en 3 slides'),
  T('ig-trend-reel', 'Instagram', 'Reel sur la tendance', '{trend} : notre version'),
  T('ig-bts', 'Instagram', 'Coulisses en story', 'Les coulisses d\'une soirée de cup chez K13'),
  T('ig-community', 'Instagram', 'Repost des fans', 'Vos fan arts et vos clips : on repartage les meilleurs en story'),
  T('ig-jersey', 'Instagram', 'Photo du maillot porté', 'Le maillot K13 porté par la commu : identifiez-nous'),
  T('ig-quiz', 'Instagram', 'Story quiz', 'Quiz : retrouvez à quel joueur K13 appartient ce setup'),
];

const PLATFORMS = ['TikTok', 'X', 'Instagram'];
const varsOf = hook => [...hook.matchAll(/\{(\w+)\}/g)].map(m => m[1]);
const fill = (hook, vars) => hook.replace(/\{(\w+)\}/g, (_, k) => vars[k]);

// Générateur pseudo-aléatoire déterministe (même semaine → même sélection, testable)
function rng(seed) {
  let s = [...String(seed)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 2166136261);
  return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/**
 * 5 idées variées : au moins une par plateforme, priorité aux modèles qui utilisent l'actu de la semaine,
 * en évitant les modèles proposés récemment (recent : ids).
 * @param values { news: [..], version, skin: [..], competition: [{ name, day }], result: [..], joueur: [..], trend: [..] }
 */
function pickIdeas(values, { count = 5, seed = 'k13', recent = [] } = {}) {
  const rand = rng(seed);
  const pickOne = arr => arr[Math.floor(rand() * arr.length)];
  const available = BANK.filter(t => varsOf(t.hook).every(v => (v === 'jour' ? values.competition?.length : Array.isArray(values[v]) ? values[v].length : values[v])));
  // Thème d'un modèle : sa variable principale (actu, skin, compétition…) ou « libre »
  const theme = t => varsOf(t.hook).filter(v => v !== 'jour')[0] || 'libre';
  const score = t => (recent.includes(t.id) ? -10 : 0) + (theme(t) === 'libre' ? 0 : 2) + rand() * 1.5;
  const ranked = [...available].sort((a, b) => score(b) - score(a));
  const chosen = [];
  const themes = () => new Set(chosen.map(theme));
  // Une idée par plateforme, puis des thèmes différents (pas cinq idées sur la même compétition), puis le reste
  for (const p of PLATFORMS) { const t = ranked.find(x => x.platform === p && !chosen.includes(x) && !themes().has(theme(x))) || ranked.find(x => x.platform === p && !chosen.includes(x)); if (t) chosen.push(t); }
  for (const t of ranked) { if (chosen.length >= count) break; if (!chosen.includes(t) && (theme(t) === 'libre' || !themes().has(theme(t)))) chosen.push(t); }
  for (const t of ranked) { if (chosen.length >= count) break; if (!chosen.includes(t)) chosen.push(t); }
  const usedVar = {};
  return chosen.slice(0, count).map(t => {
    const vars = {};
    for (const v of varsOf(t.hook)) {
      if (v === 'jour') continue;
      const list = Array.isArray(values[v]) ? values[v] : [values[v]];
      // varie les valeurs d'une idée à l'autre (pas cinq fois la même actu)
      const fresh = list.filter(x => !(usedVar[v] || []).includes(x));
      vars[v] = pickOne(fresh.length ? fresh : list);
      (usedVar[v] ||= []).push(vars[v]);
    }
    if (vars.competition) { vars.jour = vars.competition.day; vars.competition = vars.competition.name; }
    return { id: t.id, platform: t.platform, format: t.format, hook: fill(t.hook, vars) };
  });
}

module.exports = { BANK, PLATFORMS, pickIdeas, varsOf };
