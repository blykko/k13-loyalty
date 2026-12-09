'use strict';
/**
 * Onglet « Serveur » de l'admin : journal du serveur (console capturée, gardé sur disque pour survivre aux
 * redémarrages), état de la machine et des modules, sauvegardes, redémarrage.
 * Aucun accès au système hôte : tout est lu depuis le conteneur.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const util = require('util');

const DATA = path.join(__dirname, '../../data');
const LOG_DIR = path.join(DATA, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'k13.log');
const MAX_LINES = 3000, MAX_FILE = 5 * 1024 * 1024;
const startedAt = new Date();

let seq = 0;
const lines = [];
let installed = false;

// "[Studio] message" → module « Studio »
const moduleOf = text => (text.match(/^\s*\[([^\]]{1,40})\]/)?.[1] || '').trim();
const LEVELS = { log: 'info', info: 'info', warn: 'warn', error: 'error' };

function push(level, text, at = new Date(), persist = true) {
  const entry = { id: ++seq, at: at.toISOString(), level, module: moduleOf(text), text: text.slice(0, 4000) };
  lines.push(entry);
  if (lines.length > MAX_LINES) lines.splice(0, lines.length - MAX_LINES);
  if (persist) {
    try {
      fs.mkdirSync(LOG_DIR, { recursive: true });
      if (fs.existsSync(LOG_FILE) && fs.statSync(LOG_FILE).size > MAX_FILE) fs.renameSync(LOG_FILE, `${LOG_FILE}.1`);
      fs.appendFileSync(LOG_FILE, `${JSON.stringify({ at: entry.at, level, text: entry.text })}\n`);
    } catch {}
  }
  return entry;
}

// Recharge la fin du journal précédent (utile pour voir pourquoi le serveur a redémarré)
function preload() {
  try {
    const raw = fs.readFileSync(LOG_FILE, 'utf8').trim().split('\n').slice(-1000);
    for (const l of raw) { try { const j = JSON.parse(l); push(j.level, j.text, new Date(j.at), false); } catch {} }
    if (raw.length) push('info', `[Serveur] ──── Redémarrage (${raw.length} lignes du journal précédent ci-dessus) ────`, startedAt, false);
  } catch {}
}

// Capture console.log / info / warn / error sans changer l'affichage (docker logs fonctionne toujours)
function install() {
  if (installed) return;
  installed = true;
  preload();
  for (const [fn, level] of Object.entries(LEVELS)) {
    const orig = console[fn].bind(console);
    console[fn] = (...args) => {
      orig(...args);
      try { push(level, util.format(...args)); } catch {}
    };
  }
}

function logs({ since = 0, level = '', module = '', q = '', limit = 500 } = {}) {
  const ql = String(q || '').toLowerCase();
  const order = { info: 0, warn: 1, error: 2 };
  const out = lines.filter(l => l.id > since
    && (!level || order[l.level] >= order[level])
    && (!module || l.module === module)
    && (!ql || l.text.toLowerCase().includes(ql)));
  return { lines: out.slice(-limit), last: seq, modules: [...new Set(lines.map(l => l.module).filter(Boolean))].sort() };
}

function version() {
  try {
    const [hash, subject, date] = fs.readFileSync(path.join(__dirname, '../../VERSION'), 'utf8').trim().split('|');
    return { hash, subject, date };
  } catch { return null; }
}

function disk() {
  try {
    const s = fs.statfsSync(fs.existsSync(DATA) ? DATA : '/');
    return { total: s.blocks * s.bsize, free: s.bavail * s.bsize };
  } catch { return null; }
}
const size = f => { try { return fs.statSync(f).size; } catch { return 0; } };

function backups() {
  const dir = path.join(DATA, 'backups');
  try {
    return fs.readdirSync(dir).filter(f => /^k13-.*\.db$/.test(f)).map(f => {
      const st = fs.statSync(path.join(dir, f));
      return { name: f, size: st.size, at: st.mtime.toISOString() };
    }).sort((a, b) => b.at.localeCompare(a.at));
  } catch { return []; }
}
function backupPath(name) {
  if (!/^k13-[\w.-]+\.db$/.test(name)) return null;
  const f = path.join(DATA, 'backups', name);
  return fs.existsSync(f) ? f : null;
}

// État des modules : actif ou non, et ce qu'il manque
function modules() {
  const env = k => !!process.env[k];
  const mod = (name, file, need) => {
    let on = false;
    try { on = !!require(file).isEnabled(); } catch {}
    return { name, on, need: on ? '' : need };
  };
  const client = require('./discord-bot').getClient();
  const ready = !!client?.isReady();
  return [
    { name: 'Bot Discord', on: ready, need: ready ? '' : (env('DISCORD_BOT_TOKEN') ? 'non connecté (token ou intents)' : 'DISCORD_BOT_TOKEN'), detail: ready ? `${client.user.tag} · ping ${Math.round(client.ws.ping)} ms` : '' },
    mod('Communauté (accueil, grinders, pronos)', './community', 'DISCORD_GUILD_ID (ou COMMUNITY_ENABLED=0)'),
    mod('Commandes maillots', './jerseys', 'STRIPE_SECRET_KEY + STRIPE_WEBHOOK_SECRET'),
    mod('Studio de publication', './studio', 'STUDIO_CHANNEL_ID'),
    mod('Planning des compétitions', './planning', 'PLANNING_CHANNEL_ID'),
    mod('Rapports sponsors', './sponsors', 'SPONSOR_REPORT_CHANNEL_ID'),
    mod('Rappels de contrats', './contracts', 'CONTRACTS_CHANNEL_ID'),
    mod('Compta', './compta', 'COMPTA_CHANNEL_ID'),
    mod('Idées de contenu', './ideas', 'IDEAS_CHANNEL_ID'),
    { name: 'Stripe (codes promo)', on: (() => { try { return require('./stripe').isStripeConfigured(); } catch { return false; } })(), need: 'STRIPE_SECRET_KEY' },
    { name: 'StreamElements', on: (() => { try { return require('./streamelements').isConfigured(); } catch { return false; } })(), need: 'STREAMELEMENTS_JWT + STREAMELEMENTS_CHANNEL_ID' },
    { name: 'Twitch', on: env('TWITCH_CLIENT_ID') && env('TWITCH_CLIENT_SECRET'), need: 'TWITCH_CLIENT_ID + TWITCH_CLIENT_SECRET' },
  ];
}

function status() {
  const mem = process.memoryUsage();
  const day = Date.now() - 86400e3;
  const recent = lines.filter(l => new Date(l.at) >= day);
  return {
    version: version(), node: process.version, startedAt: startedAt.toISOString(), uptime: Math.round(process.uptime()),
    memory: { process: mem.rss, heap: mem.heapUsed, total: os.totalmem(), free: os.freemem() },
    load: os.loadavg(), cpus: os.cpus().length, disk: disk(),
    db: { size: size(path.join(DATA, 'k13.db')) }, logFile: size(LOG_FILE),
    errors24h: recent.filter(l => l.level === 'error').length, warnings24h: recent.filter(l => l.level === 'warn').length,
    lastError: [...lines].reverse().find(l => l.level === 'error') || null,
    backups: backups().slice(0, 30), modules: modules(),
  };
}

// Redémarrage : arrêt propre (base écrite sur disque) ; Docker relance le conteneur (restart: unless-stopped)
function restart(by = 'admin') {
  console.warn(`[Serveur] Redémarrage demandé depuis l'admin (${by})`);
  setTimeout(() => process.kill(process.pid, 'SIGTERM'), 800);
}

module.exports = { install, logs, status, backups, backupPath, restart, push };
