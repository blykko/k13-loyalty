'use strict';
// Résultats de fin de cup. Variables : {cup} {joueur} {joueurs} {top} {classement} {qual} {gain} {next}
const result = `
* | On finit sur un magnifique Top {top} de la {cup} ! 🩵
* | Magnifique Top {top} pour {joueur} ! 🏆
* | Incroyable Top {top} pour {joueur} ! 🔥
* | Solide Top {top} pour {joueurs} ! 👊
* | Top {top} pour {joueurs} sur cette {cup} 🫡
* | C'est un MAGNIFIQUE Top {top} pour {joueur} 🩵
* | C'est un triste mais MAGNIFIQUE Top {top} pour {joueur} 🩵
* | Sur une dernière game inattendue… ¶ On finit avec un magnifique Top {top} 🤩
* | Top 1 sur la dernière game ! ¶ On finit sur un magnifique Top {top} de la cup 🏆
* | Le niveau est stratosphérique 🤯 ¶ {classement}
* | Les résultats de la {cup} : ¶ {classement}
* | Bilan de la soirée : ¶ {classement}
* | Voici nos résultats sur cette {cup} 🫡 ¶ {classement}
* | Belle soirée pour nos joueurs ! ¶ {classement}
* | Une soirée solide pour K13 🩵 ¶ {classement}
* | Fin de la {cup} ! ¶ {classement}
* | GG à tous nos joueurs ! ¶ {classement}
* | On finit la semaine en beauté ! 🩵 ¶ {classement}
* | MAGNIFIQUE, la veille des grosses échéances… ¶ {classement}
* | La dernière avant la suite, quel plaisir ! 🩵 ¶ {classement}
* | Ça, c'est K13. 🫡 ¶ {classement}
* | Tu peux être fier de toi {joueur} ! 🩵 ¶ Top {top}
* | Top {top} pour {joueur}, une perf qui fait plaisir 🔥
* | {joueur} termine Top {top} de la {cup} ! 🏆
* | {joueur} est juste TROP FORT. Top {top} ! 🔥
* | Une perf XXL de {joueur} : Top {top} ! 🤯
* | {joueur} signe un Top {top} sur la {cup} 🩵
* | Énorme Top {top} pour notre {joueur} ! 🔥
* | {joueurs} terminent Top {top} ! Fiers de vous 🩵
* | Top {top} validé ! On continue sur cette lancée 👊
* | On termine Top {top}, la progression est là 🫡
* | Pas loin du podium ! Top {top} pour {joueur} 👊
* | Une soirée à retenir : Top {top} ! 🏆
* | {top} sur la {cup}, on prend et on avance 🫡
* | Ils nous auront fait vibrer tout au long de cette cup ! ¶ Top {top} validé 🩵
* | LE NIVEAU DE {joueur} ! Top {top} 🤯
* | Un début de saison qui promet : Top {top} pour {joueur} 🔥
* | Que dire de plus ? Top {top} 🫡
* | THE REAL CHAMPION : {joueur} ! Top {top} 🏆
* | ET CE N'EST QUE LE DÉBUT. ¶ Top {top} pour {joueur} 🔥
* | Une cup maîtrisée de A à Z par {joueur} 🩵 ¶ Top {top}
* | {joueur} a tout donné, Top {top} au bout ! 👊
* | Fierté totale pour ce Top {top} 🩵
* | On l'a fait ! Top {top} sur la {cup} 🏆
duo | Solide Top {top} pour le duo {joueurs} ! 👊
duo | Voici le résultat d'un duo 100% K13 : Top {top} 🔥
duo | ILS SONT TROP PUISSANTS ! Top {top} pour {joueurs} 🩵
trio | Le trio termine Top {top} ! 🔥
trio | Top {top} pour le trio {joueurs}, propre 😎
squad | La squad K13 termine Top {top} ! 🏆
eval | Une Eval Cup bien maîtrisée : Top {top} 🫡
eval | Le rituel du jeudi a payé : Top {top} pour {joueur} 🔥
lan,globals,grand | On finit les {cup} avec un magnifique Top {top} 🤩
lan,globals,grand | Merci pour votre soutien tout au long de ce week-end 🩵 ¶ On termine Top {top}.
lan,globals,grand | Quelle aventure… Top {top} sur la {cup}. Merci à vous 🩵
bs | On finira {top} sur ces {cup}… ¶ Merci pour votre soutien 🩵
bs | Top {top} Europe validé ! 🏆
bs | On finira {top} du qualifier ! ¶ Place à la suite 👊
`;

