// ── Version anglaise du jeu ───────────────────────────────────────────────────────
// Le jeu est écrit en français ; en anglais, les textes affichés sont traduits à la volée
// (phrases entières, modèles avec des nombres, puis morceaux de phrase).
(function () {
  'use strict';
  let lang = 'fr';
  try { lang = localStorage.getItem('k13-lang') || ((navigator.language || 'fr').toLowerCase().startsWith('fr') ? 'fr' : 'en'); } catch { /* stockage indisponible */ }
  window.K13_LANG = lang;
  window.setLang = l => { try { localStorage.setItem('k13-lang', l); } catch { /* */ } location.reload(); };
  document.documentElement.lang = lang;
  if (lang !== 'en') { window.tr = s => s; return; }

  // Modèles : {0}, {1}… sont les parties qui changent (nombres, noms)
  const TPL = [
    ['Tes joueurs Drop Zone · {0} cups gratuites chacun', 'Your Drop Zone players · {0} free cups each'],
    ['{0}/{1} cups d\'event', '{0}/{1} event cups'],
    ['ta place sur {0}', 'your rank out of {0}'],
    ['🔥 +{0} points d\'event · encore {1} cup(s) d\'event', '🔥 +{0} event points · {1} event cup(s) left'],
    ['Rejouer l\'event ({0})', 'Play the event again ({0})'],
    ['Palier {0} au niveau {1}', '{0} tier at level {1}'],
    ['×{0} production · +{1} 💎', '×{0} income · +{1} 💎'],
    ['{0} se débloque à {1} pôles ouverts.', '{0} unlocks at {1} open rooms.'],
    ['Il faut {0} joueurs avec un ticket dans l\'équipe ({1} prêts).', 'You need {0} players with a ticket in the team ({1} ready).'],
    ['{0}/{1} joueur(s) prêt(s), 1 ticket chacun.', '{0}/{1} player(s) ready, 1 ticket each.'],
    ['{0} tournois · {1} titre(s) · meilleur : #{2}', '{0} tournaments · {1} title(s) · best: #{2}'],
    ['Bracket · {0} équipes · BO{1}', 'Bracket · {0} teams · BO{1}'],
    ['Ligue · {0} équipes · BO{1} · 7 matchs', 'League · {0} teams · BO{1} · 7 matches'],
    ['Lobby de 8 · {0} joueurs', '8-player lobby · {0} players'],
    ['{0} victoire(s) · {1} défaite(s)', '{0} win(s) · {1} loss(es)'],
    ['Niveau moyen {0}', 'Average level {0}'],
    ['{0} Joue à {1} avec {2}', '{0} Plays {1} with {2}'],
    ['{0} joue à {1} : lance un match de son équipe.', '{0} plays {1}: start a match with their team.'],
    ['{0} joue maintenant à {1}', '{0} now plays {1}'],
    ['Il faut avoir ouvert {0} pôles (tu en as {1}).', 'You need {0} open rooms (you have {1}).'],
    ['Il faut {0} pôles ouverts (tu en as {1}).', 'You need {0} open rooms (you have {1}).'],
    ['Réserve pleine : libère {0} place(s) pour récupérer ta récompense d\'event.', 'Reserve full: free {0} slot(s) to claim your event reward.'],
    ['Fin dans {0} jour(s) · cup = 15 XP, mission = 100 XP, coffre = 100 XP, activité K13 = jusqu’à 2 000 XP par jour', 'Ends in {0} day(s) · cup = 15 XP, mission = 100 XP, chest = 100 XP, K13 activity = up to 2,000 XP per day'],
    ['Palier {0} / {1}', 'Tier {0} / {1}'],
    ['{0} a joué ses {1} cups de l\'event.', '{0} has played their {1} event cups.'],
    ['{0} min', '{0} min'],
    ['Acheter {0}', 'Buy {0}'],
    ["Ses prix sont fixés à son arrivée dans l'orga, d'après tes revenus à ce moment-là. Ils repartent à zéro quand tu déménages. Joueur n°{0} : ×{1} par rapport au 1er joueur.", 'Prices are set when this player joined your org, based on your income at that moment. They reset when you move. Player #{0}: ×{1} compared to the 1st player.'],
    ['Entraînement {0}/{1}', 'Training {0}/{1}'],
    ['Max +{0} · {1}', 'Max +{0} · {1}'],
    ['{0} joueurs · 1 garanti {1}', '{0} players · 1 guaranteed {1}'],
    ['Ouvrir un autre {0}', 'Open another {0}'],
    ['Acheter {0}', 'Buy {0}'],
    ['Il en manque {0}.', '{0} missing.'],
    ['Évolution : devient {0}', 'Evolution: becomes {0}'],
    ['Cups jouées depuis la dernière évolution : {0}', 'Cups played since the last evolution: {0}'],
    ['Sacrifier {0} joueurs de ta réserve : {1}', 'Sacrifice {0} players from your reserve: {1}'],
    ['Sacrifier {0} joueurs de ta réserve', 'Sacrifice {0} players from your reserve'],
    ['Note maximale par évolution ({0}). Les Icônes (95+) s\'obtiennent dans les packs.', 'Max rating through evolution ({0}). Icons (95+) only come from packs.'],
    ['Il faut sacrifier {0} joueurs de ta réserve (tu en as choisi {1}).', 'You must sacrifice {0} players from your reserve (you picked {1}).'],
    ['{0} joueurs', '{0} players'],
    ['{0}/{1} joueurs', '{0}/{1} players'],
    ['{0} · 🪑 Réserve {1}/{2}', '{0} · 🪑 Reserve {1}/{2}'],
    ['{0} : {1} joueurs dans ta réserve (meilleur : {2}, {3})', '{0}: {1} players in your reserve (best: {2}, {3})'],
    ['{0} t\'a rejoint : il attend dans ta réserve (pas de place libre).', '{0} joined you: waiting in your reserve (no free seat).'],
    ['{0} n\'est plus à vendre : il attend dans ta réserve.', '{0} is no longer for sale: waiting in your reserve.'],
    ['Réserve pleine ({0} joueurs max) : place, vends ou revends des joueurs d\'abord.', 'Reserve full ({0} players max): place, sell or sell back players first.'],
    ['Réserve pleine ({0} joueurs max).', 'Reserve full ({0} players max).'],
    ['Il te faut {0} gemmes.', 'You need {0} gems.'],
    ['Recharger ses tickets · {0}', 'Refill their tickets · {0}'],
    ["{0} pièces d'un coup", '{0} coins at once'],
    ['{0} gemmes', '{0} gems'],
    ['Boost ×2 pendant {0} h', '×2 boost for {0} h'],
    ['{0} h de revenus en pièces', '{0} h of income in coins'],
    ["⚡ Tes défis K13 t'ont rapporté +{0} pièces (+{1} Hype)", '⚡ Your K13 challenges earned you +{0} coins (+{1} Hype)'],
    ['🎉 {0} PR atteints : code -{1} % sur la boutique K13 → {2}', '🎉 {0} PR reached: -{1}% code for the K13 store → {2}'],
    ['💎 Bonus : +{0} gemmes !', '💎 Bonus: +{0} gems!'],
    ['🚀 Bonus : boost ×2 pendant {0} min !', '🚀 Bonus: ×2 boost for {0} min!'],
    ['❤️ Bonus : +{0} fans !', '❤️ Bonus: +{0} fans!'],
    ['🪙 Bonus : +{0} pièces ({1} min de revenus) !', '🪙 Bonus: +{0} coins ({1} min of income)!'],
    ['{0} pôles requis', '{0} rooms needed'],
    ['{0} pôles', '{0} rooms'],
    ['Niv. {0}', 'Lv. {0}'],
    ["Attends d'avoir {0} pièces (relance le live en attendant).", 'Wait until you have {0} coins (restart the stream meanwhile).'],
    ['Il coûte {0} pièces : améliore et relance le studio en attendant.', 'It costs {0} coins: upgrade and restart the studio meanwhile.'],
    ['Il faut {0} pièces : ton studio les gagne tout seul.', 'You need {0} coins: your studio earns them on its own.'],
    ['Ouvre {0} pôles', 'Open {0} rooms'],
    [' · il faut {0} pôles ouverts (tu en as {1})', ' · needs {0} open rooms (you have {1})'],
    [' · prochain dans {0}', ' · next in {0}'],
    ['Niveau {0}', 'Level {0}'],
    ['{0} au niveau {1}', '{0} to level {1}'],
    ['Améliorer ×{0}', 'Upgrade ×{0}'],
    ['Prêt dans {0}', 'Ready in {0}'],
    ['Prochain ticket dans {0}', 'Next ticket in {0}'],
    ['Il faut avoir gagné {0} pièces dans cette ville (tu en es à {1}).', 'You must earn {0} coins in this city (you are at {1}).'],
    ['Le prochain déménagement demandera {0} pièces.', 'The next move will need {0} coins.'],
    ['🎟️ +{0} tickets / joueur', '🎟️ +{0} tickets / player'],
    ['{0} h de pièces tout de suite', '{0} h of coins right now'],
    ['Dans ton orga · en vente {0}', 'In your org · for sale {0}'],
    [' · {0} fans · {1} déménagement(s)', ' · {0} fans · {1} move(s)'],
    ["🎉 {0} ouvert : ton local s'agrandit !", '🎉 {0} open: your HQ grows!'],
    ['🌍 Nouveau QG en {0} ! Nouvelles villes, nouveau décor, et tout repart de zéro avec des {1}.', '🌍 New HQ in {0}! New cities, new scenery, and everything starts over with {1}.'],
    ['🌍 Retour en {0}', '🌍 Back in {0}'],
    ["🎉 Nouvelle équipe : {0} ! Une nouvelle salle de jeu s'ouvre", '🎉 New team: {0}! A new gaming room opens'],
    ['👋 {0} rejoint ton équipe !', '👋 {0} joins your team!'],
    [' · +{0} pts (série {1} 🔥)', ' · +{0} pts ({1} streak 🔥)'],
    ["🎟️ +{0} tickets : toute l'équipe est prête à jouer", '🎟️ +{0} tickets: the whole team is ready to play'],
    ['✅ {0} acheté !', '✅ {0} bought!'],
    ['🚚 Bienvenue à {0} ! +{1} ★ · {2}', '🚚 Welcome to {0}! +{1} ★ · {2}'],
    ['{0} de gemmes offertes', '{0} free gems'],
    ['soit ×{0} tes pièces', "that's ×{0} your coins"],
    ['Pour ouvrir {0}, fais {1} déménagements en {2} ({3}/{4}).', 'To open {0}, make {1} moves in {2} ({3}/{4}).'],
    ['Pour ouvrir {0}, gagne {1}.', 'To open {0}, earn {1}.'],
    ["{0} n'a plus de ticket : le prochain arrive bientôt.", '{0} is out of tickets: the next one arrives soon.'],
    ['Il faut {0} PR pour jouer la {1}.', 'You need {0} PR to play the {1}.'],
    ['Ouvre {0} pôles pour recruter un nouveau joueur.', 'Open {0} rooms to recruit a new player.'],
    ['Joueur {0}', 'Player {0}'],
    ['Maximum {0} équipes.', 'Maximum {0} teams.'],
    ['Ouvre {0} pôles pour créer une nouvelle équipe.', 'Open {0} rooms to create a new team.'],
    ['Équipe {0}', 'Team {0}'],
    ['Ouvre {0} {1}', 'Open {0} {1}'],
    ['Monte {0} {1} au niveau {2}', 'Upgrade {0} {1} to level {2}'],
    ['Améliore {0} {1}{2} (niveau {3})', 'Upgrade {0} {1}{2} (level {3})'],
    ['Fais un top {0} en cup', 'Get a top {0} in a cup'],
    ['Gagne {0} pièces', 'Earn {0} coins'],
    ['✅ Compte {0} lié avec succès !', '✅ {0} account linked!'],
    ['+{0} 🪙 pendant ton absence', '+{0} 🪙 while you were away'],
    ['Valable jusqu\'au {0}', 'Valid until {0}'],
    ["Ajoute d'abord ton @{0}.", 'Add your @{0} first.'],
    ['Série de {0} jour{1}{2}', '{0}-day streak{2}'],
    ['Déjà ouvert · prochain dans {0}', 'Already opened · next in {0}'],
    ['Tenue {0} (équipée)', '{0} outfit (equipped)'],
    ['Boost ×2 pendant {0} h (actif maintenant)', '×2 boost for {0} h (active now)'],
    ['+{0} pièces', '+{0} coins'],
    ['+{0} pièces ({1} h de revenus)', '+{0} coins ({1} h of income)'],
    ['Skin « {0} » (équipé)', 'Skin “{0}” (equipped)'],
    ['Il te faut {0} pièces.', 'You need {0} coins.'],
    ['Gemmes : {0}', 'Gems: {0}'],
    ['{0} joueurs maximum.', '{0} players maximum.'],
    ["{0} n'est pas à vendre.", '{0} is not for sale.'],
    ["{0} est le dernier joueur de son orga : il ne peut pas partir.", '{0} is the last player of their org: they cannot leave.'],
    ["{0} n'est plus à vendre.", '{0} is no longer for sale.'],
    ['Prix entre {0} et {1}.', 'Price between {0} and {1}.'],
    ['{0} est en vente à {1}.', '{0} is for sale at {1}.'],
    ['{0} repart au mercato : +{1}.', '{0} goes back to the market: +{1}.'],
    ['💸 {0} a été vendu', '💸 {0} was sold'],
    ["{0} l'a acheté au mercato du K13 Tycoon : +{1} d'earnings pour ton orga.", '{0} bought them on the K13 Tycoon market: +{1} earnings for your org.'],
    ['Tu as {0}', 'You have {0}'],
    ['Prochaine évolution : {0} → {1} (devient {2})', 'Next evolution: {0} → {1} (becomes {2})'],
    ['Prochaine évolution : {0} → {1}', 'Next evolution: {0} → {1}'],
    ['Note maximale ({0}) : seules les légendes K13 sont au-dessus.', 'Max rating ({0}): only K13 legends are above.'],
    ['{0} doit encore jouer {1} cup(s) avant d\'évoluer.', '{0} must play {1} more cup(s) before evolving.'],
    ['🎉 {0} passe {1} : {2} !', '🎉 {0} becomes {1}: {2}!'],
    ['⬆️ {0} évolue : {1} → {2}', '⬆️ {0} evolves: {1} → {2}'],
    ['✨ {0} passe en version Icône !', '✨ {0} is now an Icon!'],
    ['✨ Version Icône · {0}', '✨ Icon version · {0}'],
    ['{0} est déjà une Icône.', '{0} is already an Icon.'],
    ['Il te faut {0} gemmes.', 'You need {0} gems.'],
    ['🪑 {0} place(s) libre(s) : achète un joueur pour la remplir.', '🪑 {0} free seat(s): buy a player to fill it.'],
    ['Débloquer une place dans {0}', 'Unlock a seat in {0}'],
    ['{0} est en vente à {1} : sa place est libre.', '{0} is for sale at {1}: their seat is free.'],
    ["{0} n'est plus à vendre : il reprend sa place.", '{0} is no longer for sale: back in their seat.'],
    ["Pas de place libre pour {0} : débloque une place dans « Équipe » d'abord.", 'No free seat for {0}: unlock a seat in “Team” first.'],
    ['×{0} de valeur', '×{0} value'],
    ['{0} pièces', '{0} coins'],
    ['Vaut {0} au prix des gemmes', 'Worth {0} at gem prices'],
    ['Vaut {0} au prix des gems', 'Worth {0} at gem prices'],
    ['Encore {0}', '{0} left'],
    ['Ta place : {0}e', 'Your rank: #{0}'],
    ['niveau {0} · {1} joueur(s)', 'level {0} · {1} player(s)'],
    ['Recruter dans {0}', 'Recruit into {0}'],
    ['Niveau {0} · {1}', 'Level {0} · {1}'],  ];

  // Phrases et morceaux de phrase
  const D = {
    // ── Events, paliers, divisions
    'Events': 'Events', 'Event du soir': 'Evening event', 'Défis': 'Challenges', 'Pass': 'Pass', 'Packs': 'Packs',
    'Nuit des Icônes': 'Icons Night', 'Rush des earnings': 'Earnings Rush', 'Duel des pros': 'Pro Duel', 'Soirée des légendes': 'Legends Night', 'Vendredi tout feu': 'Friday on Fire', 'Samedi XXL': 'XXL Saturday', 'Grande finale du dimanche': 'Sunday Grand Final',
    'Chaque soir, une cup spéciale : 1 h pour grimper au classement.': 'Every evening, a special cup: 1 hour to climb the leaderboard.',
    'Top 1 : une carte Icône.': 'Top 1: an Icon card.',
    'EN DIRECT': 'LIVE', 'Prochain event': 'Next event', 'Tous les soirs à 18 h 30 (heure de Paris), pendant 1 h': 'Every evening at 6:30 pm (Paris time), for 1 hour',
    'ta place': 'your rank', 'points': 'points', 'cups jouées': 'cups played', 'Récompenses': 'Rewards', 'Tout le monde': 'Everyone', '🥇 1er': '🥇 1st',
    'Une Icône (95+)': 'An Icon (95+)', 'Un Pack Légende': 'A Legend Pack', 'Un Pack 85+': 'An 85+ Pack', 'Un Pack Or (dès 1 cup jouée)': 'A Gold Pack (after 1 cup played)',
    'Classement du soir': "Tonight's leaderboard", "Personne n'a encore joué ce soir.": 'Nobody has played tonight yet.',
    'Points selon la place : top 1 = 120, top 10 = 60, top 100 = 30, top 1000 = 15, sinon 8.': 'Points by placement: top 1 = 120, top 10 = 60, top 100 = 30, top 1000 = 15, otherwise 8.',
    "Les cups d'event ne coûtent aucun ticket et rapportent aussi PR, earnings et pièces. Récompenses à récupérer après la fin de l'event.": 'Event cups cost no ticket and also give PR, earnings and coins. Claim your rewards after the event ends.',
    "Il faut un joueur dans une équipe Drop Zone pour jouer l'event.": 'You need a player in a Drop Zone team to play the event.',
    "🎁 Récupérer ta récompense d'event": '🎁 Claim your event reward', 'Prête': 'Ready', 'Fini': 'Done',
    "Aucune récompense d'event à récupérer.": 'No event reward to claim.',
    "L'event n'a pas commencé : rendez-vous à 18 h 30.": "The event hasn't started yet: see you at 6:30 pm.",
    'Palier Diamant atteint': 'Diamond tier reached', 'Palier': 'Milestone', 'Bronze': 'Bronze', 'Argent': 'Silver', 'Or': 'Gold', 'Platine': 'Platinum', 'Diamant': 'Diamond',
    'Créer une nouvelle division': 'Create a new division', 'Une nouvelle salle de jeu, dans le jeu de ton choix.': 'A new gaming room, in the game of your choice.',
    'Changer de jeu': 'Change game', 'Tournoi en cours…': 'Tournament in progress…', '👑 CHAMPIONS !': '👑 CHAMPIONS!', '🔥 Gros parcours': '🔥 Deep run', '💪 Pas mal': '💪 Not bad', 'Éliminés': 'Eliminated',
    'PR / joueur': 'PR / player', 'Finale': 'Final', 'Demies': 'Semis', 'Quarts': 'Quarters', 'Classement': 'Leaderboard', 'Rejouer': 'Play again',
    'Battle royale': 'Battle royale', 'Foot en voiture': 'Car football', 'Auto-battler': 'Auto-battler', 'FPS tactique': 'Tactical FPS', 'MOBA': 'MOBA', 'FPS': 'FPS', 'solo': 'solo',
    "Grandes cups à classement : chaque joueur joue seul, des milliers d'adversaires.": 'Big ranked cups: each player plays solo against thousands of opponents.',
    'Tournoi à élimination en BO5, à 3 contre 3.': 'Knockout tournament in BO5, 3v3.',
    'Lobbys de 8 joueurs : il faut finir dans le top 4.': '8-player lobbies: finish in the top 4.',
    'Gros bracket en BO3, à 5 contre 5 : la cohésion paie.': 'Big BO3 bracket, 5v5: teamwork pays off.',
    'Ligue de 8 équipes en BO3 : la régularité sur 7 matchs.': '8-team BO3 league: consistency over 7 matches.',
    'Bracket court en BO5 : chaque série est une finale.': 'Short BO5 bracket: every series is a final.',
    'Cette équipe joue à Drop Zone : lance ses cash cups.': 'This team plays Drop Zone: play its cash cups.',
    "Ce joueur n'a plus de ticket.": 'This player has no ticket left.',
    "Une équipe ne change de jeu qu'une fois par jour.": 'A team can only change game once a day.',
    'Équipe inconnue.': 'Unknown team.',
    'Event du soir à 18 h 30, défis et pass saison': 'Evening event at 6:30 pm, challenges and season pass',
    "Packs : tire des joueurs, jusqu'aux Icônes": 'Packs: draw players, up to Icons',
    'Ton équipe : joueurs, divisions, réserve': 'Your team: players, divisions, reserve',
    'Events, paliers et nouveaux jeux': 'Events, tiers and new games',
    'Paliers des pôles': 'Room tiers', 'Divisions': 'Divisions', 'Nouveau menu': 'New menu',
    'Tous les soirs à 18 h 30 : 1 h de cups spéciales, 5 cups gratuites par joueur et un classement. Top 1 : une carte Icône ; tout le monde gagne au moins un pack.': 'Every evening at 6:30 pm: 1 hour of special cups, 5 free cups per player and a leaderboard. Top 1: an Icon card; everyone wins at least one pack.',
    'Niveaux 100, 250, 500, 750 et 1000 : production ×1,5 à chaque palier et des gemmes.': 'Levels 100, 250, 500, 750 and 1000: ×1.5 income at each tier, plus gems.',
    "Tes nouvelles équipes peuvent jouer à d'autres jeux : foot en voiture, FPS tactique, MOBA, auto-battler… chacun avec son format de tournoi.": 'Your new teams can play other games: car football, tactical FPS, MOBA, auto-battler… each with its own tournament format.',
    'Équipe, Packs, Cash cup, Events et Boutique : tout à portée de pouce.': 'Team, Packs, Cash cup, Events and Store: everything within thumb reach.',
    'Équipe (joueurs et divisions), Packs, Events (event du soir, défis, pass) et Boutique. Les boutons sur les côtés : coffre du jour, classement, mercato…': 'Team (players and divisions), Packs, Events (evening event, challenges, pass) and Store. Side buttons: daily chest, leaderboard, transfer market…',
    // ── Écran de connexion, menus, barre du haut
    'Monte ton orga esport, recrute tes joueurs et gagne des cash cups.': 'Build your esports org, recruit players and win cash cups.',
    'Jouer avec Discord': 'Play with Discord', 'Jouer avec Google': 'Play with Google',
    'Tes pièces : elles montent tes pôles, ton staff, le setup de tes joueurs et s\'échangent contre de vrais avantages K13': 'Your coins: they upgrade your rooms, your staff and your players\' setups, and can be traded for real K13 perks',
    'Gemmes : skins, pass et boosts. Touche pour en avoir': 'Gems: skins, pass and boosts. Tap to get more',
    'PR de ton meilleur joueur (ses 90 dernières cups). Le classement additionne le PR de tes 5 meilleurs joueurs': 'PR of your best player (last 90 cups). The leaderboard adds up the PR of your 5 best players',
    'Earnings de ton orga : gagnés en cash cups, ils servent au mercato': 'Your org\'s earnings: won in cash cups, spent on the market',
    'Tes fans dans ce pays : ils montent avec tes résultats en cup et baissent si tu ne joues plus': 'Your fans in this country: they grow with your cup results and drop if you stop playing',
    'Coffre du jour : des pièces et ta série du jour': 'Daily chest: coins and your daily streak',
    'Bonus Hype : tes défis K13 de la semaine boostent tes pièces et le PR de tes joueurs': 'Hype bonus: your K13 challenges this week boost your coins and your players\' PR',
    'Boost ×2 : toutes tes pièces doublées pendant quelques heures': '×2 boost: all your coins doubled for a few hours',
    'Déménager : le local repart de zéro contre des étoiles qui boostent tes pièces pour toujours': 'Move: your HQ restarts from scratch in exchange for stars that boost your coins forever',
    'Offre du moment': 'Current offer',
    'Ton compte : comptes liés, parrainage, réglages, déconnexion': 'Your account: linked accounts, referrals, settings, log out',
    'Paliers de PR : des bonus de pièces': 'PR milestones: coin bonuses',
    'Classement PR de toutes les orgas': 'PR leaderboard of all orgs',
    'Mercato : achète et revends des joueurs en earnings ($)': 'Market: buy and sell players with earnings ($)',
    'Pays : ouvre un QG dans un autre pays, avec ses villes, son décor, sa monnaie et ses fans': 'Countries: open an HQ in another country, with its own cities, scenery, currency and fans',
    'Zoomer': 'Zoom in', 'Dézoomer': 'Zoom out', 'Tout voir': 'See all', 'Voir tout le local': 'See the whole HQ',
    'Ton équipe : joueurs, setup, entraînement': 'Your team: players, setup, training',
    'Défis K13 et missions : de la Hype et des pièces': 'K13 challenges and missions: Hype and coins',
    'Cash cups : tes joueurs gagnent du PR et des earnings': 'Cash cups: your players win PR and earnings',
    'Pass saison : 30 paliers de récompenses': 'Season pass: 30 reward tiers',
    'Boutique : avantages K13, skins, boosts, gemmes': 'Store: K13 perks, skins, boosts, gems',
    'Équipe': 'Team', 'Défis': 'Challenges', 'Boutique': 'Store', 'Pays': 'Countries', 'Fermer': 'Close',
    'Version de test : rien ici ne compte pour la vraie partie': 'Test version: nothing here counts for the real game',
    // ── Carte
    '👆 Touche pour lancer': '👆 Tap to start', 'Recruter': 'Recruit', '+ Recruter': '+ Recruit', 'Salle de jeu': 'Gaming room', 'Ville de départ': 'Starting city', 'EN PAUSE': 'PAUSED', 'LIVE': 'LIVE',
    // ── Pôles et salles
    'Studio stream': 'Stream studio', 'Studio clips': 'Clips studio', 'Studio photo': 'Photo studio', 'Studio podcast': 'Podcast studio', 'Studio YouTube': 'YouTube studio',
    'Salle de coaching': 'Coaching room', 'Salle d\'analyse': 'Analysis room', 'Salle de presse': 'Press room', 'Salle de réunion': 'Meeting room', 'Salle de sport': 'Gym',
    'Salle LAN': 'LAN room', 'Salle VR': 'VR room', 'Bureau sponsors': 'Sponsor office', 'Boutique merch': 'Merch store', 'Plateau TV': 'TV set', 'Régie': 'Control room',
    'Scène': 'Stage', 'Scène géante': 'Giant stage', 'Arène K13': 'K13 Arena', 'Académie K13': 'K13 Academy', 'Agence esport': 'Esports agency', 'Flagship store': 'Flagship store', 'Open space': 'Open space',
    'Coin récup': 'Chill corner', 'Bibliothèque de VOD': 'VOD library', 'Mur des trophées': 'Trophy wall', 'Mur de logos': 'Logo wall',
    'Caméra 4K': '4K camera', 'Caméras plateau': 'Studio cameras', 'Caméras presse': 'Press cameras', 'Canapé VOD': 'VOD couch', 'Cabines d\'essayage': 'Fitting rooms', 'Caisse connectée': 'Smart register',
    'Casques VR': 'VR headsets', 'Décor LED': 'LED scenery', 'Écran de présentation': 'Presentation screen', 'Écran géant': 'Giant screen', 'Écrans de stats': 'Stats screens', 'Écrans géants': 'Giant screens',
    'Fond lumineux': 'Light backdrop', 'Fond studio': 'Studio backdrop', 'Haltères': 'Dumbbells', 'Hoodie K13': 'K13 hoodie', 'Imprimante DTF': 'DTF printer', 'Logiciel d\'analyse': 'Analysis software',
    'Logiciel de montage': 'Editing software', 'Logo K13': 'K13 logo', 'Machine à café': 'Coffee machine', 'Mascotte K13': 'K13 mascot', 'Micros podcast': 'Podcast mics', 'PC de montage': 'Editing PC',
    'Postes élèves': 'Student desks', 'Rangées de PC': 'Rows of PCs', 'Table de mixage': 'Mixing desk', 'Tableau des adversaires': 'Opponents board', 'Tableau tactique': 'Tactics board',
    'Tablette graphique': 'Drawing tablet', 'Tapis de course': 'Treadmill', 'Vidéoprojecteur': 'Projector', 'Éclairage': 'Lighting', 'Appareil photo': 'Camera', 'Bandeau LED': 'LED strip',
    'Animatrice VR': 'VR host', 'Attaché de presse': 'Press officer', 'Directrice de l\'arène': 'Arena director', 'Modo Twitch': 'Twitch mod', 'Préparateur physique': 'Fitness coach',
    'Responsable boutique': 'Store manager', 'Réalisatrice': 'Director', 'Régisseur': 'Stage manager', 'Joueur pro': 'Pro player',
    // ── Setup des joueurs
    'Chaise': 'Chair', 'Souris': 'Mouse', 'Clavier': 'Keyboard', 'Casque': 'Headset', 'Écran': 'Screen', 'Ambiance': 'Lighting', 'Micro et cam': 'Mic and cam',
    'Tabouret': 'Stool', 'Chaise de bureau': 'Office chair', 'Chaise gaming': 'Gaming chair', 'Chaise gaming RGB': 'RGB gaming chair', 'Fauteuil pro': 'Pro chair',
    'Souris basique': 'Basic mouse', 'Souris gaming': 'Gaming mouse', 'Souris légère': 'Light mouse', 'Souris pro 8 kHz': 'Pro 8 kHz mouse',
    'Clavier de bureau': 'Office keyboard', 'Clavier méca': 'Mechanical keyboard', 'Clavier 60 %': '60% keyboard', 'Clavier analogique': 'Analog keyboard',
    'Écouteurs': 'Earbuds', 'Casque gaming': 'Gaming headset', 'Casque 7.1': '7.1 headset', 'Intras pro': 'Pro IEMs',
    'Écran 60 Hz': '60 Hz screen', 'Écran 144 Hz': '144 Hz screen', 'Écran 240 Hz': '240 Hz screen', 'Écran 360 Hz': '360 Hz screen', 'Écran 540 Hz': '540 Hz screen',
    'Vieux PC': 'Old PC', 'PC gamer': 'Gaming PC', 'PC haut de gamme': 'High-end PC', 'PC de compétition': 'Competition PC',
    'Lampe': 'Lamp', 'LED RGB': 'RGB LEDs', 'Néon K13': 'K13 neon', 'Micro du casque': 'Headset mic', 'Micro USB': 'USB mic', 'Micro + webcam': 'Mic + webcam', 'Micro studio + cam 4K': 'Studio mic + 4K cam',
    'Tapis de jeu': 'Mousepad', 'Visée': 'Aim', 'Game sense': 'Game sense',
    // ── Bonus des villes
    'Boost du staff : 10 min au lieu de 5': 'Staff boost: 10 min instead of 5', 'Équipements : +20 % par niveau (au lieu de +15 %)': 'Equipment: +20% per level (instead of +15%)',
    'Cash cups : 2× plus de pièces': 'Cash cups: 2× more coins', 'Setup des joueurs : -25 %': 'Player setup: -25%', 'Entraînement : -40 %': 'Training: -40%',
    'Boost du staff : ×4 au lieu de ×3': 'Staff boost: ×4 instead of ×3', 'Toutes les pièces : ×1,5': 'All coins: ×1.5', 'Cash cups : 3× plus de pièces': 'Cash cups: 3× more coins',
    'Équipements : +25 % par niveau': 'Equipment: +25% per level', 'Setup des joueurs : -40 %': 'Player setup: -40%', 'Toutes les pièces : ×2': 'All coins: ×2',
    // ── Pays
    'France': 'France', 'États-Unis': 'United States', 'Corée du Sud': 'South Korea', 'Japon': 'Japan', 'Brésil': 'Brazil', 'Séoul': 'Seoul',
    'pièces': 'coins', 'dollars': 'dollars', 'wons': 'won', 'yens': 'yen', 'reais': 'reais',
    '🌍 Tes pays': '🌍 Your countries', 'Tu y es': "You're here", 'Ouvrir': 'Open', 'Y aller': 'Go',
    'Chaque pays est un QG à part, avec ses villes, son décor, sa monnaie, ses équipes, ses joueurs et ses fans. Tes gemmes, tes skins et ton pass servent partout. Le pays que tu quittes continue de gagner hors ligne.': 'Each country is a separate HQ, with its own cities, scenery, currency, teams, players and fans. Your gems, skins and pass work everywhere. The country you leave keeps earning offline.',
    'Classement des fans par pays : dans « Classement ».': 'Fans leaderboard by country: in “Leaderboard”.',
    'Tu es déjà dans ce pays.': "You're already in this country.", 'Pays inconnu.': 'Unknown country.',
    // ── HUD, fans, classement
    'Fans par pays': 'Fans by country', 'Fans': 'Fans', 'Orga': 'Org', 'PR (top 5)': 'PR (top 5)', 'Earnings': 'Earnings',
    'Personne n\'a encore de fans dans ce pays.': 'Nobody has fans in this country yet.',
    'Les fans arrivent avec les bons résultats en cup, et partent si ton orga ne joue plus (−5 % par jour après 24 h sans cup).': 'Fans come with good cup results and leave if your org stops playing (−5% per day after 24 h without a cup).',
    'Chargement…': 'Loading…', 'Chargement du mercato…': 'Loading the market…', 'Envoi…': 'Sending…',
    // ── Patch notes, bonus volants, offres
    'Ouvrir des packs': 'Open packs', 'Joueur pro': 'Pro player', '👕 Joueur pro': '👕 Pro player',
    "Plus tu gagnes de pièces avant de déménager, plus tu reçois d'étoiles.": 'The more coins you earn before moving, the more stars you get.',
    'Débloque une place de plus dans': 'Unlock one more seat in', '. La place reste vide : tu la remplis en achetant un joueur au': '. The seat stays empty: fill it by buying a player on the', 'mercato': 'market', '(en earnings).': '(with earnings).',
    'Rejoindre le Discord K13': 'Join the K13 Discord', 'Rejoins le serveur Discord officiel K13.': 'Join the official K13 Discord server.',
    'Suivre K13 sur Twitch': 'Follow K13 on Twitch', 'Suis la chaîne Twitch K13 (vérification automatique).': 'Follow the K13 Twitch channel (checked automatically).',
    'Suivre K13 sur X': 'Follow K13 on X', 'Abonne-toi au compte X de K13.': 'Follow the K13 X account.',
    'Suivre K13 sur TikTok': 'Follow K13 on TikTok', 'Abonne-toi au compte TikTok de K13.': 'Follow the K13 TikTok account.',
    'Suivre K13 sur Instagram': 'Follow K13 on Instagram', 'Abonne-toi au compte Instagram de K13.': 'Follow the K13 Instagram account.',
    'Aimer la map Fortnite K13': 'Like the K13 Fortnite map', "Mets un j'aime sur la map K13 dans Fortnite et envoie une capture.": 'Like the K13 map in Fortnite and send a screenshot.',
    '1h de live K13': '1h of K13 live', '5h de live K13': '5h of K13 live', '20h de live K13': '20h of K13 live', '50h de live K13': '50h of K13 live',
    'Regarde 1h de live K13 au total.': 'Watch 1h of K13 live in total.', 'Regarde 5h de live K13 au total.': 'Watch 5h of K13 live in total.', 'Regarde 20h de live K13 au total.': 'Watch 20h of K13 live in total.', 'Regarde 50h de live K13 au total. Un vrai fidèle !': 'Watch 50h of K13 live in total. A true fan!',
    '100 messages sur le Discord': '100 messages on Discord', '1 000 messages sur le Discord': '1,000 messages on Discord', 'Envoie 100 messages au total sur le Discord K13.': 'Send 100 messages in total on the K13 Discord.', 'Envoie 1 000 messages au total sur le Discord K13.': 'Send 1,000 messages in total on the K13 Discord.',
    '10h en vocal': '10h in voice', 'Passe 10h au total en vocal sur le Discord K13.': 'Spend 10h in total in voice on the K13 Discord.',
    'Inviter 1 ami sur le Discord': 'Invite 1 friend to Discord', 'Invite un ami sur le serveur Discord K13.': 'Invite a friend to the K13 Discord server.', 'Inviter 5 amis sur le Discord': 'Invite 5 friends to Discord', 'Invite 5 amis sur le serveur Discord K13.': 'Invite 5 friends to the K13 Discord server.',
    "10 messages aujourd'hui": '10 messages today', "Envoie 10 messages sur le Discord K13 aujourd'hui.": 'Send 10 messages on the K13 Discord today.',
    "30 min en vocal aujourd'hui": '30 min in voice today', "Passe 30 min en vocal sur le Discord K13 aujourd'hui.": 'Spend 30 min in voice on the K13 Discord today.',
    "30 min de live aujourd'hui": '30 min of live today', "Regarde 30 min de live K13 aujourd'hui.": 'Watch 30 min of K13 live today.',
    '100 messages cette semaine': '100 messages this week', 'Envoie 100 messages sur le Discord K13 cette semaine.': 'Send 100 messages on the K13 Discord this week.',
    '3h de vocal cette semaine': '3h in voice this week', 'Passe 3h en vocal sur le Discord K13 cette semaine.': 'Spend 3h in voice on the K13 Discord this week.',
    '3h de live cette semaine': '3h of live this week', 'Regarde 3h de live K13 cette semaine.': 'Watch 3h of K13 live this week.',
    'Inviter 2 amis cette semaine': 'Invite 2 friends this week', 'Invite 2 amis sur le Discord K13 cette semaine.': 'Invite 2 friends to the K13 Discord this week.',
    'NOUVEAUTÉS': "WHAT'S NEW", 'Grosse mise à jour': 'Big update', "C'est parti !": "Let's go!",
    'Équilibrage et performances': 'Balance and performance', 'Plus fluide': 'Smoother', 'Cups': 'Cups', 'Matériel': 'Gear', 'Mercato': 'Market', 'Tickets': 'Tickets',
    "Les grands locaux ne figent plus, même en zoomant ou très dézoomé : le jeu ne calcule plus que ce qui est à l'écran.": 'Big HQs no longer freeze, even while zooming or fully zoomed out: the game only works on what is on screen.',
    'Gagner une cup est maintenant rare, même avec un joueur au max : chaque top 1 compte.': 'Winning a cup is now rare, even with a maxed player: every top 1 counts.',
    "Le setup et l'entraînement coûtent bien plus cher. Leurs prix sont fixés à l'arrivée de chaque joueur, d'après tes revenus à ce moment-là, et repartent à zéro quand tu déménages.": "Setup and training cost a lot more. Their prices are set when each player joins, based on your income at that moment, and reset when you move.",
    "Nouveau bouton « Max » : entraîne ton joueur d'autant de niveaux que tes pièces le permettent.": 'New “Max” button: trains your player as many levels as your coins allow.',
    'Prix de vente libre (de $1 à $100 000 000). Les légendes 90+ coûtent beaucoup plus cher.': 'Set any sale price (from $1 to $100,000,000). 90+ legends cost a lot more.',
    "Recharge les tickets d'un seul joueur depuis sa fiche.": "Refill a single player's tickets from their card.",
    "Ses prix sont fixés à son arrivée dans l'orga, d'après tes revenus à ce moment-là. Ils repartent à zéro quand tu déménages.": 'Prices are set when this player joined your org, based on your income at that moment. They reset when you move.',
    'Max': 'Max',
    'Les packs arrivent': 'Packs are here', 'Mercato': 'Market',
    'Boutique → Packs : tire des joueurs au hasard (Or, 85+, Légende et Icône), en earnings ou en gemmes. Les taux sont affichés sur chaque pack.': 'Store → Packs: draw random players (Gold, 85+, Legend and Icon), with earnings or gems. Rates are shown on each pack.',
    'Les joueurs tirés vont dans ta réserve (menu Équipe) : place-les, vends-les au mercato ou revends-les au jeu.': 'Players you draw go to your reserve (Team menu): place them, sell them on the market or sell them back to the game.',
    'Plus de place libre ? Le joueur acheté attend dans ta réserve.': 'No free seat? The player you buy waits in your reserve.',
    "Cartes spéciales 95+, seulement dans les packs : +50 % d'earnings en cup.": 'Special 95+ cards, only in packs: +50% earnings in cups.', 'Faire évoluer un joueur demande maintenant de sacrifier des joueurs de ta réserve.': 'Evolving a player now requires sacrificing players from your reserve.', 'Icônes': 'Icons', 'Évolution': 'Evolution',
    "Les joueurs tirés arrivent dans ta réserve (menu Équipe) : place-les, sacrifie-les pour faire évoluer un joueur, vends-les au mercato ou revends-les au jeu. Les taux sont ceux de chaque carte ; la carte garantie remplace la moins bonne du pack. Une Icône (95+) touche +50 % d'earnings en cup.": 'Players you draw go to your reserve (Team menu): place them, sacrifice them to evolve a player, sell them on the market or sell them back to the game. Rates apply to each card; the guaranteed card replaces the worst one in the pack. An Icon (95+) earns +50% in cups.',
    'Ouvrir des packs': 'Open packs', 'Joueur pro': 'Pro player', '👕 Joueur pro': '👕 Pro player',
    "Plus tu gagnes de pièces avant de déménager, plus tu reçois d'étoiles.": 'The more coins you earn before moving, the more stars you get.',
    'Débloque une place de plus dans': 'Unlock one more seat in', '. La place reste vide : tu la remplis en achetant un joueur au': '. The seat stays empty: fill it by buying a player on the', 'mercato': 'market', '(en earnings).': '(with earnings).',
    'Rejoindre le Discord K13': 'Join the K13 Discord', 'Rejoins le serveur Discord officiel K13.': 'Join the official K13 Discord server.',
    'Suivre K13 sur Twitch': 'Follow K13 on Twitch', 'Suis la chaîne Twitch K13 (vérification automatique).': 'Follow the K13 Twitch channel (checked automatically).',
    'Suivre K13 sur X': 'Follow K13 on X', 'Abonne-toi au compte X de K13.': 'Follow the K13 X account.',
    'Suivre K13 sur TikTok': 'Follow K13 on TikTok', 'Abonne-toi au compte TikTok de K13.': 'Follow the K13 TikTok account.',
    'Suivre K13 sur Instagram': 'Follow K13 on Instagram', 'Abonne-toi au compte Instagram de K13.': 'Follow the K13 Instagram account.',
    'Aimer la map Fortnite K13': 'Like the K13 Fortnite map', "Mets un j'aime sur la map K13 dans Fortnite et envoie une capture.": 'Like the K13 map in Fortnite and send a screenshot.',
    '1h de live K13': '1h of K13 live', '5h de live K13': '5h of K13 live', '20h de live K13': '20h of K13 live', '50h de live K13': '50h of K13 live',
    'Regarde 1h de live K13 au total.': 'Watch 1h of K13 live in total.', 'Regarde 5h de live K13 au total.': 'Watch 5h of K13 live in total.', 'Regarde 20h de live K13 au total.': 'Watch 20h of K13 live in total.', 'Regarde 50h de live K13 au total. Un vrai fidèle !': 'Watch 50h of K13 live in total. A true fan!',
    '100 messages sur le Discord': '100 messages on Discord', '1 000 messages sur le Discord': '1,000 messages on Discord', 'Envoie 100 messages au total sur le Discord K13.': 'Send 100 messages in total on the K13 Discord.', 'Envoie 1 000 messages au total sur le Discord K13.': 'Send 1,000 messages in total on the K13 Discord.',
    '10h en vocal': '10h in voice', 'Passe 10h au total en vocal sur le Discord K13.': 'Spend 10h in total in voice on the K13 Discord.',
    'Inviter 1 ami sur le Discord': 'Invite 1 friend to Discord', 'Invite un ami sur le serveur Discord K13.': 'Invite a friend to the K13 Discord server.', 'Inviter 5 amis sur le Discord': 'Invite 5 friends to Discord', 'Invite 5 amis sur le serveur Discord K13.': 'Invite 5 friends to the K13 Discord server.',
    "10 messages aujourd'hui": '10 messages today', "Envoie 10 messages sur le Discord K13 aujourd'hui.": 'Send 10 messages on the K13 Discord today.',
    "30 min en vocal aujourd'hui": '30 min in voice today', "Passe 30 min en vocal sur le Discord K13 aujourd'hui.": 'Spend 30 min in voice on the K13 Discord today.',
    "30 min de live aujourd'hui": '30 min of live today', "Regarde 30 min de live K13 aujourd'hui.": 'Watch 30 min of K13 live today.',
    '100 messages cette semaine': '100 messages this week', 'Envoie 100 messages sur le Discord K13 cette semaine.': 'Send 100 messages on the K13 Discord this week.',
    '3h de vocal cette semaine': '3h in voice this week', 'Passe 3h en vocal sur le Discord K13 cette semaine.': 'Spend 3h in voice on the K13 Discord this week.',
    '3h de live cette semaine': '3h of live this week', 'Regarde 3h de live K13 cette semaine.': 'Watch 3h of K13 live this week.',
    'Inviter 2 amis cette semaine': 'Invite 2 friends this week', 'Invite 2 amis sur le Discord K13 cette semaine.': 'Invite 2 friends to the K13 Discord this week.',
    'Son': 'Sound', '🔊 Bruitages': '🔊 Sound effects', '🎵 Musique': '🎵 Music',
    'Pack Icône': 'Icon Pack', 'Icône': 'Icon', 'Touche pour ouvrir': 'Tap to open', 'Passer ›': 'Skip ›', '1 joueur': '1 player', 'Faire évoluer': 'Evolve',
    "Icône : +50 % d'earnings en cup.": 'Icon: +50% earnings in cups.', "+4 de note, ses prix de setup et d'entraînement ne changent pas.": '+4 rating, setup and training prices stay the same.',
    'ouvre des packs': 'open packs',
    'Packs': 'Packs', 'Pack Classique': 'Classic Pack', 'Pack Or': 'Gold Pack', 'Pack 85+': '85+ Pack', 'Pack Légende': 'Legend Pack',
    'Voir ma réserve': 'See my reserve', '🪑 Réserve': '🪑 Reserve', 'Réserve': 'Reserve', 'Placer': 'Place', 'Vendre': 'Sell', 'Pas de place': 'No seat',
    'Placer dans une équipe': 'Place in a team', 'Dans ta réserve': 'In your reserve', 'Réserve pleine': 'Reserve full', 'Ira dans ta réserve': 'Will go to your reserve',
    'Équipes et réserve pleines': 'Teams and reserve full', '🪑 Mettre en réserve (libère sa place)': '🪑 Move to reserve (frees the seat)',
    'Les joueurs tirés arrivent dans ta': 'The players you draw go to your', 'réserve': 'reserve',
    "(menu Équipe) : place-les sur une place libre, vends-les au mercato au prix que tu veux, ou revends-les au jeu. Les taux sont ceux de chaque carte ; la carte garantie remplace la moins bonne du pack.": '(Team menu): put them on a free seat, sell them on the market at any price, or sell them back to the game. Rates apply to each card; the guaranteed card replaces the worst one in the pack.',
    "Ils ne jouent pas : place-les sur une place libre (leurs prix de setup et d'entraînement seront fixés à ce moment-là), vends-les au mercato ou revends-les au jeu.": 'They do not play: put them on a free seat (their setup and training prices are set at that moment), sell them on the market or sell them back to the game.',
    'Pack inconnu.': 'Unknown pack.', 'Pack impossible à ouvrir.': 'Could not open the pack.',
    "🪑 Joueur en réserve : sa place est libre.": '🪑 Player moved to the reserve: the seat is free.',
    "🪑 Joueur placé ! Ses prix de setup et d'entraînement sont fixés.": '🪑 Player placed! Their setup and training prices are now set.',
    'Ce joueur n\'est pas dans ta réserve.': 'This player is not in your reserve.',
    'Aucune place libre : débloque une place dans « Équipe », ou mets un joueur en réserve.': 'No free seat: unlock a seat in “Team”, or move a player to the reserve.',
    'Seuls les joueurs du mercato (cartes) vont en réserve.': 'Only market players (cards) can go to the reserve.',
    'Quand ton orga gagne 1aa pièces dans une seule ville, ouvre un QG aux États-Unis, puis en Corée, au Japon et au Brésil. Chaque pays a ses villes, son décor, sa monnaie et ses fans.': 'When your org earns 1aa coins in a single city, open an HQ in the United States, then Korea, Japan and Brazil. Each country has its own cities, scenery, currency and fans.',
    'Record de pièces dans une seule ville (sans déménager) :': 'Coin record in a single city (without moving):',
    'Bonus volants': 'Flying bonuses', "Des bonus traversent l'écran de temps en temps : touche-les avant qu'ils partent !": 'Bonuses fly across the screen from time to time: tap them before they leave!',
    'Jackpots': 'Jackpots', 'Des offres limitées apparaissent quand ton orga passe un cap. Elles ne durent que 10 minutes.': 'Limited offers pop up when your org hits a milestone. They only last 10 minutes.',
    'Earnings et fans': 'Earnings and fans', "Visibles en haut de l'écran. Les fans ont leur classement par pays.": 'Shown at the top of the screen. Fans have their own leaderboard per country.',
    'Téléphone': 'Phone', 'Tes joueurs sont alignés en haut, tes pôles juste en dessous.': 'Your players are lined up at the top, your rooms right below.',
    'English': 'English', 'Français': 'Français', 'Le jeu existe en anglais : bouton de langue dans « Mon compte ».': 'The game is now in English: language button in “My account”.',
    'Mise à jour dispo': 'Update available', '· Toucher pour recharger': '· Tap to reload',
    'BONUS': 'BONUS', 'Bonus': 'Bonus', 'Pas de bonus pour le moment.': 'No bonus right now.', "Plus de bonus aujourd'hui, reviens demain !": 'No more bonuses today, come back tomorrow!',
    '⚡ OPPORTUNITÉ ·': '⚡ OPPORTUNITY ·', 'OPPORTUNITÉ': 'OPPORTUNITY', 'OFFRE SPÉCIALE': 'SPECIAL OFFER', 'OFFRE ÉCLAIR · ENCORE': 'FLASH OFFER ·', "J'en profite": 'Grab it', 'Non merci': 'No thanks', 'Plus tard': 'Later', 'Acheter': 'Buy', 'Voir': 'See',
    'Jackpot de pièces': 'Coin jackpot', "Un coup d'accélérateur énorme, maintenant.": 'A huge speed boost, right now.', 'Rush ×2': '×2 Rush', "12 h de boost ×2 et 4 h de pièces d'avance.": '12 h of ×2 boost and 4 h of coins upfront.',
    'Recharge express': 'Express refill', 'Plus de tickets ? Toute ton équipe rejoue tout de suite.': 'Out of tickets? Your whole team plays again right now.',
    'Pack nouvelle ville': 'New city pack', 'Nouvelle ville : repars à fond.': 'New city: restart at full speed.', 'Offre du jour': 'Deal of the day', 'Seulement pour toi, seulement maintenant.': 'Just for you, just now.',
    "pièces d'un coup": 'coins at once', 'de valeur': 'value', 'Tickets pleins pour toute l\'équipe': 'Full tickets for the whole team', 'Offre éclair': 'Flash offer', '· offre éclair': '· flash offer',
    'C\'EST LIVRÉ !': 'DELIVERED!', 'Merci !': 'Thank you!', '(équipée)': '(equipped)', '» (équipé)': '” (equipped)',
    'Cette offre est terminée.': 'This offer has ended.', 'Tu as déjà pris cette offre : la prochaine arrive bientôt.': 'You already took this offer: the next one is coming soon.',
    '⚡ Offre éclair déjà prise : la suivante arrive dans': '⚡ Flash offer already taken: the next one arrives in',
    '💳 Paiement ouvert dans un nouvel onglet. Tes gemmes arrivent dès qu\'il est validé.': '💳 Payment opened in a new tab. Your gems arrive as soon as it is confirmed.',
    '💎 Merci ! Tes gemmes arrivent dans ton K13 Tycoon dans quelques secondes.': '💎 Thank you! Your gems arrive in your K13 Tycoon in a few seconds.',
    // ── Tutoriel
    'Passer le tuto': 'Skip tutorial', '📘 Revoir le tuto': '📘 Replay tutorial', 'Bienvenue dans ton QG 👋': 'Welcome to your HQ 👋', 'À toi de jouer 🚀': 'Your turn 🚀', '👆 À toi !': '👆 Your turn!',
    'Tu diriges une orga esport. Ton local fait gagner des pièces, et tes joueurs jouent des cups pour gagner du PR et grimper au classement.': 'You run an esports org. Your HQ earns coins, and your players play cups to win PR and climb the leaderboard.',
    'Lance ton premier live': 'Start your first stream', 'Touche ton studio stream : le live démarre et rapporte des pièces.': 'Tap your stream studio: the stream starts and earns coins.',
    'Améliore le studio': 'Upgrade the studio', 'Touche « Niv. 1 » pour ouvrir le studio.': 'Tap “Lv. 1” to open the studio.',
    'Touche « Améliorer » : plus de viewers, plus de pièces à chaque live. Monte-le au niveau 3.': 'Tap “Upgrade”: more viewers, more coins every stream. Take it to level 3.',
    'Recrute un manager': 'Hire a manager', 'Touche le bouton du staff : un manager relance le live tout seul, même quand tu n\'es pas là.': "Tap the staff button: a manager restarts the stream on their own, even when you're away.",
    'Recrute-le ici. Ton QG tournera même quand tu dors.': 'Hire them here. Your HQ will keep running while you sleep.',
    'Tes ressources': 'Your resources', 'En haut : tes pièces (et ce qu\'elles rapportent par seconde), tes gemmes 💎 et le PR de ton meilleur joueur.': 'At the top: your coins (and how much they earn per second), your gems 💎 and the PR of your best player.',
    'Ta première cup': 'Your first cup', 'Ton joueur a des tickets 🎟️ (1 toutes les 15 min). Touche « Cash cup » pour lancer sa première cup.': 'Your player has tickets 🎟️ (1 every 15 min). Tap “Cash cup” to start their first cup.',
    'Touche ce bouton : tes joueurs jouent une cup chacun et gagnent du PR et des earnings.': 'Tap this button: each of your players plays a cup and wins PR and earnings.',
    'Ton joueur': 'Your player', 'Touche-le pour acheter son setup (souris, écran, PC…) et l\'entraîner. Plus il est fort, mieux il se classe en cup.': 'Tap them to buy their setup (mouse, screen, PC…) and train them. The stronger they are, the better they place in cups.',
    'Agrandis ton local': 'Expand your HQ', 'Ouvre un 2e pôle : chaque pôle rapporte des pièces en plus.': 'Open a 2nd room: each room earns extra coins.',
    'Le menu': 'The menu', 'Équipe (recruter, mercato), Défis K13 (ta Hype), Pass de saison et Boutique. Les boutons sur les côtés : coffre du jour, classement, offres…': 'Team (recruit, market), K13 challenges (your Hype), Season pass and Store. Side buttons: daily chest, leaderboard, offers…',
    'Fais tourner ton QG, monte tes joueurs et vise le haut du classement. Tu peux revoir ce tuto depuis « Équipe ».': 'Keep your HQ running, level up your players and aim for the top. You can replay this tutorial from “Team”.',
    // ── Pôle
    'Niveau': 'Level', 'Niveau max': 'Max level', 'Niveau maximum': 'Maximum level', 'Staff': 'Staff', 'Setup': 'Setup', 'Entraînement': 'Training', 'Équipements': 'Equipment', 'Améliorer': 'Upgrade',
    '+15 % de production par niveau': '+15% production per level', 'Lance le pôle tout seul, même hors ligne': 'Runs the room on its own, even offline',
    'Coup de boost en cours': 'Boost running', 'Coup de boost ×3 en recharge': '×3 boost recharging', 'Coup de boost en recharge.': 'Boost recharging.', '⚡ Boost ×3 (5 min)': '⚡ ×3 boost (5 min)', 'Production ×3 pendant 5 min': '×3 production for 5 min',
    '×2 production': '×2 production', '×2 vitesse': '×2 speed', 'Épuisé': 'Sold out', 'Tickets au max': 'Tickets full',
    'Ouvre d\'abord ce pôle.': 'Open this room first.', 'Ouvre d\'abord le pôle précédent.': 'Open the previous room first.', 'Recrute d\'abord le staff.': 'Hire the staff first.',
    'Ce pôle n\'est pas encore ouvert.': "This room isn't open yet.", 'Pôle inconnu.': 'Unknown room.', 'Niveau maximum atteint.': 'Maximum level reached.', 'Déjà au maximum !': 'Already maxed!', 'Déjà au top !': 'Already at the top!',
    'Pas assez de pièces.': 'Not enough coins.', 'Déjà recruté.': 'Already hired.', 'Entraînement au maximum !': 'Training maxed!',
    // ── Équipe et joueurs
    'Ton équipe': 'Your team', 'Recruter un joueur': 'Recruit a player', 'joueurs': 'players', 'joueur(s)': 'player(s)', 'Mes joueurs': 'My players', 'Joueur': 'Player',
    'Chaque joueur a son setup, ses tickets, son PR et ses earnings. Le classement additionne le PR de tes 5 meilleurs joueurs.': 'Each player has their own setup, tickets, PR and earnings. The leaderboard adds up the PR of your 5 best players.',
    'earnings de l\'orga': 'org earnings', 'earnings de ton orga': 'your org\'s earnings', 'meilleur PR': 'best PR', 'Mercato : acheter des joueurs': 'Market: buy players',
    'Un jeune talent veut rejoindre': 'A young talent wants to join', ': à toi de l\'équiper et de l\'entraîner.': ': it\'s up to you to equip and train them.', 'Son pseudo': 'Their name',
    'Laisse vide pour un pseudo au hasard': 'Leave empty for a random name', 'Créer une nouvelle équipe': 'Create a new team', 'Équipes pleines': 'Teams full', 'Une 2e salle de jeu, 5 nouveaux joueurs à monter': 'A 2nd gaming room, 5 new players to level up',
    'Aim, build, stratégie : +0,3 de niveau': 'Aim, build, strategy: +0.3 level', 'Prix fixes. Joueur n°': 'Fixed prices. Player #', ': son équipement coûte ×': ': their equipment costs ×', 'par rapport au 1er joueur.': 'compared to the 1st player.',
    'Dernières cups': 'Last cups', 'Meilleure note': 'Best rating', 'cups': 'cups', 'cup': 'cup', 'top 1': 'top 1', 'Pseudo : 2 à 16 caractères.': 'Name: 2 to 16 characters.', 'Nom : 2 à 16 caractères.': 'Name: 2 to 16 characters.',
    'Cette équipe est au complet (5 joueurs) : crée une nouvelle équipe.': 'This team is full (5 players): create a new team.',
    'Cette équipe est au complet (5 joueurs) : crée une nouvelle équipe dans « Équipe » 💪': 'This team is full (5 players): create a new team in “Team” 💪',
    'Toutes tes équipes sont pleines : crée une équipe ou libère un joueur.': 'All your teams are full: create a team or release a player.',
    'Il te faut au moins un joueur dans ton orga.': 'You need at least one player in your org.', 'Joueur inconnu.': 'Unknown player.', 'Équipe inconnue.': 'Unknown team.', 'Objet inconnu.': 'Unknown item.', 'Équipement inconnu.': 'Unknown equipment.',
    // ── Cups
    'Cash Cup': 'Cash Cup', 'Cash cup': 'Cash cup', 'Cash cups': 'Cash cups', 'CASH CUP': 'CASH CUP', 'Jouer la cup': 'Play the cup', 'Toute l\'équipe joue': 'The whole team plays', 'Toute l\'équipe est en game…': 'The whole team is in game…',
    'En game…': 'In game…', 'Pas mal !': 'Not bad!', 'Super !': 'Great!', 'Recharger tous les tickets': 'Refill all tickets', 'Tickets de cup': 'Cup tickets', 'Plus de ticket : le prochain arrive bientôt.': 'No more tickets: the next one arrives soon.',
    'Cash Cup ouverte': 'Open Cash Cup', 'Cash Cup Élite': 'Elite Cash Cup', 'FNCS · Qualifs': 'FNCS · Qualifiers', 'FNCS · Demi-finale': 'FNCS · Semi-final', 'FNCS · Grande finale': 'FNCS · Grand final', 'Cup inconnue.': 'Unknown cup.',
    'cash cups jouées': 'cash cups played', 'Tableau de PR (×1)': 'PR table (×1)',
    'dernières cups (≈ 6 mois), les plus vieilles s\'effacent. Les grosses cups rapportent plus de PR (×0,5 → ×5) mais le niveau est bien plus dur.': 'last cups (≈ 6 months), older ones fade away. Bigger cups give more PR (×0.5 → ×5) but the competition is much tougher.',
    'À la prochaine cup, une vieille cup de': 'At the next cup, an old cup of',
    // ── Hype, défis, missions
    'Bonus Hype': 'Hype bonus', 'Bonus Hype : +': 'Hype bonus: +', 'Hype : des pièces arrivent dans ton QG': 'Hype: coins are arriving in your HQ', '⚡ Faire des défis': '⚡ Do challenges', 'Défis K13': 'K13 challenges', 'Missions du QG': 'HQ missions',
    'sur le PR de tes joueurs et tes pièces': 'on your players\' PR and your coins', 'Hype sur les 7 derniers jours (bonus max +': 'Hype over the last 7 days (max bonus +',
    '%). La Hype, ce sont les points gagnés sur K13 : défis Discord et Twitch, série du jour, invitations, grind, pronos. Ce n\'est pas obligatoire, c\'est un bonus.': '%). Hype is the points earned on K13: Discord and Twitch challenges, daily streak, invites, grind, predictions. It\'s optional, just a bonus.',
    'Chaque défi K13 te donne de la': 'Each K13 challenge gives you', ': des pièces tout de suite et un bonus sur le PR de tes joueurs.': ': coins right away and a bonus on your players\' PR.',
    'Mission introuvable.': 'Mission not found.', 'Mission pas encore terminée.': 'Mission not finished yet.', 'Aucun défi ici pour l\'instant.': 'No challenges here yet.', 'Aucun défi ici.': 'No challenges here.',
    'Tous les défis de cette catégorie sont terminés 🎉': 'All challenges in this category are done 🎉', 'Tous': 'All', 'Chaque jour': 'Every day', 'Chaque semaine': 'Every week', 'Chaque mois': 'Every month',
    'Joue 5 cups': 'Play 5 cups', 'Validé': 'Done', 'En attente': 'Pending', '⏳ En attente': '⏳ Pending', '✓ Fait': '✓ Done', '✓ Validé': '✓ Done', 'Jouer': 'Play', 'Jouer →': 'Play →', 'Envoyer': 'Send', 'Valider': 'Confirm', 'Prendre': 'Take', 'Copier': 'Copy',
    // ── Déménagement
    'Déménager': 'Move', 'étoiles de réputation': 'reputation stars', 'étoiles': 'stars', 'Bonus de': 'Bonus of', 'Gardés': 'Kept', 'joueurs et PR': 'players and PR',
    'Nouveau décor, nouveau monument, nouveau bonus': 'New scenery, new landmark, new bonus',
    'Ton local devient trop petit : déménage dans une nouvelle ville, avec un plus grand local. Tes pôles, leur staff, leurs équipements, tes pièces et le setup et l\'entraînement de tes joueurs repartent de zéro (ils gardent leur PR), mais tes étoiles multiplient tes pièces pour toujours (chaque nouvelle étoile compte un peu moins que la précédente).': 'Your HQ is getting too small: move to a new city with a bigger HQ. Your rooms, their staff, their equipment, your coins and your players\' setup and training restart from zero (they keep their PR), but your stars multiply your coins forever (each new star counts a bit less than the previous one).',
    'Plus tu gagnes de pièces avant de déménager, plus tu reçois d\'étoiles.': 'The more coins you earn before moving, the more stars you get.',
    'Pas encore assez de réputation pour déménager.': 'Not enough reputation to move yet.',
    // ── Pass, boutique, gemmes
    'Pass': 'Pass', 'Pass saison premium': 'Premium season pass', '⭐ Premium': '⭐ Premium', '⭐ Premium ·': '⭐ Premium ·', 'Gratuit': 'Free', 'Fin dans': 'Ends in', 'Plus que': 'Only', 'Acheté': 'Bought', 'Équipé': 'Equipped', 'Équiper': 'Equip',
    'Le pass premium est cosmétique et confort : il ne donne ni PR ni récompense réelle.': 'The premium pass is cosmetic and convenience only: it gives no PR and no real reward.',
    'Skins, mascottes et boosts sur 30 paliers': 'Skins, mascots and boosts over 30 tiers', 'Skins, pass, boosts': 'Skins, pass, boosts', 'Pas de saison en cours.': 'No season running.', 'Pas de saison en cours, la prochaine arrive bientôt.': 'No season running, the next one is coming soon.',
    'Tu as déjà le pass premium.': 'You already have the premium pass.', '⭐ Pass premium activé !': '⭐ Premium pass activated!', 'Pass premium activé': 'Premium pass activated', 'Récompense du pass premium.': 'Premium pass reward.',
    'Gemmes': 'Gems', 'gemmes': 'gems', 'Acheter des pièces': 'Buy coins', 'Bonus maillot K13 : ×2 pièces à vie': 'K13 jersey bonus: ×2 coins for life', 'Et 12 h hors ligne au lieu de 6.': 'And 12 h offline instead of 6.',
    'Les gemmes sont rares en jeu : paliers de PR, pass, et parfois le coffre du jour.': 'Gems are rare in game: PR milestones, pass, and sometimes the daily chest.',
    'Paiement sécurisé par Stripe. Les gemmes servent uniquement dans le jeu (skins, pass, boosts de pièces) : ni remboursables, ni échangeables contre de l\'argent ou des points. Le PR ne débloque que des pièces du jeu, jamais de récompense réelle. Mineur ? Demande l\'accord d\'un parent.': 'Secure payment by Stripe. Gems can only be used in the game (skins, pass, coin boosts): not refundable, not exchangeable for money or points. PR only unlocks in-game coins, never real rewards. Under 18? Ask a parent.',
    'De vrais avantages K13, payés avec les pièces de ton QG. Prix fixe, le même pour tout le monde : il augmente fortement à chaque rachat du même article.': 'Real K13 perks, paid with your HQ coins. Fixed price, the same for everyone: it goes up a lot each time you buy the same item again.',
    '⭐ À la une aujourd\'hui': '⭐ Featured today', 'Tenues de l\'équipe': 'Team outfits', 'Thèmes du local': 'HQ themes', 'Néons': 'Neons', 'Mascottes': 'Mascots', 'de revenus, tout de suite': 'of income, right now', 'de revenus en pièces': 'of income in coins', 'h de pièces': 'h of coins',
    'Toutes tes pièces doublées': 'All your coins doubled', 'Pendant 4 h, même hors ligne': 'For 4 h, even offline', 'Monte tes pôles 2× plus vite': 'Upgrade your rooms 2× faster',
    'Les boosts accélèrent tes pièces, jamais ton PR ni tes tickets.': 'Boosts speed up your coins, never your PR or tickets.', 'Un boost ×2 est déjà actif.': 'A ×2 boost is already active.', '🚀 Boost ×2 activé !': '🚀 ×2 boost activated!', 'Boost ×2': '×2 boost', '🚀 Boost ×2': '🚀 ×2 boost',
    'Paiement sécurisé Stripe': 'Secure Stripe payment', 'Paiement indisponible.': 'Payment unavailable.', 'Gemmes à récupérer en jouant': 'Gems to earn by playing', 'Tenue Rookie exclusive': 'Exclusive Rookie outfit', 'Tenue Joueur pro tout de suite': 'Pro Player outfit right away',
    '🎁 Pack de départ': '🎁 Starter pack', 'Pack de départ': 'Starter pack', '💎 + tenue Rookie exclusive · une seule fois': '💎 + exclusive Rookie outfit · one time only', 'Une seule fois par compte': 'Once per account',
    'Les gemmes ne sont pas en vente pour le moment.': 'Gems are not for sale right now.', 'Tu as déjà pris le pack de départ.': 'You already took the starter pack.', 'Pack introuvable.': 'Pack not found.', 'Article introuvable.': 'Item not found.',
    'Skin secret': 'Secret skin', 'Ce skin ne s\'achète pas.': "This skin can't be bought.", 'Tu n\'as pas ce skin.': "You don't have this skin.", 'Skin inconnu.': 'Unknown skin.', 'Tu l\'as déjà.': 'You already have it.', '✨ Skin débloqué !': '✨ Skin unlocked!',
    'Toutes les raretés': 'All rarities', 'Légende': 'Legend', 'Légendes': 'Legends', 'légendaire': 'legendary', 'épique': 'epic', 'Moins cher': 'Cheapest', 'Plus cher': 'Most expensive',
    'Mes codes': 'My codes', 'Code copié ✅': 'Code copied ✅', 'Code copié ✓': 'Code copied ✓', 'Copié ✓': 'Copied ✓', 'Copier le code': 'Copy code', 'À saisir au paiement sur la boutique K13 (« Ajouter un code promo »).': 'Enter it at checkout in the K13 store (“Add a promo code”).',
    'Sûr ? Touche encore': 'Sure? Tap again', 'Coffre du jour disponible': 'Daily chest available', 'Coffre déjà ouvert aujourd\'hui, reviens demain !': 'Chest already opened today, come back tomorrow!',
    'Choisis 1 coffre sur 3 : jusqu\'à': 'Pick 1 chest out of 3: up to', 'Cadeau indisponible.': 'Gift unavailable.', 'Paliers de PR': 'PR milestones', 'Classement PR': 'PR leaderboard', 'Classement du site': 'Site leaderboard',
    'Un bonus de pièces à chaque palier, avec le meilleur PR atteint par un de tes joueurs (une fois chacun). Record :': 'A coin bonus at each milestone, based on the best PR reached by one of your players (once each). Record:',
    'Palier inconnu.': 'Unknown milestone.', 'Palier pas encore atteint.': 'Milestone not reached yet.', 'Déjà récupéré.': 'Already claimed.', 'Rien à récupérer.': 'Nothing to claim.', 'Personne ici pour le moment.': 'Nobody here yet.', 'Rien cette semaine pour l\'instant': 'Nothing this week yet',
    // ── Mercato
    'En vente': 'For sale', 'Pas à vendre': 'Not for sale', 'Mettre en vente': 'Put up for sale', 'Retirer de la vente': 'Remove from sale', 'Changer le prix': 'Change price', 'Dans ton orga': 'In your org', 'Voir plus de joueurs': 'See more players', 'le met en vente': 'puts them up for sale',
    'Chaque joueur existe en un seul exemplaire. Libre : tu l\'achètes au jeu. Chez un membre : seulement s\'il le met en vente (il touche le prix moins 5 %). Le joueur part avec ses cups et son PR. Tout se paie en earnings, jamais en gemmes.': 'Each player exists only once. Free agent: you buy them from the game. Owned by a member: only if they put them up for sale (they get the price minus 5%). The player leaves with their cups and PR. Everything is paid in earnings, never gems.',
    'Les joueurs du mercato gardent leur pseudo.': 'Market players keep their name.', 'Joueur introuvable au mercato.': 'Player not found on the market.', 'Carte introuvable.': 'Card not found.', 'Ce joueur est déjà dans ton orga.': 'This player is already in your org.', 'Ce joueur n\'est pas dans ton orga.': "This player isn't in your org.",
    // ── Compte
    'Mon compte': 'My account', 'Réglages': 'Settings', 'Comptes liés': 'Linked accounts', 'Se déconnecter': 'Log out', 'Lier Discord': 'Link Discord', 'Lier Twitch': 'Link Twitch', 'Lier Epic Games': 'Link Epic Games', 'Lier ton compte Twitch': 'Link your Twitch account',
    '🤝 Parrainage': '🤝 Referrals', '⚙️ Paramètres': '⚙️ Settings', '📦 Télécharger mes données': '📦 Download my data', '🗑️ Supprimer mon compte': '🗑️ Delete my account', 'Mode sombre': 'Dark mode', 'Pseudo Epic Games': 'Epic Games name', 'Ton @ Instagram': 'Your Instagram @', 'Ton @ X (Twitter)': 'Your X (Twitter) @',
    '🔔 Recevoir les nouveaux défis et les résultats de validation en MP Discord': '🔔 Get new challenges and validation results by Discord DM', '🔔 Tu recevras les nouveaux défis en MP Discord.': "🔔 You'll get new challenges by Discord DM.", '🔕 MP Discord désactivés.': '🔕 Discord DMs disabled.',
    'Partage ton lien : quand un ami s\'inscrit et valide son premier défi, tu gagnes': 'Share your link: when a friend signs up and completes their first challenge, you earn', 'et lui': 'and so do they',
    'Supprimer ton compte ?': 'Delete your account?', 'Tape SUPPRIMER pour confirmer la suppression définitive :': 'Type SUPPRIMER to confirm permanent deletion:', 'Suppression annulée.': 'Deletion cancelled.', 'Ton compte a été supprimé.': 'Your account has been deleted.',
    'Toute ta progression (Hype, K13 Tycoon), défis, codes promo et ton historique seront définitivement effacés. Cette action est irréversible.': 'All your progress (Hype, K13 Tycoon), challenges, promo codes and history will be permanently erased. This cannot be undone.',
    'Revenir à l\'admin': 'Back to admin', 'Faire évoluer': 'Evolve', 'Bronze': 'Bronze', 'Argent': 'Silver', 'Or': 'Gold', 'Légende': 'Legend', '✨ Icône ·': '✨ Icon ·',
    'Cups jouées depuis la dernière évolution :': 'Cups played since last evolution:', 'Carte dorée et aura : purement esthétique, ne change pas le niveau.': 'Gold card and aura: cosmetic only, does not change the level.', 'Place libre': 'Free seat', 'Mercato': 'Market', 'Acheter au mercato': 'Buy on the market', 'Débloquer une place': 'Unlock a seat', 'Débloquer la place': 'Unlock the seat', 'Place': 'Seat', '+ Place': '+ Seat',
    'Achète un joueur au mercato pour la remplir': 'Buy a player on the market to fill it', '🪑 Place débloquée ! Choisis ton joueur au mercato.': '🪑 Seat unlocked! Pick your player on the market.',
    'Aucune place libre : débloque une place dans « Équipe » (avec des pièces), puis achète ton joueur.': 'No free seat: unlock a seat in “Team” (with coins), then buy your player.',
    '🪑 Aucune place libre. Débloque une place avec des pièces dans « Équipe », ou mets un joueur en vente (sa chaise se libère).': '🪑 No free seat. Unlock a seat with coins in “Team”, or put a player up for sale (their chair frees up).',
    'Cette équipe a déjà ses 5 places : crée une nouvelle équipe dans « Équipe » 💪': 'This team already has 5 seats: create a new team in “Team” 💪', 'Ajouter mon @X': 'Add my @X', 'Ajouter mon @Insta': 'Add my @Insta', 'Lier Discord →': 'Link Discord →', 'Langue': 'Language', 'Parrainage': 'Referrals', '📰 Voir les nouveautés': "📰 See what's new", 'Classement': 'Leaderboard', 'Membre K13': 'K13 member',
    // ── Erreurs et messages
    'Action impossible.': 'Action not possible.', 'Action inconnue.': 'Unknown action.', 'Jeu indisponible.': 'Game unavailable.', 'Connexion perdue : on se recale…': 'Connection lost: resyncing…', 'Connexion perdue, réessaie.': 'Connection lost, try again.',
    'Doucement 😅': 'Slow down 😅', 'Le Tycoon est en pause pour le moment.': 'The Tycoon is paused for now.', 'Erreur réseau.': 'Network error.', 'Erreur serveur.': 'Server error.', 'Erreur de chargement.': 'Loading error.', 'Réponse invalide du serveur.': 'Invalid server response.',
    'Connexion Discord annulée.': 'Discord login cancelled.', 'Erreur de connexion Discord, réessaie.': 'Discord login error, try again.', 'Session expirée pendant la connexion, réessaie.': 'Session expired during login, try again.', 'Impossible d\'ouvrir la session, réessaie.': "Couldn't open the session, try again.",
    'Connexion Discord indisponible : configuration serveur manquante. Préviens un admin.': 'Discord login unavailable: server configuration missing. Tell an admin.', 'Quantité invalide.': 'Invalid quantity.', 'Étape inconnue.': 'Unknown step.', 'Emplacement inconnu.': 'Unknown slot.',
    'Tous les tickets sont déjà pleins.': 'All tickets are already full.', 'Échange désactivé.': 'Exchange disabled.', 'Échanger': 'Exchange', 'Confirmer l\'échange': 'Confirm exchange', 'Image trop lourde (8 Mo max).': 'Image too large (8 MB max).', 'Sélectionne une image.': 'Select an image.',
    // ── Hors ligne, divers
    'Ton staff a bossé 💼': 'Your staff kept working 💼', 'Pendant ton absence': 'While you were away', '(12 h avec le maillot K13)': '(12 h with the K13 jersey)', 'h hors ligne': 'h offline',
    'Membre K13': 'K13 member', 'Coffre de pièces': 'Coin chest', 'Petit sac de pièces': 'Small coin bag', 'Sac de pièces': 'Coin bag', 'Montagne de pièces': 'Mountain of coins', 'Cadeau du jour': 'Gift of the day', 'Série du jour': 'Daily streak',
    'Saison 1 · Hiver': 'Season 1 · Winter', 'Skin exclusif 👕 Maillot officiel': 'Exclusive skin 👕 Official jersey', 'Maillot officiel': 'Official jersey', '👕 Maillot': '👕 Jersey', '👕 Bientôt': '👕 Soon', 'Hoodie': 'Hoodie',
    'Le chat': 'The cat', 'Nuit blanche': 'All-nighter', 'Or massif': 'Solid gold', 'Néon city': 'Neon city', 'Cyber violet': 'Cyber purple', 'Rush rouge': 'Red rush', 'K13 Turquoise': 'K13 Turquoise',
    'Élite': 'Elite', 'Hype ⚡': 'Hype ⚡', 'Pièce 🪙': 'Coin 🪙', 'Gemme 💎': 'Gem 💎', 'Ticket 🎟️': 'Ticket 🎟️', 'Classement 🏆': 'Leaderboard 🏆', 'Équipe 👥': 'Team 👥', 'Missions 🎯': 'Missions 🎯', 'Récompenses 🏷️': 'Rewards 🏷️', 'Boutique 🛍️': 'Store 🛍️', 'Coffre 🎁': 'Chest 🎁', 'Earnings 💵': 'Earnings 💵', 'Boost 🚀': 'Boost 🚀', 'Pass 🎫': 'Pass 🎫',
    'Grind et pronos': 'Grind and predictions', 'Défis (Discord, Twitch, réseaux…)': 'Challenges (Discord, Twitch, socials…)',
    'K13 est en live 🔴': 'K13 is live 🔴', 'Ton code promo': 'Your promo code', 'Utilisé': 'Used', 'Expiré': 'Expired', 'Actualiser': 'Refresh', 'Encore': 'Still',
  };
  // Morceaux restants (dans des phrases composées)
  const FRAG = {
    'déménagement(s)': 'move(s)', 'pièces dans une seule ville en': 'coins in a single city in', 'pièces dans une seule ville aux': 'coins in a single city in the', 'pièces dans une seule ville au': 'coins in a single city in', ' et ': ' and ', 'déménagements en': 'moves in', ' fans · ': ' fans · ', 'pièces / s': 'coins / s', 'pièces': 'coins', 'gemmes': 'gems', 'joueurs': 'players', 'joueur': 'player', 'Recruter': 'Recruit', 'Améliorer': 'Upgrade',
    'Fais ': 'Make ', 'Lier ': 'Link ', 'Ajouter mon': 'Add my', 'tickets / joueur': 'tickets / player', ' · prochain dans ': ' · next in ', 'Prochain ticket dans': 'Next ticket in', 'Prêt dans': 'Ready in', 'Il manque': 'Missing', 'Il faut': 'You need', 'Il coûte': 'It costs', 'Ouvrir ·': 'Open ·', 'Recruter ·': 'Recruit ·',
    'pôles ouverts (tu en as': 'open rooms (you have', 'pôles requis': 'rooms needed', 'pôles': 'rooms', 'pôle': 'room', 'niveau': 'level', 'Niv.': 'Lv.', 'en vente': 'for sale', 'en stock': 'in stock', 'jours': 'days', 'jour': 'day',
    'Équipe': 'Team', 'Ville de départ': 'Starting city', 'Tu as': 'You have', 'au prix des gemmes': 'at gem prices', 'Vaut': 'Worth', 'soit ×': "that's ×", 'tes coins': 'your coins', 'Gagne': 'Earn', 'Ouvre': 'Open', 'Monte': 'Upgrade',
  };

  // ── Moteur de traduction ─────────────────────────────────────────────────────────
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const tpls = TPL.map(([fr, en]) => {
    const parts = fr.split(/\{(\d)\}/), order = [];
    let rx = '';
    parts.forEach((p, i) => { if (i % 2) { rx += '(.+?)'; order.push(Number(p)); } else rx += esc(p); });
    return { rx: new RegExp(`^${rx}$`), order, en };
  });
  const fragKeys = Object.keys(FRAG).sort((a, b) => b.length - a.length);
  const L = 'A-Za-zÀ-ÿ';
  const fragRx = new RegExp(fragKeys.map(k => `${/^[A-Za-zÀ-ÿ]/.test(k) ? `(?<![${L}])` : ''}${esc(k)}${/[A-Za-zÀ-ÿ]$/.test(k) ? `(?![${L}])` : ''}`).join('|'), 'g');
  const exact = s => (Object.prototype.hasOwnProperty.call(D, s) ? D[s] : null);
  const cache = new Map();
  function tr(text) {
    if (!text || !/[A-Za-zÀ-ÿ]{2}/.test(text)) return text;
    if (cache.has(text)) return cache.get(text);
    const lead = text.match(/^\s*/)[0], trail = text.match(/\s*$/)[0], core = text.trim();
    let out = exact(core);
    if (out === null) {
      for (const t of tpls) {
        const m = core.match(t.rx);
        if (!m) continue;
        const vals = {};
        t.order.forEach((k, i) => { const v = m[i + 1]; vals[k] = exact(v.trim()) ?? v; });
        out = t.en.replace(/\{(\d)\}/g, (_, k) => vals[k] ?? '');
        break;
      }
    }
    if (out === null) {
      // Morceaux connus (les phrases du dictionnaire d'abord, puis les petits morceaux)
      out = core;
      for (const k of LONG) if (out.includes(k)) out = out.split(k).join(D[k]);
      out = out.replace(fragRx, m => FRAG[m]);
    }
    out = lead + out + trail;
    if (cache.size > 5000) cache.clear();
    cache.set(text, out);
    return out;
  }
  const LONG = Object.keys(D).filter(k => k.length >= 12).sort((a, b) => b.length - a.length);
  window.tr = tr;

  const ATTRS = ['data-tip', 'title', 'placeholder', 'aria-label'];
  const done = new WeakMap();
  function node(n) {
    if (n.nodeType === 3) {
      const p = n.parentNode;
      if (!p || p.nodeName === 'SCRIPT' || p.nodeName === 'STYLE' || p.nodeName === 'TEXTAREA') return;
      const v = n.nodeValue;
      if (done.get(n) === v) return;
      const o = tr(v);
      done.set(n, o);
      if (o !== v) n.nodeValue = o;
      return;
    }
    if (n.nodeType !== 1) return;
    for (const a of ATTRS) { const v = n.getAttribute(a); if (v) { const o = tr(v); if (o !== v) n.setAttribute(a, o); } }
    if (n.nodeName === 'SCRIPT' || n.nodeName === 'STYLE') return;
    for (let c = n.firstChild; c; c = c.nextSibling) node(c);
  }
  const mo = new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') node(m.target);
      else if (m.type === 'attributes') { const v = m.target.getAttribute(m.attributeName); if (v) { const o = tr(v); if (o !== v) m.target.setAttribute(m.attributeName, o); } }
      else m.addedNodes.forEach(node);
    }
  });
  const start = () => { node(document.body); mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS }); };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  // Les boîtes de dialogue du navigateur
  const wrap = f => function (msg, ...rest) { return f.call(window, tr(String(msg ?? '')), ...rest); };
  window.alert = wrap(window.alert); window.confirm = wrap(window.confirm); window.prompt = wrap(window.prompt);
}());
