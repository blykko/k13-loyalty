'use strict';
const test = require('node:test');
const assert = require('node:assert');
// Base de test à part (les routes chargent la base dès le require)
{ const fs = require('fs'), os = require('os'), path = require('path'); process.env.K13_DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'k13-auth-')), 'k13.db'); }


// Connexion Google : profil lu via l'API OpenID (fetch simulé)
test('google : configuration, URL de connexion, lecture du profil', async () => {
  process.env.GOOGLE_CLIENT_ID = 'cid'; process.env.GOOGLE_CLIENT_SECRET = 'sec'; process.env.SITE_URL = 'https://dev.loyalty.k13-esport.com';
  const g = require('../backend/services/google');
  assert.ok(g.configured());
  const u = new URL(g.authUrl('st'));
  assert.equal(u.searchParams.get('redirect_uri'), 'https://dev.loyalty.k13-esport.com/auth/google/callback');
  assert.equal(u.searchParams.get('scope'), 'openid email profile');
  const f0 = global.fetch;
  global.fetch = async url => (String(url).includes('token')
    ? { ok: true, status: 200, json: async () => ({ access_token: 'at' }) }
    : { ok: true, status: 200, json: async () => ({ sub: '123', given_name: 'Léa', email: 'LEA@x.fr', email_verified: true, picture: 'https://p' }) });
  const p = await g.profile('code');
  global.fetch = f0;
  assert.deepEqual([p.id, p.name, p.email, p.picture], ['123', 'Léa', 'lea@x.fr', 'https://p']);
  delete process.env.GOOGLE_CLIENT_ID;
  assert.ok(!g.configured());
});