const qualif = `
* | QUALIFIÉ ! 🏆 ¶ {joueur} sera en finale !
* | C'est validé : {joueur} est qualifié ! 🩵
* | Magnifique {qual} pour nos joueurs, on sera en finale ! 🏆
* | C'est un magnifique {qual} ! ¶ {classement}
* | C'est du {qual} qualifiés ! Rien n'est encore fini pour les autres 👊
* | On n'a pas un joueur qualifié, mais bien {qual} ! 🔥
* | Ce soir, nous aurons {qual} joueurs en finale ! 🩵 ¶ {classement}
* | Seulement {qual} qualifications pour ce soir ! ¶ {classement}
* | On aura donc un seul joueur qualifié pour cette finale ! ¶ {classement}
* | Une seule qual pour ce soir, on se retrouve pour la finale ! 🫡
* | Et si je vous dis que nous avons deux joueurs qual pour ce soir… 👀
* | QUALIFIÉ EN DAY 2 ! ¶ On ira chercher la suite dès demain 👊
* | MISSION ACCOMPLIE. 🫡 ¶ Rendez-vous en finale !
* | C'EST TELLEMENT BEAU ¶ K13 EN FINALE ! 🩵
* | Qui a dit qu'on avait besoin de toute la cup pour se qualifier ? 😎
* | Top 1 sur la dernière game qui nous qualifie en finale ! 🏆
* | DOUBLE QUAL ! 🔥 ¶ {joueurs}
* | {qual} EN FINALE ! 🏆 ¶ C'EST MAINTENANT !
* | La qual est dans la poche pour {joueur} 😎
* | {joueur} valide son ticket pour la finale ! 🎟️
* | {joueurs} sont qualifiés pour la finale ! 🩵
* | Le ticket est validé ! On se retrouve en finale 🎟️
* | C'est fait ! {joueur} sera de la partie en finale 🔥
* | QUALIFICATION VALIDÉE ✅ ¶ {joueur}
* | Le travail paie : {joueur} est qualifié ! 🩵
* | Tout le monde à la finale ! {qual} 🏆
* | Ils l'ont fait ! {qual} qualifiés 🔥
* | Qualifié avec la manière : Top {top} pour {joueur} 😎
* | On décroche la qual avec un Top {top} ! 🏆
* | Top {top} et qualifié ! Quelle soirée pour {joueur} 🔥
* | Ça fait beaucoup trop longtemps qu'on attendait ça… QUALIFIÉ ! 🩵
* | La malédiction est levée, on est en finale ! 🏆
* | Dernière game, dernière chance… et QUALIFIÉ ! 🤯
* | On sera donc en cast pour la finale ! 📺
* | Après notre qualification, place à la suite ! 👊
fncs,div | QUALIFIÉ EN FINALE DIV ! 🏆 ¶ {joueur}
fncs,div | Le Day 2 est validé ! On va chercher la finale 👊
fncs,div | C'est un magnifique {qual} pour ce Day 1 ! Tout peut encore se jouer 🩵
heats | QUALIF HEATS ! 🔥 ¶ {joueurs}
heats | DOUBLE QUAL HEATS ! 🔥 ¶ {joueurs}
grand,globals | C'EST TELLEMENT BEAU ¶ K13 EN GRANDE FINALE ! 🩵
grand,globals | PREMIÈRE GRANDE FINALE DE K13 🏆
grand,globals,lan | LE RÊVE DEVIENT RÉALITÉ 🩵 ¶ {joueur} est qualifié !
grand,globals,lan | DIRECTION LA WORLD CUP 🌍
grand,globals,lan | SEE YOU THERE ! 🏆 ¶ {joueur} qualifié
ewc | K13 {qual} FINALS EWC 🏆
ewc | Ticket validé pour la suite de l'EWC ! 🎟️
reload | Qualifié aux {cup} ! 🔥 ¶ {joueur}
bs | QUALIFIÉ DAY 2 ! ¶ Ils sont beaucoup trop forts 🩵
bs | Qualifiés pour la finale ! On va représenter la France 🇫🇷
`;

const cash = `
* | NICEEEEEEEE +{gain} 🤑
* | ET DE DEUX ! (+{gain}) 🤑
* | Le cash est là ! +{gain} pour {joueur} 🤑
* | +{gain} pour {joueurs} ! On encaisse 🤑
* | Top {top} et +{gain} pour {joueur} ! 🤑
* | {joueur} repart avec +{gain} 🤑
* | Le travail paie, littéralement : +{gain} 🤑
* | On passe au cash ! Top {top} et +{gain} 🔥
* | CASH ✅ +{gain} pour {joueur}
* | Le compte en banque de {joueur} dit merci : +{gain} 🤑
* | Top {top} sur la {cup}, et ça paie : +{gain} 🤑
* | Une soirée rentable pour K13 : +{gain} 🤑
* | {joueur} ramène +{gain} à la maison 🩵
* | Qui a dit que l'esport ne payait pas ? +{gain} 🤑
* | Le cash est validé ! {classement}
* | +{gain} et un Top {top} : quelle soirée 🔥
* | Pas de top 1, mais du cash : +{gain} 🤑
* | On passe la barre du cash avec {joueur} ! 🤑
* | Cash Cup maîtrisée : +{gain} 🤑
* | {joueurs} se partagent +{gain} 🤑
duo | Le duo {joueurs} passe au cash : +{gain} 🤑
trio | Le trio ramène +{gain} 🤑
cash | Objectif atteint, LE CASH ! +{gain} 🤑
cash | Cash Cup = cash pour K13 : +{gain} 🤑
`;

