'use strict';
// Page du jeu pour l'app mobile (/app) : construite à partir de index.html (même jeu, même CSS, même HTML),
// sans le site K13 autour, avec l'écran d'accueil de l'app (invité / Apple / Google) et le pont natif.
const fs = require('fs');
const path = require('path');

let cache = null;
function build(publicDir) {
  const file = path.join(publicDir, 'index.html');
  const mtime = fs.statSync(file).mtimeMs;
  if (cache && cache.mtime === mtime) return cache.html;
  const src = fs.readFileSync(file, 'utf8');
  const links = [...src.matchAll(/<link rel="(?:stylesheet|preconnect)"[^>]*>/g)].map(m => m[0]).join('\n  ');
  const a = src.indexOf('<main class="page" id="page-tycoon">');
  const b = src.indexOf('</main>', a) + '</main>'.length;
  if (a < 0 || b < a) throw new Error('index.html : bloc du jeu introuvable');
  const game = src.slice(a, b).replace('<main class="page" id="page-tycoon">', '<main class="page active" id="page-tycoon">');
  const scripts = [...src.matchAll(/<script src="(\/js\/(?:errlog|i18n|tycoon[\w-]*)\.js)"><\/script>/g)].map(m => m[1]);
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no,viewport-fit=cover"/>
  <title>Esport Tycoon</title>
  <meta name="theme-color" content="#2a2040"/>
  ${links}
  <link rel="stylesheet" href="/css/app-shell.css"/>
  <link rel="preload" as="image" href="/img/app/load/tower.webp"/>
  <link rel="preload" as="image" href="/img/app/load/pro.webp"/>
</head>
<body class="in-app">
<div id="app-load" class="al" role="status" aria-label="Chargement d'Esport Tycoon">
  <canvas class="al-cv" aria-hidden="true"></canvas>
  <h1 class="al-title" aria-label="Esport Tycoon"></h1>
  <div class="al-stage" aria-hidden="true">
    <div class="al-tower"><img class="al-twr" src="/img/app/load/tower.webp" alt=""/><img class="al-sign" src="/img/app/load/sign.webp" alt=""/><img class="al-room" style="--r:0" src="/img/app/load/room0.webp" alt=""/><img class="al-room" style="--r:1" src="/img/app/load/room1.webp" alt=""/><img class="al-room" style="--r:2" src="/img/app/load/room2.webp" alt=""/><img class="al-room" style="--r:3" src="/img/app/load/room3.webp" alt=""/><img class="al-room" style="--r:4" src="/img/app/load/room4.webp" alt=""/><img class="al-room" style="--r:5" src="/img/app/load/room5.webp" alt=""/><div class="al-floats"></div></div>
    <div class="al-money"><i class="al-coin"></i><b class="al-cash">0</b></div>
    <img class="al-cup" src="/img/app/load/cup.webp" alt=""/>
    <img class="al-pro" src="/img/app/load/pro.webp" alt=""/>
    <div class="al-cards"><img class="al-card c0" src="/img/app/load/card-b.webp" alt=""/><img class="al-card c1" src="/img/app/load/card-o.webp" alt=""/><div class="al-card c2"><img src="/img/app/load/card-i.webp" alt=""/><i class="al-shine"></i></div></div>
  </div>
  <p class="al-pitch"><span></span></p>
  <div class="al-bottom">
    <div class="al-bar"><i class="al-fill"></i><span class="al-pct">0 %</span></div>
    <p class="al-status">Chargement…</p>
    <p class="al-tip"></p>
    <button class="al-play" type="button">TOUCHE POUR JOUER</button>
  </div>
</div>
<script src="/js/app-load.js"></script>
<div id="app-welcome" class="auth-page tg-login hidden">
  <div class="tgl-sky"><i></i><i></i><i></i></div>
  <div class="tgl-card">
    <div class="tgl-logo tgl-emblem">🏆</div>
    <h1 class="tgl-title">ESPORT <span>TYCOON</span></h1>
    <p class="tgl-sub">Monte ton orga esport, recrute de vrais pros et gagne des cash cups.</p>
    <button class="tgl-btn play" id="aw-guest">Jouer</button>
    <button class="tgl-btn apple hidden" id="aw-apple"> Continuer avec Apple</button>
    <button class="tgl-btn discord hidden" id="aw-discord">Continuer avec Discord</button>
    <button class="tgl-btn google hidden" id="aw-google"><b>G</b> Continuer avec Google</button>
    <p class="tgl-legal">En jouant, tu acceptes les <a href="/app/conditions" target="_blank">conditions</a> et la <a href="/app/confidentialite" target="_blank">politique de confidentialité</a>.</p>
  </div>
</div>
<div id="app" class="game-only">
  ${game}
</div>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script src="/js/native.js"></script>
<script src="/js/app-shell.js"></script>
${scripts.map(s => `<script src="${s}"></script>`).join('\n')}
<script>window.K13App && window.K13App.start();</script>
</body>
</html>`;
  cache = { mtime, html };
  return html;
}
module.exports = { build };

// Pages légales de l'app (sans K13) : éditeur = le développeur inscrit sur l'App Store / Google Play
function legal(kind) {
  const who = process.env.APP_PUBLISHER || 'Mao Lesimple', mail = process.env.APP_CONTACT_EMAIL || 'contact@k13-esport.com';
  const date = '22 décembre 2026';
  const page = (title, body) => `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title} · Esport Tycoon</title><style>body{margin:0;background:#f6efe2;color:#2a2040;font:16px/1.6 -apple-system,system-ui,Segoe UI,Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:calc(24px + env(safe-area-inset-top)) 20px 60px}h1{font-size:28px;margin:0 0 4px}h2{font-size:19px;margin:26px 0 6px}
.muted{color:#6b6280;font-size:14px}a{color:#6d28d9}ul{padding-left:20px}</style></head><body><main>
<p><a href="/app">← Retour au jeu</a></p><h1>${title}</h1><p class="muted">Esport Tycoon (iOS, Android et web) · mise à jour le ${date}</p>${body}</main></body></html>`;
  if (kind === 'privacy') return page('Politique de confidentialité', `
<h2>Qui est responsable</h2><p>${who}, développeur indépendant (France), éditeur d'Esport Tycoon. Contact : <a href="mailto:${mail}">${mail}</a>.</p>
<h2>Ce que nous collectons</h2><ul>
<li><b>Compte invité</b> : un identifiant aléatoire créé par l'app et gardé sur ton téléphone. Aucune donnée personnelle.</li>
<li><b>Connexion Apple, Discord ou Google</b> (si tu sauvegardes ta partie) : l'identifiant de compte fourni par Apple, Discord ou Google (avec ton pseudo et ton avatar Discord) et, si tu l'acceptes, ton adresse e-mail (éventuellement masquée par Apple).</li>
<li><b>Ta partie</b> : progression, cartes, classements (pseudo du jeu), achats.</li>
<li><b>Achats</b> : traités par Apple (App Store) ou Google (Google Play), avec RevenueCat qui nous confirme l'achat. Nous ne voyons jamais tes moyens de paiement.</li>
<li><b>Publicités</b> : les pubs récompensées (que tu choisis de regarder) sont fournies par Google AdMob, qui peut utiliser l'identifiant publicitaire de ton appareil. Sur iPhone, seulement si tu l'autorises.</li>
<li><b>Statistiques d'usage</b> : écrans ouverts et actions dans le jeu, pour l'améliorer et repérer la triche.</li></ul>
<h2>Pourquoi</h2><p>Faire fonctionner le jeu et sauvegarder ta partie, livrer tes achats, afficher les classements, montrer les pubs que tu demandes, protéger le jeu contre la triche. Nous ne vendons aucune donnée.</p>
<h2>Partage</h2><p>Uniquement avec les services nécessaires : Apple et Google (connexion, achats), RevenueCat (validation des achats), Google AdMob (pubs), notre hébergeur (OVH, France).</p>
<h2>Durée de conservation</h2><p>Tant que ton compte existe. Les données d'achat sont gardées le temps exigé par la loi comptable.</p>
<h2>Tes droits</h2><p>Tu peux supprimer ton compte et ta partie à tout moment dans le jeu : « Mon compte » → « Supprimer mon compte ». Pour toute autre demande (accès, rectification), écris à <a href="mailto:${mail}">${mail}</a>. Tu peux aussi contacter la CNIL (cnil.fr).</p>
<h2>Mineurs</h2><p>Le jeu est ouvert à tous. Les achats d'un mineur demandent l'accord d'un parent ; les achats peuvent être bloqués avec le contrôle parental du téléphone.</p>`);
  return page("Conditions d'utilisation", `
<h2>Le jeu</h2><p>Esport Tycoon est un jeu gratuit édité par ${who}. Les noms de joueurs professionnels servent à représenter la scène esport ; le jeu n'est affilié à aucune équipe, aucun joueur ni aucun éditeur de jeu vidéo. Le jeu peut évoluer, être rééquilibré ou mis en pause à tout moment.</p>
<h2>Ton compte</h2><p>Un compte par personne. La triche (scripts, bots, multi-comptes, exploitation de bugs) peut entraîner la remise à zéro ou la suppression du compte. Une partie invitée non sauvegardée est perdue si tu supprimes l'app.</p>
<h2>Achats</h2><p>Les gemmes, offres et packs achetés sont livrés immédiatement dans le jeu : tu demandes cette livraison immédiate et renonces au droit de rétractation. Ils n'ont aucune valeur en argent, ne sont ni remboursables ni échangeables, sauf obligation légale ou politique de remboursement d'Apple / Google. Les chances d'obtenir chaque rareté sont affichées sur chaque pack.</p>
<h2>Mercato</h2><p>Les échanges de cartes entre joueurs se font uniquement avec la monnaie du jeu et demandent une partie sauvegardée. Aucune vente de compte ou de carte contre de l'argent réel n'est autorisée.</p>
<h2>Responsabilité</h2><p>Le jeu est fourni tel quel. En cas de problème avec un achat, écris à <a href="mailto:${mail}">${mail}</a>.</p>`);
}
module.exports.legal = legal;
