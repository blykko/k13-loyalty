'use strict';
/**
 * Authentification Google par compte de service (JWT signé RS256, sans SDK).
 * La clé JSON du compte de service reste sur le VPS, hors du repo :
 *   GOOGLE_SERVICE_ACCOUNT_FILE=/app/data/google-service-account.json
 * Le jeton d'accès (1 h) est gardé en mémoire et renouvelé 5 min avant expiration.
 */
const crypto = require('crypto');
const fs = require('fs');
const fetch = require('node-fetch');

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const b64url = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

function loadServiceAccount(file = process.env.GOOGLE_SERVICE_ACCOUNT_FILE) {
  if (!file) return null;
  const sa = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!sa.client_email || !sa.private_key) throw new Error('Fichier de compte de service Google invalide');
  return sa;
}

function signJwt(sa, scopes, now = Math.floor(Date.now() / 1000)) {
  const unsigned = `${b64url({ alg: 'RS256', typ: 'JWT' })}.${b64url({
    iss: sa.client_email, scope: scopes.join(' '), aud: TOKEN_URL, iat: now, exp: now + 3600,
  })}`;
  const signature = crypto.createSign('RSA-SHA256').update(unsigned).sign(sa.private_key).toString('base64url');
  return `${unsigned}.${signature}`;
}

function createGoogleAuth({ serviceAccount, scopes, http = fetch }) {
  let cached = { token: null, exp: 0 };
  return async function accessToken() {
    if (cached.token && Date.now() < cached.exp - 300_000) return cached.token;
    const res = await http(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signJwt(serviceAccount, scopes) }).toString(),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(`Google OAuth : ${data.error_description || data.error || res.status}`);
    cached = { token: data.access_token, exp: Date.now() + data.expires_in * 1000 };
    return cached.token;
  };
}

module.exports = { createGoogleAuth, loadServiceAccount, signJwt };
