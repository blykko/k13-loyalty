'use strict';
/**
 * Comptabilité K13 : registre (recettes, dépenses, virements), synchro Stripe, miroir Google Sheet,
 * récap mensuel. Ne connaît ni Discord ni Express : dépendances injectées.
 *
 * deps : store (ledger-store), stripe (client Stripe ou null), isJersey(payment_intent) → bool,
 *        sheet ({ write(all) } ou null), files (stockage privé des justificatifs), notifier ({ recap(summary) } ou null),
 *        stripeSince (date « YYYY-MM-DD » de début de la synchro), now
 */
const T = require('../time');
const { DEPENSES, MANUAL_RECETTES, RECETTES } = require('./categories');
const { syncStripe } = require('./stripe-sync');
const { monthSummary, yearSummary } = require('./summary');

class ComptaError extends Error {}
const str = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

// « 12,50 », « 12.5 », « 1 200 € » → centimes (strictement positif)
function parseAmount(v) {
  const n = Number(String(v ?? '').replace(/[\s €]/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) throw new ComptaError('Montant invalide (ex. 12,50).');
  return Math.round(n * 100);
}
function parseDay(v, today) {
  const s = String(v ?? '').trim();
  if (!s) return today;
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/) || null;
  const iso = m ? `${m[3] ? (m[3].length === 2 ? `20${m[3]}` : m[3]) : today.slice(0, 4)}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : (/^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);
  const t = iso ? new Date(`${iso}T00:00:00Z`) : null;
  if (!t || Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== iso) throw new ComptaError('Date invalide (JJ/MM/AAAA).');
  if (iso > today) throw new ComptaError('Date dans le futur.');
  return iso;
}
const shiftMonth = (m, n) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7);

function createComptaService({ store, stripe = null, isJersey = () => false, sheet = null, files = null, notifier = null, stripeSince = null, now = () => new Date() }) {
  const today = () => T.parisDate(now());
  let syncing = Promise.resolve();
  // Miroir Sheet : les écritures sont mises en file (jamais deux réécritures en même temps)
  const mirror = () => {
    if (!sheet) return Promise.resolve(false);
    syncing = syncing.then(() => sheet.write(store.all())).then(() => true, e => { console.warn('[Compta] Google Sheet :', e.message); return false; });
    return syncing;
  };

  return {
    mirror,

    async addDepense({ amount, category, label, date, receipt = null, by = null }) {
      if (!DEPENSES[category]) throw new ComptaError('Catégorie inconnue.');
      const cents = parseAmount(amount);
      const desc = str(label, 200);
      if (!desc) throw new ComptaError('Description manquante.');
      const day = parseDay(date, today());
      const file = receipt && files ? await files.saveImage(`justif-${day}`, receipt, { allowPdf: true }) : null;
      const e = store.add({ date: day, kind: 'depense', category, label: desc, gross_cents: cents, net_cents: cents, receipt: file, created_by: by });
      await mirror();
      return e;
    },
    async addRecette({ amount, category, label, date, by = null }) {
      if (!MANUAL_RECETTES.includes(category)) throw new ComptaError(RECETTES[category] ? 'Les ventes Stripe sont ajoutées automatiquement.' : 'Catégorie inconnue.');
      const cents = parseAmount(amount);
      const desc = str(label, 200);
      if (!desc) throw new ComptaError('Description manquante.');
      const e = store.add({ date: parseDay(date, today()), kind: 'recette', category, label: desc, gross_cents: cents, net_cents: cents, created_by: by });
      await mirror();
      return e;
    },
    async remove(id) {
      const e = store.get(id);
      if (!e) throw new ComptaError('Opération introuvable.');
      if (e.source === 'stripe') throw new ComptaError('Les opérations Stripe ne se suppriment pas (corrige dans Stripe).');
      store.remove(id);
      if (e.receipt && files) await files.remove(e.receipt).catch(() => {});
      await mirror();
      return e;
    },

    async syncStripe() {
      if (!stripe) return 0;
      const last = store.meta('stripe_since');
      // Reprend 2 jours avant la dernière synchro (mouvements disponibles en retard) ; doublons ignorés
      const fromDay = last || stripeSince || `${today().slice(0, 4)}-01-01`;
      const since = Math.floor(Date.parse(`${fromDay}T00:00:00Z`) / 1000) - 2 * 86400;
      const added = await syncStripe({ stripe, store, since, isJersey });
      store.setMeta('stripe_since', today());
      if (added) await mirror();
      return added;
    },

    month: (month = today().slice(0, 7)) => monthSummary(store.all(), month),
    year: (year = today().slice(0, 4)) => yearSummary(store.all(), year),
    all: () => store.all(),
    recent: n => store.recent(n),
    readReceipt: name => files.read(name),
    contentType: name => files.contentType(name),

    // Toutes les heures : synchro Stripe ; le 1er du mois à partir de l'heure choisie, récap du mois précédent
    async tick({ recapHour = 9 } = {}) {
      const done = {};
      try { done.stripe = await this.syncStripe(); } catch (e) { console.warn('[Compta] Stripe :', e.message); }
      const prev = shiftMonth(today().slice(0, 7), -1);
      if (notifier && today().endsWith('-01') && T.parisHour(now()) >= recapHour && store.meta('recap_sent') !== prev) {
        await notifier.recap(monthSummary(store.all(), prev));
        store.setMeta('recap_sent', prev);
        done.recap = prev;
      }
      return done;
    },
  };
}

module.exports = { createComptaService, ComptaError, parseAmount, parseDay };
