'use strict';
// Page du jeu pour l'app mobile (/app) : construite à partir de index.html (même jeu, même CSS, même HTML),
// sans le site K13 autour, avec l'écran d'accueil de l'app (invité / Apple / Google / Discord) et le pont natif.
//
// Pour que l'app s'ouvre vite :
//  - l'écran de chargement (style et script) est écrit dans la page : il s'affiche tout de suite ;
//  - tout le style et tout le code du jeu tiennent dans deux fichiers compressés (/app/b/<empreinte>.css et .js), gardés par le
//    téléphone : ils ne sont retéléchargés que quand le jeu change (avant : 17 fichiers à redemander à chaque ouverture).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const LOGO = require('../../frontend/public/js/tycoon-logos.js');

const INLINE_JS = ['/js/errlog.js', '/js/lang.js', '/js/tycoon-gfx.js', '/js/app-load.js'];
const LANGS = ['es', 'pt', 'de', 'ja', 'ko', 'zh', 'zht'].map(l => `/js/lang/${l}.js`);
let cache = null;

// Fichiers du jeu, dans l'ordre de index.html (les scripts du site K13 n'y sont pas)
function files(src) {
  const css = ['/css/fonts.css', ...[...src.matchAll(/<link rel="stylesheet" href="(\/css\/[\w-]+\.css)"/g)].map(m => m[1]), '/css/app-shell.css'];
  const js = ['/js/native.js', '/js/app-shell.js', ...[...src.matchAll(/<script src="(\/js\/(?:i18n|tycoon[\w-]*)\.js)"><\/script>/g)].map(m => m[1]).filter(f => !INLINE_JS.includes(f))];
  return { css, js };
}
// Tout le code est dans un seul fichier : chaque module est isolé, une panne de l'un (vieux téléphone…) n'arrête pas les autres.
// Un module qui déclare des variables communes (app-shell) reste tel quel.
const alone = t => (/^(?:const|let|var|class|function|async function)\b/m.test(t) ? t : `try{\n${t}\n}catch(e){setTimeout(function(){throw e})}`);
function pack(dir, list, type) {
  const txt = list.map(f => { const t = fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, ''); return `/* ${f} */\n${type === 'js' ? alone(t) : t}`; }).join(type === 'js' ? '\n;\n' : '\n');
  const raw = Buffer.from(txt), hash = crypto.createHash('sha1').update(raw).digest('hex').slice(0, 14);
  return { name: `${hash}.${type}`, raw, gz: zlib.gzipSync(raw, { level: 9 }), br: null };
}
function build(publicDir) {
  const index = path.join(publicDir, 'index.html');
  const src = cache ? null : fs.readFileSync(index, 'utf8');
  const watch = cache ? cache.watch : (() => { const f = files(src); return ['/index.html', ...f.css, ...f.js, ...INLINE_JS, ...LANGS, '/css/app-load.css', '/img/app/logo.svg']; })();
  const key = watch.map(f => fs.statSync(path.join(publicDir, f)).mtimeMs).join() + !!require('./ouverture').guard(); // la page change à l'ouverture
  if (cache && cache.key === key) return cache.html;
  if (cache) { cache = null; return build(publicDir); } // un fichier a changé : tout est relu
  const f = files(src), css = pack(publicDir, f.css, 'css'), js = pack(publicDir, f.js, 'js');
  const read = p => fs.readFileSync(path.join(publicDir, p), 'utf8');
  // Traductions : une seule est chargée, celle du joueur (gardée par le téléphone tant qu'elle ne change pas)
  const vers = crypto.createHash('sha1').update(LANGS.map(read).join('')).digest('hex').slice(0, 10);
  const a = src.indexOf('<main class="page" id="page-tycoon">');
  const b = src.indexOf('</main>', a) + '</main>'.length;
  if (a < 0 || b < a) throw new Error('index.html : bloc du jeu introuvable');
  const game = src.slice(a, b).replace('<main class="page" id="page-tycoon">', '<main class="page active" id="page-tycoon">');
  const img = (cls, f2, extra = '') => `<img class="${cls}" src="/img/app/load/${f2}.webp" alt=""${extra}/>`;
  const html = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no,viewport-fit=cover"/>
  <title>Esport Tycoon</title>
  <meta name="theme-color" content="#1f1743"/>
  <link rel="preload" as="font" type="font/woff2" href="/fonts/lilita-one.woff2" crossorigin/>
  <link rel="preload" as="font" type="font/woff2" href="/fonts/nunito-800.woff2" crossorigin/>
  <link rel="preload" as="style" href="/app/b/${css.name}"/>
  <link rel="preload" as="script" href="/app/b/${js.name}"/>
  <style>${read('/css/fonts.css').split('\n').filter(l => /lilita-one\.woff2|nunito-(800|900)\.woff2/.test(l)).join('')}${read('/css/app-load.css')}</style>
</head>
<body class="in-app booting">
${require('./ouverture').guard()}<script>${INLINE_JS.slice(0, 3).map(read).join('\n;\n')}</script>
<div id="app-load" class="al" role="status" aria-label="Chargement d'Esport Tycoon">
  <img class="al-rays" src="/img/app/pack/rays-base.webp" alt=""/>
  <div class="al-rain" aria-hidden="true"></div>
  <h1 class="al-title" aria-label="Esport Tycoon">${read('/img/app/logo.svg')}</h1>
  <div class="al-stage" aria-hidden="true">
    <div class="al-tower">${img('al-twr', 'tower')}${img('al-sign', 'sign')}${[0, 1, 2, 3, 4, 5].map(k => img(`al-room r${k}`, `room${k}`, ` style="--r:${k}"`)).join('')}<div class="al-floats"></div></div>
    <div class="al-money"><i class="al-coin"></i><b class="al-cash">0</b></div>
    ${img('al-cup', 'cup')}
    <div class="al-prow">${img('al-pro', 'pro')}</div>
    <div class="al-cards"><div class="c0">${img('al-card', 'card-b')}</div><div class="c1">${img('al-card', 'card-o')}</div><div class="c2">${img('al-card', 'card-i')}</div></div>
  </div>
  <div class="al-pitch"></div>
  <div class="al-bottom">
    <div class="al-bar"><i class="al-fill"></i><span class="al-pct">0 %</span></div>
    <p class="al-status">Chargement…</p>
    <p class="al-tip"></p>
  </div>
</div>
<script>${read(INLINE_JS[3])}</script>
<div id="app-welcome" class="aw hidden">
  <img class="al-rays" src="/img/app/pack/rays-base.webp" alt=""/>
  <div class="aw-top"><h1 class="al-title" aria-label="Esport Tycoon">${read('/img/app/logo.svg')}</h1></div>
  <div class="aw-art" aria-hidden="true">${img('c0', 'card-b')}${img('c1', 'card-i')}${img('c2', 'card-o')}${img('c3', 'card-o')}${img('pro', 'pro')}</div>
  <div class="aw-box">
    <p class="aw-sub">Monte ton orga esport, recrute de vrais pros et gagne des cash cups.</p>
    <button class="aw-play" id="aw-guest" type="button">Jouer</button>
    <p class="aw-or hidden" id="aw-or"><span>Déjà une partie ?</span></p>
    <div class="aw-btns">
      <button class="aw-btn apple hidden" id="aw-apple" type="button">${LOGO.svg('apple')}<span>Continuer avec Apple</span></button>
      <button class="aw-btn google hidden" id="aw-google" type="button">${LOGO.svg('google')}<span>Continuer avec Google</span></button>
      <button class="aw-btn discord hidden" id="aw-discord" type="button">${LOGO.svg('discord')}<span>Continuer avec Discord</span></button>
    </div>
    <p class="aw-legal"><span>En jouant, tu acceptes les</span> <a href="/app/conditions" target="_blank">conditions</a> <span>et la</span> <a href="/app/confidentialite" target="_blank">politique de confidentialité</a>.</p>
  </div>
</div>
<link rel="stylesheet" href="/app/b/${css.name}"/>
<div id="app" class="game-only">
  ${game}
</div>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script>if(!/^(fr|en)$/.test(K13_LANG))document.write('<script src="/js/lang/'+K13_LANG+'.js?v=${vers}"><\\/script>')</script>
<script src="/app/b/${js.name}"></script>
<script>window.K13App && window.K13App.start();</script>
</body>
</html>`;
  cache = { key, watch, html, css, js, gz: zlib.gzipSync(html) };
  return html;
}
const accepts = (req, enc) => new RegExp(`\\b${enc}\\b`).test(String(req.headers['accept-encoding'] || ''));
// GET /app : la page (toujours vérifiée, elle est petite)
function page(publicDir, req, res) {
  build(publicDir);
  res.setHeader('Cache-Control', 'no-cache'); res.setHeader('Vary', 'Accept-Encoding'); res.type('html');
  if (accepts(req, 'gzip')) { res.setHeader('Content-Encoding', 'gzip'); return res.send(cache.gz); }
  return res.send(cache.html);
}
// GET /app/b/<empreinte>.js|css : gardé un an par le téléphone (le nom change dès que le contenu change)
function bundle(publicDir, req, res) {
  build(publicDir);
  const type = /\.css$/.test(req.params.name) ? 'css' : /\.js$/.test(req.params.name) ? 'js' : null;
  if (!type) return res.status(404).end();
  const p = cache[type];
  // Page ouverte juste avant une mise à jour : on donne la version actuelle, sans la faire garder sous l'ancien nom
  res.setHeader('Cache-Control', p.name === req.params.name ? 'public, max-age=31536000, immutable' : 'no-store');
  res.setHeader('Vary', 'Accept-Encoding'); res.type(type === 'css' ? 'text/css' : 'application/javascript');
  if (accepts(req, 'br')) { p.br = p.br || zlib.brotliCompressSync(p.raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }); res.setHeader('Content-Encoding', 'br'); return res.send(p.br); }
  if (accepts(req, 'gzip')) { res.setHeader('Content-Encoding', 'gzip'); return res.send(p.gz); }
  return res.send(p.raw);
}
module.exports = { build, page, bundle };

// Pages légales de l'app (sans K13) : éditeur = le vendeur affiché sur l'App Store et Google Play
function legal(kind) {
  const who = process.env.APP_PUBLISHER || 'K13 Esport', mail = process.env.APP_CONTACT_EMAIL || 'contact@k13-esport.com';
  const date = '31 décembre 2026';
  const page = (title, body) => `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${title} · Esport Tycoon</title><style>body{margin:0;background:#f6efe2;color:#2a2040;font:16px/1.6 -apple-system,system-ui,Segoe UI,Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:calc(24px + env(safe-area-inset-top)) 20px 60px}h1{font-size:28px;margin:0 0 4px}h2{font-size:19px;margin:26px 0 6px}
.muted{color:#6b6280;font-size:14px}a{color:#6d28d9}ul{padding-left:20px}</style></head><body><main>
<p><a href="/app">← Retour au jeu</a></p><h1>${title}</h1><p class="muted">Esport Tycoon (iOS, Android et web) · mise à jour le ${date}${kind === 'privacy' ? ' · <a href="#english">English</a>' : kind === 'help' ? ' · <a href="#delete">Delete my account</a>' : ''}</p>${body}</main></body></html>`;
  if (kind === 'privacy') return page('Politique de confidentialité', `
<h2>Qui est responsable</h2><p>${who}, association (Upie, France), éditeur d'Esport Tycoon. Responsable : Mao Lesimple. Contact : <a href="mailto:${mail}">${mail}</a>.</p>
<h2>Ce que nous collectons</h2><ul>
<li><b>Compte invité</b> : un identifiant aléatoire créé par l'app et gardé sur ton téléphone.</li>
<li><b>Connexion Apple, Discord ou Google</b> (si tu sauvegardes ta partie) : l'identifiant de compte fourni par Apple, Discord ou Google (avec ton pseudo et ton avatar Discord) et, si tu l'acceptes, ton adresse e-mail (éventuellement masquée par Apple).</li>
<li><b>Ta partie</b> : progression, cartes, classements (pseudo du jeu), achats.</li>
<li><b>Achats</b> : traités par Apple (App Store) ou Google (Google Play), avec RevenueCat qui nous confirme l'achat. Nous ne voyons jamais tes moyens de paiement.</li>
<li><b>Publicités</b> : les pubs récompensées (que tu choisis de regarder) sont fournies par Google AdMob, qui peut utiliser l'identifiant publicitaire de ton appareil, ta position approximative, tes interactions avec les pubs et des diagnostics techniques. Sur iPhone, le suivi se fait seulement si tu l'autorises.</li>
<li><b>Statistiques d'usage</b> : écrans ouverts, actions et erreurs dans le jeu, pour l'améliorer et repérer la triche.</li></ul>
<h2>Pourquoi</h2><p>Faire fonctionner le jeu et sauvegarder ta partie, livrer tes achats, afficher les classements, montrer les pubs que tu demandes, protéger le jeu contre la triche. Nous ne vendons aucune donnée.</p>
<h2>Partage</h2><p>Uniquement avec les services nécessaires : Apple et Google (connexion, achats), RevenueCat (validation des achats), Google AdMob (pubs), notre hébergeur (OVH, France).</p>
<h2>Durée de conservation</h2><p>Tant que ton compte existe. Les données d'achat sont gardées le temps exigé par la loi comptable.</p>
<h2>Tes droits</h2><p>Tu peux supprimer ton compte et ta partie à tout moment dans le jeu : « Mon compte » → « Supprimer mon compte ». Pour toute autre demande (accès, rectification), écris à <a href="mailto:${mail}">${mail}</a>. Tu peux aussi contacter la CNIL (cnil.fr).</p>
<h2>Mineurs</h2><p>Sur Google Play, le jeu s'adresse aux joueurs de 13 ans et plus. Les achats d'un mineur demandent l'accord d'un parent ; les achats peuvent être bloqués avec le contrôle parental du téléphone.</p>
<div lang="en"><h1 id="english" style="margin-top:44px">Privacy policy</h1>
<h2>Who is responsible</h2><p>${who}, a non-profit association (Upie, France), publisher of Esport Tycoon. Manager: Mao Lesimple. Contact: <a href="mailto:${mail}">${mail}</a>.</p>
<h2>What we collect</h2><ul>
<li><b>Guest account</b>: a random identifier created by the app and kept on your phone.</li>
<li><b>Apple, Discord or Google sign-in</b> (if you save your progress): the account identifier they give us (with your Discord name and avatar) and, if you agree, your email address (which Apple can hide).</li>
<li><b>Your game</b>: progress, cards, rankings (in-game name), purchases.</li>
<li><b>Purchases</b>: handled by Apple or Google, with RevenueCat confirming them to us. We never see your payment details.</li>
<li><b>Ads</b>: rewarded ads, which you choose to watch, come from Google AdMob. AdMob may use your device's advertising identifier, approximate location, ad interactions and technical diagnostics. On iPhone, tracking only happens if you allow it.</li>
<li><b>Usage statistics</b>: screens opened, actions and errors in the game, to improve it and spot cheating.</li></ul>
<h2>Why</h2><p>To run the game and save your progress, deliver purchases, show rankings and the ads you ask for, and protect the game against cheating. We do not sell your data.</p>
<h2>Sharing</h2><p>Only with the services the game needs: Apple and Google (sign-in, purchases), RevenueCat (purchase validation), Google AdMob (ads) and our host (OVH, France).</p>
<h2>How long</h2><p>As long as your account exists. Purchase records are kept for as long as accounting law requires.</p>
<h2>Your rights</h2><p>You can <a href="/app/aide#delete">delete your account</a> and progress at any time in the game. For any other request, email <a href="mailto:${mail}">${mail}</a>. You can also contact the French data protection authority (cnil.fr).</p>
<h2>Children</h2><p>On Google Play, the game is meant for players aged 13 and over. Minors need a parent's permission to buy.</p></div>`);
  if (kind === 'help') return page('Aide', `
<p>Une question, un bug, un achat qui n'arrive pas ? Écris-nous à <a href="mailto:${mail}">${mail}</a>. <span lang="en">Need help? Email us at the same address, in English or French.</span></p>
<h2>Un achat n'est pas arrivé</h2><p>Attends une minute, puis ferme et rouvre le jeu. S'il manque toujours, écris-nous avec ton pseudo dans le jeu et l'heure de l'achat. Les remboursements se demandent à Apple (reportaproblem.apple.com) ou à Google Play.</p>
<h2>Sauvegarder ta partie</h2><p>Dans le jeu, ouvre « Mon compte » et connecte-toi avec Apple, Google ou Discord. Tu retrouveras ta partie sur un autre téléphone.</p>
<h2 id="supprimer">Supprimer ton compte Esport Tycoon</h2><ul><li>Dans le jeu : « Mon compte » → « Supprimer mon compte ». C'est effacé tout de suite.</li><li>Sans le jeu : écris à <a href="mailto:${mail}">${mail}</a> avec ton pseudo dans le jeu, on s'en occupe.</li></ul>
<p><b>Effacé</b> : ton compte, ton adresse e-mail, ta partie, tes cartes et tes classements. <b>Gardé</b> : les données d'achat, le temps exigé par la loi comptable.</p>
<div lang="en"><h2 id="delete">Delete your Esport Tycoon account</h2><ul><li>In the game: open your account, then "Delete my account". It is erased right away.</li><li>Without the game: email <a href="mailto:${mail}">${mail}</a> with your in-game name and we will do it for you.</li></ul>
<p><b>Deleted</b>: your account, email address, progress, cards and rankings. <b>Kept</b>: purchase records, for as long as accounting law requires.</p></div>
<p><a href="/app/confidentialite">Confidentialité</a> · <a href="/app/conditions">Conditions</a></p>`);
  return page("Conditions d'utilisation", `
<h2>Le jeu</h2><p>Esport Tycoon est un jeu gratuit édité par ${who}. Les noms de joueurs professionnels servent à représenter la scène esport ; le jeu n'est affilié à aucune équipe, aucun joueur ni aucun éditeur de jeu vidéo. Le jeu peut évoluer, être rééquilibré ou mis en pause à tout moment.</p>
<h2>Ton compte</h2><p>Un compte par personne. La triche (scripts, bots, multi-comptes, exploitation de bugs) peut entraîner la remise à zéro ou la suppression du compte. Une partie invitée non sauvegardée est perdue si tu supprimes l'app.</p>
<h2>Achats</h2><p>Les gemmes, offres et packs achetés sont livrés immédiatement dans le jeu : tu demandes cette livraison immédiate et renonces au droit de rétractation. Ils n'ont aucune valeur en argent, ne sont ni remboursables ni échangeables, sauf obligation légale ou politique de remboursement d'Apple / Google. Les chances d'obtenir chaque rareté sont affichées sur chaque pack.</p>
<h2>Mercato</h2><p>Les échanges de cartes entre joueurs se font uniquement avec la monnaie du jeu et demandent une partie sauvegardée. Aucune vente de compte ou de carte contre de l'argent réel n'est autorisée.</p>
<h2>Responsabilité</h2><p>Le jeu est fourni tel quel. En cas de problème avec un achat, écris à <a href="mailto:${mail}">${mail}</a>.</p>`);
}
module.exports.legal = legal;
