'use strict';
// Annonces avant une cup. Une ligne = « étiquettes | texte », ¶ = retour à la ligne.
// Variables : {cup} {joueur} {joueurs} {heure} {next}. Le pied (heure, Twitch, cast, hashtag) est ajouté par le moteur.
module.exports = `
* | C'est l'heure de la {cup} ! 🏆
* | Ce soir, place à la {cup} ! 🫡
* | Nouvelle {cup} pour nos joueurs ! 🏆
* | On remet ça ce soir avec la {cup} ! 👊
* | Les cups s'enchaînent, ce soir c'est {cup} ! 🫡
* | Quoi de mieux qu'une {cup} pour bien finir la semaine ?
* | Un seul objectif ce soir : aller chercher la qual ! 👊
* | PAS LE TEMPS DE DOUTER. PLACE À LA {cup}.
* | Moins de bla-bla, plus d'actes. ¶ Ce soir c'est {cup} !
* | Vous connaissez la chanson ?! ¶ {cup} ce soir 🫡
* | Les joueurs ont faim, ça tombe bien, ils seront servis 🏆
* | Il est temps d'écrire l'histoire. ¶ {cup}, c'est maintenant !
* | Nos joueurs sont prêts, et vous ? ¶ {cup} ce soir 🔥
* | IT'S TIIIIIIME ! ¶ {cup} 🫡
* | IT'S TIME TO COOK 🔥 ¶ {cup}
* | Tout le monde à son poste, la {cup} commence ! 🏆
* | ON VA LA CHERCHER ! ¶ {cup} 👊
* | Rendez-vous ce soir pour la {cup} ! ⌛️
* | Ce soir, c'est {cup}. On connaît l'objectif 👊
* | La {cup} n'attend que nous 🫡
* | Plus prêts que jamais pour cette {cup} ! 🔥
* | Que les choses sérieuses commencent ! ¶ {cup} 🏆
* | Dernière minute, c'est {cup} ce soir !
* | Pas de repos pour les braves, place à la {cup} 🫡
* | Échauffement terminé, place à la {cup} ! 👊
* | Tous derrière nos joueurs pour cette {cup} ! 🩵
* | On lâche rien ce soir. ¶ {cup} 🏆
* | Une cup, un objectif : le Top #1 ! 🏆
* | NOW OR NEVER. ¶ {cup}
* | Ce soir, on montre qui on est. ¶ {cup} 👊
* | Qui dit soirée, dit {cup} ! 🫡
* | La semaine continue avec la {cup} ! 🏆
* | On commence ce gros week-end par la {cup} ! 🔥
* | Une journée, une seule chance. ¶ {cup}
* | Pas le droit à l'erreur, tout se joue aujourd'hui ! ¶ {cup}
* | Tous derrière {joueurs} pour cette {cup} ! 🩵
* | {joueurs} sont prêts pour la {cup} 🫡
* | {joueur} entre en scène ce soir ! ¶ {cup} 🔥
* | La bête {joueur} sera lâchée ce soir, tenez-vous bien 👊
eval | QUI DIT JEUDI, DIT EVAL PERF ! ¶ RDV ce soir. 🫡
eval | Le rituel du jeudi continue, ce soir c'est perf cup ! 🫡
eval | COMME TOUS LES JEUDIS, PLACE À L'EVAL PERF CUP !
eval | Ce soir, c'est le rituel. ¶ EVAL PERF CUP 🫡
eval | Quoi de mieux qu'une Eval Cup pour s'échauffer ? 🔥
eval | Eval Cup, le meilleur entraînement avant les grosses échéances ! 🏆
eval | Ce soir c'est PERF CUP ! ¶ De quoi se mettre en jambe 👊
eval | Avant les grosses annonces, quoi de mieux qu'une Eval Cup ! 🫡
eval | La Finale c'est pour nous ce soir ! ¶ Direction l'EVAL CUP 🏆
eval | Il a eu toute la semaine pour GRIND, il est prêt pour cette eval perf ! 🔥
victory | Nouvelle {cup} ! La qualification est à portée de main 👊
victory | Aujourd'hui c'est VICTORY CUP ! 🏆
victory | Victory Cup ce soir, on va chercher la finale ! 🫡
solo | La Duo c'est bien, mais la Solo c'est mieux 😎 ¶ {cup}
duo | Le duo est prêt à faire des dégâts ce soir ! 🔥 ¶ {cup}
duo | Ce duo risque de faire très mal ce soir 👊 ¶ {cup}
trio | Le trio est prêt, la {cup} peut commencer ! 🏆
trio | Quoi de mieux qu'une TRIO {cup} pour bien finir la semaine ?
squad | Nouvelle SQUAD {cup} ! 🏆
cash | OBJECTIF POUR CE SOIR, LE CASH ! 🤑
cash | Le Top cash ou rien ce soir ! 🤑 ¶ {cup}
cash | On n'était pas loin du cash la dernière fois. Ce soir, on y va ! 🤑
fncs,div | Ce soir c'est FNCS ! ¶ Un seul objectif, la finale 🏆
fncs,div | C'est le rituel du début de semaine. ¶ {cup} 🫡
fncs,div | Dernière étape avant la finale, ce soir c'est tout droit ! 👊
fncs,div | C'est le grand retour de la Div 1 ! 🔥
fncs,div | Après un Day 1 compliqué, on se rattrape ce soir ! 👊
fncs,div | Après un Day 1 PARFAIT, on va confirmer ! 🔥
fncs,div | Day 1 plutôt moyen, on va chercher la qual sur ce Day 2 ! 👊
fncs,div,reload | Les {cup} commencent aujourd'hui. 🏆
fncs,div,reload | C'est parti pour un nouveau round des {cup} ! 🫡
heats | Dernière chance pour se qualifier ! ¶ Ce soir, c'est tout ou rien 👊
heats | C'EST ENFIN NOTRE TOUR ! ¶ {cup} 🔥
heats | Last Chance Qualifier Day ! ¶ Maudit ou pas, on va chercher cette qual.
heats | C'est ce soir ou jamais ! Ils sont prêts à briller pour cette dernière chance 🩵
heats | Ce soir c'est la dernière danse ! 🕺 ¶ {cup}
reload | Place aux {cup} ! Le mode Reload n'a qu'à bien se tenir 🔥
reload | Dernière chance pour se qualifier au {cup} ! 👊
zb | Pas de construction, que du skill ce soir. ¶ {cup} 🔥
zb | Zero Build ce soir, place à l'aim pur 🎯
ewc | Les {cup} c'est ce soir ! L'objectif est clair 🏆
ewc | Direction l'EWC : il est temps de décrocher notre ticket ! 🎟️
ewc | On est là pour faire le plein de qualifs EWC ce soir 👊
lan,globals,grand | C'EST LE JOUR J ! 🏆
lan,globals,grand | La journée d'une vie… ¶ C'est maintenant ou jamais.
lan,globals,grand | C'est l'heure d'écrire l'Histoire 🩵
lan,globals,grand | TOUT SE JOUE MAINTENANT ! TOUS DERRIÈRE {joueurs} ! 🩵
lan,globals,grand | IT'S OUR DAY, OUR GAME, OUR WIN 🏆
bs | Une nouvelle page s'écrit pour K13 sur Brawl Stars ! 🏆
bs | C'est l'heure d'aller chercher la qual ! ¶ {cup} 👊
bs | On attendait ce tournoi avec impatience… ¶ {cup} 🔥
bs | Le Brawl Stars est de retour ce soir ! ¶ {cup} 🫡
`;
