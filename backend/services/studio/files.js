'use strict';
/**
 * Fichiers du Studio dans frontend/public/uploads/studio (dossier monté sur le VPS, donc conservé).
 * Les noms contiennent un jeton aléatoire : une affiche n'est trouvable que par son lien.
 */
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const MAX_BACKGROUND = 8 * 1024 * 1024;
// Type d'image reconnu à ses premiers octets (on ne se fie pas au nom du fichier)
function imageExt(buf) {
  if (buf.length > 8 && buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'png';
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}

// folder : sous-dossier de uploads/ (studio pour les affiches, planning pour la banque d'images du planning)
function createStudioFiles({ root, publicUrl, folder = 'studio' }) {
  const dir = path.join(root, folder);
  const NAME_RE = new RegExp(`^${folder}/[\\w-]+\\.(png|jpg|webp)$`);
  const token = () => crypto.randomBytes(8).toString('hex');
  // Noms relatifs à uploads/ : « studio/12-ab12….png » (jamais de chemin fourni par l'utilisateur)
  const full = name => {
    if (!NAME_RE.test(name)) throw new Error('Nom de fichier invalide');
    return path.join(root, name);
  };
  async function write(name, buf) {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(full(name), buf);
    return name;
  }
  return {
    save: (id, png) => write(`${folder}/${id}-${token()}.png`, png),
    async saveBackground(id, buf) {
      const ext = imageExt(buf);
      if (!ext) throw Object.assign(new Error('Image de fond : PNG, JPEG ou WebP uniquement.'), { user: true });
      if (buf.length > MAX_BACKGROUND) throw Object.assign(new Error('Image de fond trop lourde (8 Mo max).'), { user: true });
      return write(`${folder}/bg-${id}-${token()}.${ext}`, buf);
    },
    read: name => fs.readFile(full(name)),
    remove: name => fs.unlink(full(name)),
    url: name => `${publicUrl().replace(/\/$/, '')}/uploads/${name}`,
  };
}

module.exports = { createStudioFiles, imageExt };
