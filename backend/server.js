'use strict';
require('dotenv').config();
// Journal du serveur visible dans l'admin (onglet Serveur) : à installer avant tout le reste
require('./services/server-monitor').install();

const express = require('express');
const session = require('express-session');
const path    = require('path');
const { initDb, dbGet, dbRun, dbFlush, dbBackup } = require('./models/db');
const discordBot = require('./services/discord-bot');

const PUBLIC = path.join(__dirname, '../frontend/public');
const isProduction = process.env.NODE_ENV === 'production';
const SESSION_TTL = 30 * 24 * 3600; // secondes : 30 jours, prolongés à chaque visite (plus besoin de se reconnecter chaque semaine)

const app = express();
app.disable('x-powered-by');
// Derrière un reverse proxy (nginx, Traefik…) : nécessaire pour que le cookie
// "secure" soit posé en HTTPS, sinon la session est perdue après l'OAuth.
if (isProduction) app.set('trust proxy', 1);
// Webhook Stripe : corps brut obligatoire pour vérifier la signature (express.json l'ignore ensuite)
app.use('/api/shop/webhook', express.raw({ type: '*/*', limit: '1mb' }));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// ── Session store SQLite ────────────────────────────────────────────────────────
// dbGet/dbRun ne fonctionnent qu'après initDb() — les routes sont donc
// enregistrées DANS le .then() ci-dessous.
const now = () => Math.floor(Date.now() / 1000);
class SQLiteStore extends session.Store {
  get(sid, cb) {
    try {
      const row = dbGet('SELECT data FROM sessions WHERE sid=? AND expire>?', [sid, now()]);
      cb(null, row ? JSON.parse(row.data) : null);
    } catch (e) {
      console.error('[Session.get]', e.message);
      cb(null, null);
    }
  }
  set(sid, sess, cb) {
    try {
      dbRun('INSERT OR REPLACE INTO sessions (sid,data,expire) VALUES (?,?,?)', [sid, JSON.stringify(sess), now() + SESSION_TTL]);
      cb(null);
    } catch (e) {
      console.error('[Session.set]', e.message);
      cb(e);
    }
  }
  destroy(sid, cb) {
    try { dbRun('DELETE FROM sessions WHERE sid=?', [sid]); } catch {}
    cb(null);
  }
  // Prolonge la session sans la réécrire (au plus une fois par heure)
  touch(sid, sess, cb) {
    try { dbRun('UPDATE sessions SET expire=? WHERE sid=? AND expire<?', [now() + SESSION_TTL, sid, now() + SESSION_TTL - 3600]); } catch {}
    cb(null);
  }
}

app.use(session({
  store:             new SQLiteStore(),
  secret:            process.env.SESSION_SECRET || 'dev-secret-k13-v4',
  resave:            false,
  saveUninitialized: false,
  rolling:           true,
  cookie: {
    secure:   isProduction,
    httpOnly: true,
    maxAge:   SESSION_TTL * 1000,
    sameSite: 'lax',
  },
}));

// Variables indispensables : sans elles la connexion Discord échoue ("Invalid Form Body")
const missingEnv = ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET', 'DISCORD_REDIRECT_URI', 'SESSION_SECRET'].filter(k => !process.env[k]);
if (missingEnv.length) console.warn(`⚠️  Variables d'environnement manquantes : ${missingEnv.join(', ')} (fichier .env non chargé ?)`);
if (isProduction && !process.env.SESSION_SECRET) console.warn('⚠️  SESSION_SECRET non défini : sessions non sécurisées !');

const PORT = process.env.PORT || 3000;

