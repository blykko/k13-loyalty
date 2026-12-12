'use strict';
/**
 * Connexion avec Google (OpenID Connect) : pour ceux qui n'ont pas Discord.
 * Variables : GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET ; redirection = SITE_URL + /auth/google/callback
 * (à déclarer dans Google Cloud Console → Identifiants → ID client OAuth → URI de redirection autorisés).
 */
const configured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const redirectUri = () => `${String(process.env.SITE_URL || '').replace(/\/$/, '')}/auth/google/callback`;

function authUrl(state) {
  const q = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(), response_type: 'code',
    scope: 'openid email profile', state, prompt: 'select_account', access_type: 'online',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}
async function profile(code) {
  const t = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, code, grant_type: 'authorization_code', redirect_uri: redirectUri() }),
  });
  const tok = await t.json().catch(() => ({}));
  if (!t.ok || !tok.access_token) throw new Error(`Google : échange du code refusé (${t.status})`);
  const u = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tok.access_token}` } });
  const p = await u.json().catch(() => ({}));
  if (!u.ok || !p.sub) throw new Error(`Google : profil indisponible (${u.status})`);
  return { id: String(p.sub), name: p.given_name || p.name || 'Joueur', fullName: p.name || '', email: p.email_verified ? String(p.email || '').toLowerCase() : null, picture: p.picture || null };
}

module.exports = { configured, authUrl, profile, redirectUri };
