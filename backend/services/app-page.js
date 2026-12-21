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
</head>
<body class="in-app">
<div id="app-welcome" class="auth-page tg-login hidden">
  <div class="tgl-sky"><i></i><i></i><i></i></div>
  <div class="tgl-card">
    <div class="tgl-logo tgl-emblem">🏆</div>
    <h1 class="tgl-title">ESPORT <span>TYCOON</span></h1>
    <p class="tgl-sub">Monte ton orga esport, recrute de vrais pros et gagne des cash cups.</p>
    <button class="tgl-btn play" id="aw-guest">Jouer</button>
    <button class="tgl-btn apple hidden" id="aw-apple"> Continuer avec Apple</button>
    <button class="tgl-btn google hidden" id="aw-google"><b>G</b> Continuer avec Google</button>
    <p class="tgl-legal">En jouant, tu acceptes les <a href="/conditions.html" target="_blank">conditions</a> et la <a href="/confidentialite.html" target="_blank">politique de confidentialité</a>.</p>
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
