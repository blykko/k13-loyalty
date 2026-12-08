'use strict';
// Pendant la cup : top 1 en game (live_top1) et points d'étape (live).
// Variables : {cup} {joueur} {joueurs} {top} {game} {classement}
const live_top1 = `
* | TOP 1 POUR {joueur} ! 🔥
* | INCROYABLE TOP #1 DE {joueur} ! 🩵
* | Nouveau Top #1 et c'est pour {joueur} ! 🔥
* | ON ENCHAÎNE ON ENCHAÎNE !! ¶ Nouveau Top #1 pour {joueur} ! 🔥
* | C'ÉTAIT TELLEMENT CLOSE ! ¶ Top 1 pour {joueur} 🩵
* | IL EST TROP FORT CE SOIR ! ¶ Top 1 pour notre {joueur} 🔥
* | MAGNIFIQUE ! ¶ On enchaîne sur un top 1 de {joueur} 👊
* | C'est INCROYABLE ! ¶ {joueur} vient chercher ce magnifique top 1.
* | Notre prince {joueur} termine sur un magnifique top 1 🩵
* | Premier top 1 dans cette soirée, rien n'est encore fait ! 👊
* | C'est notre premier top 1 de la soirée, et il est signé {joueur} 🩵
* | On commence sur un petit top 1 pour {joueur} 😎
* | Qui dit retour des cups dit retour des top 1 pour {joueur} ! 🔥
* | {joueur} EN PÉTARD ! 🔥 ¶ Top 1 !
* | Y'a personne qui peut le test ! ¶ TOP 1 pour {joueur} 😎
* | LE CLUTCHHHH ! ¶ Top 1 pour {joueur} 🤯
* | On vous avait dit quoiiii !!! ¶ TOP 1 pour {joueur} 🔥
* | Pas d'opposition, c'est free TOP 1 pour {joueur} 😎
* | {joueur} est en train de farmer une aura monstrueuse. 🔥
* | {joueur} EST EN FEU CE SOIR. 🔥
* | C'est un peu trop facile pour {joueur}… ¶ Aura farm loading 😎
* | Qu'est-ce qu'il est fort notre {joueur} 🩵
* | IL EST ON FIRE CE SOIR ! ¶ Top 1 pour {joueur} 🔥
* | Rien à dire, {joueur} est intouchable ce soir 🫡
* | {joueur} décroche son top 1 ! ¶ Et ce n'est que le début 👊
* | Un top 1 qui fait du bien pour {joueur} ! 🩵
* | QUI PEUT ARRÊTER {joueur} ??? 🤯
* | Encore un top 1 signé K13 ! Bravo {joueur} 🩵
* | {joueur} ne laisse aucune chance : TOP 1 ! 🏆
* | Le niveau de {joueur} ce soir… TOP 1 🤯
* | ET DE DEUX ! ¶ Deuxième top 1 pour {joueur} 🔥
* | Top 1 sur la dernière game ! ¶ Quelle fin pour {joueur} 🩵
* | Top 1 sur la dernière game qui nous qualifie en finale ! 🏆
* | Première game, premier Top #1 pour {joueur} ! 🔥
* | {joueur} ouvre le score avec un top 1 ! 👊
* | Top 1 et {top} au classement pour {joueur} ! 🔥
* | Top 1 pour {joueur} ! Actuellement {top} de la cup 🩵
* | Top 1 et on remonte à {top} au classement ! 👊
duo | LE DUO K13 EST TROP BOOSTÉ ¶ Top 1 pour {joueurs} 🔥
duo | ILS SONT TROP PUISSANTS ! ¶ Top 1 pour le duo {joueurs} 🩵
duo | LE RETOUR DU DUOOOO !! ¶ Top 1 pour {joueurs} 🔥
duo | 1ère game, 1er top 1 pour {joueurs} ! 👊
duo | Le duo {joueurs} ne rigole pas ce soir : TOP 1 ! 🏆
trio | Magnifique Top 1 pour le trio de {joueur} ! 🔥
trio | Première game, premier Top #1 pour le trio ! 🔥
trio | Le trio {joueurs} est inarrêtable ce soir ! TOP 1 🏆
squad | Top 1 pour la squad K13 ! 🔥
lan,globals,grand,heats | ONE MOREEEEEE 🔥 ¶ Top 1 pour {joueur} !
lan,globals,grand,heats | TOP 1 EN PLEINE {cup} !!! {joueur} 🩵
`;

