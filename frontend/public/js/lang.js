// Langue du jeu : celle choisie dans « Mon compte », sinon celle du téléphone, sinon l'anglais.
// Les traductions (hors français et anglais) sont dans /js/lang/<code>.js, chargées avant i18n.js.
(function () {
  'use strict';
  const L = window.K13_LANGS = { fr: 'Français', en: 'English', es: 'Español', pt: 'Português', de: 'Deutsch', ja: '日本語', ko: '한국어', zh: '简体中文', zht: '繁體中文' };
  const LOC = { fr: 'fr-FR', en: 'en-US', es: 'es-ES', pt: 'pt-BR', de: 'de-DE', ja: 'ja-JP', ko: 'ko-KR', zh: 'zh-CN', zht: 'zh-TW' };
  const of = t => { t = String(t || '').toLowerCase(); if (/^zh/.test(t)) return /hant|tw|hk|mo/.test(t) ? 'zht' : 'zh'; t = t.slice(0, 2); return L[t] ? t : null; };
  let l = null;
  try { l = localStorage.getItem('k13-lang'); } catch { /* stockage indisponible */ }
  if (!L[l]) { l = null; for (const t of (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language])) if ((l = of(t))) break; }
  window.K13_LANG = l = l || 'en'; window.K13_LOCALE = LOC[l];
  document.documentElement.lang = l === 'zh' ? 'zh-Hans' : l === 'zht' ? 'zh-Hant' : l;
  const FONT = { ja: 'Mochiy+Pop+One', ko: 'Jua', zh: 'ZCOOL+KuaiLe' }[l];
  if (FONT) { const f = document.createElement('link'); f.rel = 'stylesheet'; f.href = `https://fonts.googleapis.com/css2?family=${FONT}&display=swap`; document.head.appendChild(f); }
}());
