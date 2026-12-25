'use strict';
// Ouverture d'Esport Tycoon sur le site : avant cette date, les visiteurs voient un compte à rebours. L'app mobile n'est jamais bloquée
// (Apple la vérifie, et elle charge son jeu depuis ce serveur). Date modifiable : variable SITE_OPEN_AT (vide ou passée = ouvert).
// Seulement en production ; un admin connecté garde l'accès.
const DEFAULT = '2027-01-16T00:00:00+01:00';
const at = () => { const t = Date.parse(process.env.SITE_OPEN_AT === undefined ? DEFAULT : process.env.SITE_OPEN_AT); return Number.isFinite(t) ? t : 0; };
const active = () => process.env.NODE_ENV === 'production' && process.env.APP_ENV !== 'dev';
const closed = req => active() && Date.now() < at() && !(req && req.session && req.session.isAdmin);

// Page /app ouverte dans un navigateur (pas dans l'app) avant l'ouverture → compte à rebours. En cas de doute, on laisse passer.
const guard = () => (active() && Date.now() < at()
  ? `<script>(function(){try{var w=window,C=w.Capacitor;if((C&&C.isNativePlatform&&C.isNativePlatform())||w.androidBridge||(w.webkit&&w.webkit.messageHandlers&&w.webkit.messageHandlers.bridge))return;if(Date.now()<${at()})location.replace('/')}catch(e){}})()</script>` : '');

function page() {
  const T = at();
  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/>
<title>Esport Tycoon · ouverture le 16 janvier</title><meta name="description" content="Monte ton orga esport, ouvre des packs et gagne des tournois. Ouverture le 16 janvier."/>
<meta name="theme-color" content="#1f1743"/><link rel="icon" href="/img/app/load/cup.webp"/><link rel="stylesheet" href="/css/fonts.css"/>
<style>
*{box-sizing:border-box}html{background:#1f1743}
body{margin:0;min-height:100vh;min-height:100dvh;overflow-x:hidden;position:relative;color:#fff;font-family:Nunito,system-ui,sans-serif;background:#1f1743 radial-gradient(95% 62% at 50% 38%,#6a44f0 0%,#3f1fb0 42%,rgba(31,23,67,0) 100%) no-repeat;display:flex;align-items:center;justify-content:center}
.r{position:fixed;left:50%;top:38%;width:320px;height:320px;margin:-160px;opacity:.28;transform:scale(5);animation:r 70s linear infinite;pointer-events:none}
@keyframes r{to{transform:scale(5) rotate(360deg)}}
main{position:relative;width:100%;max-width:640px;padding:28px 18px 34px;text-align:center}
h1{margin:0;font:400 clamp(44px,13vw,82px)/.9 'Lilita One',sans-serif;letter-spacing:2px;text-shadow:0 6px 0 #2a2040}
h1 b{display:block;font-weight:400;font-size:1.15em;color:#ffd23f;text-shadow:0 6px 0 #8a5a06}
.art{position:relative;height:clamp(170px,30vh,270px);margin:14px auto 6px;width:min(100%,430px)}
.art img{position:absolute;bottom:0;height:78%}.art .p{left:50%;height:100%;transform:translateX(-50%)}
.art .a{left:2%;transform:rotate(-12deg)}.art .b{right:2%;transform:rotate(12deg)}
h2{margin:14px 0 12px;font-size:clamp(19px,5.2vw,26px);font-weight:900}
.c{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;max-width:460px;margin:0 auto}
.c div{padding:12px 4px 10px;border-radius:18px;background:#2a1f4d;border:3px solid #ffd23f;box-shadow:0 5px 0 #8a5a06}
.c b{display:block;font:400 clamp(30px,9.5vw,50px)/1 'Lilita One',sans-serif;color:#ffd23f;font-variant-numeric:tabular-nums}
.c small{font-weight:800;font-size:13px;color:#e4dcff}
p{margin:20px auto 0;max-width:440px;font-weight:700;font-size:16px;line-height:1.5;color:#e4dcff}
footer{margin-top:20px;font-size:13px;font-weight:700}footer a{color:#cfc4f5;margin:0 7px}
@media (prefers-reduced-motion:reduce){.r{animation:none}}
</style></head><body><img class="r" src="/img/app/pack/rays-base.webp" alt=""/>
<main><h1>ESPORT<b>TYCOON</b></h1>
<div class="art" aria-hidden="true"><img class="a" src="/img/app/load/card-o.webp" alt=""/><img class="b" src="/img/app/load/card-i.webp" alt=""/><img class="p" src="/img/app/load/pro.webp" alt=""/></div>
<h2 id="t">Ouverture le 16 janvier</h2>
<div class="c" id="c" role="timer"><div><b>–</b><small>jours</small></div><div><b>–</b><small>heures</small></div><div><b>–</b><small>minutes</small></div><div><b>–</b><small>secondes</small></div></div>
<p id="p">Monte ton orga esport, ouvre des packs et gagne des tournois. Tu jouais déjà ? Ta partie t'attend, rien n'est perdu.</p>
<footer><a href="/app/aide" id="h">Aide</a><a href="/app/confidentialite" id="v">Confidentialité</a></footer></main>
<script>(function(){var end=Date.now()+${T - Date.now()},$=function(i){return document.getElementById(i)},b=$('c').querySelectorAll('b'),s=$('c').querySelectorAll('small'),en=!/^fr/i.test(navigator.language||'fr'),L=en?['day','hour','minute','second']:['jour','heure','minute','seconde'];
if(en){document.documentElement.lang='en';document.title='Esport Tycoon · opens January 16';$('t').textContent='Opening January 16';$('p').textContent='Build your esports org, open packs and win tournaments. Already playing? Your save is waiting, nothing is lost.';$('h').textContent='Help';$('v').textContent='Privacy'}
function f(){var d=end-Date.now();if(d<=0){clearInterval(i);[0,1,2,3].forEach(function(k){b[k].textContent='0'});setTimeout(function(){location.reload()},1500+Math.random()*6000);return}
var x=Math.floor(d/1000);[Math.floor(x/86400),Math.floor(x/3600)%24,Math.floor(x/60)%60,x%60].forEach(function(n,k){b[k].textContent=k?('0'+n).slice(-2):n;s[k].textContent=L[k]+(n>1||(en&&n!==1)?'s':'')})}
var i=setInterval(f,1000);f()})()</script></body></html>`;
}
module.exports = { at, closed, guard, page };
