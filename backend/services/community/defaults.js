'use strict';
/**
 * Valeurs par défaut du module Communauté : IDs repris de l'ancien accueil_bot et du serveur K13,
 * textes du bot (tous modifiables depuis l'admin, onglet Communauté → Textes) et réglages des commandes.
 */

const SETTINGS = {
  channels: {
    logs: '1398962773786103900',            // arrivées / départs, MP reçus, alertes staff
    grindReport: '1398962773786103900',     // rapport hebdo des grinders
    grindLeaderboard: '1341188044321194050', // #grind : classement hebdo des grinders
    grindApplications: '1398962773786103900', // fiches de candidature (boutons du staff)
    welcome: '1272871264532566017',         // salon où s'ouvre le fil privé de bienvenue de chaque arrivant
    pronos: '1325219791987937341',          // #concours
    absencesFortnite: '1349671958630891540',
    absencesBrawl: '1477439610698338314',
  },
  roles: {
    staff: '1274411826410422385',           // pingé quand un MP arrive
    grindManager: '1341201533941055561',    // gère les grinders et les tickets grind
    grinderFortnite: '1341185009935057039',
    grinderBrawl: '1476905033629958175',
    ultra: '1247947119638085772',
    tiersFortnite: ['1330616818573906093', '1412423224695980102', '1412422255815819479', '1412421956057436170', '1412421042382704672'],
    tiersBrawl: ['1477449877913866331', '1477454273913684039', '1477454056590020780', '1477453518569996298'],
    pathFortnite: '', pathBrawl: '', pathFan: '', // rôle donné par le bouton d'arrivée (optionnel)
    // Rôles de l'onboarding Discord (vides = trouvés par leur nom : « English », « Fortnite », « Brawl Stars »)
    langEn: '', onboardingFortnite: '', onboardingBrawl: '',
  },
  categories: {
    // Catégories des tickets suivis (création, première réponse du staff, fermeture)
    grindFortnite: '1310362018217459844',
    grindBrawl: '',
    question: '1242220283021103185',
    staff: '1231283062701035530',
    signalement: '1266361297876947095',
  },
  logs: { pingRoles: false }, // pings du staff / des managers dans les salons de logs (coupés par défaut)
  welcome: { enabled: true, mode: 'thread', deleteAfterHours: 48, dmFallback: false }, // mode : thread (fil privé) | channel
  applications: { enabled: true, retryDays: 7, ticketReminderHours: 24 },
  grind: {
    weeklyMinScore: 30,       // score à atteindre dans la semaine pour la valider (≈ 3 h de vocal ou 30 messages)
    weeklyReward: 500,        // points K13 Loyalty par semaine validée
    streakEvery: 4,           // toutes les X semaines validées d'affilée…
    streakBonus: 1500,        // … bonus de points
    autoNudge: true,          // MP automatique au grinder inactif (une fois par période)
    inactiveDays: 7,         // alerte au staff si un grinder n'a rien fait depuis X jours (hors absence déclarée)
    absenceDays: 14,          // un message dans #absences couvre X jours
    weekly: true,             // rapport + classement chaque dimanche soir
    scoreVocalHour: 10,       // points de score par heure de vocal
    scoreMessage: 1,          // points de score par message
    tierThresholds: [30, 100, 200, 350, 500], // score sur 30 jours pour proposer le palier 1, 2, 3…
  },
  pronos: { enabled: true, reward: 1000, choices: ['top10', 'top50', 'top100', 'top500', 'plus'] },
  reengage: { enabled: false, inactiveDays: 21, cooldownDays: 60, maxPerDay: 15 },
  invites: { minStayDays: 7, minAccountDays: 14 },
  commands: {
    grinder:    { enabled: true, roles: [] }, // rôles vides = Administrateur ou rôle « grindManager »
    rapportvoc: { enabled: true, roles: [] },
    stats:      { enabled: true, roles: [] },
    reply:      { enabled: true, roles: [] }, // vides = Administrateur, rôle staff ou grindManager
    grind:      { enabled: true, roles: [] },
    prono:      { enabled: true, roles: [] },
  },
};

const COMMAND_LABELS = {
  grinder: '/grinder : valider un grinder (rôle + message + MP)',
  rapportvoc: '/rapportvoc : activité des grinders',
  stats: '/stats : arrivées, départs, rétention, tickets',
  reply: '/reply et bouton « Répondre » : répondre à un MP reçu par le bot',
  grind: '/grind : panneau de candidature, classement, fiche, palier',
  prono: '/prono : créer, clôturer ou résoudre un prono',
};

