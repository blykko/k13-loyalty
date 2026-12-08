'use strict';
/**
 * Studio de publication : banque de textes, moteur, service (avec faux Discord / Instagram / fichiers),
 * message Discord, liens signés et rendu de l'affiche.
 */
const test = require('node:test');
const assert = require('node:assert');
const initSqlJs = require('sql.js');
const { loadBank, parseLine } = require('../backend/services/studio/captions');
const { createCaptionEngine, applyModifier, variables, footer, xLength } = require('../backend/services/studio/caption-engine');
const { KINDS, CUPS } = require('../backend/services/studio/cups');
const { SCHEMA, createPostStore } = require('../backend/services/studio/post-store');
const { createStudioService, normalize, parsePlayers, StudioError } = require('../backend/services/studio/studio-service');
const { validationMessage } = require('../backend/services/studio/discord-studio');
const { imageExt, createStudioFiles } = require('../backend/services/studio/files');
const { xIntentUrl, createInstagramPublisher } = require('../backend/services/studio/publishers');
const { renderPoster } = require('../backend/services/studio/poster');

const KNOWN_VARS = new Set(['cup', 'joueur', 'joueurs', 'top', 'heure', 'gain', 'qual', 'game', 'next', 'classement', 'periode', 'programme']);
const KNOWN_TAGS = new Set([...Object.keys(CUPS), 'solo', 'duo', 'trio', 'squad', 'exceptionnel', 'positif', 'neutre', 'negatif']);
// Tirage reproductible
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// ── Banque de textes ───────────────────────────────────────────────────────────
test('banque : environ 500 textes, toutes situations couvertes, variables et étiquettes connues', () => {
  const bank = loadBank();
  assert.ok(bank.length >= 500, `${bank.length} textes`);
  for (const kind of Object.keys(KINDS)) assert.ok(bank.filter(e => e.kind === kind && !e.tags).length >= 10, `textes génériques pour ${kind}`);
  for (const e of bank) {
    for (const [, v] of e.text.matchAll(/\{(\w+)\}/g)) assert.ok(KNOWN_VARS.has(v), `variable inconnue {${v}} : ${e.text}`);
    for (const t of e.tags || []) assert.ok(KNOWN_TAGS.has(t), `étiquette inconnue ${t}`);
  }
  assert.equal(new Set(bank.map(e => `${e.kind}|${e.text}`)).size, bank.length, 'pas de doublon');
  assert.deepEqual(parseLine('fncs,div | Ligne 1 ¶ Ligne 2'), { tags: ['fncs', 'div'], text: 'Ligne 1\nLigne 2' });
});

// ── Moteur de textes ───────────────────────────────────────────────────────────
const bank = [
  { id: 1, kind: 'qualif', tags: null, text: 'Top {top} pour {joueur} !' },
  { id: 2, kind: 'qualif', tags: ['cash'], text: 'Cash Cup : {classement}' },
  { id: 3, kind: 'qualif', tags: ['fncs'], text: 'FNCS : Top {top}' },
  { id: 4, kind: 'qualif', tags: null, text: 'Gain : {gain}' },
  { id: 5, kind: 'gameday', tags: null, text: 'Ce soir {cup} ! 🫡' },
];

test('moteur : filtre par cup, écarte les textes dont une variable manque', () => {
  const engine = createCaptionEngine({ bank, random: seeded() });
  const post = { kind: 'qualif', cup: 'cash', players: [{ name: 'Asa', handle: 'Asafnr', place: 12 }] };
  const texts = engine.variants(post, { count: 10 }).map(v => v.text);
  assert.equal(texts.length, 2, 'ni le texte FNCS ni celui sans gain');
  assert.ok(texts.includes('Top #12 pour @Asafnr !\n\n#K13WIN 🩵'));
  assert.ok(texts.includes('Cash Cup : #12 : @Asafnr\n\n#K13WIN 🩵'));
  assert.equal(engine.count({ ...post, gain: '50$' }), 3);
});

test('moteur : pied de gameday (heure, Twitch, cast) et hashtag', () => {
  const post = { kind: 'gameday', cup: 'eval', time: '18h00', cast: '@SfamNinja' };
  assert.equal(footer(post), '⏰ • 18h00\n📺 • https://Twitch.tv/k13esport\n🎙️ • @SfamNinja\n\n#K13WIN 🩵');
  assert.match(footer({ kind: 'gameday' }), /🎙️ • Pas de cast/);
  assert.equal(footer({ kind: 'result', hashtag: '' }), '');
  assert.equal(footer({ kind: 'result', hashtag: '#K13xATK' }), '#K13xATK 🩵');
  const [v] = createCaptionEngine({ bank, random: seeded() }).variants(post, { count: 1 });
  assert.match(v.text, /^Ce soir Eval Cup ! 🫡\n\n⏰ • 18h00/);
  assert.equal(xLength('a https://Twitch.tv/k13esport'), 25, 'un lien compte 23 caractères sur X');
});

