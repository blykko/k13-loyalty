'use strict';
/**
 * Extraction minimale d'un contrat : nom de la personne, date de début, date de fin. Rien d'autre.
 * Le texte (message + PDF) est lu en mémoire puis oublié : cette fonction ne garde, ne renvoie et ne
 * journalise aucun autre contenu (ni rémunération, ni clauses).
 *
 * Une date n'est retenue que si elle suit un mot-clé clair (« du … au … », « date de fin », « jusqu'au »,
 * « prend effet le »…). Sinon : null, et le staff la saisit avec /contrat date.
 */
const MONTHS = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
const strip = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const pad = n => String(n).padStart(2, '0');

const DATE = '(\\d{1,2})(?:er)?[\\s./-]+(\\d{1,2}|janvier|f[ée]vrier|mars|avril|mai|juin|juillet|ao[uû]t|septembre|octobre|novembre|d[ée]cembre)[\\s./-]+(\\d{4}|\\d{2})';
const DATE_RE = new RegExp(DATE, 'i');

function toIso(m) {
  const d = Number(m[1]);
  const mo = /^\d+$/.test(m[2]) ? Number(m[2]) : MONTHS[strip(m[2].toLowerCase())];
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  if (!mo || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const iso = `${y}-${pad(mo)}-${pad(d)}`;
  return new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null;
}
const dateAfter = (text, keywords) => {
  const m = text.match(new RegExp(`(?:${keywords})\\s*(?:le|du|au|:|,)?\\s*(?:le\\s+)?${DATE}`, 'i'));
  return m ? toIso(m.slice(0)) : null;
};

const START_KEYS = "date de d[ée]but|d[ée]but du contrat|d[ée]bute|commen[cç]ant|commence|prend effet|prendra effet|[àa] compter du|[àa] partir du|entr[ée]e en vigueur";
const END_KEYS = "date de fin|fin du contrat|prend fin|prendra fin|se termine|se terminera|jusqu'?au|expire|expirera|[ée]ch[ée]ance|terme du contrat|au plus tard le";

function findDates(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  let start = dateAfter(t, START_KEYS);
  let end = dateAfter(t, END_KEYS);
  // « du 01/09/2026 au 31/08/2027 » : forme la plus courante
  const range = t.match(new RegExp(`\\bdu\\s+${DATE}\\s+(?:au|jusqu'?au)\\s+${DATE}`, 'i'));
  if (range) {
    start ||= toIso(range.slice(0, 4));
    end ||= toIso([range[0], range[4], range[5], range[6]]);
  }
  if (start && end && end < start) end = null; // incohérent : on préfère demander
  return { start, end };
}

// Nom : « Contrat de Prénom Nom », « Contrat – Prénom Nom », « M./Mme Prénom NOM », ou le nom du fichier
const NAME = "([A-ZÀ-Ý][a-zà-ÿ'’-]+(?:[ -][A-ZÀ-Ý][A-Za-zÀ-ÿ'’-]+){1,3})";
function findName({ message = '', pdfText = '', fileName = '' }) {
  const tries = [
    // Sans drapeau i : le nom doit commencer par des majuscules (sinon « Lucas Martin du … » serait pris)
    [message, new RegExp(`[Cc]ontrat\\s*(?:(?:de\\s+)?(?:[Jj]oueur|[Jj]oueuse|[Ss]taff|[Cc]aster|[Cc]oach|[Mm]anager)\\s*)?(?:de|d'|pour|[-–—:|])\\s*${NAME}`)],
    [message, new RegExp(`^\\s*(?:\\S+\\s+)?${NAME}\\s*$`, 'm')],
    [pdfText, new RegExp(`(?:M\\.|Mme|Mlle|Monsieur|Madame)\\s+${NAME}`)],
    [pdfText, new RegExp(`(?:ci-apr[èe]s|d[ée]nomm[ée]e?)[^A-Z]{0,40}${NAME}`)],
  ];
  for (const [text, re] of tries) {
    const m = String(text || '').match(re);
    if (m && !/contrat|association|k13/i.test(m[1])) return m[1].trim();
  }
  const base = String(fileName || '').replace(/\.[a-z0-9]+$/i, '').replace(/contrat|contract|signe|signé|k13|cdd|cdi|\d+/gi, ' ').replace(/[_-]+/g, ' ').trim();
  if (/^[A-Za-zÀ-ÿ'’]+(?: [A-Za-zÀ-ÿ'’]+){1,3}$/.test(base)) return base.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()).join(' ');
  return null;
}

/** @returns { person, start, end } (null pour ce qui n'est pas trouvé de façon sûre) */
function parseContract({ message = '', pdfText = '', fileName = '' }) {
  const fromMessage = findDates(message);
  const fromPdf = findDates(pdfText);
  return {
    person: findName({ message, pdfText, fileName }),
    start: fromMessage.start || fromPdf.start,
    end: fromMessage.end || fromPdf.end,
  };
}

module.exports = { parseContract, findDates, findName, DATE_RE };