const TIERS_FN = ['<@&1330616818573906093>', '<@&1412423224695980102>', '<@&1412422255815819479>', '<@&1412421956057436170>', '<@&1412421042382704672>'];
const TIERS_BS = ['<@&1477449877913866331>', '<@&1477454273913684039>', '<@&1477454056590020780>', '<@&1477453518569996298>'];
const tiers = (list, first) => list.map((r, i) => `> - ${r}${i ? '' : ` => ${first}`}`).join('\n');

const T_FN_FR = `Bienvenue parmi les **grinders K13** {membre} !

> - Ici on ne grind pas solo.
> - On représente une équipe et une communauté.

> 🏆 **Objectifs Tiers :**
>
${tiers(TIERS_FN, 'être repéré par les managers')}

> 📌 **Engagement :**
>
> - Être actif sur le Discord à l'écrit et en voc (<#1349671958630891540> si indisponnible)
> - Tag Discord K13 obligatoire
> - Code créateur toujours actif => <#1230493719585619988>

> 🎨 **Créer ta bannière officielle :**
>
> - https://banner.k13-esport.com

> 👕 **Les membres du noyau portent aussi K13 !**
>
> - Le merch officiel est ici :
> - <https://www.k13-esport.com/boutique>
> - Rôle <@&1247947119638085772> pour le noyau 😉

> - Plus tu t'investis, plus tu montes.`;

const T_FN_EN = `Welcome among the **K13 grinders** {membre}!

> - Here, we don't grind solo.
> - We represent a team and a community.

> 🏆 **Tier Goals:**
>
${tiers(TIERS_FN, 'get noticed by the managers')}

> 📌 **Commitment:**
>
> - Be active on Discord (chat & voice) (<#1349671958630891540> if unavailable)
> - K13 Discord tag is mandatory
> - Creator code must always stay active => <#1230493719585619988>

> 🎨 **Create your official banner:**
>
> - https://banner.k13-esport.com

> 👕 **Core members also wear K13!**
>
> - Official merch available here:
> - <https://www.k13-esport.com/boutique>
> - <@&1247947119638085772> role for core members 😉

> - The more you invest, the higher you rise.`;

const toBrawl = (t, first, line, newLine) => t.replace(tiers(TIERS_FN, first), tiers(TIERS_BS, first))
  .replace('<#1349671958630891540>', '<#1477439610698338314>').replace(line, newLine);
const T_BS_FR = toBrawl(T_FN_FR, 'être repéré par les managers', '- Code créateur toujours actif => <#1230493719585619988>', '- "K13 | pseudo" toujours actif sur Brawl Stars');
const T_BS_EN = toBrawl(T_FN_EN, 'get noticed by the managers', '- Creator code must always stay active => <#1230493719585619988>', '- "K13 | nickname" must always stay active on Brawl Stars');

