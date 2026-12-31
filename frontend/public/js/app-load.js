/* Esport Tycoon (app) — écran de chargement, première impression du jeu.
 * Dans l'univers de l'icône : le QG sort de terre, ses salles s'allument une à une (« +1,2 M » qui sautent), le compteur de
 * pièces s'envole, le pro de l'icône surgit, les cartes arrivent. Trois slogans vendent le jeu ; la barre dorée suit le vrai
 * chargement. Premier lancement : l'intro complète ; ensuite, une version courte. Puis le jeu s'ouvre seul, déjà dessiné.
 * Tout est animé par le navigateur (style, transform / opacity) : pendant ce temps le téléphone démarre le jeu, il ne doit
 * rien calculer d'autre. Avant, un dessin plein écran refait 60 fois par seconde ralentissait le démarrage.
 * K13Load.step(part, texte) : avance la barre (0 → 1) ; K13Load.ready(fn) : prêt, fn() JUSTE AVANT que l'écran s'efface. */
(function () {
  'use strict';
  const root = document.getElementById('app-load');
  if (!root) return;
  const $ = s => root.querySelector(s), LG = window.K13_LANG || 'fr', EN = LG !== 'fr';
  const TX = {
    en: [['Build your esports HQ', 'Recruit real pros', 'Win cash cups!'], ["Let's go!", 'Almost ready…', 'Slow connection, one more moment…'], ['Hire a manager: your HQ keeps running while you sleep.', 'Gold cards and better arrive face down: tap to flip them.', 'Open your chest every day: the streak goes up to a Legend Pack.', 'Upgrade your rooms to the next milestone: production doubles.', 'Evening events give packs to the best orgs.']],
    fr: [['Construis ton QG esport', 'Recrute de vrais pros', 'Gagne des cash cups !'], ["C'est parti !", 'Presque prêt…', 'Connexion lente, encore un instant…'], ['Recrute un manager : ton QG tourne même quand tu dors.', 'Les cartes Or et plus arrivent de dos : touche-les pour les retourner.', "Ouvre ton coffre chaque jour : la série monte jusqu'au Pack Légende.", 'Améliore tes salles par paliers : la production fait ×2.', 'Les events du soir donnent des packs aux meilleures orgas.']],
    es: [['Crea tu sede de esports', 'Ficha a verdaderos pros', '¡Gana cash cups!'], ['¡Vamos!', 'Casi listo…', 'Conexión lenta, un momento más…'], ['Contrata un mánager: tu sede funciona incluso cuando duermes.', 'Abre tu cofre cada día: la racha llega hasta un Pack Leyenda.', 'Los eventos de la noche dan packs a las mejores organizaciones.']],
    pt: [['Monte seu QG de esports', 'Recrute pros de verdade', 'Vença cash cups!'], ['Vamos lá!', 'Quase pronto…', 'Conexão lenta, só mais um instante…'], ['Contrate um gerente: seu QG funciona até enquanto você dorme.', 'Abra seu baú todo dia: a sequência vai até um Pack Lenda.', 'Os eventos da noite dão packs às melhores orgs.']],
    de: [['Bau dein E-Sport-HQ', 'Hol dir echte Profis', 'Gewinne Cash Cups!'], ["Los geht's!", 'Fast fertig…', 'Langsame Verbindung, einen Moment noch…'], ['Stell einen Manager ein: Dein HQ läuft, während du schläfst.', 'Öffne jeden Tag deine Truhe: Die Serie führt bis zum Legenden-Pack.', 'Abend-Events belohnen die besten Orgs mit Packs.']],
    ja: [['eスポーツの本部を作ろう', '本物のプロを集めよう', 'キャッシュカップで勝とう！'], ['スタート！', 'もうすぐ準備完了…', '接続が遅いようです。もう少しお待ちください…'], ['マネージャーを雇えば、寝ている間も本部が動きます。', '毎日宝箱を開けよう。連続でレジェンドパックまで。', '夜イベントの上位組織にはパックが贈られます。']],
    ko: [['e스포츠 본부를 만드세요', '진짜 프로를 영입하세요', '캐시 컵에서 우승하세요!'], ['시작!', '거의 다 됐어요…', '연결이 느려요. 잠시만요…'], ['매니저를 고용하면 자는 동안에도 본부가 돌아가요.', '매일 상자를 여세요. 연속 기록은 레전드 팩까지 이어져요.', '저녁 이벤트에서 상위 조직은 팩을 받아요.']],
    zh: [['打造你的电竞总部', '招募真正的职业选手', '赢得现金杯！'], ['开始吧！', '马上就好…', '网络较慢，请再稍等…'], ['雇一名经理：你睡觉时总部也会运转。', '每天打开宝箱：连续奖励最高可得传奇卡包。', '晚间活动会给最强战队送出卡包。']],
    zht: [['打造你的電競總部', '招募真正的職業選手', '贏得現金盃！'], ['開始吧！', '馬上就好…', '網路較慢，請再稍等…'], ['僱一名經理：你睡覺時總部也會運轉。', '每天打開寶箱：連續獎勵最高可得傳奇卡包。', '晚間活動會送卡包給最強戰隊。']],
  }[LG];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, lite = !!(window.K13Gfx && window.K13Gfx.lite);
  let first = true;
  try { first = !localStorage.getItem('et-intro'); localStorage.setItem('et-intro', '1'); } catch { /* */ }
  const K = reduce ? 0.05 : first ? 0.85 : 0.35; // vitesse de l'intro
  root.style.setProperty('--k', K);
  const INTRO_MS = 3100 * K + 300, t0 = performance.now();
  let shown = 0, target = 0.04, readyFn = null, isReady = false;
  const timers = [], at = (ms, fn) => timers.push(setTimeout(fn, ms * K));

  // Titre lettre par lettre
  $('.al-title').innerHTML = [...'ESPORT'].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('') + '<br>' + [...'TYCOON'].map((c, i) => `<b style="--i:${i + 6}">${c}</b>`).join('');
  // Pluie de pièces
  if (!reduce && !lite) $('.al-rain').innerHTML = Array.from({ length: 9 }, (_, k) => `<i style="left:${(k * 37 + 6) % 96}%;--s:${18 + (k * 7) % 16}px;--t:${(5.5 + (k * 1.7) % 4).toFixed(1)}s;--w:-${((k * 2.3) % 7).toFixed(1)}s"></i>`).join('');

  // Slogans : ce qu'on fait dans le jeu, en 3 temps
  const PITCH = TX[0];
  const say = k => { const p = $('.al-pitch'); p.innerHTML = `<div class="p${k}"><span class="on"></span></div>`; p.querySelector('span').textContent = PITCH[k]; };
  at(300, () => say(0)); at(1450, () => say(1)); at(2450, () => say(2));

  // Astuces sous la barre
  const TIPS = TX[2];
  let tipI = Math.floor(Math.random() * TIPS.length);
  const tip = $('.al-tip'), nextTip = () => { tip.classList.remove('on'); setTimeout(() => { tip.textContent = TIPS[tipI++ % TIPS.length]; tip.classList.add('on'); }, 250); };
  nextTip(); timers.push(setInterval(nextTip, 3200));

  // Compteur de pièces qui s'envole (format du jeu : K, M, B, T, aa…)
  const SUF = ['', 'K', 'M', 'B', 'T', 'aa', 'ab'];
  const fmt = n => { if (n < 1000) return String(Math.floor(n)); const e = Math.min(SUF.length - 1, Math.floor(Math.log10(n) / 3)), v = n / Math.pow(1000, e); return `${v >= 100 ? Math.floor(v) : v.toFixed(v >= 10 ? 1 : 2).replace('.', EN ? '.' : ',')} ${SUF[e]}`; };
  const cash = $('.al-cash'), CASH_FROM = 800 * K, CASH_DUR = 2300 * K, CASH_TO = 2.51e14;

  // Petits gains qui sautent des salles
  const floats = $('.al-floats'), ROOMS = [[26, 26], [74, 26], [26, 51], [74, 51], [26, 76], [74, 76]];
  function gain(r) {
    if (reduce || lite || floats.children.length > 3) return;
    const [x, y] = ROOMS[r], e = document.createElement('span'), amt = [1.2, 5.9, 18.4, 2.7, 640, 88][Math.floor(Math.random() * 6)];
    e.className = 'al-fl'; e.textContent = `+${String(amt).replace('.', EN ? '.' : ',')} ${amt >= 100 ? 'K' : 'M'}`;
    e.style.left = `${x + (Math.random() - 0.5) * 10}%`; e.style.top = `${y - 6}%`;
    floats.appendChild(e); setTimeout(() => e.remove(), 1400);
  }
  for (let r = 0; r < 6; r++) at(760 + r * 150, () => gain(r));
  timers.push(setInterval(() => gain(Math.floor(Math.random() * 6)), 700));

  // La barre et la fin du chargement ne dépendent pas des animations (un téléphone en économie d'énergie, ou une page qui
  // ralentit, ne doit jamais bloquer l'entrée dans le jeu)
  let lastT = performance.now();
  const fill = $('.al-fill'), pct = $('.al-pct');
  const bar = setInterval(() => {
    const now = performance.now(), dt = Math.min(0.5, (now - lastT) / 1000); lastT = now;
    shown = Math.min(target, shown + Math.max(dt * 0.9, (target - shown) * Math.min(1, dt * 6)));
    if (target >= 1 && shown > .995) shown = 1;
    fill.style.transform = `translateX(${(shown * 100 - 100).toFixed(1)}%)`; pct.textContent = `${Math.round(shown * 100)} %`;
    const ct = Math.min(1, Math.max(0, (now - t0 - CASH_FROM) / CASH_DUR)); cash.textContent = fmt(ct <= 0 ? 0 : Math.pow(CASH_TO, Math.pow(ct, .8)));
    if (shown === 1 && readyFn && !isReady && now - t0 > INTRO_MS) go();
  }, 90);

  // Prêt et intro jouée : ce qu'il y a derrière est mis en place d'abord (accueil ou jeu déjà dessiné), puis l'écran s'efface
  function go() {
    isReady = true; clearInterval(bar); timers.forEach(clearTimeout); timers.forEach(clearInterval);
    $('.al-status').textContent = TX[1][0];
    try { window.K13Native?.haptic?.('medium'); } catch { /* */ }
    const fn = readyFn; readyFn = null; if (fn) fn();
    requestAnimationFrame(() => requestAnimationFrame(() => { root.classList.add('out'); setTimeout(() => root.remove(), 420); }));
    setTimeout(() => root.remove(), 1200); // même si l'écran est éteint à ce moment-là
  }

  window.K13Load = {
    step(part, label) { target = Math.max(target, Math.min(1, part)); if (label) $('.al-status').textContent = label; },
    ready(fn) { target = 1; readyFn = fn || (() => {}); $('.al-status').textContent = TX[1][1]; },
  };
  // Lent : on le dit, mais on n'ouvre jamais le jeu tant qu'il n'est pas prêt
  setTimeout(() => { if (!isReady && !readyFn) $('.al-status').textContent = TX[1][2]; }, 15000);
})();
