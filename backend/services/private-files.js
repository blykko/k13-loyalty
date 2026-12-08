'use strict';
/**
 * Fichiers privés sur le VPS (dossier data/, jamais servi publiquement) : rapports sponsors, logos,
 * justificatifs de dépenses. Les noms sont générés ou vérifiés : aucun chemin fourni par l'utilisateur.
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const { imageExt } = require('./studio/files');

const NAME_RE = /^[\w-]+\.(pdf|html|png|jpg|webp)$/;
const MAX = 8 * 1024 * 1024;

function createPrivateFiles({ root }) {
  const full = name => {
    if (!NAME_RE.test(String(name))) throw new Error('Nom de fichier invalide');
    return path.join(root, name);
  };
  async function save(name, buf) {
    await fs.mkdir(root, { recursive: true });
    await fs.writeFile(full(name), buf);
    return name;
  }
  return {
    save,
    // Image (PNG, JPEG, WebP) ou PDF vérifiés aux premiers octets
    async saveImage(prefix, buf, { allowPdf = false } = {}) {
      const ext = imageExt(buf) || (allowPdf && buf.subarray(0, 5).toString('latin1') === '%PDF-' ? 'pdf' : null);
      if (!ext) throw Object.assign(new Error(allowPdf ? 'Fichier : PDF, PNG, JPEG ou WebP uniquement.' : 'Image : PNG, JPEG ou WebP uniquement.'), { user: true });
      if (buf.length > MAX) throw Object.assign(new Error('Fichier trop lourd (8 Mo max).'), { user: true });
      return save(`${String(prefix).replace(/[^\w-]/g, '')}-${crypto.randomBytes(6).toString('hex')}.${ext}`, buf);
    },
    read: name => fs.readFile(full(name)),
    remove: name => fs.unlink(full(name)),
    contentType: name => ({ pdf: 'application/pdf', html: 'text/html; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[String(name).split('.').pop()] || 'application/octet-stream'),
  };
}

module.exports = { createPrivateFiles };
