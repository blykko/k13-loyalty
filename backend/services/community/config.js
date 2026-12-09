'use strict';
/**
 * Réglages et textes du module Communauté, modifiables depuis l'admin.
 * Stockés dans app_settings ; seules les valeurs modifiées sont enregistrées, le reste vient de defaults.js.
 */
const { SETTINGS, TEXTS, COMMAND_LABELS } = require('./defaults');

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
function merge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) if (k in base) out[k] = merge(base[k], v);
  return out;
}
// Fusion pour l'enregistrement : ajoute aussi les clés absentes de la base
function assign(base, over) {
  if (!isObj(base) || !isObj(over)) return over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = assign(base[k], v);
  return out;
}
const SNOWFLAKE = /^\d{15,21}$/;

// Nettoie une saisie de l'admin en suivant la forme des valeurs par défaut
function sanitize(base, input, path = '') {
  if (Array.isArray(base)) {
    if (!Array.isArray(input)) throw new Error(`${path} : liste attendue`);
    if (base.length && base.every(x => typeof x === 'number')) return input.map(Number).filter(Number.isFinite);
    const list = input.map(x => String(x).trim()).filter(Boolean).slice(0, 20);
    if (/(^roles\.|\.roles$)/.test(path)) return list.filter(x => SNOWFLAKE.test(x));
    return list;
  }
  if (isObj(base)) {
    if (!isObj(input)) throw new Error(`${path} : objet attendu`);
    const out = {};
    for (const [k, v] of Object.entries(input)) if (k in base) out[k] = sanitize(base[k], v, path ? `${path}.${k}` : k);
    return out;
  }
  if (typeof base === 'boolean') return !!input;
  if (typeof base === 'number') {
    const n = Number(input);
    if (!Number.isFinite(n) || n < 0) throw new Error(`${path} : nombre positif attendu`);
    return n;
  }
  const s = String(input ?? '').trim();
  if (/^(channels|roles|categories)\./.test(path) && s && !SNOWFLAKE.test(s)) throw new Error(`${path} : ID Discord invalide`);
  return s;
}

function createConfig(store) {
  const KEY_S = 'community_settings', KEY_T = 'community_texts';
  return {
    settings() { return merge(SETTINGS, store.getKV(KEY_S) || {}); },
    saveSettings(input) {
      const clean = sanitize(SETTINGS, input);
      store.setKV(KEY_S, assign(store.getKV(KEY_S) || {}, clean));
      return this.settings();
    },
    resetSettings() { store.setKV(KEY_S, {}); return this.settings(); },

    // Textes : { key, label, group, vars, text, default, custom }
    texts() {
      const custom = store.getKV(KEY_T) || {};
      return Object.entries(TEXTS).map(([key, t]) => ({ key, label: t.label, group: t.group, vars: t.vars, default: t.text, text: custom[key] ?? t.text, custom: key in custom }));
    },
    text(key) {
      if (!TEXTS[key]) throw new Error(`Texte inconnu : ${key}`);
      return (store.getKV(KEY_T) || {})[key] ?? TEXTS[key].text;
    },
    saveText(key, value) {
      if (!TEXTS[key]) throw new Error(`Texte inconnu : ${key}`);
      const v = String(value ?? '');
      if (v.length > 4000) throw new Error('Texte trop long (4 000 caractères max).');
      const custom = store.getKV(KEY_T) || {};
      if (v === TEXTS[key].text) delete custom[key]; else custom[key] = v;
      store.setKV(KEY_T, custom);
    },
    resetText(key) {
      const custom = store.getKV(KEY_T) || {};
      delete custom[key];
      store.setKV(KEY_T, custom);
    },
    // Remplace {variable} ; les variables inconnues restent telles quelles
    render(key, vars = {}) {
      return this.text(key).replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
    },
    commandLabels: () => COMMAND_LABELS,
  };
}

module.exports = { createConfig, merge, sanitize };