test('moteur : « Régénérer » ne repropose pas les textes déjà vus tant qu\'il en reste', () => {
  const engine = createCaptionEngine({ bank, random: seeded(7) });
  const post = { kind: 'qualif', cup: 'fncs', gain: '50$', players: [{ handle: 'Asafnr', place: 3 }] };
  const first = engine.variants(post, { count: 2 }).map(v => v.id);
  const second = engine.variants(post, { count: 2, exclude: first }).map(v => v.id);
  // 3 textes possibles : l'inédit d'abord, puis un déjà vu pour compléter
  assert.equal(second.length, 2);
  assert.ok(!first.includes(second[0]));
  assert.ok(first.includes(second[1]));
});

test('moteur : variables (joueurs, classement trié) et retouches', () => {
  const vars = variables({ cup: 'cash', format: 'trio', players: [{ name: 'Firen', place: 31 }, { handle: 'Asafnr', place: 12 }, { name: 'Zuki' }] });
  assert.equal(vars.cup, 'Trio Cash Cup');
  assert.equal(vars.joueurs, 'Firen, @Asafnr & Zuki');
  assert.equal(vars.classement, '#12 : @Asafnr\n#31 : Firen');
  assert.equal(applyModifier('Top 1 pour @Asafnr ! 🔥\nSuite', 'court'), 'Top 1 pour @Asafnr ! 🔥');
  assert.equal(applyModifier('Top 1 pour @Asafnr 🔥', 'hype'), 'TOP 1 POUR @Asafnr !! 🔥', 'les pseudos gardent leur casse');
  assert.equal(applyModifier('NYRROXXXX EST EN FEU !!! 🔥', 'sobre'), 'Nyrrox est en feu !');
});

// ── Service ────────────────────────────────────────────────────────────────────
async function studioFixture({ instagramFails = false } = {}) {
  const SQL = await initSqlJs();
  const db = new SQL.Database();
  db.exec(SCHEMA);
  const rows = (sql, p) => { const r = db.exec(sql, p); return r.length ? r[0].values.map(v => Object.fromEntries(r[0].columns.map((c, i) => [c, v[i]]))) : []; };
  const dbApi = {
    dbGet: (sql, p = []) => rows(sql, p)[0], dbAll: (sql, p = []) => rows(sql, p),
    dbRun(sql, p = []) { db.run(sql, p); const [[id, ch]] = db.exec('SELECT last_insert_rowid(), changes()')[0].values; return { lastInsertRowid: id, changes: ch }; },
  };
  const calls = { sent: [], refreshed: [], ig: [], renders: 0, removed: [] };
  let n = 0;
  const service = createStudioService({
    store: createPostStore(dbApi),
    captions: createCaptionEngine({ bank: loadBank(), random: seeded(3) }),
    render: async () => { calls.renders++; return Buffer.from('png'); },
    files: {
      save: async id => `studio/${id}-${++n}.png`, saveBackground: async id => `studio/bg-${id}.png`,
      read: async () => Buffer.from('bg'), remove: async name => calls.removed.push(name), url: name => `https://loyalty.k13.test/uploads/${name}`,
    },
    notifier: { send: async p => { calls.sent.push(p.id); return `msg-${p.id}`; }, refresh: async p => calls.refreshed.push(p.status) },
    instagram: { publish: async a => { calls.ig.push(a); if (instagramFails) throw new Error('Instagram : jeton expiré'); return { id: 'ig-1' }; } },
    xLink: p => `https://loyalty.k13.test/studio/x/${p.id}/sig`,
  });
  return { service, calls };
}
const resultInput = { kind: 'result', cup: 'cash', format: 'trio', players: [{ name: 'Asa', handle: '@Asafnr', place: '#12' }, { name: 'Firen', place: 31 }] };

test('service : création → affiche, 3 variantes, message de validation Discord', async () => {
  const { service, calls } = await studioFixture();
  const post = await service.create(resultInput, { by: 'Mao' });
  assert.equal(post.status, 'pending');
  assert.equal(post.variants.length, 3);
  assert.equal(post.caption, post.variants[0]);
  assert.equal(post.image, 'studio/1-1.png');
  assert.equal(post.discord_message_id, 'msg-1');
  assert.deepEqual(calls.sent, [1]);
  assert.equal(post.data.players[0].handle, 'Asafnr');
  assert.equal(post.data.players[0].place, 12);
});