test('state OAuth signé : accepté sans la session (retour dans un autre navigateur), refusé si falsifié ou trop vieux', async () => {
  const express = require('express');
  process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret';
  const app = express();
  app.use((req, _res, next) => { req.session = { save: cb => cb && cb() }; next(); });
  app.use('/auth', require('../backend/routes/auth'));
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const old = process.env.DISCORD_CLIENT_ID, oldR = process.env.DISCORD_REDIRECT_URI, env = process.env.NODE_ENV;
    process.env.DISCORD_CLIENT_ID = 'x'; process.env.DISCORD_REDIRECT_URI = 'http://x/cb'; process.env.NODE_ENV = 'production';
    const r = await fetch(`${base}/auth/discord`, { redirect: 'manual' });
    const state = new URL(r.headers.get('location')).searchParams.get('state');
    // nouveau navigateur : pas de session, state valide → on passe la vérification (l'échange du code échoue ensuite, sans « session expirée »)
    const ok = await fetch(`${base}/auth/discord/callback?code=c&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
    assert.ok(!/state_mismatch/.test(ok.headers.get('location') || ''), 'state signé accepté');
    assert.equal(ok.headers.get('location'), '/auth/discord?retry=1', 'premier échec : nouvel essai automatique');
    const r2 = await fetch(`${base}/auth/discord?retry=1`, { redirect: 'manual' });
    const u2 = new URL(r2.headers.get('location'));
    assert.equal(u2.searchParams.get('prompt'), 'none', 'nouvel essai sans écran d\'autorisation');
    const st2 = u2.searchParams.get('state');
    const ko = await fetch(`${base}/auth/discord/callback?code=c&state=${encodeURIComponent(st2)}`, { redirect: 'manual' });
    assert.match(ko.headers.get('location'), /^\/\?error=discord_login_failed&why=/, 'second échec : erreur avec la raison');
    const bad = await fetch(`${base}/auth/discord/callback?code=c&state=${encodeURIComponent(state.slice(0, -2) + 'zz')}`, { redirect: 'manual' });
    assert.match(bad.headers.get('location'), /state_mismatch/, 'state falsifié refusé');
    const vieux = (Date.now() - 20 * 60e3).toString(36) + '.' + state.split('.')[1] + '.' + state.split('.')[2];
    const v = await fetch(`${base}/auth/discord/callback?code=c&state=${encodeURIComponent(vieux)}`, { redirect: 'manual' });
    assert.match(v.headers.get('location'), /state_mismatch/, 'state trop vieux refusé');
    process.env.DISCORD_CLIENT_ID = old ?? ''; process.env.DISCORD_REDIRECT_URI = oldR ?? ''; process.env.NODE_ENV = env;
  } finally { srv.close(); }
});

test('connexion Discord alors qu\'on est déjà connecté : retour direct au jeu, sans repasser par Discord', async () => {
  const db = require('../backend/models/db');
  await db.initDb();
  db.dbRun("INSERT INTO users (username, discord_id) VALUES ('avecDiscord', 'd1')");
  db.dbRun("INSERT INTO users (username) VALUES ('sansDiscord')");
  const withD = db.dbGet("SELECT id FROM users WHERE username='avecDiscord'").id, noD = db.dbGet("SELECT id FROM users WHERE username='sansDiscord'").id;
  const express = require('express');
  process.env.SESSION_SECRET = process.env.SESSION_SECRET || 'test-secret';
  let who = null;
  const app = express();
  app.use((req, _res, next) => { req.session = { userId: who, save: cb => cb && cb() }; next(); });
  app.use('/auth', require('../backend/routes/auth'));
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const old = process.env.DISCORD_CLIENT_ID, oldR = process.env.DISCORD_REDIRECT_URI;
  process.env.DISCORD_CLIENT_ID = 'x'; process.env.DISCORD_REDIRECT_URI = 'http://x/cb';
  try {
    who = withD;
    const a = await fetch(`${base}/auth/discord`, { redirect: 'manual' });
    assert.equal(a.headers.get('location'), '/', 'session valide : directement dans le jeu');
    who = noD;
    const b = await fetch(`${base}/auth/discord`, { redirect: 'manual' });
    assert.match(b.headers.get('location'), /discord\.com/, 'compte sans Discord : il vient le lier');
    who = null;
    const c = await fetch(`${base}/auth/discord`, { redirect: 'manual' });
    assert.match(c.headers.get('location'), /discord\.com/, 'pas connecté : connexion Discord normale');
    const me = await (await fetch(`${base}/auth/me`)).json();
    assert.equal(me.ok, false); assert.ok(me.env, 'la réponse « pas connecté » se distingue d\'une erreur réseau');
  } finally { srv.close(); process.env.DISCORD_CLIENT_ID = old ?? ''; process.env.DISCORD_REDIRECT_URI = oldR ?? ''; }
});

test('base corrompue (« memory access out of bounds ») : le serveur redémarre sans réécrire le fichier', () => {
  const { spawnSync } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'k13-crash-')), file = path.join(dir, 'k13.db');
  // Variante plus directe : on remplace exec par une fonction qui lève l'erreur wasm
  const code2 = `
    process.env.K13_DB_PATH = ${JSON.stringify(file)};
    const m = require(${JSON.stringify(path.join(__dirname, '../backend/models/db'))});
    m.initDb().then(db => {
      m.dbRun("INSERT INTO app_settings (key, value) VALUES ('avant', '1')");
      m.dbFlush();
      console.log('SIZE', require('fs').statSync(${JSON.stringify(file)}).size, require('fs').statSync(${JSON.stringify(file)}).mtimeMs);
      const boom = () => { const e = new Error('memory access out of bounds'); e.name = 'RuntimeError'; throw e; };
      db.exec = boom; db.run = boom; db.export = boom;
      try { m.dbGet('SELECT 1'); } catch (e) { console.log('ERR1', e.message); }
      try { m.dbGet('SELECT 1'); } catch (e) { console.log('ERR2', e.message); }
      try { m.dbFlush(); console.log('FLUSH ignoré'); } catch (e) { console.log('FLUSH ERR', e.message); }
      setTimeout(() => console.log('TOUJOURS VIVANT'), 3000);
    });`;
  const r = spawnSync(process.execPath, ['-e', code2], { encoding: 'utf8', timeout: 15000 });
  const out = r.stdout + r.stderr;
  assert.equal(r.status, 1, `le processus s'arrête pour que Docker le relance\n${out}`);
  assert.match(out, /Mémoire de la base corrompue/);
  assert.match(out, /ERR2 Base en cours de redémarrage/);
  assert.match(out, /FLUSH ignoré/);
  assert.doesNotMatch(out, /TOUJOURS VIVANT/);
  const [, size, mtime] = out.match(/SIZE (\d+) ([\d.]+)/);
  assert.equal(fs.statSync(file).size, Number(size)); assert.equal(fs.statSync(file).mtimeMs, Number(mtime), 'fichier intact');
});
