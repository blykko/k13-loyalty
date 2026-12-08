'use strict';
// Gamedays ciblés : propres à une cup (eval, cash, fncs, div, reload, victory, zb, heats, grand, globals, lan, ewc)
// ou à un format (solo, duo, trio, squad). Ils passent avant les textes génériques (poids plus fort).
module.exports = {
  gameday: `
eval | Jour d'Eval 📝 ¶ On montre ce qu'on vaut sur la {cup} !
eval | L'heure de l'évaluation a sonné ⏰ ¶ {cup}
eval | Ce soir, on passe l'examen 📝 ¶ {cup}
eval | Eval ce soir : objectif mention très bien 🎯
eval | Performance Evaluation : on vient chercher la meilleure note 📈
eval | Ce soir, chaque point compte 🔢 ¶ {cup}
eval | Copie à rendre ce soir 📝 ¶ {cup}
eval | Évaluation en vue, nos joueurs sont prêts 🫡 ¶ {cup}
eval | Une Eval, une seule idée : performer 🔥 ¶ {cup}
eval | On monte d'un cran ce soir 📈 ¶ {cup}
cash | Il y a du cash à aller chercher ce soir 💸 ¶ {cup}
cash | Cash Cup ce soir, on vient remplir les poches 💰
cash | Ce soir, ça joue pour le cash 💸 ¶ {cup}
cash | Le cash n'attend que nous 💰 ¶ {cup}
cash | Place à la {cup} : objectif top cash 💸
cash | Cash Cup ce soir, tout le monde sur le pont 🫡
cash | Les poches sont vides, il faut les remplir 💰 ¶ {cup}
cash | Soirée Cash Cup chez K13 💸
cash | On va chercher l'argent ce soir 💵 ¶ {cup}
cash | Cash Cup en approche ⏳ ¶ Nos joueurs sont prêts à tout casser
fncs | Jour de FNCS 🏆 ¶ {cup}
fncs | La FNCS, la vraie scène 🎤 ¶ K13 est prêt
fncs | FNCS ce soir, le niveau monte d'un cran 🔥
fncs | Sur la route des FNCS 🛣️ ¶ {cup}
fncs | Les choses sérieuses : FNCS ce soir 😤
fncs | Une FNCS, ça ne se rate pas 👀 ¶ {cup}
fncs | Tous derrière nos joueurs pour la FNCS 🩵 ¶ {cup}
fncs | FNCS DAY 🏆 ¶ On compte sur votre soutien !
div | Jour de Division 📊 ¶ {cup}
div | Division ce soir : on joue sa place 🎯 ¶ {cup}
div | Chaque point compte en Division 🔢 ¶ {cup}
div | Les Divisions reprennent, nos joueurs aussi 🔥 ¶ {cup}
div | On grimpe ce soir ? 🧗 ¶ {cup}
div | Division Cup : concentration maximale 🧠 ¶ {cup}
reload | Soirée Reload 🔁 ¶ {cup}
reload | Reload ce soir : ça respawn, ça fight, ça gagne 🔥 ¶ {cup}
reload | On recharge et on y va 🔁 ¶ {cup}
reload | En Reload, pas de pause 😤 ¶ {cup}
reload | Reload Cup ce soir, préparez-vous au chaos 🌪️
reload | Ça va aller très vite ce soir 💨 ¶ {cup}
victory | Victory Cup ce soir 🏆 ¶ On vient chercher la couronne 👑
victory | Une seule chose compte ce soir : la victoire 🏆 ¶ {cup}
victory | Le Top 1 ou rien 👑 ¶ {cup}
victory | Victory Cup : on vise la couronne 👑
zb | Zero Build ce soir 🧱❌ ¶ {cup}
zb | Pas de construction, que du skill 🎯 ¶ {cup}
zb | ZB ce soir : place au pur fight 🔫 ¶ {cup}
zb | Sans build, mais avec la rage 😤 ¶ {cup}
heats | Heats ce soir : tout se joue maintenant 🔥 ¶ {cup}
heats | Dernière chance, on ne la laisse pas passer 🎯 ¶ {cup}
heats | Ça passe ou ça casse ce soir 😤 ¶ {cup}
heats | Heats en vue, concentration maximale 🧠 ¶ {cup}
grand | GRANDE FINALE ce soir 🏆 ¶ {cup}
grand | Le moment qu'on attendait tous 😮‍💨 ¶ {cup}
grand | La finale. Rien que ça 🏆 ¶ {cup}
grand | Une finale, ça se joue avec le cœur 🩵 ¶ {cup}
grand | Dernière marche avant la gloire 🪜 ¶ {cup}
globals | Les Globals, la plus grande scène 🌍 ¶ {cup}
globals | K13 sur la scène mondiale 🌍 ¶ {cup}
globals | Le monde entier regarde 👀 ¶ {cup}
lan | Jour de LAN 🏟️ ¶ {cup}
lan | En LAN, l'ambiance est unique 🔥 ¶ {cup}
lan | Les écrans sont allumés, la LAN commence 🖥️ ¶ {cup}
ewc | Esports World Cup 🌍 ¶ K13 est prêt
ewc | Sur la scène de l'EWC 🏟️ ¶ {cup}
solo | Seul face au lobby 😤 ¶ {cup}
solo | Ce soir, pas d'excuses : c'est solo 🫡 ¶ {cup}
solo | Un joueur, un objectif 🎯 ¶ {cup}
solo | En solo, on ne compte que sur soi 💪 ¶ {cup}
solo | Solo ce soir, que le meilleur gagne 🏆 ¶ {cup}
duo | Deux joueurs, un objectif 🤝 ¶ {cup}
duo | Le duo est prêt 🤝 ¶ {cup}
duo | Ce soir, la synergie va parler 🤝🔥 ¶ {cup}
duo | Duo ce soir : on joue l'un pour l'autre 🫡 ¶ {cup}
duo | Le duo de choc est de sortie 💥 ¶ {cup}
trio | Le trio est prêt à tout casser 💥 ¶ {cup}
trio | Trois joueurs, une seule mentalité 🫡 ¶ {cup}
trio | Trio ce soir, les comms vont être propres 🎧 ¶ {cup}
trio | Le trio K13 est de sortie 🔥 ¶ {cup}
trio | Ce soir, on joue à trois et on vise haut 🎯 ¶ {cup}
squad | La squad est au complet 👊 ¶ {cup}
squad | Quatre joueurs, une seule équipe 🩵 ¶ {cup}
squad | Squad ce soir : on part en guerre ⚔️ ¶ {cup}
squad | La squad K13 est prête 🫡 ¶ {cup}
`,
};
