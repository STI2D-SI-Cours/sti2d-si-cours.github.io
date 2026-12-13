// Mode formulaire pour les feuilles élèves.
// Sans paramètre : la page reste imprimable telle quelle.
// Avec ?form dans l'URL : les blancs (.trou, ____), les cases vides des tableaux,
// les lignes (.ligne) et les cases .phases deviennent des champs ; un bouton exporte
// les réponses en Markdown (question + réponse). Sauvegarde automatique en localStorage.
(function () {
  if (!/[?&]form\b/.test(location.search)) return;

  const KEY = 'feuille:' + location.pathname;
  const style = document.createElement('style');
  style.textContent = `
    @media screen { body { max-width: 200mm; margin: 0 auto 30mm; } }
    input.rep { font: inherit; border: none; border-bottom: 1px solid #06c; background: #eef5ff; width: 26mm; padding: 0 1mm; }
    td input.rep { width: 100%; box-sizing: border-box; }
    textarea.rep { font: inherit; width: 100%; box-sizing: border-box; height: 12mm; background: #eef5ff; border: 1px solid #06c; }
    .phases input.rep { width: 95%; }
    #barre { position: fixed; top: 8px; right: 8px; display: flex; gap: 6px; z-index: 10; }
    #barre button { font: 13px Arial; padding: 6px 10px; cursor: pointer; }
    #barre span { font: 12px Arial; align-self: center; color: #060; }
    @media print { #barre { display: none; } }
    .rep.juste { background: #e3f6e8; border-color: #0a7d32; }
    .rep.faux { background: #fde8e8; border-color: #c62828; }
    .attendu { color: #0a7d32; font: bold 10pt Arial; margin-left: 1mm; white-space: nowrap; }
    td .attendu { display: block; margin: 0; }
  `;
  document.head.appendChild(style);

  const champ = (cls) => { const i = document.createElement('input'); i.className = 'rep' + (cls ? ' ' + cls : ''); return i; };

  // 1. Les trous explicites
  document.querySelectorAll('.trou').forEach((el) => {
    const i = champ();
    if (el.dataset.c != null) { i.dataset.c = el.dataset.c; if (el.dataset.ok != null) i.dataset.ok = el.dataset.ok; }
    el.replaceWith(i);
  });
  // 2. Les lignes de réponse
  document.querySelectorAll('.ligne').forEach((el) => {
    const t = document.createElement('textarea'); t.className = 'rep'; el.replaceWith(t);
  });
  // 3. Les cases des étapes
  document.querySelectorAll('.phases > div').forEach((d) => d.appendChild(champ()));
  // 4. Les cases vides des tableaux
  document.querySelectorAll('td').forEach((td) => {
    if (td.textContent.trim() === '' && !td.querySelector('input')) td.appendChild(champ());
  });
  // 5. Les blancs écrits avec des underscores (3 ou plus)
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const noeuds = [];
  while (walker.nextNode()) if (/_{3,}/.test(walker.currentNode.nodeValue)) noeuds.push(walker.currentNode);
  noeuds.forEach((n) => {
    const frag = document.createDocumentFragment();
    n.nodeValue.split(/(_{3,})/).forEach((part) => {
      if (/^_{3,}$/.test(part)) frag.appendChild(champ(part.length > 40 ? 'long' : ''));
      else if (part) frag.appendChild(document.createTextNode(part));
    });
    n.replaceWith(frag);
  });
  // Plusieurs longues lignes dans un même bloc → une seule zone de texte
  const parents = new Set([...document.querySelectorAll('input.long')].map((i) => i.parentElement));
  parents.forEach((par) => {
    const longs = [...par.querySelectorAll(':scope > input.long')];
    const t = document.createElement('textarea'); t.className = 'rep';
    longs[0].replaceWith(t);
    longs.slice(1).forEach((x) => { const br = x.previousSibling; if (br && br.nodeName === 'BR') br.remove(); x.remove(); });
  });

  const champs = [...document.querySelectorAll('.rep')];

  // Sauvegarde automatique
  const sauve = JSON.parse(localStorage.getItem(KEY) || '[]');
  champs.forEach((c, k) => { if (sauve[k]) c.value = sauve[k]; });
  const ecrire = () => localStorage.setItem(KEY, JSON.stringify(champs.map((c) => c.value)));
  champs.forEach((c) => c.addEventListener('input', ecrire));

  // Chrono : démarre à la première saisie, survit à un rechargement
  const KT = KEY + ':t0';
  const chrono = document.createElement('span');
  chrono.style.cssText = 'font: bold 13px Arial; align-self: center; color: #333';
  const duree = () => { const t0 = +localStorage.getItem(KT); if (!t0) return null; return Math.floor((Date.now() - t0) / 1000); };
  const fmt = (sec) => sec == null ? '⏱ démarre à la 1re réponse' : `⏱ ${Math.floor(sec / 60)} min ${String(sec % 60).padStart(2, '0')}`;
  champs.forEach((c) => c.addEventListener('input', () => { if (!localStorage.getItem(KT)) localStorage.setItem(KT, Date.now()); }, { once: true }));
  setInterval(() => (chrono.textContent = fmt(duree())), 1000);
  chrono.textContent = fmt(duree());

  // Contexte d'un champ, pour l'export
  const propre = (s) => s.replace(/\s+/g, ' ').trim();
  const texte = (el) => { const k = el.cloneNode(true); k.querySelectorAll('.attendu').forEach((x) => x.remove()); return propre(k.textContent); };
  function contexte(c) {
    const td = c.closest('td');
    if (td) {
      const cl = td.cloneNode(true);
      cl.querySelectorAll('.attendu').forEach((x) => x.remove());
      cl.querySelectorAll('.rep').forEach((x) => x.replaceWith(' 【?】 '));
      if (propre(cl.textContent).replace('【?】', '').trim()) return propre(cl.textContent);
      const tr = td.parentElement, table = tr.closest('table');
      const col = [...tr.children].indexOf(td);
      const ligne = texte(tr.children[0]) || `ligne ${[...table.rows].indexOf(tr)}`;
      const entete = table.rows[0] && table.rows[0].children[col] ? texte(table.rows[0].children[col]) : `col ${col}`;
      return entete && entete !== ligne ? `${ligne} × ${entete}` : `${ligne}, case ${col + 1}`;
    }
    let bloc = c.closest('p, .phases > div, th, li');
    if (c.tagName === 'TEXTAREA') {
      const prev = c.previousElementSibling;
      bloc = prev && prev.nodeName !== 'BR' && propre(prev.textContent) ? prev : c.parentElement;
    }
    if (!bloc) bloc = c.parentElement;
    const clone = bloc.cloneNode(true);
    clone.querySelectorAll('.attendu').forEach((x) => x.remove());
    const idx = [...bloc.querySelectorAll('.rep')].indexOf(c);
    clone.querySelectorAll('.rep').forEach((x, k) => x.replaceWith(k === idx ? ' 【?】 ' : ' ___ '));
    return propre(clone.textContent);
  }

  function section(c) {
    let h = null;
    document.querySelectorAll('h2').forEach((x) => {
      if (x.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) h = x;
    });
    return h ? propre(h.textContent) : 'En-tête';
  }

  // Correction automatique : seulement si la feuille porte des réponses (data-c).
  // data-ok : réponses acceptées séparées par « | » (sinon data-c) ; data-ok="*" : pas de correction auto, on affiche la réponse.
  const attendu = (c) => c.closest('[data-c]');
  const norm = (v) => v.toLowerCase().replace(/\s+/g, '').replace(/[.,]$/, '').replace(/×/g, 'x');
  function verdict(c) {
    const a = attendu(c);
    if (!a) return null;
    const ok = a.dataset.ok ?? a.dataset.c;
    if (ok === '*') return 'comparer';
    if (!propre(c.value)) return 'vide';
    return ok.split('|').map(norm).includes(norm(c.value)) ? 'juste' : 'faux';
  }
  const corrigeable = champs.some((c) => attendu(c));
  let corrigee = false;
  function corriger() {
    document.querySelectorAll('.attendu').forEach((x) => x.remove());
    champs.forEach((c) => {
      c.classList.remove('juste', 'faux');
      const v = verdict(c);
      if (!v) return;
      if (v === 'juste') c.classList.add('juste');
      else {
        if (v === 'faux') c.classList.add('faux');
        const sp = document.createElement('span');
        sp.className = 'attendu';
        sp.textContent = (v === 'comparer' ? '≈ ' : '→ ') + attendu(c).dataset.c;
        c.after(sp);
      }
    });
    corrigee = true;
  }

  function markdown() {
    const titre = propre(document.querySelector('h1').textContent);
    const d = duree();
    let md = `# ${titre} : mes réponses\n\n_Rempli le ${new Date().toLocaleString('fr-FR')}`
      + (d != null ? ` · temps de remplissage : ${Math.round(d / 60)} min` : '') + `_\n`;
    let cur = null;
    const reponses = champs.filter((c) => !c.closest('.entete')); // jamais le prénom dans l'export
    if (corrigee) {
      const notes = reponses.map(verdict).filter((v) => v === 'juste' || v === 'faux' || v === 'vide');
      md += `\nCorrection automatique : ${notes.filter((v) => v === 'juste').length} / ${notes.length} justes`
        + ` (les calculs et les explications sont à comparer avec la réponse attendue).\n`;
    }
    reponses.forEach((c) => {
      const s = section(c);
      if (s !== cur) { md += `\n## ${s}\n\n`; cur = s; }
      const v = propre(c.value) || '_(vide)_';
      const vd = corrigee ? verdict(c) : null;
      if (vd) {
        const marque = { juste: '✓ juste', faux: '✗ faux', vide: '✗ pas de réponse', comparer: 'à comparer' }[vd];
        md += `- ${contexte(c)}\n  - ma réponse : **${v}**\n  - réponse attendue : ${attendu(c).dataset.c}\n  - ${marque}\n`;
      } else md += `- ${contexte(c)}\n  → **${v}**\n`;
    });
    return md;
  }

  const barre = document.createElement('div');
  barre.id = 'barre';
  const info = document.createElement('span');
  const b1 = document.createElement('button');
  b1.textContent = '⬇️ Exporter en Markdown';
  b1.onclick = () => {
    const blob = new Blob([markdown()], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = location.pathname.split('/').slice(-2, -1)[0] + (corrigee ? '-copie-corrigee.md' : '-reponses.md');
    a.click();
    info.textContent = 'Téléchargé ✓';
  };
  const b2 = document.createElement('button');
  b2.textContent = '📋 Copier';
  b2.onclick = () => navigator.clipboard.writeText(markdown()).then(() => (info.textContent = 'Copié ✓'));
  const b3 = document.createElement('button');
  b3.textContent = '🗑️ Vider';
  b3.onclick = () => { champs.forEach((c) => (c.value = '')); ecrire(); localStorage.removeItem(KT); info.textContent = 'Vidé'; };
  if (corrigeable) {
    const b0 = document.createElement('button');
    b0.textContent = '✅ Corriger';
    b0.onclick = () => { corriger(); b1.textContent = '⬇️ Télécharger ma copie corrigée'; info.textContent = 'Corrigé'; };
    barre.append(b0);
  }
  barre.append(chrono, info, b1, b2, b3);
  document.body.appendChild(barre);
  if (/[?&]dump\b/.test(location.search)) { const pre = document.createElement('pre'); pre.id = 'dump'; pre.textContent = markdown(); document.body.appendChild(pre); }
})();