const live = `
* | Ça commence très bien pour {joueurs} ! On lâche rien 👊
* | Un MAGNIFIQUE top 3 dans cette première game 🔥
* | Une première game EXCEPTIONNELLE 🤯
* | ON COMMENCE BEAUCOUP TROP BIEN 🔥
* | Top {top} pour {joueurs}, on est sur une bonne lancée ! 👊
* | Après {game} games, on est {top} au classement ! 👊
* | Actuellement {top} au classement, on lâche rien ! 🩵
* | LE NIVEAU DE {joueur} ! ¶ Actuellement {top} au classement 🔥
* | {joueur} a une préférence pour les tops… ¶ Actuellement {top} au classement ! 😎
* | Plus que quelques games pour aller chercher la qual ! 👊
* | Une dernière game pour aller chercher la qual ! 🙏
* | 2 games restantes pour marquer l'histoire du club…
* | A DEUX DOIGTS…. ¶ On reste focus 👊
* | Ce n'est pas terminé, allez soutenir nos joueurs sur le live ! 📺
* | Ça ne passe pas pour l'instant, mais rien n'est fini ! 👊
* | Game {game} : {top} pour {joueurs} ! On reste focus 🫡
* | Game {game} de notre côté… {joueur} laisse le suspense jusqu'au bout !
* | {game}ᵉ game : {top} pour {joueurs}, allez on y croit, c'est exceptionnel ! 🔥
* | {game}ᵉ game : {top} pour {joueurs}, c'est dommage… Plus qu'une, on y croit ! 🙏
* | FROM {top} TO MORE !!! On remonte 🔥
* | Day 1 terminé, on est {top}. Rendez-vous demain, tout est encore possible… 🩵
* | Top 10 à l'issue des premières games. ¶ ON GARDE LE CAP. 🫡
* | EXCELLENT DÉBUT POUR {joueur}. 🔥
* | C'est au tour de {joueur} de briller ! 🩵
* | Le Général {joueur} est de retour ! 🫡
* | Le one shot de {joueur} 🤯
* | L'AIM DE {joueur} 🎯
* | OOOO le petit kill de {joueur} 😎 ¶ Bon augure pour la suite ?
* | Le high c'est pour les grands 😎 ¶ {joueur}
* | Pour l'instant, on est {top} au classement. ONE MORE 🔥
* | C'EST QUOI CE NIVEAU CE SOIR ? 🤯
* | Ça sent bon pour la qual 👀 ¶ {top} au classement
* | La remontada est en marche ! 🔥 ¶ {top} au classement
* | On garde la tête froide, on est {top} 🫡
* | Ça se joue à quelques points, on y croit ! 🙏
* | Le classement en direct : ¶ {classement}
* | Point à mi-cup : ¶ {classement}
lan,globals,grand | 2 games left… 🙏
lan,globals,grand | NOW OR NEVER. 🔥
lan,globals,grand | C'est le jour de la grande remontada ! 🔥
lan,globals,grand | BIEN installé pour BIEN arracher ! 👊
heats | Top {top} dans cette game ! Allez on y croit 🙏
bs | VICTOIREEEE ! ¶ On s'impose, prochain match dans quelques minutes 🔥
bs | Défaite sur ce match, rien n'est encore fini pour nous ! 👊
bs | ILS SONT TROP FORTS ! ¶ Premier match validé 🩵
bs | Dernière ligne droite. ¶ Prochain match : K13 vs {next} 👊
`;

module.exports = { live_top1, live };
