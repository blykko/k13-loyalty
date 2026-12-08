'use strict';
/**
 * Studio de publication : création d'un post (affiche + textes), validation, publication.
 * Ne connaît ni Discord ni Express : tout passe par les dépendances injectées.
 *
 * deps : store, captions (moteur de textes), render (affiche), files (images),
 *        notifier ({ send, refresh } : message de validation, optionnel), instagram (optionnel), xLink
 */
const { CUPS, FORMATS, KINDS, HASHTAGS, TONES, guessCup, guessFormat } = require('./cups');
const { sanitizeWeek } = require('../planning/week');

class StudioError extends Error {}

const str = (v, max) => String(v ?? '').trim().slice(0, max);
const int = (v, min, max) => { const n = parseInt(String(v ?? '').replace(/^#/, ''), 10); return Number.isFinite(n) && n >= min && n <= max ? n : null; };
const handle = v => str(v, 30).replace(/^@/, '').replace(/[^\w]/g, '');

// Données d'un post, nettoyées et bornées (elles viennent d'un formulaire ou d'une commande Discord)
function normalize(input = {}) {
  const kind = KINDS[input.kind] ? input.kind : null;
  if (!kind) throw new StudioError('Type de post inconnu.');
  // Planning : la semaine vient du module Planning (onglet Planning ou /planning visuel)
  const week = kind === 'planning' ? sanitizeWeek(input.week) : undefined;
  if (kind === 'planning' && !week) throw new StudioError('Le planning se prépare depuis l\'onglet Planning ou /planning visuel.');
  const players = (Array.isArray(input.players) ? input.players : []).slice(0, 12)
    .map(p => ({ name: str(p?.name, 40), handle: handle(p?.handle), place: int(p?.place, 1, 9999) }))
    .filter(p => p.name || p.handle);
  return {
    kind,
    // Compétition et format choisis, sinon devinés d'après le nom de la cup (« Trios Cash Cup » → cash, trio)
    cup: CUPS[input.cup] ? input.cup : guessCup(input.cupName),
    format: FORMATS[input.format] ? input.format : guessFormat(input.cupName),
    cupName: str(input.cupName, 80),
    players,
    top: int(input.top, 1, 9999),
    gain: str(input.gain, 20),
    qual: str(input.qual, 10),
    game: int(input.game, 1, 20),
    time: str(input.time, 20),
    cast: handle(input.cast),
    next: str(input.next, 40),
    title: str(input.title, 40),
    subtitle: str(input.subtitle, 60),
    tone: TONES[input.tone] ? input.tone : 'auto',
    hashtag: input.hashtag === '' ? '' : (HASHTAGS.includes(input.hashtag) ? input.hashtag : '#K13WIN'),
    stream: input.stream !== false,
    date: str(input.date, 30) || new Date().toISOString(),
    // Pilote automatique : publication programmée et compétition du planning
    publishAt: input.publishAt && !Number.isNaN(Date.parse(input.publishAt)) ? new Date(input.publishAt).toISOString() : '',
    // Heure de publication prévue par le pilote : rien ne part tant qu'un humain n'a pas validé (publishAt)
    plannedAt: input.plannedAt && !Number.isNaN(Date.parse(input.plannedAt)) ? new Date(input.plannedAt).toISOString() : '',
    eventId: int(input.eventId, 1, 1e9),
    ...(week ? { week } : {}),
  };
}

// « Asa (@Asafnr) #12, Firen #31 » → [{ name:'Asa', handle:'Asafnr', place:12 }, …]
function parsePlayers(text) {
  return String(text || '').split(/[,;\n]/).map(s => s.trim()).filter(Boolean).map(item => {
    const handleM = item.match(/@(\w{1,30})/);
    const placeM = item.match(/#?(\d{1,4})\s*$/);
    const name = item.replace(/\(?@\w+\)?/, '').replace(/#?\d{1,4}\s*$/, '').replace(/[()]/g, '').trim();
    return { name: name || handleM?.[1] || '', handle: handleM?.[1] || '', place: placeM ? Number(placeM[1]) : null };
  });
}

function createStudioService({ store, captions, render, files, notifier = null, instagram = null, xLink }) {
  const get = id => {
    const post = store.byId(id);
    if (!post) throw new StudioError('Publication introuvable.');
    return post;
  };
  const pending = id => {
    const post = get(id);
    if (post.status !== 'pending') throw new StudioError('Cette publication a déjà été traitée.');
    return post;
  };

  async function draw(post) {
    const png = await render(post.data, { background: post.background ? await files.read(post.background) : null });
    const image = await files.save(post.id, png);
    if (post.image && post.image !== image) await files.remove(post.image).catch(() => {});
    return store.update(post.id, { image });
  }
  // Le message Discord suit l'état du post ; une panne Discord ne bloque pas le Studio
  async function sync(post, first = false) {
    if (!notifier) return post;
    try {
      if (first || !post.discord_message_id) {
        const messageId = await notifier.send(post);
        return messageId ? store.update(post.id, { discord_message_id: messageId }) : post;
      }
      await notifier.refresh(post);
    } catch (e) { console.warn('[Studio] Discord :', e.message); }
    return post;
  }

  function fresh(data, seen, modifier) {
    const variants = captions.variants(data, { modifier, exclude: seen });
    if (!variants.length) throw new StudioError('Aucun texte ne correspond : complète les infos (joueurs, top, heure…).');
    return { variants: variants.map(v => v.text), seen: [...new Set([...seen, ...variants.map(v => v.id)])], caption: variants[0].text };
  }

  return {
    normalize,
    parsePlayers,

    async create(input, { by, background = null } = {}) {
      const data = normalize(input);
      const texts = fresh(data, [], null);
      let post = store.create({ kind: data.kind, data, ...texts, createdBy: by });
      if (background) post = store.update(post.id, { background: await files.saveBackground(post.id, background) });
      post = await draw(post);
      return sync(post, true);
    },

    // Brouillon sans rien enregistrer : données nettoyées + premier texte (aperçu /lancer)
    draft(input) { const data = normalize(input); return { data, caption: fresh(data, [], null).caption }; },

    // Aperçu sans enregistrer (admin, pendant la saisie)
    async preview(input, { postId } = {}) {
      const data = normalize(input);
      const post = postId ? store.byId(postId) : null;
      return render(data, { background: post?.background ? await files.read(post.background) : null });
    },

    async update(id, { data: input, caption, background }, { by } = {}) {
      let post = pending(id);
      if (background) post = store.update(id, { background: await files.saveBackground(id, background) });
      if (input) {
        const data = normalize({ ...post.data, ...input });
        // Nouvelles infos → nouvelles variantes ; le texte saisi à la main est gardé
        const texts = fresh(data, [], null);
        post = store.update(id, { kind: data.kind, data, variants: texts.variants, seen: texts.seen, caption: caption ?? texts.caption });
      } else if (caption !== undefined) {
        post = store.update(id, { caption: str(caption, 2200) });
      }
      if (input || background) post = await draw(post);
      return sync(post);
    },

    async regenerate(id, { modifier = null } = {}) {
      const post = pending(id);
      return sync(store.update(id, fresh(post.data, post.seen, modifier)));
    },

    async choose(id, index) {
      const post = pending(id);
      const caption = post.variants[index];
      if (!caption) throw new StudioError('Variante introuvable.');
      return sync(store.update(id, { caption }));
    },

    async refuse(id, { by } = {}) {
      pending(id);
      return sync(store.update(id, { status: 'refused', decided_by: by || null }));
    },

    // Validation d'un post du pilote : il partira à publishAt (texte et affiche inchangés)
    async schedule(id, publishAt, { by } = {}) {
      const post = pending(id);
      return sync(store.update(id, { data: { ...post.data, publishAt: new Date(publishAt).toISOString() }, decided_by: by || null }));
    },

    // Validation : lien X prêt à poster + publication Instagram si configurée et demandée
    // Jamais de publication automatique : Instagram seulement si on le demande explicitement (instagram: true)
    async publish(id, { by, instagram: toInstagram = false } = {}) {
      const post = pending(id);
      const results = { x: xLink(post) };
      if (toInstagram && instagram) {
        try { results.instagram = { ok: true, ...(await instagram.publish({ imageUrl: files.url(post.image), caption: post.caption })) }; }
        catch (e) { results.instagram = { ok: false, error: e.message }; }
      }
      const failed = results.instagram && !results.instagram.ok;
      return sync(store.update(id, { results, status: failed ? 'pending' : 'published', decided_by: by || null }));
    },

    list: status => store.list({ status }),
    get,
    instagramEnabled: () => !!instagram,
    textCount: data => captions.count(normalize(data)),
  };
}

module.exports = { createStudioService, normalize, parsePlayers, StudioError };