const miss = `
* | Malheureusement on ne passe pas cette fois… ¶ {classement}
* | Malheureusement on ne passe à rien du cash… ¶ {classement}
* | Ça ne passera pas pour {joueur} ce soir. On revient plus forts 👊
* | Pas de qual ce soir… On revient plus forts 🩵
* | Soirée compliquée, mais on apprend et on revient 👊
* | Pas notre soirée… Rendez-vous à la prochaine 🫡
* | On n'était pas loin… ¶ {classement}
* | A DEUX DOIGTS…. ¶ On reviendra 👊
* | Ça fait mal, mais on garde la tête haute 🩵
* | La qual nous échappe de peu… On reste focus 👊
* | Pas de finale cette fois, mais la progression est là 🫡
* | On finit Top {top}, pas suffisant cette fois… On revient 👊
* | Top {top} pour {joueur}, c'est dommage… La prochaine sera la bonne 🙏
* | Day 1 plutôt compliqué mais tout se joue demain ! 👊
* | On a tout donné, ça ne suffit pas aujourd'hui. Merci pour votre soutien 🩵
* | Tout le monde est qualifié, sauf nous… 😕
* | Une semaine sans finale… On va rectifier ça 👊
* | Déçus, mais pas abattus. On revient 🩵
* | Ce n'est que partie remise 🫡
* | Quelques points nous séparent de la qual… On reviendra 👊
* | Pas de cash cette fois-ci. On retourne au grind 🎯
* | La Grande Finale c'est aujourd'hui… Ce sera sans nous 😕
* | {joueur} a tout donné jusqu'à la dernière game 🩵
* | Ce n'est pas la fin, c'est le début de la remontada 🔥
* | On prend les points, on analyse, on revient 🫡
* | Une soirée difficile, ça arrive. On reste unis 🩵
* | Merci pour votre soutien malgré cette soirée compliquée 🩵
* | La cup ne nous sourit pas, on vise la prochaine 👊
* | Pas de qualif, mais un Top {top} encourageant 🫡
* | On n'a pas réussi à passer, mais rien n'est fini 👊
duo | Le duo {joueurs} ne passe pas cette fois… On revient plus forts 👊
heats | Les Heats s'arrêtent ici pour nous… Merci de nous avoir suivis 🩵
bs | Défaite contre {next}, rien n'est encore fini pour nous ! 👊
bs | Fin de l'aventure pour cette fois… Merci pour votre soutien 🩵
`;

const final = `
* | Ce soir, ça sera la FINALE ! 🏆
* | C'est l'heure de la finale ! 🔥
* | Place à la finale ! Tous derrière {joueurs} 🩵
* | La finale c'est maintenant ! 📺
* | Étant déjà qualifiés, on donne tout pour gagner cette finale ! 🏆
* | Première finale depuis la reprise ! 🔥
* | {joueur} est seul pour nous représenter en finale ! ¶ Tenez-vous bien 👊
* | Il a eu toute la semaine pour se préparer, il est prêt pour cette finale ! 🫡
* | La finale c'est pour nous ce soir ! 🏆
* | On va montrer qui nous sommes… ¶ FINALE ce soir 🩵
* | {qual} en finale, c'est maintenant ! 📺
* | Dernière étape. La finale. ¶ Tous derrière {joueurs} ! 🩵
* | Ils ont tout donné pour y arriver, place à la finale ! 🏆
* | Ce soir on joue pour le titre ! 🏆
* | C'EST LE JOUR J ! FINALE ! 🔥
grand,globals | 2 ans qu'on l'attend, place à notre première grande finale ! 🏆
grand,globals | IL EST TEMPS DE DÉCROCHER NOTRE TICKET 🎟️
grand,globals | PLACE AU JOUR 2, ON EST À QUELQUES GAMES DE L'HISTOIRE ! 🏆
lan | Direction la LAN ! 🏆 ¶ Tous derrière {joueurs}
lan | Bien arrivés sur place, place au tournoi ! 🫡
ewc | 3ᵉ finale EWC, il est temps de décrocher notre ticket pour la LAN ! 🏆
bs | C'EST L'HEURE DE LA FINALE ! ¶ Un seul ticket à aller chercher 🏆
bs | Premier match : K13 vs {next} 👊
`;

module.exports = { result, qualif, cash, miss, final };