// Textes du bot : { label, group, vars (variables disponibles), text (défaut) }
const TEXTS = {
  'grinder.welcome.fortnite.fr': { group: 'Grinders', label: 'Message d\'accueil grinder Fortnite (FR)', vars: ['membre'], text: T_FN_FR },
  'grinder.welcome.fortnite.en': { group: 'Grinders', label: 'Message d\'accueil grinder Fortnite (EN)', vars: ['membre'], text: T_FN_EN },
  'grinder.welcome.brawlstars.fr': { group: 'Grinders', label: 'Message d\'accueil grinder Brawl Stars (FR)', vars: ['membre'], text: T_BS_FR },
  'grinder.welcome.brawlstars.en': { group: 'Grinders', label: 'Message d\'accueil grinder Brawl Stars (EN)', vars: ['membre'], text: T_BS_EN },
  'grinder.dm.fr': { group: 'Grinders', label: 'MP au grinder accepté (FR)', vars: ['membre', 'jeu', 'lien'], text: '✅ Tu as été accepté en tant que grinder {jeu} !\n\nTu peux retrouver tous les détails ici :\n{lien}' },
  'grinder.dm.en': { group: 'Grinders', label: 'MP au grinder accepté (EN)', vars: ['membre', 'jeu', 'lien'], text: '✅ You have been accepted as a {jeu} grinder!\n\nYou can find all the details here:\n{lien}' },
  'grinder.tier.dm': { group: 'Grinders', label: 'MP quand un grinder monte de palier', vars: ['membre', 'jeu', 'palier'], text: '🚀 Bravo {membre}, tu passes **{palier}** chez les grinders {jeu} K13 ! Continue comme ça, plus tu t\'investis, plus tu montes.' },
  'grinder.inactive.dm': { group: 'Grinders', label: 'MP au grinder inactif (automatique ou bouton du staff)', vars: ['membre', 'jours', 'absences'], text: 'Hey {membre} 👋 ça fait **{jours} jours** qu\'on ne t\'a pas vu sur le Discord K13. Ta semaine grind t\'attend 🔥 un passage en voc et c\'est reparti !\nIndispo ? Préviens juste dans {absences}.' },
  'grinder.leaderboard.title': { group: 'Grinders', label: 'Titre du classement hebdo des grinders', vars: ['semaine'], text: '🏆 Classement grind de la semaine ({semaine})' },
  'grinder.leaderboard.footer': { group: 'Grinders', label: 'Bas du classement hebdo', vars: [], text: 'Score = vocal + messages sur le Discord K13. Les meilleurs sont repérés par les managers 👀' },

  'apply.panel.title': { group: 'Candidatures', label: 'Titre du panneau « Devenir grinder »', vars: [], text: '🎯 Deviens grinder K13 !' },
  'apply.panel.body': { group: 'Candidatures', label: 'Texte du panneau « Devenir grinder »', vars: [], text: 'Tu veux évoluer sous le nom **K13** ? Les candidatures se font ici, en 2 minutes.\n\n❔ **Pourquoi rejoindre les grinders ?**\n> - Tu peux être repéré pour le **roster K13**\n> - Des salons et vocaux exclusifs pour grind avec des joueurs sérieux\n> - Des paliers pour progresser et un staff qui te suit\n\n📋 **Les conditions**\n> - Le tag **K13** sur Discord (Paramètres → Profil → Tag de serveur)\n> - Le code créateur **K13E** dans la boutique Fortnite\n> - « K13 » devant ton pseudo Epic (facultatif)\n\n👇 **Clique sur le bouton de ton jeu**, remplis le formulaire : un salon privé s\'ouvre avec les managers.' },
  'apply.ticket.intro': { group: 'Candidatures', label: 'Premier message du salon de candidature', vars: ['membre', 'jeu', 'tag'], text: 'Merci {membre}, ta candidature **{jeu}** est bien arrivée 🎯\n\n📋 **Dernière étape**\n> - {tag}\n> - 📸 Envoie ici une **capture du code créateur K13E** actif dans la boutique Fortnite\n\nUn manager te répond au plus vite 💙' },
  'apply.tag.ok': { group: 'Candidatures', label: 'Ligne « tag K13 vérifié »', vars: [], text: '✅ Tag K13 vérifié automatiquement.' },
  'apply.tag.missing': { group: 'Candidatures', label: 'Ligne « tag K13 manquant »', vars: [], text: '⚠️ Pas de tag **K13** sur ton profil : Paramètres → Profil → Tag de serveur → K13' },
  'apply.received': { group: 'Candidatures', label: 'Confirmation après le formulaire (FR)', vars: ['salon'], text: '✅ Candidature envoyée ! Ton salon avec les managers : {salon}' },
  'apply.received.en': { group: 'Candidatures', label: 'Confirmation après le formulaire (EN)', vars: ['salon'], text: '✅ Application sent! Your channel with the managers: {salon}' },
  'apply.refused.dm': { group: 'Candidatures', label: 'MP de refus (FR)', vars: ['membre', 'jeu', 'raison', 'jours'], text: 'Salut {membre}, ta candidature grinder **{jeu}** n\'est pas retenue pour l\'instant.\n> {raison}\nTu pourras retenter dans **{jours} jours**, on compte sur toi 💪' },
  'apply.refused.dm.en': { group: 'Candidatures', label: 'MP de refus (EN)', vars: ['membre', 'jeu', 'raison', 'jours'], text: 'Hi {membre}, your **{jeu}** grinder application wasn\'t accepted this time.\n> {raison}\nYou can try again in **{jours} days**, keep grinding 💪' },
  'apply.reminder': { group: 'Candidatures', label: 'Relance du staff (tickets sans réponse)', vars: ['nombre', 'heures'], text: 'Ces tickets attendent une réponse d\'un manager depuis plus de **{heures} h**.' },

  'welcome.card.title': { group: 'Arrivée', label: 'Carte de bienvenue : titre (FR)', vars: ['pseudo'], text: '👋 Bienvenue {pseudo} !' },
  'welcome.card.title.en': { group: 'Arrivée', label: 'Carte de bienvenue : titre (EN)', vars: ['pseudo'], text: '👋 Welcome {pseudo}!' },
  'welcome.card.body': { group: 'Arrivée', label: 'Carte de bienvenue : texte (FR)', vars: ['membre'], text: 'Ici on grind ensemble 🎯 Deviens **grinder K13** : salons et vocaux privés, paliers, et peut-être le **roster**.' },
  'welcome.card.body.en': { group: 'Arrivée', label: 'Carte de bienvenue : texte (EN)', vars: ['membre'], text: 'We grind together here 🎯 Become a **K13 grinder**: private channels and voice rooms, tiers, and maybe the **roster**.' },
  'welcome.card.later': { group: 'Arrivée', label: 'Carte après « Plus tard » (FR)', vars: ['membre'], text: 'Pas de souci 👌 Le bouton reste là quand tu veux.' },
  'welcome.card.later.en': { group: 'Arrivée', label: 'Carte après « Plus tard » (EN)', vars: ['membre'], text: 'No worries 👌 The button stays here whenever you\'re ready.' },
  'welcome.path.fortnite': { group: 'Arrivée', label: 'Réponse au bouton Fortnite', vars: ['membre'], text: '🎮 **Fortnite** : voici tes salons\n• <#1287865839160266874> trouver des mates\n• <#1341183916920279180> devenir **grinder K13**\n• <#1272871264532566017> discuter avec la commu\n• Vocaux Duo / Trio pour jouer ensemble' },
  'welcome.path.brawlstars': { group: 'Arrivée', label: 'Réponse au bouton Brawl Stars', vars: ['membre'], text: '⭐ **Brawl Stars** : voici tes salons\n• <#1477430980896620564> trouver des mates\n• <#1477679870304849981> devenir **grinder K13**\n• <#1272871264532566017> discuter avec la commu' },
  'welcome.path.fan': { group: 'Arrivée', label: 'Réponse au bouton « Suivre K13 »', vars: ['membre'], text: '💙 **Suivre K13** : voici tes salons\n• <#1339926221638602855> les annonces\n• <#1309924495200489563> les lives Twitch\n• <#1325219791987937341> concours et pronos\n• <#1272871264532566017> discuter avec la commu' },

  'dm.autoreply': { group: 'MP', label: 'Réponse automatique à un MP reçu (vide = aucune)', vars: ['membre'], text: '' },

  'prono.question': { group: 'Pronos', label: 'Question du prono', vars: ['cup', 'heure', 'points'], text: 'Quelle sera la **meilleure place K13** sur **{cup}** ? Choisis ta réponse avec les boutons 👇' },
  'prono.closed': { group: 'Pronos', label: 'Prono clôturé', vars: ['cup', 'votes'], text: '🔒 Pronos clôturés pour **{cup}** ({votes} votes). Résultat après la cup !' },
  'prono.result': { group: 'Pronos', label: 'Résultat du prono', vars: ['cup', 'place', 'reponse', 'gagnants', 'points'], text: '✅ **{cup}** : meilleure place K13 **{place}** → bonne réponse **{reponse}**. {gagnants} gagnant(s), +{points} pts chacun (compte K13 Loyalty lié) 🎉' },

  'reengage.dm': { group: 'Relances', label: 'MP de relance des membres inactifs (option désactivée par défaut)', vars: ['membre', 'jours', 'cups'], text: 'Salut {membre} 👋 ça fait {jours} jours qu\'on ne t\'a pas vu sur le Discord K13 !\nCette semaine : {cups}\nPasse dire bonjour, on t\'attend 💙' },
};

const GAMES = { fortnite: 'Fortnite', brawlstars: 'Brawl Stars' };
const PRONO_CHOICES = { top10: 'Top 10', top50: 'Top 50', top100: 'Top 100', top500: 'Top 500', plus: 'Au-delà' };
const PRONO_MAX = { top10: 10, top50: 50, top100: 100, top500: 500, plus: Infinity };

module.exports = { SETTINGS, TEXTS, COMMAND_LABELS, GAMES, PRONO_CHOICES, PRONO_MAX };
