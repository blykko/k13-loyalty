'use strict';
/**
 * Petit client de l'API Stripe (sans SDK) : GET et POST en x-www-form-urlencoded.
 * Les objets imbriqués sont encodés à la façon de Stripe : line_items[0][price_data][currency]=eur
 */
const fetch = require('node-fetch');

// { a: { b: 1 }, c: [ 'x' ] } → a[b]=1&c[0]=x (les valeurs null / undefined sont ignorées)
function toForm(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object') toForm(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

function createStripeApi({ key = process.env.STRIPE_SECRET_KEY, http = fetch } = {}) {
  async function request(method, path, params) {
    if (!key) throw new Error('STRIPE_SECRET_KEY non configuré');
    const form = params ? toForm(params).toString() : '';
    const url = `https://api.stripe.com/v1${path}${method === 'GET' && form ? `?${form}` : ''}`;
    const res = await http(url, {
      method,
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: method === 'GET' ? undefined : form,
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || `Erreur Stripe ${res.status}`);
    return data;
  }
  return {
    get:  (path, query) => request('GET', path, query),
    post: (path, params) => request('POST', path, params),
  };
}

module.exports = { createStripeApi, toForm };
