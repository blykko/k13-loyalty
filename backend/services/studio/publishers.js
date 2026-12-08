'use strict';
/**
 * Publication sans frais :
 *  - X : pas d'API (payante depuis 2026). On fabrique un lien « intent » qui ouvre X sur le compte
 *    connecté avec le texte déjà rempli ; le CM ajoute l'affiche et poste.
 *  - Instagram : API Graph de Meta (gratuite). Compte pro relié à une page Facebook.
 *    L'image doit être accessible publiquement (URL du site fidélité).
 */
const fetch = require('node-fetch');

const xIntentUrl = text => `https://x.com/intent/post?text=${encodeURIComponent(text)}`;

function createInstagramPublisher({ userId, accessToken, version = 'v21.0', http = fetch }) {
  const api = `https://graph.facebook.com/${version}/${userId}`;
  async function call(path, params) {
    const res = await http(`${api}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...params, access_token: accessToken }).toString(),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(`Instagram : ${data.error?.message || res.status}`);
    return data;
  }
  return {
    // 1) conteneur média, 2) publication. Renvoie l'id du post Instagram.
    async publish({ imageUrl, caption }) {
      const container = await call('/media', { image_url: imageUrl, caption });
      const post = await call('/media_publish', { creation_id: container.id });
      return { id: post.id };
    },
  };
}

module.exports = { xIntentUrl, createInstagramPublisher };
