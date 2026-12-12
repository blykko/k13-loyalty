'use strict';
const test = require('node:test');
const assert = require('node:assert');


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