initDb().then(() => {
  setInterval(() => { try { dbRun('DELETE FROM sessions WHERE expire<?', [now()]); } catch {} }, 3600000);

  const ouverture = require('./services/ouverture');
  try { require('./services/tycoon-reset').logoutOnClose(); } catch (e) { console.warn('[Fermeture]', e.message); }
  // index.html jamais mis en cache pour que /auth/me soit toujours rappelé après l'OAuth
  const sendIndex = (req, res) => {
    // Lien de parrainage : /?ref=CODE (gardé en session jusqu'à l'inscription)
    if (typeof req.query.ref === 'string' && /^[A-Za-z0-9]{6}$/.test(req.query.ref) && !req.session.userId) req.session.ref = req.query.ref.toUpperCase();
    res.setHeader('Cache-Control', 'no-store');
    if (ouverture.closed(req)) return res.type('html').send(ouverture.page()); // compte à rebours jusqu'à l'ouverture
    res.sendFile(path.join(PUBLIC, 'index.html'));
  };
  app.get('/', sendIndex);
  app.get('/leaderboard', (_, res) => res.sendFile(path.join(PUBLIC, 'leaderboard.html')));
  // Studio : lien signé « Poster sur X » → x.com avec le texte validé déjà rempli
  // Page de partage : sur téléphone, « Partager » envoie l'affiche ET le texte à l'appli X ; sur PC, copier l'affiche puis Ctrl+V dans X
  app.get('/studio/x/:id/:sig', (req, res) => {
    const studio = require('./services/studio');
    if (req.query.direct) {
      const url = studio.xRedirect(Number(req.params.id), req.params.sig);
      return url ? res.redirect(302, url) : res.status(404).send('Lien invalide ou post refusé.');
    }
    const p = studio.xShare(Number(req.params.id), req.params.sig);
    if (!p) return res.status(404).send('Lien invalide ou post refusé.');
    res.setHeader('Cache-Control', 'no-store');
    res.type('html').send(require('./services/studio/share-page')(p));
  });
  // Jeu seul pour l'app mobile (Capacitor charge cette page) : même jeu que le site, sans le site K13 autour
  app.get(['/app', '/app/'], (req, res) => {
    try { require('./services/app-page').page(PUBLIC, req, res); }
    catch (e) { console.error('[App] page', e); res.status(500).send('Erreur'); }
  });
  app.get('/app/b/:name', (req, res) => {
    try { require('./services/app-page').bundle(PUBLIC, req, res); }
    catch (e) { console.error('[App] fichier', e); res.status(500).end(); }
  });
  app.get('/app/confidentialite', (req, res) => res.type('html').send(require('./services/app-page').legal('privacy')));
  app.get('/app/conditions', (req, res) => res.type('html').send(require('./services/app-page').legal('terms')));
  app.get('/app/aide', (req, res) => res.type('html').send(require('./services/app-page').legal('help')));
  // ads.txt exigé par Google pour les pubs récompensées du Tycoon (identifiant réglé dans l'admin)
  app.get('/ads.txt', (req, res) => {
    const cl = (require('./services/tycoon').settings().ads || {}).client || '';
    res.type('text/plain').send(cl ? `google.com, ${cl.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n` : '');
  });
  // app-ads.txt : même chose pour l'app (AdMob vérifie qu'on est bien l'éditeur ; identifiant public)
  app.get('/app-ads.txt', (req, res) => {
    const id = /pub-\d{10,20}/.exec(process.env.ADMOB_IOS_REWARDED || 'ca-app-pub-9959280082054448');
    res.type('text/plain').send(id ? `google.com, ${id[0]}, DIRECT, f08c47fec0942fa0\n` : '');
  });
  // JS/CSS/HTML : le navigateur revalide à chaque chargement (ETag → 304 si inchangé),
  // sinon après une mise à jour il mélange une page neuve avec un ancien script.
  // Images : cache 1 jour.
  app.use(express.static(PUBLIC, {
    index: false,
    setHeaders: (res, file) => {
      res.setHeader('Cache-Control', /[\\/]lang[\\/]\w+\.js$/.test(file) && res.req.query.v ? 'public, max-age=31536000, immutable' : /\.(js|css|html)$/.test(file) ? 'no-cache' : (isProduction ? 'public, max-age=86400' : 'no-cache'));
    },
  }));
  app.use('/auth',      require('./routes/auth'));
  app.use('/api/user',  require('./routes/user'));
  app.use('/api/admin', require('./routes/admin'));
  app.use('/api/shop',  require('./routes/shop'));
  app.use('/api/app',   require('./routes/app'));
  // Erreurs vues chez les joueurs (js/errlog.js) : écrites dans le journal, préfixe [Client]
  const errRate = new Map();
  app.post('/api/client-errors', (req, res) => {
    const ip = req.ip || '', now = Date.now(), r = errRate.get(ip) || { n: 0, t: now };
    if (now - r.t > 600000) { r.n = 0; r.t = now; }
    r.n++; errRate.set(ip, r);
    if (errRate.size > 5000) errRate.clear();
    if (r.n > 60) return res.status(429).json({ ok: false });
    const list = Array.isArray(req.body?.errors) ? req.body.errors.slice(0, 10) : [];
    const who = req.session?.userId ? `user ${req.session.userId}` : 'non connecté';
    const c = (v, n) => String(v == null ? '' : v).replace(/[\r\n]+/g, ' ⏎ ').slice(0, n);
    for (const e of list) {
      console.warn(`[Client] ${who} · ${c(e.kind, 20)} · ${c(e.msg, 300)} · page ${c(e.page, 120)} · ${c(e.t, 8)} s après ouverture · ${e.online === false ? 'HORS LIGNE · ' : ''}${c(e.vis, 10)}${e.pwa ? ' · appli' : ''} · ${c(e.ua, 180)}${e.detail ? ` · ${c(e.detail, 700)}` : ''}`);
    }
    res.json({ ok: true });
  });
  app.use('/api', (_, res) => res.status(404).json({ ok: false, message: 'Route inconnue.' }));

  app.get('/admin*', (_, res) => res.sendFile(path.join(PUBLIC, 'admin.html')));
  app.get('*', sendIndex);

  // Erreurs non gérées (JSON invalide, fichier trop gros…)
  app.use((err, req, res, _next) => {
    console.error('[Erreur]', req.method, req.path, err.message);
    const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
    res.status(status).json({ ok: false, message: err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop lourd (8 Mo max).' : 'Erreur serveur.' });
  });

  // Sauvegarde de la base au démarrage puis toutes les 6 h (un fichier par jour)
  const backup = () => { try { console.log('[Backup]', dbBackup()); } catch (e) { console.error('[Backup] échec :', e.message); } };
  setTimeout(backup, 10_000);
  setInterval(backup, 6 * 3600_000);

  discordBot.startBot();

  // Commandes de maillots : relance des étapes restées en échec (Sheet, rôle, message staff),
  // une fois le bot connecté
  const jerseys = require('./services/jerseys');
  jerseys.logStatus();
  require('./services/studio').logStatus();
  require('./services/studio').startScheduler();
  // Planning des compétitions : publication automatique du lundi
  require('./services/planning').logStatus();
  require('./services/planning').startScheduler();
  // Rapports sponsors : statistiques quotidiennes, rapport le 1er du mois
  require('./services/sponsors').logStatus();
  require('./services/sponsors').startScheduler();
  // Rappels de fin de contrat (J-60, J-30, J-7, J-0)
  require('./services/contracts').logStatus();
  require('./services/contracts').startScheduler();
  // Comptabilité : synchro Stripe, récap mensuel
  require('./services/compta').logStatus();
  require('./services/compta').startScheduler();
  // Idées de contenu : digest du lundi dans le salon comm
  require('./services/ideas').logStatus();
  require('./services/ideas').startScheduler();
  setTimeout(() => jerseys.get()?.retryUnfinished().catch(e => console.warn('[Maillots] relance :', e.message)), 30_000);

  const server = app.listen(PORT, () => {
    console.log(`\n🎮 K13 Loyalty  →  http://localhost:${PORT}`);
    console.log(`   Admin        →  http://localhost:${PORT}/admin\n`);
  });

  // Arrêt propre (docker stop) : enregistre le vocal en cours et écrit la base sur disque
  const shutdown = sig => {
    console.log(`[${sig}] Arrêt…`);
    try { discordBot.stopBot(); } catch {}
    try { dbFlush(); } catch (e) { console.error('DB flush failed:', e); }
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  // Une promesse rejetée non gérée (API Discord/Twitch indisponible…) ne doit pas arrêter le site
  process.on('unhandledRejection', e => console.error('[Erreur non gérée]', e?.stack || e));
  // Exception vraiment inattendue : on sauvegarde la base puis on quitte proprement ;
  // Docker relance le conteneur (restart: unless-stopped)
  process.on('uncaughtException', e => {
    console.error('[Exception fatale]', e?.stack || e);
    try { dbFlush(); } catch {}
    process.exit(1);
  });
}).catch(e => { console.error('DB init failed:', e); process.exit(1); });
