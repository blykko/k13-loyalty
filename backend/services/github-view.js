'use strict';
/**
 * Onglet Serveur → « Code » : commits récents, version déployée par rapport à main, arborescence et lecture
 * des fichiers du dépôt GitHub (lecture seule, via l'API GitHub, avec cache pour rester sous les limites).
 * .env (optionnel) : GITHUB_REPO (défaut blykko/k13-loyalty), GITHUB_TOKEN (dépôt privé ou plus de requêtes).
 */
const fetch = require('node-fetch');

const repo = () => process.env.GITHUB_REPO || 'blykko/k13-loyalty';
const cache = new Map();

async function gh(path, ttl) {
  const key = path, hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.data;
  const res = await fetch(`https://api.github.com/repos/${repo()}${path}`, {
    headers: { 'User-Agent': 'k13-loyalty-admin', Accept: 'application/vnd.github+json', ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}) },
    timeout: 10000,
  });
  if (res.status === 403 || res.status === 429) {
    if (hit) return hit.data; // limite atteinte : on garde la dernière réponse
    throw new Error('Limite de l\'API GitHub atteinte, réessaie dans quelques minutes.');
  }
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  const data = await res.json();
  cache.set(key, { at: Date.now(), data });
  return data;
}

async function commits(deployed = null) {
  const list = await gh('/commits?sha=main&per_page=30', 120e3);
  const idx = deployed ? list.findIndex(c => c.sha.startsWith(deployed)) : -1;
  return {
    repo: repo(),
    behind: idx > 0 ? idx : idx === 0 ? 0 : null, // commits sur main pas encore en ligne
    commits: list.map((c, i) => ({
      sha: c.sha.slice(0, 7), url: c.html_url, date: c.commit.author?.date,
      author: c.commit.author?.name, title: c.commit.message.split('\n')[0], body: c.commit.message.split('\n').slice(1).join('\n').trim(),
      deployed: i === idx,
    })),
  };
}

async function tree() {
  const t = await gh('/git/trees/main?recursive=1', 600e3);
  return t.tree.filter(x => x.type === 'blob' && !/^(node_modules|package-lock\.json)/.test(x.path)).map(x => ({ path: x.path, size: x.size }));
}

async function file(path) {
  if (!/^[\w./ -]+$/.test(path) || path.includes('..')) throw new Error('Chemin invalide.');
  const f = await gh(`/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=main`, 600e3);
  if (f.type !== 'file') throw new Error('Ce n\'est pas un fichier.');
  if (f.size > 400e3) return { path, size: f.size, url: f.html_url, text: null, tooBig: true };
  const text = Buffer.from(f.content || '', 'base64').toString('utf8');
  return { path, size: f.size, url: f.html_url, text: /\0/.test(text) ? null : text, binary: /\0/.test(text) };
}

module.exports = { commits, tree, file, repo };
