'use strict';
/**
 * Rapports sponsors : collecte quotidienne des statistiques, sponsors et codes promo, rapport mensuel.
 * Ne connaît ni Discord ni Express : dépendances injectées.
 *
 * deps : store (stats-store), sources ([{ name, daily(date) }]), twitch (source Twitch ou null : relevés des lives),
 *        render ({ renderImages, renderHtml, renderPdf }), files (stockage privé des rapports et logos),
 *        notifier ({ send(report, files) } : salon staff, optionnel), results(month) → [texte], now
 */
const T = require('../time');
const { METRICS } = require('./metrics');
const { buildReport, shiftMonth, monthsUpTo, isMonth } = require('./report-data');
const { twitchFromSamples } = require('./sources');

class SponsorError extends Error {}
const str = (v, max) => String(v ?? '').trim().slice(0, max);
const slug = s => str(s, 40).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'k13';

function createSponsorService({ store, sources = [], twitch = null, render, files, notifier = null, results = () => [], now = () => new Date() }) {
  const today = () => T.parisDate(now());
  const yesterday = () => { const d = new Date(`${today()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };
  const currentMonth = () => today().slice(0, 7);
  let lastCollect = { date: null, at: 0 }; // évite de rappeler les API toutes les 10 min si une source reste vide
  const getSponsor = id => store.sponsor(id) || (() => { throw new SponsorError('Sponsor introuvable.'); })();

  // Statistiques d'un jour : chaque source est indépendante (une API en panne n'empêche pas les autres)
  async function collect(date = yesterday()) {
    const saved = {}, errors = [];
    for (const source of sources) {
      try {
        for (const [metric, value] of Object.entries(await source.daily(date))) {
          if (METRICS[metric] && Number.isFinite(Number(value))) { store.setStat(date, metric, Number(value)); saved[metric] = Number(value); }
        }
      } catch (e) { errors.push(`${source.name} : ${e.message}`); }
    }
    // Lives Twitch du jour (relevés toutes les 10 minutes)
    const [from, to] = T.parisDayBounds(date).map(s => Date.parse(`${s.replace(' ', 'T')}Z`));
    const samples = store.samplesBetween(from, to);
    if (twitch) for (const [metric, value] of Object.entries(twitchFromSamples(samples))) { store.setStat(date, metric, value); saved[metric] = value; }
    return { date, saved, errors };
  }

  async function sampleTwitch() {
    if (!twitch) return null;
    const viewers = await twitch.liveViewers();
    if (viewers === null || viewers === undefined) return null;
    const ts = Math.floor(now().getTime() / 600_000) * 600_000; // un relevé par tranche de 10 min
    store.addSample(ts, viewers);
    return viewers;
  }

  async function sponsorLogo(sponsor) {
    if (!sponsor?.logo) return null;
    try { return { buffer: await files.read(sponsor.logo), type: `image/${sponsor.logo.endsWith('.jpg') ? 'jpeg' : sponsor.logo.split('.').pop()}` }; }
    catch { return null; }
  }

  // Rapport d'un mois pour un sponsor (ou rapport K13 général sans sponsor)
  async function generate(sponsorId, month, { post = false } = {}) {
    if (!isMonth(month)) throw new SponsorError('Mois invalide (format AAAA-MM).');
    const sponsor = sponsorId ? getSponsor(sponsorId) : null;
    const [from] = [`${monthsUpTo(month, 12)[0]}-01`];
    const rows = store.statsBetween(from, `${month}-31`);
    const report = buildReport(rows, month, { sponsor, promoHistory: sponsor ? store.promoHistory(sponsor.id) : [], results: await results(month) });
    const images = await render.renderImages(report);
    const logo = await sponsorLogo(sponsor);
    const html = render.renderHtml(report, images, { sponsorLogo: logo, generatedAt: now() });
    const pdf = await render.renderPdf(report, images, { sponsorLogo: logo, generatedAt: now() });
    const base = `${month}-${slug(sponsor?.name || 'k13')}`;
    const record = store.addReport({
      sponsorId: sponsor?.id || 0, month,
      pdf: await files.save(`${base}.pdf`, pdf), html: await files.save(`${base}.html`, Buffer.from(html, 'utf8')),
    });
    if (post && notifier) {
      try {
        if (await notifier.send({ ...record, sponsor, monthLabel: report.monthLabel, tiles: report.tiles }, { pdf, html: Buffer.from(html, 'utf8'), base })) store.markPosted(record.id);
      } catch (e) { console.warn('[Sponsors] Discord :', e.message); }
    }
    return { ...record, report };
  }

  async function generateAll(month, opts) {
    const list = store.sponsors({ active: true });
    const out = [];
    for (const s of list.length ? list : [null]) out.push(await generate(s?.id || null, month, opts));
    return out;
  }

  return {
    collect,
    sampleTwitch,
    generate,
    generateAll,

    // Toutes les 10 minutes : relevé Twitch, stats de la veille, rapports le 1er du mois à partir de 9 h
    async tick({ reportHour = 9 } = {}) {
      const done = {};
      try { done.viewers = await sampleTwitch(); } catch (e) { console.warn('[Sponsors] Twitch live :', e.message); }
      const y = yesterday();
      if (!store.hasDay(y) && (lastCollect.date !== y || now() - lastCollect.at > 3600_000)) {
        lastCollect = { date: y, at: now().getTime() };
        done.collected = await collect(y);
      }
      const prev = shiftMonth(currentMonth(), -1);
      if (today().endsWith('-01') && T.parisHour(now()) >= reportHour) {
        const list = store.sponsors({ active: true });
        const missing = (list.length ? list : [{ id: 0 }]).filter(s => !store.reportFor(s.id, prev));
        for (const s of missing) done.reports = [...(done.reports || []), await generate(s.id || null, prev, { post: true })];
      }
      return done;
    },

    // ── Sponsors ──
    sponsors: () => store.sponsors(),
    async saveSponsor(id, input, { logo = null } = {}) {
      const fields = {};
      if (input.name !== undefined) fields.name = str(input.name, 80);
      if (input.promo_code !== undefined) fields.promo_code = str(input.promo_code, 40).toUpperCase();
      if (input.notes !== undefined) fields.notes = str(input.notes, 500);
      if (input.active !== undefined) fields.active = input.active ? 1 : 0;
      if (!id && !fields.name) throw new SponsorError('Nom du sponsor manquant.');
      let sponsor = id ? store.updateSponsor(getSponsor(id).id, fields) : store.addSponsor(fields);
      if (logo) {
        const old = sponsor.logo;
        sponsor = store.updateSponsor(sponsor.id, { logo: await files.saveImage(`logo-${sponsor.id}`, logo) });
        if (old) await files.remove(old).catch(() => {});
      }
      return sponsor;
    },
    async removeSponsor(id) {
      const s = getSponsor(id);
      store.removeSponsor(id);
      if (s.logo) await files.remove(s.logo).catch(() => {});
      return s;
    },
    promoHistory: id => store.promoHistory(getSponsor(id).id),
    setPromo(id, month, input) {
      getSponsor(id);
      if (!isMonth(month)) throw new SponsorError('Mois invalide (format AAAA-MM).');
      const uses = Math.max(0, parseInt(input.uses, 10) || 0);
      const revenue = Math.max(0, Math.round(Number(String(input.revenue ?? 0).replace(',', '.')) * 100) || 0);
      store.setPromo(id, month, { uses, revenue_cents: revenue, note: str(input.note, 200) });
      return store.promo(id, month);
    },

    // ── Saisie manuelle (X, TikTok… ou correction) ──
    setManualStat(date, metric, value) {
      if (!METRICS[metric]) throw new SponsorError('Indicateur inconnu.');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date))) throw new SponsorError('Date invalide.');
      const n = Number(String(value).replace(/\s/g, '').replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) throw new SponsorError('Valeur invalide.');
      store.setStat(date, metric, n, 'manual');
      return { date, metric, value: n };
    },
    removeManualStat: (date, metric) => store.removeStat(date, metric),
    manualStats: () => store.manualStats(),

    // Derniers chiffres connus (aperçu dans l'admin)
    latest() {
      const rows = store.statsBetween(`${shiftMonth(currentMonth(), -2)}-01`, today());
      return Object.fromEntries(Object.keys(METRICS).map(k => [k, rows.filter(r => r.metric === k).pop() || null]));
    },
    reports: () => store.reports(),
    report: id => store.report(id) || (() => { throw new SponsorError('Rapport introuvable.'); })(),
    readFile: name => files.read(name),
    contentType: name => files.contentType(name),
  };
}

module.exports = { createSponsorService, SponsorError };
