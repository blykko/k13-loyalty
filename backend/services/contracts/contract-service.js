'use strict';
/**
 * Rappels de fin de contrat. Ne connaît ni Discord ni pdf-parse : dépendances injectées.
 *
 * deps : store (contract-store), readPdf(buffer) → texte (en mémoire), notifier ({ remind(contract, stage), askDate(contract) }),
 *        now
 *
 * Confidentialité : le texte du message et du PDF passe par parseContract puis est oublié. Rien n'est
 * journalisé ni stocké en dehors du nom, des dates et du lien.
 */
const { parseContract } = require('./contract-parser');
const T = require('../time');

class ContractError extends Error {}
const STAGES = [60, 30, 7, 0];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PDF = 15 * 1024 * 1024;

// « 31/08/2027 », « 31/08/27 », « 2027-08-31 » → « 2027-08-31 » (null si vide, erreur si invalide)
function parseDate(value) {
  const v = String(value ?? '').trim();
  if (!v) return null;
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  let iso = m ? v : null;
  if (!iso && (m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) {
    iso = `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  const t = iso ? new Date(`${iso}T00:00:00Z`) : null;
  if (!t || Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== iso) throw new ContractError(`Date invalide : « ${v} » (format JJ/MM/AAAA).`);
  return iso;
}
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const cleanName = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);

function createContractService({ store, readPdf = null, notifier = null, now = () => new Date() }) {
  const today = () => T.parisDate(now());
  const get = id => store.get(id) || (() => { throw new ContractError('Contrat introuvable.'); })();
  const view = c => c && ({ ...c, daysLeft: c.end_date ? daysBetween(today(), c.end_date) : null });

  return {
    STAGES,
    view,

    /**
     * Nouveau message dans le salon des contrats. Le texte et les pièces jointes sont lus ici, en mémoire,
     * et seuls le nom, les dates et le lien sont conservés.
     * @param msg { id, url, content, attachments: [{ name, size, load: () => Promise<Buffer> }] }
     */
    async ingest(msg) {
      if (store.byMessage(msg.id)) return { contract: null, skipped: 'déjà connu' };
      const pdfs = (msg.attachments || []).filter(a => /\.pdf$/i.test(a.name || '') && (a.size || 0) <= MAX_PDF);
      if (!pdfs.length && !/contrat/i.test(msg.content || '')) return { contract: null, skipped: 'pas un contrat' };
      let found = parseContract({ message: msg.content || '' });
      for (const a of pdfs) {
        if (found.person && found.end) break;
        let pdfText = '';
        try { pdfText = readPdf ? await readPdf(await a.load()) : ''; } catch { pdfText = ''; } // erreur sans contenu
        const p = parseContract({ message: msg.content || '', pdfText, fileName: a.name });
        found = { person: found.person || p.person, start: found.start || p.start, end: found.end || p.end };
        pdfText = null; // oublié
      }
      const contract = store.add({
        person: cleanName(found.person) || 'Nom à préciser',
        start_date: found.start, end_date: found.end, message_id: msg.id, message_url: msg.url,
      });
      return { contract: view(contract), sure: !!(found.person && found.end) };
    },

    list: ({ archived = false } = {}) => store.list({ archived }).map(view),
    get: id => view(get(id)),
    add({ person, end, start, url }) {
      const name = cleanName(person);
      if (!name) throw new ContractError('Nom manquant.');
      const end_date = parseDate(end);
      if (!end_date) throw new ContractError('Date de fin manquante.');
      const start_date = parseDate(start);
      if (url && !/^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/\d+\/\d+\/\d+$/.test(url)) throw new ContractError('Lien : lien d\'un message Discord attendu.');
      return view(store.add({ person: name, start_date, end_date, message_url: url || null }));
    },
    setDates(id, { end, start, person }) {
      const c = get(id);
      const fields = {};
      if (end !== undefined && end !== null && end !== '') fields.end_date = parseDate(end);
      if (start !== undefined && start !== null && start !== '') fields.start_date = parseDate(start);
      if (person) fields.person = cleanName(person);
      if (fields.end_date && fields.end_date !== c.end_date) fields.reminders = ''; // nouvelle échéance : rappels à refaire
      if (!Object.keys(fields).length) throw new ContractError('Rien à modifier.');
      return view(store.update(id, fields));
    },
    archive: id => view(store.update(get(id).id, { status: 'archived' })),
    restore: id => view(store.update(get(id).id, { status: 'active' })),

    // Une fois par jour suffit (appelé toutes les heures) : rappels J-60, J-30, J-7, J-0 et dates à saisir
    async tick() {
      const sent = [], asked = [];
      for (const c of store.list()) {
        if (!c.end_date) {
          if (!c.asked && notifier) {
            try { await notifier.askDate(view(c)); store.update(c.id, { asked: 1 }); asked.push(c.id); } catch (e) { console.warn('[Contrats] demande de date :', e.message); }
          }
          continue;
        }
        const days = daysBetween(today(), c.end_date);
        const done = new Set(String(c.reminders || '').split(',').filter(Boolean).map(Number));
        const due = STAGES.filter(s => days <= s && !done.has(s));
        // Échéance passée de plus d'une semaine : on marque sans prévenir (le staff archive)
        if (!due.length) continue;
        const stage = Math.min(...due); // le plus urgent seulement (pas trois rappels d'un coup au déploiement)
        if (days < -7) { store.update(c.id, { reminders: STAGES.join(',') }); continue; }
        if (notifier) {
          try { await notifier.remind(view(c), stage); } catch (e) { console.warn('[Contrats] rappel :', e.message); continue; }
        }
        store.update(c.id, { reminders: [...done, ...STAGES.filter(s => s >= stage)].sort((a, b) => b - a).join(',') });
        sent.push({ id: c.id, stage });
      }
      return { sent, asked };
    },
  };
}

module.exports = { createContractService, ContractError, parseDate, daysBetween, STAGES };
