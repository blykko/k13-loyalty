'use strict';
/**
 * Admin : la partie Tycoon d'un membre, entièrement modifiable.
 *  - ressources, ville, pass, équipes, joueurs (PR, tickets, setup, entraînement), pôles, cosmétiques ;
 *  - JSON brut pour tout le reste ;
 *  - chaque enregistrement garde l'état d'avant : « Annuler » le remet.
 * Ouvert depuis la fiche d'un membre (Membres → clic sur un membre).
 */
let TYU = null; // { user, state, defs, summary, history }

const tyNum = v => { const n = Number(String(v).replace(/\s/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
const tyShow = n => (Math.abs(n) >= 1e15 ? Number(n).toExponential(3) : String(Math.round(Number(n) * 100) / 100));
const tyPR = p => (p.cups || []).reduce((t, c) => t + (Number(c.pr) || 0), 0);
// Tickets d'une équipe maintenant (1 toutes les 15 min)
const tyTk = (t, D, now) => (t.tickets === undefined ? D.ticketMax : Math.min(D.ticketMax, t.tickets + Math.floor((now - (t.ticketAt || now)) / 9e5)));
const tyIn = (id, v, w = 110, extra = '') => `<input class="fi" id="${id}" value="${esc(v)}" style="min-width:0;width:${w}px" ${extra}/>`;

async function openTycoonEditor(userId) {
  const r = await api('GET', `/api/admin/users/${userId}/tycoon`);
  if (!r.ok) return toast(r.message || 'Erreur', 'error');
  TYU = r;
  renderTycoonEditor();
}

function renderTycoonEditor() {
  const { user, state: s, defs: D, summary: m, history } = TYU;
  const now = TYU.now;
  const field = (label, html) => `<div class="fg" style="margin:0"><label class="fl">${label}</label>${html}</div>`;
  const grid = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px';
  const teamOpts = sel => s.teams.map((t, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('');
  const tierOf = xp => { let t = 0; while (t < D.passTiers && D.passNeeds[t + 1] <= xp) t++; return t; };
  const passTier = tierOf(s.pass.xp || 0);
  const kinds = [...new Set(D.cosmetics.map(c => c.kind))];

  openModal(`
    <div class="amodal-head"><div class="amodal-title">🎮 Tycoon de ${esc(user.name)}</div>${closeBtn()}</div>
    <div class="chips">
      <div class="chip"><div class="chip-lbl">Meilleur PR</div><div class="chip-val">${fmtNum(m.pr)}</div></div>
      <div class="chip"><div class="chip-lbl">Niveau</div><div class="chip-val">${Number(m.rating).toFixed(1)}</div></div>
      <div class="chip"><div class="chip-lbl">Revenus</div><div class="chip-val">${tyShow(m.ips)}/s</div></div>
      <div class="chip"><div class="chip-lbl">Pôles ouverts</div><div class="chip-val">${m.open}</div></div>
      <div class="chip"><div class="chip-lbl">Ville</div><div class="chip-val">${esc(m.world)}</div></div>
    </div>
    <div class="toolbar">
      <button class="btn-sm" type="button" id="tyu-play">👀 Ouvrir son QG (jouer sur son compte)</button>
      <span style="flex:1"></span>
      ${history.length ? `<button class="btn-sm" type="button" id="tyu-undo">↺ Annuler « ${esc(history[0].note || 'dernière modif')} »</button>` : ''}
    </div>

    <div class="section-title">Ressources</div>
    <div style="${grid}">
      ${field('Pièces', tyIn('tyu-coins', tyShow(s.coins), 150))}
      ${field('Gemmes', tyIn('tyu-gems', s.gems))}
      ${field('Étoiles (★)', tyIn('tyu-rep', s.rep))}
      ${field('Ville', `<select class="fi" id="tyu-moves">${D.worlds.map((w, i) => `<option value="${i}" ${i === (s.moves || 0) % D.worlds.length ? 'selected' : ''}>${esc(w)}</option>`).join('')}${(s.moves || 0) >= D.worlds.length ? `<option value="${s.moves}" selected>${esc(m.world)} (${s.moves} déménagements)</option>` : ''}</select>`)}
      ${field('Earnings de l\'orga ($)', tyIn('tyu-earn', tyShow(s.earnings), 150))}
      ${field('Boost ×2 (heures restantes)', tyIn('tyu-boost', Math.max(0, Math.round((s.boostUntil - now) / 36e5 * 10) / 10)))}
      ${field(`Pass : palier (sur ${D.passTiers})`, tyIn('tyu-passTier', passTier))}
      ${field('Pass premium', `<label style="display:flex;gap:6px;align-items:center;height:38px"><input type="checkbox" id="tyu-prem" ${s.pass.premium ? 'checked' : ''}/> activé</label>`)}
    </div>

    <div class="section-title">Équipes</div>
    <div style="${grid}">
      ${s.teams.map((t, i) => field(`Équipe ${i + 1} · nom et tickets (${D.ticketMax} max)`, `<span style="display:flex;gap:6px">${tyIn(`tyu-team-${i}`, t.name, 150, 'maxlength="16"')}${tyIn(`tyu-ttk-${i}`, tyTk(t, D, now), 50)}</span>`)).join('')}
    </div>
    <div class="toolbar" style="margin-top:6px">
      ${s.teams.length < D.teamMax ? '<button class="btn-sm" type="button" id="tyu-addteam">+ Ajouter une équipe</button>' : ''}
      ${s.teams.length > 1 ? '<button class="btn-sm" type="button" id="tyu-delteam">− Retirer la dernière équipe</button>' : ''}
    </div>

    <div class="section-title">Matériel des salles (${D.setupMax} max par objet)</div>
    <div style="overflow-x:auto"><table class="tbl"><thead><tr><th>Salle</th>${D.setup.map(x => `<th title="${esc(x.name)}">${x.emoji}</th>`).join('')}</tr></thead>
    <tbody>${s.teams.map((t, i) => `<tr><td>${esc(t.name)}</td>${D.setup.map(x => `<td>${tyIn(`tyu-ps-${i}-${x.id}`, t.setup?.[x.id] || 0, 42)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>

    <div class="section-title">Joueurs</div>
    <p class="muted" style="font-size:12px;margin:0 0 6px">PR : changer la valeur remplace ses cups par une seule cup qui vaut ce PR. Entraînement : ${D.trainMax} max.</p>
    <div style="overflow-x:auto"><table class="tbl"><thead><tr><th>Pseudo</th><th>Équipe</th><th>PR</th><th>Entr.</th><th>Earnings $</th><th></th></tr></thead>
    <tbody>${s.players.map((p, k) => `<tr>
      <td>${tyIn(`tyu-pn-${k}`, p.name, 120, 'maxlength="16"')}</td>
      <td><select class="fi" id="tyu-pt-${k}" style="min-width:130px">${teamOpts(p.team || 0)}</select></td>
      <td>${tyIn(`tyu-ppr-${k}`, tyPR(p), 90)}</td>
      <td>${tyIn(`tyu-ptr-${k}`, p.train || 0, 50)}</td>
      <td>${tyIn(`tyu-pe-${k}`, tyShow(p.earnings || 0), 90)}</td>
      <td>${s.players.length > 1 ? `<button class="btn-sm" type="button" data-tyu-delp="${k}" style="color:var(--red)">✕</button>` : ''}</td>
    </tr>`).join('')}</tbody></table></div>
    <div class="toolbar" style="margin-top:6px">
      ${s.players.length < D.playerMax * s.teams.length ? '<button class="btn-sm" type="button" id="tyu-addp">+ Ajouter un joueur</button>' : ''}
      <button class="btn-sm" type="button" id="tyu-fulltk">Tickets pleins pour toutes les équipes</button>
      <button class="btn-sm" type="button" id="tyu-maxp">Setup + entraînement au max pour tous</button>
    </div>

    <div class="section-title">Pôles (niveau, 0 = fermé)</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:6px">
      ${s.rooms.map((r, i) => (i < Math.max(12, m.open + 4) ? `<label class="muted" style="font-size:12px;display:flex;flex-direction:column;gap:2px">${esc((D.rooms[i]?.emoji || '') + ' ' + (D.rooms[i]?.name || `Pôle ${i + 1}`))}${tyIn(`tyu-r-${i}`, r.lvl || 0, 120)}</label>` : '')).join('')}
    </div>
    <div class="toolbar" style="margin-top:6px"><input class="fi" id="tyu-rall" placeholder="Niveau" style="min-width:0;width:90px"/><button class="btn-sm" type="button" id="tyu-rallbtn">Mettre tous les pôles ouverts à ce niveau</button></div>

    <div class="section-title">Cosmétiques possédés</div>
    ${kinds.map(k => `<div style="display:flex;flex-wrap:wrap;gap:4px 12px;margin-bottom:6px">${D.cosmetics.filter(c => c.kind === k).map(c => `<label style="font-size:13px;display:flex;gap:4px;align-items:center"><input type="checkbox" data-tyu-cos="${esc(c.id)}" ${s.cos.owned.includes(c.id) ? 'checked' : ''}/>${esc(c.name)}${s.cos.eq?.[k] === c.id ? ' <small class="muted">(équipé)</small>' : ''}</label>`).join('')}</div>`).join('')}

    <details style="margin-top:10px"><summary class="section-title" style="cursor:pointer">JSON complet (avancé)</summary>
      <p class="muted" style="font-size:12px">Tout le reste de la partie. Si tu modifies ce texte, c'est lui qui est enregistré (les champs au-dessus sont ignorés).</p>
      <textarea class="fi" id="tyu-json" rows="14" style="width:100%;font-family:monospace;font-size:12px">${esc(JSON.stringify(s, null, 1))}</textarea>
    </details>

    ${history.length ? `<div class="section-title">Dernières modifications admin</div><div style="overflow-x:auto"><table class="tbl"><tbody>${history.map(h => `<tr><td>${esc(h.note || '')}</td><td class="muted">${fmtDateTime(h.created_at)}</td><td><button class="btn-sm" type="button" data-tyu-restore="${h.id}">Revenir à avant</button></td></tr>`).join('')}</tbody></table></div>` : ''}

    <div class="toolbar" style="justify-content:flex-end;margin-top:12px">
      <input class="fi" id="tyu-note" placeholder="Note (ex. compensation bug)" value="${esc(TYU.note || '')}" style="flex:1;min-width:0"/>
      <button class="btn-sm danger" type="button" id="tyu-reset">Remettre à zéro</button>
      <button class="btn-primary sm" type="button" id="tyu-save">Enregistrer</button>
    </div>
  `, true);

  const box = el('amodal-box');
  const json0 = el('tyu-json').value;
  box.addEventListener('click', async e => {
    const t = e.target;
    if (t.id === 'tyu-play') return impersonate(user.id);
    if (t.id === 'tyu-undo' || t.dataset.tyuRestore) {
      const r = await api('POST', `/api/admin/users/${user.id}/tycoon/undo`, t.dataset.tyuRestore ? { log: Number(t.dataset.tyuRestore) } : {});
      toast(r.message, r.ok ? 'success' : 'error');
      if (r.ok) { TYU = r; renderTycoonEditor(); }
      return;
    }
    if (t.id === 'tyu-reset') {
      if (!(await confirmDialog(`Remettre à zéro la partie de ${user.name} ?`, 'Tout repart de zéro. Tu pourras annuler depuis cette fenêtre.', 'Remettre à zéro'))) return openTycoonEditor(user.id);
      const r = await api('POST', '/api/admin/tycoon/cheat', { user: String(user.id), kind: 'reset' });
      toast(r.message, r.ok ? 'success' : 'error');
      return openTycoonEditor(user.id);
    }
    // Boutons qui modifient le brouillon (rien n'est enregistré avant « Enregistrer »)
    const draft = () => { TYU.state = readTycoonEditor(); TYU.note = el('tyu-note').value; };
    if (t.id === 'tyu-addteam') { draft(); TYU.state.teams.push({ name: `Équipe ${TYU.state.teams.length + 1}` }); return renderTycoonEditor(); }
    if (t.id === 'tyu-delteam') { draft(); TYU.state.teams.pop(); TYU.state.players.forEach(p => { if (p.team >= TYU.state.teams.length) p.team = 0; }); return renderTycoonEditor(); }
    if (t.id === 'tyu-addp') { draft(); TYU.state.players.push({ name: `Joueur ${TYU.state.players.length + 1}`, team: 0 }); return renderTycoonEditor(); }
    if (t.dataset.tyuDelp !== undefined) { draft(); TYU.state.players.splice(Number(t.dataset.tyuDelp), 1); return renderTycoonEditor(); }
    if (t.id === 'tyu-fulltk') { TYU.state.teams.forEach((_, k) => { const f = el(`tyu-ttk-${k}`); if (f) f.value = D.ticketMax; }); return; }
    if (t.id === 'tyu-maxp') { TYU.state.players.forEach((_, k) => { el(`tyu-ptr-${k}`).value = D.trainMax; }); TYU.state.teams.forEach((_, k) => D.setup.forEach(x => { if (el(`tyu-ps-${k}-${x.id}`)) el(`tyu-ps-${k}-${x.id}`).value = D.setupMax; })); return; }
    if (t.id === 'tyu-rallbtn') { const v = tyNum(el('tyu-rall').value); s.rooms.forEach((r, i) => { const f = el(`tyu-r-${i}`); if (f && tyNum(f.value) > 0) f.value = v; }); return; }
    if (t.id === 'tyu-save') {
      let state;
      if (el('tyu-json').value !== json0) {
        try { state = JSON.parse(el('tyu-json').value); } catch (err) { return toast(`JSON invalide : ${err.message}`, 'error'); }
      } else state = readTycoonEditor();
      const r = await api('PUT', `/api/admin/users/${user.id}/tycoon`, { state, note: el('tyu-note').value.trim() || 'Modification admin' });
      toast(r.message, r.ok ? 'success' : 'error');
      if (r.ok) { TYU = r; renderTycoonEditor(); }
    }
  });
}

// Lit le formulaire et l'applique sur une copie de l'état chargé
function readTycoonEditor() {
  const { state, defs: D, now } = TYU;
  const s = JSON.parse(JSON.stringify(state));
  const v = id => el(id)?.value ?? '';
  s.coins = tyNum(v('tyu-coins')); s.gems = Math.round(tyNum(v('tyu-gems'))); s.rep = Math.round(tyNum(v('tyu-rep')));
  s.moves = Math.round(tyNum(v('tyu-moves'))); s.earnings = tyNum(v('tyu-earn'));
  const bh = tyNum(v('tyu-boost')); s.boostUntil = bh > 0 ? Date.now() + bh * 36e5 : 0;
  const tier = Math.max(0, Math.min(D.passTiers, Math.round(tyNum(v('tyu-passTier')))));
  let t0 = 0; while (t0 < D.passTiers && D.passNeeds[t0 + 1] <= (s.pass.xp || 0)) t0++;
  if (tier !== t0) s.pass.xp = D.passNeeds[tier];
  s.pass.premium = !!el('tyu-prem')?.checked;
  s.teams.forEach((t, i) => {
    if (el(`tyu-team-${i}`)) t.name = v(`tyu-team-${i}`).trim() || t.name;
    if (el(`tyu-ttk-${i}`)) { const tk = Math.round(tyNum(v(`tyu-ttk-${i}`))); if (tk !== tyTk(t, D, now)) { t.tickets = tk; t.ticketAt = Date.now(); } }
  });
  s.teams.forEach((t, k) => { if (!el(`tyu-ps-${k}-${D.setup[0].id}`)) return; t.setup = {}; D.setup.forEach(x => { t.setup[x.id] = Math.round(tyNum(v(`tyu-ps-${k}-${x.id}`))); }); });
  s.players.forEach((p, k) => {
    if (!el(`tyu-pn-${k}`)) return;
    p.name = v(`tyu-pn-${k}`).trim() || p.name;
    p.team = Number(v(`tyu-pt-${k}`)) || 0;
    const pr = Math.max(0, Math.round(tyNum(v(`tyu-ppr-${k}`))));
    if (pr !== tyPR(p)) p.cups = pr > 0 ? [{ t: Date.now(), cup: 'final', place: 1, pr, prize: 0 }] : [];
    p.train = Math.round(tyNum(v(`tyu-ptr-${k}`)));
    p.earnings = tyNum(v(`tyu-pe-${k}`));
  });
  s.rooms.forEach((r, i) => { if (el(`tyu-r-${i}`)) r.lvl = Math.round(tyNum(v(`tyu-r-${i}`))); });
  const owned = [...document.querySelectorAll('[data-tyu-cos]')].filter(c => c.checked).map(c => c.dataset.tyuCos);
  s.cos.owned = owned;
  for (const [k, id] of Object.entries(s.cos.eq || {})) if (!owned.includes(id)) delete s.cos.eq[k];
  return s;
}

async function impersonate(userId) {
  const r = await api('POST', `/api/admin/users/${userId}/impersonate`);
  if (!r.ok) return toast(r.message || 'Erreur', 'error');
  location.href = r.url || '/';
}