test('service : variantes, retouche, texte modifié, puis validation (rien n’est posté)', async () => {
  const { service, calls } = await studioFixture();
  const post = await service.create(resultInput, { by: 'Mao' });
  const regen = await service.regenerate(post.id);
  assert.equal(regen.variants.filter(v => post.variants.includes(v)).length, 0, 'nouvelles variantes');
  const chosen = await service.choose(post.id, 2);
  assert.equal(chosen.caption, regen.variants[2]);
  const short = await service.regenerate(post.id, { modifier: 'court' });
  assert.ok(short.caption.split('\n\n')[0].split('\n').length === 1, 'une seule ligne avant le pied');
  await service.update(post.id, { caption: 'Mon texte 🩵' }, { by: 'Mao' });
  const pub = await service.publish(post.id, { by: 'Mao' });
  assert.equal(pub.status, 'published');
  assert.deepEqual(calls.ig, [], 'valider ne poste rien');
  assert.deepEqual(pub.results, { x: 'https://loyalty.k13.test/studio/x/1/sig' });
  await assert.rejects(service.publish(post.id), StudioError, 'déjà traité');
  await assert.rejects(service.regenerate(post.id), StudioError);
});

test('service : échec Instagram → reste à valider avec l\'erreur ; refus', async () => {
  const { service } = await studioFixture({ instagramFails: true });
  const post = await service.create(resultInput);
  const failed = await service.publish(post.id, { instagram: true });
  assert.equal(failed.status, 'pending');
  assert.equal(failed.results.instagram.error, 'Instagram : jeton expiré');
  const ok = await service.publish(post.id, { instagram: false });
  assert.equal(ok.status, 'published');
  const other = await service.create(resultInput);
  assert.equal((await service.refuse(other.id, { by: 'Mao' })).status, 'refused');
});

test('service : changer les infos redessine l\'affiche et supprime l\'ancienne', async () => {
  const { service, calls } = await studioFixture();
  const post = await service.create(resultInput);
  const upd = await service.update(post.id, { data: { top: 5 } });
  assert.equal(upd.data.top, 5);
  assert.equal(upd.image, 'studio/1-2.png');
  assert.deepEqual(calls.removed, ['studio/1-1.png']);
  assert.equal(calls.renders, 2);
});

test('service : saisie nettoyée, joueurs « Nom @pseudo #place »', async () => {
  assert.throws(() => normalize({ kind: 'nimporte' }), StudioError);
  const d = normalize({ kind: 'gameday', cup: 'inconnue', format: 'xx', cast: '@Sfam<b>', top: 'abc', hashtag: '#autre', players: [{ name: 'x'.repeat(99) }, {}] });
  assert.equal(d.cup, 'autre');
  assert.equal(d.format, '');
  assert.equal(d.cast, 'Sfamb');
  assert.equal(d.top, null);
  assert.equal(d.hashtag, '#K13WIN');
  assert.equal(d.players.length, 1);
  assert.equal(d.players[0].name.length, 40);
  assert.deepEqual(parsePlayers('Asa @Asafnr #12, Firen #31\n@Zuki'), [
    { name: 'Asa', handle: 'Asafnr', place: 12 }, { name: 'Firen', handle: '', place: 31 }, { name: 'Zuki', handle: 'Zuki', place: null }]);
  const { service } = await studioFixture();
  await assert.rejects(service.create({ kind: 'cash', cup: 'cash' }), /Aucun texte ne correspond/, 'pas de gain ni de joueur : aucun texte possible');
});

// ── Discord, fichiers, liens ───────────────────────────────────────────────────
test('message Discord : boutons et menus tant que le post est à valider, lien X ensuite', () => {
  const post = { id: 4, kind: 'result', status: 'pending', caption: 'Top #3 🩵', variants: ['Top #3 🩵', 'Autre'], data: { cup: 'cash', format: 'duo' }, results: {} };
  const msg = validationMessage(post, { image: Buffer.from('png'), xUrl: 'https://x.test', adminUrl: 'https://admin.test' });
  const ids = msg.components.flatMap(r => r.toJSON().components.map(c => c.custom_id || c.url));
  assert.deepEqual(ids, ['studio:pub:4', 'studio:edit:4', 'studio:regen:4', 'studio:refuse:4', 'studio:pick:4', 'studio:tone:4', 'studio:mod:4', 'https://admin.test']);
  assert.deepEqual(msg.embeds[0].toJSON().fields.map(f => f.value), ['🕓 À valider', '😐 Neutre (auto)']);
  assert.equal(msg.embeds[0].toJSON().image.url, 'attachment://affiche.png', 'salon com : affiche dans l’embed');
  assert.match(msg.embeds[0].toJSON().title, /Résultat final · Duo Cash Cup/);
  const done = validationMessage({ ...post, status: 'published' }, { xUrl: 'https://x.test' });
  assert.deepEqual(done.components.flatMap(r => r.toJSON().components.map(c => c.label)), ['Poster sur X']);
  assert.match(JSON.stringify(done.embeds[0].toJSON()), /Validé : à poster sur X/);
});

