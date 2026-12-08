'use strict';
// Résultats : les tops sont sur l'affiche, jamais dans le texte (les classements peuvent être revus).
// Chaque texte a un ton, choisi d'après la meilleure place (modifiable sur Discord et dans l'admin) :
//   exceptionnel (top 25 en cash cup, top 3 en finale), positif, neutre, negatif.
// Étiquettes en plus du ton : cup (eval, cash, fncs, div, reload…) et format (solo, duo, trio, squad).
// Ajouté en fin de banque : les numéros des autres textes ne bougent pas.
module.exports = {
  result: `
exceptionnel | QUELLE PERF ! 🤯 ¶ Les résultats de la {cup} en image 👇
exceptionnel | On n'a pas de mots… 😮‍💨 ¶ Résultat énorme sur la {cup} 🩵
exceptionnel | ÉNORME. Tout simplement énorme 🔥 ¶ {cup}
exceptionnel | Ce soir, K13 a frappé fort sur la {cup} 💥
exceptionnel | Quelle soirée ! La {cup} restera dans les mémoires 🏆
exceptionnel | Vous avez vu ça ?! 👀 ¶ Masterclass sur la {cup} 🩵
exceptionnel | MASTERCLASS 🎓 ¶ {cup}
exceptionnel | Le travail paie 💪 ¶ Résultat XXL sur la {cup} 🔥
exceptionnel | On savait qu'ils en étaient capables. Ils l'ont fait 🫡 ¶ {cup}
exceptionnel | Une perf de très haut niveau sur la {cup} 🤯
exceptionnel | Soirée parfaite pour K13 sur la {cup} 🩵
exceptionnel | INCROYABLE {joueurs} !! 🔥 ¶ {cup}
exceptionnel | {joueurs} en mode boss sur la {cup} 👑
exceptionnel | Chapeau bas {joueurs} 🎩 ¶ Quelle {cup} !
exceptionnel | {joueurs}, vous êtes injouables ce soir 🤯 ¶ {cup}
exceptionnel | Le niveau est stratosphérique 🚀 ¶ Résultats de la {cup} 👇
exceptionnel | On vit pour ces soirées-là 🩵 ¶ {cup}
exceptionnel | Quand K13 est en forme, ça donne ça 🔥 ¶ {cup}
exceptionnel | Rien à redire. Perf monstrueuse sur la {cup} 😤
exceptionnel | Il fallait être là ce soir 👀 ¶ Énorme {cup} pour K13 🏆
exceptionnel | Une {cup} de très très haut vol 🦅
exceptionnel | GG GG GG 🔥 ¶ Quelle {cup} !
exceptionnel | Ils ont fait trembler le lobby 😮‍💨 ¶ {cup}
exceptionnel | Fierté maximale ce soir 🩵 ¶ Résultats de la {cup} 👇
exceptionnel | On en redemande ! 🔥 ¶ Gros résultat sur la {cup}
exceptionnel | Une soirée qui fait du bien 🥹 ¶ {cup}
exceptionnel | C'EST ÇA K13 🩵 ¶ {cup}
exceptionnel | Le haut du classement porte nos couleurs 🏆 ¶ {cup}
exceptionnel | Perf de patron sur la {cup} 👔🔥
exceptionnel | Statement game sur la {cup} 📢
exceptionnel | Ce n'est que le début… 👀 ¶ Énorme {cup} pour K13
exceptionnel | Quelle démonstration sur la {cup} 🤯
exceptionnel | Le résultat parle de lui-même 🏆 ¶ {cup}
exceptionnel | {joueurs} ont mis tout le monde d'accord 🫡 ¶ {cup}
exceptionnel | Une {cup} à encadrer 🖼️
exceptionnel | On est tellement fiers de vous {joueurs} 🩵
exceptionnel | Rendez-vous au sommet 🏔️ ¶ Résultats de la {cup} 👇
exceptionnel | Soirée historique pour K13 🔥 ¶ {cup}
exceptionnel | Ils étaient attendus, ils ont répondu présent 💪 ¶ {cup}
exceptionnel | Pas de pitié ce soir 😤 ¶ {cup}
exceptionnel,fncs | FNCS : K13 répond présent 🏆 ¶ Quelle perf !
exceptionnel,fncs | Sur la scène FNCS, {joueurs} ont été immenses 🤯
exceptionnel,fncs | Le niveau FNCS, et K13 tout en haut 🔥 ¶ {cup}
exceptionnel,div | Énorme résultat en Division 🔥 ¶ {cup}
exceptionnel,div | {joueurs} dominent leur Division 👑
exceptionnel,grand | GRANDE FINALE MONSTRUEUSE 🤯 ¶ {cup}
exceptionnel,grand,globals,lan | Sur la plus grande scène, K13 brille 🌟 ¶ {cup}
exceptionnel,eval | Évaluation validée avec mention très bien 📝🔥 ¶ {cup}
exceptionnel,eval | L'Eval est un succès total 🩵 ¶ {cup}
exceptionnel,cash | Le cash est sécurisé 💸 ¶ Énorme {cup} !
exceptionnel,cash | Ça sent le cash ce soir 💰🔥 ¶ {cup}
exceptionnel,cash | Ils repartent les poches pleines 💸 ¶ {cup}
exceptionnel,reload | En Reload, ils sont intouchables 🔁🔥 ¶ {cup}
exceptionnel,victory | Victory Cup de folie 🏆 ¶ Les résultats 👇
exceptionnel,solo | Seul contre tous, et quelle perf 😤 ¶ {cup}
exceptionnel,duo | Un duo en feu ce soir 🔥🔥 ¶ {cup}
exceptionnel,trio | Le trio a tout cassé 💥 ¶ {cup}
exceptionnel,squad | La squad a roulé sur le lobby 🚜 ¶ {cup}
positif | Belle soirée pour K13 sur la {cup} 🩵
positif | Solide perf sur la {cup} 👊 ¶ Les résultats 👇
positif | GG à {joueurs} sur la {cup} 🫡
positif | Les résultats de la {cup} sont tombés 🩵
positif | Une {cup} bien maîtrisée 💪
positif | Du positif ce soir sur la {cup} 🔥 ¶ Les résultats 👇
positif | On repart avec le sourire 😁 ¶ {cup}
positif | Bonne soirée pour nos joueurs sur la {cup} 🫡
positif | Résultats encourageants sur la {cup} 📈
positif | Ça progresse, et ça se voit 📈 ¶ {cup}
positif | Belle {cup} {joueurs} 🩵
positif | GG {joueurs} 🩵 ¶ Les résultats de la {cup} en image 👇
positif | Sérieux et appliqués ce soir 👊 ¶ {cup}
positif | Le travail commence à payer 💪 ¶ {cup}
positif | Une perf qui fait plaisir 😌 ¶ {cup}
positif | On prend ! ✅ ¶ Résultats de la {cup}
positif | Bilan positif sur la {cup} ✅
positif | Bien joué la team 🫡 ¶ {cup}
positif | Propre. Très propre 🧼 ¶ {cup}
positif | Une soirée solide de bout en bout 👊 ¶ {cup}
positif | Contents de cette {cup} 🩵 ¶ Les résultats 👇
positif | Pas loin du très très haut 👀 ¶ {cup}
positif | La forme est là, la suite s'annonce belle 🔥 ¶ {cup}
positif | Merci pour le soutien sur la {cup} 🩵 ¶ Les résultats 👇
positif | Fin de la {cup}, et c'est du bon 👌
positif | {joueurs} ont fait le taf 🫡 ¶ {cup}
positif | Constance et sang-froid ce soir 🧊 ¶ {cup}
positif | Une belle marche de franchie 🪜 ¶ {cup}
positif | On continue sur cette lancée 🚀 ¶ {cup}
positif | Bonne copie rendue sur la {cup} 📝
positif | Ça monte, ça monte 📈 ¶ {cup}
positif | Le résultat est là 🫡 ¶ {cup}
positif | GG à tous, belle {cup} 🩵
positif | De quoi aborder la suite en confiance 💪 ¶ {cup}
positif | Soirée réussie pour K13 ✅ ¶ {cup}
positif | Ils ont tenu leur rang 🫡 ¶ {cup}
positif | Encore une belle {cup} pour la team 🩵
positif | On garde cette énergie pour la prochaine 🔥 ¶ {cup}
positif,fncs | Belle FNCS pour {joueurs} 🫡
positif,fncs | Du bon en FNCS ce soir 💪 ¶ {cup}
positif,div | Belle tenue en Division 👊 ¶ {cup}
positif,eval | Eval réussie, on avance 📈 ¶ {cup}
positif,eval | Bonne Eval pour la team ✅ ¶ {cup}
positif,cash | Cash Cup sérieuse ce soir 💪 ¶ Les résultats 👇
positif,reload | Belle soirée en Reload 🔁 ¶ {cup}
positif,victory | Bonne Victory Cup pour K13 🏆 ¶ {cup}
positif,solo | Belle perf en solo 😤 ¶ {cup}
positif,duo | Le duo a bien géré 🤝 ¶ {cup}
positif,trio | Le trio a assuré 🫡 ¶ {cup}
positif,squad | Belle soirée en squad 👊 ¶ {cup}
neutre | Les résultats de la {cup} 👇
neutre | Fin de la {cup} pour nos joueurs, les résultats en image 👇
neutre | Bilan de la {cup} 📊
neutre | La {cup} est terminée ! ¶ Voici les résultats de nos joueurs
neutre | Rideau sur la {cup} 🎬 ¶ Les résultats de la team 👇
neutre | On fait le point sur la {cup} 📊
neutre | Merci {joueurs} pour cette {cup} 🫡
neutre | Fin de soirée sur la {cup} pour {joueurs} 🌙 ¶ Les résultats 👇
neutre | Les K13 ont tout donné sur la {cup} 💪
neutre | Gros merci pour le soutien sur la {cup} 🩵 ¶ Les résultats 👇
neutre | {cup} : terminé ✅ ¶ Les résultats 👇
neutre | Les chiffres de la soirée 👇 ¶ {cup}
neutre | Une {cup} en demi-teinte, on garde le positif 🩵
neutre | On apprend, on ajuste, on revient 🔁 ¶ {cup}
neutre | Soirée correcte sur la {cup}, on vise plus haut la prochaine fois 👊
neutre | Pas la soirée parfaite, mais du contenu à travailler 📝 ¶ {cup}
neutre | La {cup} est derrière nous, cap sur la suite ➡️
neutre | Merci d'avoir suivi la {cup} avec nous 🩵
neutre | Le récap de la {cup} 👇
neutre | La {cup}, c'est fini pour ce soir 🌙
neutre | Une {cup} de plus au compteur 🔢
neutre | On a vu de belles choses, il reste à les assembler 🧩 ¶ {cup}
neutre | GG {joueurs}, on se remet au travail 🛠️ ¶ {cup}
neutre | Retour sur la {cup} 👇
neutre | Le bilan de la soirée 🗒️ ¶ {cup}
neutre | Ni trop haut, ni trop bas : on avance 🫡 ¶ {cup}
neutre | Prochaine étape : faire mieux 💪 ¶ {cup}
neutre | La {cup} est bouclée, place à l'analyse 🔍
neutre | Pas de regrets, on a joué notre jeu 🫡 ¶ {cup}
neutre | On reste concentrés sur la suite 🎯 ¶ {cup}
neutre,fncs | FNCS bouclée pour ce soir ✅ ¶ {cup}
neutre,eval | Eval terminée, on fait le bilan 📝 ¶ {cup}
neutre,cash | Fin de la Cash Cup pour la team 💸 ¶ Les résultats 👇
neutre,div | Fin de la Division pour ce soir ✅ ¶ {cup}
neutre,reload | Soirée Reload terminée 🔁 ¶ {cup}
neutre,solo | Fin de la {cup} en solo 🫡
neutre,duo | Fin de la {cup} pour nos duos 🤝
neutre,trio | Fin de la {cup} pour nos trios 🫡
neutre,squad | Fin de la {cup} pour la squad 👊
negatif | Pas notre soirée sur la {cup}… ¶ On se relève et on revient plus forts 💪
negatif | Soirée compliquée sur la {cup} 😮‍💨 ¶ On retient les leçons.
negatif | Ça n'a pas souri ce soir. ¶ On repart encore plus motivés 🔥 ¶ {cup}
negatif | On retient le positif et on repart encore plus fort 💪 ¶ Résultats de la {cup} 👇
negatif | Toutes les soirées ne se ressemblent pas. ¶ La prochaine sera la bonne 🫡 ¶ {cup}
negatif | Une {cup} à oublier vite, la suite arrive 🔁
negatif | Pas le résultat espéré sur la {cup}, mais la team reste soudée 🩵
negatif | Dur ce soir. On encaisse et on bosse 🛠️ ¶ {cup}
negatif | Les jours sans, ça arrive. On revient 💪 ¶ {cup}
negatif | La {cup} ne nous a pas réussi… ¶ Rendez-vous à la prochaine 👊
negatif | Petite soirée sur la {cup}. On garde la tête haute 🫡
negatif | On apprend plus des défaites que des victoires 📚 ¶ {cup}
negatif | Pas de chance ce soir sur la {cup} 🍀 ¶ On remet ça très vite.
negatif | Soirée difficile, mais on ne lâche rien 💪 ¶ {cup}
negatif | Les games n'ont pas tourné en notre faveur… ¶ {cup}
negatif | Ce n'est que partie remise 🔁 ¶ {cup}
negatif | La {cup} nous a résisté. La revanche arrive 😤
negatif | On se remet en question et on revient plus affûtés 🗡️ ¶ {cup}
negatif | Pas notre meilleure version ce soir. On le sait, on va corriger 🛠️ ¶ {cup}
negatif | Merci d'être restés avec nous malgré la soirée compliquée 🩵 ¶ {cup}
negatif | Tête haute {joueurs}, on repart au charbon 💪 ¶ {cup}
negatif | Soirée galère pour {joueurs}, la prochaine sera la bonne 🫡
negatif | Ça arrive aux meilleurs. On revient plus fort 🔥 ¶ {cup}
negatif | Une page se tourne, la suivante sera meilleure 📖 ¶ {cup}
negatif | Le résultat ne reflète pas le travail fourni. On continue 💪 ¶ {cup}
negatif | Pas le jour, pas grave : on se reconcentre 🎯 ¶ {cup}
negatif | La {cup} nous a mis à l'épreuve. On grandit avec 🌱
negatif | On encaisse, on analyse, on revient 🔁 ¶ {cup}
negatif | Le Fortnite, c'est aussi ça. On revient plus fort 💪 ¶ {cup}
negatif | Ce soir ça n'est pas passé… mais l'envie est intacte 🔥 ¶ {cup}
negatif,fncs | FNCS compliquée ce soir, on revient à la prochaine 💪
negatif,eval | Eval difficile, mais on continue à bosser 🛠️ ¶ {cup}
negatif,cash | Pas de cash ce soir, on retentera notre chance 🍀 ¶ {cup}
negatif,div | Soirée dure en Division, on remonte la pente 🧗 ¶ {cup}
negatif,reload | Le Reload ne nous a pas souri ce soir 🔁 ¶ On revient vite.
negatif,solo | Solo compliqué ce soir, on se relève 💪 ¶ {cup}
negatif,duo | Pas le soir du duo, on revient plus fort 🤝 ¶ {cup}
negatif,trio | Le trio reviendra plus fort 💪 ¶ {cup}
negatif,squad | Soirée difficile pour la squad, on reste soudés 🩵 ¶ {cup}
`,
};
