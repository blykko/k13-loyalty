'use strict';
// Textes supplémentaires, surtout propres à un type de cup. Même format que les autres fichiers.
module.exports = {
  gameday: `
zb | Les armes parlent ce soir, Zero Build ! 🎯 ¶ {cup}
zb | Pas de murs, pas d'excuses. ¶ {cup} 🔥
zb | Le Zero Build, c'est l'aim et le placement. On est prêts 🫡
reload | Reload ce soir : ça va aller très vite 🔥
reload | Les respawns vont pleuvoir ce soir ! {cup} 🫡
reload | Le Reload, c'est notre terrain de jeu. ¶ {cup} 😎
victory | Victory Cup ce soir : on joue pour la couronne 👑
victory | La couronne nous attend. ¶ {cup} 🏆
cash | Ce soir, on joue pour le cash 🤑 ¶ {cup}
cash | Les poches sont vides, la {cup} va les remplir 🤑
div | Division Cup ce soir, on vise la montée ! 📈
div | La Div nous attend, place au grind ! 🎯
fncs | FNCS ce soir, on connaît l'enjeu 🏆
fncs | Les FNCS, c'est maintenant. Tous derrière {joueurs} ! 🩵
ewc | Esports World Cup : la route continue ce soir 🌍
ewc | Chaque point compte pour l'EWC ce soir 👊
eval | Jeudi soir = Eval Cup. Rien ne change 🫡
eval | Petite Eval Cup pour garder le rythme 🎯
heats | Les Heats, c'est ce soir. Un seul mot : QUAL 🏆
heats | Tout le travail de la saison se joue ce soir 🙏
lan | Bien arrivés ! Place au tournoi 🫡
lan | Les joueurs sont sur place, c'est bientôt l'heure ! 🔥
bs | Brawl Stars ce soir ! Les brawlers sont prêts 🔥
bs | Ce soir on brawl ! {cup} 🫡
solo | Seul contre tous ce soir. ¶ {cup} 😎
duo | Deux joueurs, un objectif. ¶ {cup} 👊
trio | Trois joueurs, une seule mission. ¶ {cup} 🏆
squad | La squad est au complet ! ¶ {cup} 🔥
* | On a hâte. Vous aussi ? 👀 ¶ {cup}
* | Préparez le popcorn, ce soir c'est {cup} 🍿
`,
  live_top1: `
zb | TOP 1 EN ZERO BUILD ! L'aim de {joueur} 🎯
zb | Pas besoin de construire quand on a l'aim de {joueur} 🎯
reload | Top 1 en Reload pour {joueur} ! Ça va trop vite 🔥
reload | {joueur} roule sur le Reload : TOP 1 😎
cash | Top 1 qui rapporte gros pour {joueur} ! 🤑
victory | Une couronne de plus pour {joueur} 👑
eval | Top 1 en Eval Cup pour {joueur} ! 🫡
fncs,div | TOP 1 EN FNCS POUR {joueur} ! 🏆
heats | TOP 1 EN PLEINES HEATS ! {joueur} 🤯
ewc | TOP 1 EWC POUR {joueur} ! 🌍
* | Et un top 1, un ! {joueur} 🔥
* | Top 1 propre, net, sans bavure. {joueur} 😎
* | Il fallait le faire, {joueur} l'a fait : TOP 1 🏆
* | Ce top 1 de {joueur} 🤯
* | {joueur} met tout le monde d'accord : TOP 1 🫡
`,
  live: `
zb | L'aim de {joueur} en Zero Build, c'est quelque chose 🎯
reload | Ça va vite en Reload, on est {top} ! 🔥
cash | On est dans le cash pour l'instant ! {top} au classement 🤑
cash | On s'accroche au cash, {top} au classement 🙏
fncs,div | Ça se rapproche de la finale : {top} au classement 👀
heats | Les Heats sont serrées, on est {top} 🙏
ewc | Point EWC : {top} au classement 🌍
* | On est {top}, et ce n'est pas fini 👊
* | Mi-temps ! On est {top}, la suite arrive 🫡
* | {joueur} porte l'équipe ce soir 🩵
* | Encore {game} games, encore tout à jouer 🔥
* | Ça monte, ça monte ! {top} au classement 📈
* | Le chat est en feu, {joueur} aussi 🔥
* | Venez vivre la fin de cup en direct 📺
* | Les nerfs sont mis à rude épreuve… {top} 😮‍💨
`,
  result: `
zb | Top {top} en Zero Build pour {joueur} ! 🎯
zb | L'aim a parlé : Top {top} en Zero Build 🎯
reload | Top {top} sur les {cup} ! 🔥
reload | {joueur} termine Top {top} en Reload 😎
victory | Top {top} en Victory Cup pour {joueur} ! 👑
victory | Victory Cup terminée : Top {top} 🫡
eval | Eval Cup terminée : {classement}
eval | Bon entraînement ce soir ! ¶ {classement}
div | Division Cup terminée ! Top {top} pour {joueur} 📈
div | La Div avance bien : {classement}
fncs | FNCS terminées pour ce soir : ¶ {classement}
fncs | Top {top} en FNCS pour {joueur} ! 🏆
heats | Fin des Heats : ¶ {classement}
heats | Top {top} sur les Heats pour {joueur} 🙏
ewc | Top {top} sur l'EWC pour {joueur} ! 🌍
ewc | Fin de journée EWC : ¶ {classement}
cash | Top {top} sur la Cash Cup ! 🤑
bs | Fin de journée Brawl Stars : Top {top} 🏆
solo | Top {top} en solo pour {joueur}, rien à dire 😎
duo | Le duo finit Top {top} ! 🩵
* | Une cup de plus, une expérience de plus. Top {top} 🫡
* | Classement final : ¶ {classement}
* | On retient le positif : Top {top} pour {joueur} 🩵
* | La régularité paie : Top {top} 📈
* | Les stats ne mentent pas : Top {top} pour {joueur} 😎
* | {joueur} confirme son niveau : Top {top} 🔥
* | GG {joueur} pour ce Top {top} ! 🩵
* | C'était chaud, mais on finit Top {top} ! 😮‍💨
* | Satisfaits de ce Top {top}, on continue 🫡
* | Une belle carte de visite : Top {top} pour {joueur} 🏆
`,
  qualif: `
zb | Qualifié en Zero Build ! L'aim de {joueur} paie 🎯
victory | Qualifié en finale de Victory Cup ! 👑 ¶ {joueur}
eval | Qualifié en finale d'Eval Cup ! 🫡 ¶ {joueur}
cash | Qualifié pour la finale Cash ! 🤑 ¶ {joueur}
div | QUALIF DIV ✅ {joueur} monte ! 📈
* | On l'attendait, elle est là : la QUAL ! 🏆
* | Le rêve continue pour {joueur} ! Qualifié 🩵
* | Ticket en poche ! 🎟️ ¶ {joueurs}
* | Une qual qui fait du bien 🩵 ¶ {joueur}
* | {qual} qualifiés, carton plein ! 🏆
* | C'est passé ! {joueur} est en finale 🔥
* | On se retrouve en finale ! 📺 ¶ {joueurs}
* | La qualif est tombée ! 🏆 ¶ {classement}
* | Mission qualif : réussie ✅ ¶ {joueurs}
* | Qualifiés, et c'est mérité 🩵 ¶ {joueurs}
`,
  cash: `
zb | Cash en Zero Build pour {joueur} : +{gain} 🎯
reload | Le Reload rapporte : +{gain} pour {joueur} 🤑
victory | Victory Cup rentable : +{gain} 👑
* | +{gain} dans la poche de {joueur} 🤑
* | C'est payé ! +{gain} 🤑
* | Cha-ching 💸 +{gain} pour {joueur}
* | Les gains tombent : +{gain} 🤑
* | Un Top {top} à +{gain} 🤑
* | {joueur} encaisse : +{gain} 💸
* | Le cash, encore le cash 🤑 +{gain}
`,
  miss: `
zb | Pas de qual en Zero Build cette fois, on revient 🎯
reload | Les {cup} s'arrêtent ici… On revient plus forts 👊
cash | Pas de cash cette fois. On revient la semaine prochaine 🤑
eval | Eval Cup compliquée, ça fait partie de l'entraînement 🫡
div | La Div ne passe pas cette fois, prochaine étape 👊
fncs | Les FNCS s'arrêtent ici pour cette fois… 🩵
ewc | L'EWC s'arrête ici pour nous… Merci de nous avoir suivis 🩵
* | On encaisse, on apprend, on revient 🫡
* | Cette fois ça ne passe pas. La prochaine, si 👊
* | La roue tourne. On sera là la prochaine fois 🩵
`,
  final: `
zb | Finale Zero Build ce soir ! 🎯
reload | Finale Reload ce soir, ça va aller vite ! 🔥
victory | Finale de Victory Cup ce soir ! La couronne est en jeu 👑
cash | Finale Cash ce soir ! 🤑
eval | Finale d'Eval Cup ce soir ! 🫡
div | Finale Div ce soir ! 📈
fncs | Finale FNCS ce soir ! 🏆
heats | Ce soir, les Heats ! Tout se joue 🙏
* | FINALE. Ce soir. Soyez là 📺
* | Le grand soir est arrivé : finale ! 🏆
`,
};