test('fichiers : type d\'image vérifié aux octets, noms de fichiers contrôlés', async () => {
  assert.equal(imageExt(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0])), 'png');
  assert.equal(imageExt(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), 'jpg');
  assert.equal(imageExt(Buffer.from('<svg></svg>')), null);
  const files = createStudioFiles({ root: '/tmp/none', publicUrl: () => 'https://k13.test/' });
  assert.throws(() => files.read('../.env'), /Nom de fichier invalide/);
  await assert.rejects(files.saveBackground(1, Buffer.from('GIF89a')), /PNG, JPEG ou WebP/);
  assert.equal(files.url('studio/1-ab.png'), 'https://k13.test/uploads/studio/1-ab.png');
});

test('publication : lien X pré-rempli et appels Instagram (conteneur puis publication)', async () => {
  assert.equal(xIntentUrl('Top #1 🩵'), 'https://x.com/intent/post?text=Top%20%231%20%F0%9F%A9%B5');
  const calls = [];
  const http = async (url, o) => { calls.push([url, Object.fromEntries(new URLSearchParams(o.body))]); return { ok: true, json: async () => ({ id: calls.length === 1 ? 'c1' : 'p1' }) }; };
  const ig = createInstagramPublisher({ userId: '178', accessToken: 'tok', http });
  assert.deepEqual(await ig.publish({ imageUrl: 'https://k13.test/a.png', caption: 'Salut' }), { id: 'p1' });
  assert.equal(calls[0][0], 'https://graph.facebook.com/v21.0/178/media');
  assert.deepEqual(calls[0][1], { image_url: 'https://k13.test/a.png', caption: 'Salut', access_token: 'tok' });
  assert.deepEqual(calls[1][1], { creation_id: 'c1', access_token: 'tok' });
  const bad = createInstagramPublisher({ userId: '1', accessToken: 't', http: async () => ({ ok: false, json: async () => ({ error: { message: 'Invalid token' } }) }) });
  await assert.rejects(bad.publish({ imageUrl: 'u', caption: 'c' }), /Instagram : Invalid token/);
});

test('lien X signé : la signature protège les posts', () => {
  process.env.SESSION_SECRET = 'secret-de-test';
  const { sign, checkSignature } = require('../backend/services/studio');
  assert.equal(sign(5).length, 20);
  assert.ok(checkSignature(5, sign(5)));
  assert.ok(!checkSignature(6, sign(5)));
  assert.ok(!checkSignature(5, 'court'));
});

test('affiche : PNG 1080×1350 généré', async () => {
  const png = await renderPoster({ kind: 'result', cup: 'cash', format: 'trio', players: [{ name: 'Asa', place: 12 }] });
  assert.equal(imageExt(png), 'png');
  assert.equal(png.readUInt32BE(16), 1080);
  assert.equal(png.readUInt32BE(20), 1350);
});

test('résultats : ton deviné d’après la meilleure place, texte du bon ton, modifiable', () => {
  const { autoTone } = require('../backend/services/studio/caption-engine');
  const p = (cup, ...places) => ({ kind: 'result', cup, players: places.map((place, i) => ({ name: `J${i}`, place })) });
  assert.equal(autoTone(p('cash', 12, 900)), 'exceptionnel', 'top 25 en cash cup');
  assert.equal(autoTone(p('eval', 74, 80)), 'positif');
  assert.equal(autoTone(p('cash', 400)), 'neutre');
  assert.equal(autoTone(p('cash', 1108)), 'negatif');
  assert.equal(autoTone(p('div', 12)), 'positif', 'en Division, #12 est bon mais pas exceptionnel');
  assert.equal(autoTone(p('grand', 2)), 'exceptionnel');
  assert.equal(autoTone({ kind: 'result', players: [{ name: 'A' }] }), 'neutre', 'sans place');
  const bank = [
    { id: 1, kind: 'result', tags: ['exceptionnel'], text: 'Énorme {cup}' },
    { id: 2, kind: 'result', tags: ['negatif'], text: 'Dur ce soir' },
    { id: 3, kind: 'result', tags: null, text: 'Sans ton' },
  ];
  const engine = createCaptionEngine({ bank, random: seeded() });
  const texts = post => engine.variants(post, { count: 5 }).map(v => v.text.split('\n')[0]);
  assert.deepEqual(texts({ ...p('cash', 3), cupName: 'Cash Cup' }), ['Énorme Cash Cup']);
  assert.deepEqual(texts({ ...p('cash', 3), tone: 'negatif' }), ['Dur ce soir'], 'ton choisi à la main');
});
