/* Esport Tycoon — premier écran d'un nouveau joueur : choisir son jeu.
 * Un seul toucher : le jeu choisi s'allume, puis le pack des coéquipiers de CE jeu s'ouvre (tycoon.js, startFlow).
 * K13Start.open(onPick)   onPick(idDuJeu) → promesse ; l'écran se ferme quand elle est finie
 */
(function () {
  'use strict';
  const E = window.TycoonEngine;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let el = null, busy = false;
  function open(onPick) {
    if (el) return;
    el = document.createElement('div'); el.className = 'st'; el.id = 'tg-start';
    el.innerHTML = `<div class="st-in"><h2>Choisis ton jeu</h2><p>Tes coéquipiers t'attendent dans un pack offert.</p>
      <div class="st-grid">${E.GAMES.map(g => `<button class="st-g" type="button" data-g="${g.id}" style="--c:${g.color}"><span class="st-emo">${g.emoji}</span><b>${esc(g.name)}</b><small>${esc(g.genre)}</small><em>Équipe de ${g.seats}</em>${g.id === 'dropzone' ? '<i>Conseillé</i>' : ''}</button>`).join('')}</div>
      <p class="st-foot">Tu pourras monter une équipe dans les autres jeux ensuite.</p></div>`;
    document.getElementById('tg').appendChild(el);
    el.addEventListener('click', async e => {
      const b = e.target.closest('.st-g'); if (!b || busy) return;
      busy = true; b.classList.add('on'); el.classList.add('picked');
      try { window.K13Native?.haptic?.('medium'); } catch { /* */ }
      try { await Promise.all([onPick(b.dataset.g), new Promise(r => setTimeout(r, 420))]); } finally { busy = false; close(); }
    });
  }
  function close() { if (el) el.remove(); el = null; }
  window.K13Start = { open, close, isOpen: () => !!el };
}());
