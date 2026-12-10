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
    // Modos et staff : accès aux commandes et aux boutons des candidatures, comme les managers grind
    moderators: ['1536835296069554206', '1203464287285288960', '1203464345527521330', '1344079596571852841', '1267935453403676683', '1543973855654314024', '1557432953456431124', '1407041838904246365', '1463810943682351125', '1230090353474797588'],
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
    grindBrawl: '1477683265543475414', // « Tickets Grind BS »
    question: '1242220283021103185',
    staff: '1231283062701035530',
    signalement: '1266361297876947095',
  },
  logs: { pingRoles: false }, // pings du staff / des managers dans les salons de logs (coupés par défaut)
  welcome: { enabled: true, mode: 'thread', deleteAfterHours: 48, dmFallback: false }, // mode : thread (fil privé) | channel
  applications: { enabled: true, retryDays: 7, ticketReminderHours: 24, creatorCode: 'K13E', requireCode: true, readScreenshots: true },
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
  // Maillot mis en avant auprès des grinders. Rien n'est montré avant opensOn (ouverture des précommandes).
  jersey: {
    enabled: true, opensOn: '2027-01-16', closesOn: '',
    url: 'https://www.k13-esport.com/produit?p=maillot-2027', image: '', // image : URL du visuel (à coller quand le nouveau site est en ligne)
    title: 'Maillot officiel 2027', price: '50 €', button: 'Commander mon maillot',
    shopUrl: 'https://www.k13-esport.com/boutique', // bouton « Boutique K13 » (toujours affiché, à la place du maillot tant qu'il n'est pas ouvert)
    goal: 250, soldBase: 80, countFrom: '2026-12-10', showCount: true, // ventes = soldBase + commandes payées depuis countFrom
  },
  invites: { minStayDays: 7, minAccountDays: 14 },
  commands: {
    grinder:    { enabled: true, roles: [] }, // rôles vides = Administrateur, rôle « grindManager » ou modos/staff
    rapportvoc: { enabled: true, roles: [] },
    stats:      { enabled: true, roles: [] },
    reply:      { enabled: true, roles: [] }, // vides = Administrateur, rôle staff, grindManager ou modos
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
  'grinder.dm.fr': { group: 'Grinders', label: 'MP au grinder accepté (FR)', vars: ['membre', 'jeu', 'lien'], text: 'Bienvenue chez les grinders {jeu} 🎉 Tout est expliqué ici : {lien}' },
  'grinder.dm.en': { group: 'Grinders', label: 'MP au grinder accepté (EN)', vars: ['membre', 'jeu', 'lien'], text: 'Welcome to the {jeu} grinders 🎉 Everything is explained here: {lien}' },
  'grinder.tier.dm': { group: 'Grinders', label: 'MP quand un grinder monte de palier', vars: ['membre', 'jeu', 'palier'], text: 'Bien joué {membre} 🔥 Tu passes au **{palier}** chez les grinders {jeu}. Continue comme ça !' },
  'grinder.inactive.dm': { group: 'Grinders', label: 'MP au grinder inactif', vars: ['membre', 'jours', 'absences'], text: 'Hey {membre} 👋 On ne t\'a pas vu depuis {jours} jours sur le Discord, tout va bien ? Passe en voc quand tu peux, ta semaine grind t\'attend 🔥\nSi t\'es indispo, dis-le juste dans {absences}.' },
  'grinder.leaderboard.title': { group: 'Grinders', label: 'Titre du classement hebdo des grinders', vars: ['semaine'], text: '🏆 Classement grind de la semaine ({semaine})' },
  'grinder.leaderboard.footer': { group: 'Grinders', label: 'Bas du classement hebdo', vars: [], text: 'Le score compte ton temps en voc et tes messages sur le Discord.' },

  'apply.panel.title': { group: 'Candidatures', label: 'Titre du panneau « Devenir grinder »', vars: [], text: '🎯 Rejoins les grinders K13' },
  'apply.panel.body': { group: 'Candidatures', label: 'Texte du panneau « Devenir grinder »', vars: [], text: 'Tu veux jouer sous le nom **K13** ? Postule ici, ça prend 2 minutes.\n\n❔ **Ce que t\'as en étant grinder**\n> - Des salons et des vocaux rien que pour les grinders\n> - Des paliers pour progresser, et une chance d\'être repéré pour le roster\n> - Des points K13 Loyalty chaque semaine où t\'es actif\n\n📋 **Ce qu\'il te faut**\n> - Le tag **K13** sur ton profil Discord\n> - Le code créateur **K13E** dans la boutique Fortnite\n> - « K13 » devant ton pseudo Epic, si tu veux\n\nClique sur ton jeu juste en dessous 👇' },
  'apply.ticket.intro': { group: 'Candidatures', label: 'Premier message du salon de candidature', vars: ['membre', 'jeu'], text: 'Yo {membre}, ta candidature **{jeu}** est bien arrivée 🙌 Un manager passe te répondre très vite.' },
  'apply.tag.ok': { group: 'Candidatures', label: 'Tag K13 vérifié', vars: [], text: '✅ Ton tag K13 est bon, merci !' },
  'apply.tag.missing': { group: 'Candidatures', label: 'Demande du tag K13 (avec le bouton)', vars: ['membre'], text: '🏷️ Mets le tag **K13** sur ton profil Discord (Paramètres → Profil → Tag de serveur), puis clique sur le bouton 👇' },
  'apply.received': { group: 'Candidatures', label: 'Confirmation après le formulaire (FR)', vars: ['salon'], text: 'C\'est envoyé ✅ On continue ici : {salon}' },
  'apply.received.en': { group: 'Candidatures', label: 'Confirmation après le formulaire (EN)', vars: ['salon'], text: 'Sent ✅ Let\'s continue here: {salon}' },
  'apply.refused.dm': { group: 'Candidatures', label: 'MP de refus (FR)', vars: ['membre', 'jeu', 'raison', 'jours'], text: 'Hey {membre}, on ne prend pas ta candidature grinder {jeu} pour le moment.\n> {raison}\nTu pourras retenter dans {jours} jours, lâche rien 💪' },
  'apply.refused.dm.en': { group: 'Candidatures', label: 'MP de refus (EN)', vars: ['membre', 'jeu', 'raison', 'jours'], text: 'Hey {membre}, we\'re not taking your {jeu} grinder application for now.\n> {raison}\nYou can try again in {jours} days, keep going 💪' },
  'apply.reminder': { group: 'Candidatures', label: 'Relance du staff (tickets sans réponse)', vars: ['nombre', 'heures'], text: 'Ces tickets attendent une réponse d\'un manager depuis plus de **{heures} h**.' },

  'welcome.card.title': { group: 'Arrivée', label: 'Carte de bienvenue : titre (FR)', vars: ['pseudo'], text: 'Bienvenue chez K13, {pseudo} 👋' },
  'welcome.card.title.en': { group: 'Arrivée', label: 'Carte de bienvenue : titre (EN)', vars: ['pseudo'], text: 'Welcome to K13, {pseudo} 👋' },
  'welcome.card.body': { group: 'Arrivée', label: 'Carte de bienvenue : texte (FR)', vars: ['membre'], text: 'Ici on grind ensemble. Si tu veux jouer sous nos couleurs, postule comme grinder, ça prend 2 minutes 👇' },
  'welcome.card.body.en': { group: 'Arrivée', label: 'Carte de bienvenue : texte (EN)', vars: ['membre'], text: 'We grind together here. Want to play under our colors? Apply as a grinder, it takes 2 minutes 👇' },
  'welcome.card.later': { group: 'Arrivée', label: 'Carte après « Plus tard » (FR)', vars: ['membre'], text: 'Ça marche 👌 Le bouton reste là si tu changes d\'avis.' },
  'welcome.card.later.en': { group: 'Arrivée', label: 'Carte après « Plus tard » (EN)', vars: ['membre'], text: 'All good 👌 The button stays here if you change your mind.' },
  'welcome.path.fortnite': { group: 'Arrivée', label: 'Réponse au bouton Fortnite', vars: ['membre'], text: '🎮 **Fortnite** : voici tes salons\n• <#1287865839160266874> trouver des mates\n• <#1341183916920279180> devenir **grinder K13**\n• <#1272871264532566017> discuter avec la commu\n• Vocaux Duo / Trio pour jouer ensemble' },
  'welcome.path.brawlstars': { group: 'Arrivée', label: 'Réponse au bouton Brawl Stars', vars: ['membre'], text: '⭐ **Brawl Stars** : voici tes salons\n• <#1477430980896620564> trouver des mates\n• <#1477679870304849981> devenir **grinder K13**\n• <#1272871264532566017> discuter avec la commu' },
  'welcome.path.fan': { group: 'Arrivée', label: 'Réponse au bouton « Suivre K13 »', vars: ['membre'], text: '💙 **Suivre K13** : voici tes salons\n• <#1339926221638602855> les annonces\n• <#1309924495200489563> les lives Twitch\n• <#1325219791987937341> concours et pronos\n• <#1272871264532566017> discuter avec la commu' },

  'apply.waived.dm': { group: 'Candidatures', label: 'MP quand le délai est levé (FR)', vars: ['jeu'], text: 'Bonne nouvelle : tu peux repostuler grinder {jeu} dès maintenant 👊' },
  'apply.waived.dm.en': { group: 'Candidatures', label: 'MP quand le délai est levé (EN)', vars: ['jeu'], text: 'Good news: you can apply again as a {jeu} grinder right now 👊' },
  'apply.tag.notyet': { group: 'Candidatures', label: 'Tag pas encore visible (réponse au bouton)', vars: [], text: 'Je ne vois pas encore le tag **K13** sur ton profil 👀 Vérifie qu\'il est bien affiché, puis reclique.' },
  'apply.ask.code': { group: 'Candidatures', label: 'Demande de la capture du code créateur', vars: ['code'], text: '📸 Envoie ici une capture de la boutique Fortnite où on voit le code **{code}**.' },
  'apply.code.found': { group: 'Candidatures', label: 'Capture lue : code trouvé', vars: ['code'], text: 'Bien vu, je vois le code **{code}** sur ta capture ✅ Un manager valide ça très vite.' },
  'apply.code.unreadable': { group: 'Candidatures', label: 'Capture lue : code pas trouvé', vars: ['code'], text: 'J\'ai bien ta capture 📸 mais je n\'arrive pas à lire le code **{code}** dessus. Pas grave, un manager va regarder.' },
  'grinder.week.dm': { group: 'Grinders', label: 'MP de semaine validée', vars: ['jeu', 'score', 'points', 'serie'], text: 'Semaine validée ✅ (score {score} en {jeu})\n{points}\n{serie}' },
  'grinder.loyalty': { group: 'Grinders', label: 'MP d\'acceptation : invitation à lier K13 Loyalty', vars: [], text: '💎 Lie ton Discord sur K13 Loyalty : chaque semaine de grind validée te rapporte de la Hype ⚡ : des pièces dans ton K13 Tycoon et de vrais avantages K13.' },
  'jersey.pitch': { group: 'Maillot', label: 'Carte maillot (MP d\'acceptation)', vars: ['points'], text: 'Tu joues sous nos couleurs, porte-les aussi 🔥 Ton maillot officiel, floqué à ton pseudo et ton numéro.\n> - **+{points} ⚡ Hype** sur K13 Loyalty\n> - Le rôle **Ultra K13** sur le Discord' },
  'jersey.week': { group: 'Maillot', label: 'Ligne maillot dans le MP de semaine validée', vars: ['points'], text: '👕 Et si tu grindais en maillot K13 ? Floqué à ton pseudo, **+{points} ⚡** et le rôle Ultra 👇' },
  'jersey.me': { group: 'Maillot', label: 'Ligne maillot dans « Ma progression »', vars: ['points'], text: 'Pas encore le tien : **+{points} ⚡** et le rôle Ultra en le commandant 👇' },
  'jersey.count': { group: 'Maillot', label: 'Compteur de ventes', vars: ['vendus', 'objectif'], text: '🎯 Déjà **{vendus}** maillots commandés cette saison, objectif **{objectif}** !' },
  'jersey.site': { group: 'Maillot', label: 'Carte maillot sur le site K13 Loyalty', vars: [], text: 'Porte les couleurs K13 : maillot officiel floqué à ton pseudo et ton numéro. Les points et le rôle Ultra arrivent tout seuls après la commande.' },
  'dm.autoreply': { group: 'MP', label: 'Réponse automatique à un MP reçu (vide = aucune)', vars: ['membre'], text: '' },

  'prono.question': { group: 'Pronos', label: 'Question du prono', vars: ['cup', 'heure', 'points'], text: 'Quelle sera la **meilleure place K13** sur **{cup}** ? Choisis ta réponse avec les boutons 👇' },
  'prono.closed': { group: 'Pronos', label: 'Prono clôturé', vars: ['cup', 'votes'], text: '🔒 Pronos clôturés pour **{cup}** ({votes} votes). Résultat après la cup !' },
  'prono.result': { group: 'Pronos', label: 'Résultat du prono', vars: ['cup', 'place', 'reponse', 'gagnants', 'points'], text: '✅ **{cup}** : meilleure place K13 **{place}** → bonne réponse **{reponse}**. {gagnants} gagnant(s), +{points} ⚡ chacun (compte K13 Loyalty lié) 🎉' },

  'reengage.dm': { group: 'Relances', label: 'MP de relance des membres inactifs (option désactivée par défaut)', vars: ['membre', 'jours', 'cups'], text: 'Salut {membre} 👋 ça fait {jours} jours qu\'on ne t\'a pas vu sur le Discord K13 !\nCette semaine : {cups}\nPasse dire bonjour, on t\'attend 💙' },
};

const GAMES = { fortnite: 'Fortnite', brawlstars: 'Brawl Stars' };
const PRONO_CHOICES = { top10: 'Top 10', top50: 'Top 50', top100: 'Top 100', top500: 'Top 500', plus: 'Au-delà' };
const PRONO_MAX = { top10: 10, top50: 50, top100: 100, top500: 500, plus: Infinity };

module.exports = { SETTINGS, TEXTS, COMMAND_LABELS, GAMES, PRONO_CHOICES, PRONO_MAX };
