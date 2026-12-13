// Staff-only Prepress tool. The plan record is the single copy of the approved layout.
const FoilPlanning = (() => {
  const plan = id => (db.plan || []).find(p => String(p.id) === String(id));
  const cast = value => String(value ?? '').trim().toLowerCase();
  const vehicle = record => record && (
    [record.type, record.werksoort, record.workType, record.workSoort, record.route]
      .some(value => ['voertuig', 'vehicle', 'voertuigbelettering', 'wrap'].includes(cast(value))) ||
    [record.vehicleId, record.voertuigId, record.voertuigid, record.vehicleData?.voertuigid]
      .some(value => !['', '0', '-', '—'].includes(cast(value))) ||
    Array.isArray(record.vehicleWorkflow?.parts)
  );
  const number = n => Number(n).toLocaleString('nl-NL', {maximumFractionDigits: 2});
  const fieldNumber = n => Number(n.toFixed(6));
  const label = kind => kind === 'print' ? 'Printfolie' : 'Snijfolie';
  const color = value => /^#[0-9a-f]{6}$/i.test(value) ? value : '#000000';

  function target(p) {
    if (clientMode || !p || p.dept !== 'Logistiek' || !PrintOrderPlanning.isPrepress(p)) return null;
    const {line, number: orderNumber} = OrderPlanning.planLine(db, p);
    const request = (db.requests || []).find(r => [p.sourceLineId, line?.sourceRequestId, line?.id]
      .some(id => id != null && String(id) === String(r.id)));
    if (![p, line, line?.approvedSnapshot, request].some(vehicle)) return null;
    return {line, orderNumber};
  }

  function button(p, className = 'btn small') {
    if (!target(p)) return '';
    return `<button type="button" class="${className}" data-foil-open="${esc(p.id)}">${p.foilLayout ? 'Folie-indeling bekijken' : 'Folie-indeling maken'}</button>`;
  }

  function orderLinks(activities = []) {
    const links = activities.filter(p => p.foilLayout && target(p)).map(p => {
      const totals = p.foilLayout.rolls.map(r => `${r.articleName || label(r.material)} ${color(r.color)} · ${number(r.meters)} m`).join(' / ');
      return `<li>${esc(p.subject)} · ${esc(totals)} ${button(p)}</li>`;
    });
    return links.length ? `<section class="box"><h3>Goedgekeurde folie-indelingen</h3><ul>${links.join('')}</ul></section>` : '';
  }

  function saveApproval(id, originalApproval, draft, engine) {
    if (!draft.source) throw Error('Selecteer eerst de bron-PDF.');
    const current = plan(id), link = target(current);
    if (!link?.line?.central) throw Error('Neem deze order eerst centraal over en open de planregel opnieuw.');
    if ((current.foilLayout?.approvalId ?? null) !== originalApproval)
      throw Error('De folie-indeling is intussen gewijzigd. Open de planregel opnieuw.');
    if (!CloudStorage.snapshot().has('plan|' + current.id)) throw Error('De planregel is nog niet centraal beschikbaar.');
    const rolls = engine.measure(draft.pieces, draft.placements, draft.edge, draft.gap);
    const approved = approvedRecord(current, link.line, link.orderNumber, draft, rolls);
    const previous = current.foilLayout;
    current.foilLayout = structuredClone(approved);
    try {
      const snapshot = QuickCalculations.persistentSnapshot(db);
      localStorage.setItem('dse-prototype-v1', JSON.stringify(snapshot));
    } catch (error) {
      if (previous) current.foilLayout = previous;
      else delete current.foilLayout;
      throw error;
    }
    return approved.approvalId;
  }

  function approvedRecord(p, line, orderNumber, draft, rolls) {
    return {
      version: 1, approvalId: crypto.randomUUID(), scale: 30, planId: p.id, orderLineId: line.id, orderNumber,
      source: draft.source, edgeCm: draft.edge, gapCm: draft.gap,
      pieces: draft.pieces, placements: draft.placements, rolls,
      approvedAt: new Date().toISOString()
    };
  }

  function open(id) {
    const p = plan(id), link = target(p);
    if (!link) return;
    const saved = p.foilLayout;
    showModal('Folie-indeling', '<div id="foil-editor">Folie-indeling laden…</div>',
      `Prepress · Order ${esc(link.orderNumber || p.order)} · ${esc(p.subject)}`);
    const root = document.querySelector('#foil-editor');
    Promise.all([import('./foil-layout-engine.mjs'), import('./foil-pdf.mjs')]).then(([engine, pdf]) => {
      if (root.isConnected) edit(root, p, saved, engine, pdf);
    }).catch(() => {
      if (root.isConnected) root.textContent = 'De folie-indeling kan niet worden geladen. Open het scherm opnieuw.';
    });
  }

  function edit(root, p, saved, engine, pdf) {
    const draft = saved ? structuredClone({source: saved.source, edge: saved.edgeCm, gap: saved.gapCm,
      pieces: saved.pieces, placements: saved.placements}) : {source: null, edge: 0.5, gap: 0.5, pieces: [], placements: {}};
    let originalApproval = saved?.approvalId ?? null;
    let nextId = Math.max(0, ...draft.pieces.map(piece => Number(piece.id))) + 1;
    let input = null, pageNumber = 1, unit, selection, origin, busy = false;
    let activeRoll = '', selectedItem = null, status = '';
    const selected = new Set();
    const canvas = document.createElement('canvas');
    let pageReady = false;
    let articleQuery = '';
    let rolls = saved?.rolls || [];
    const cleanup = new MutationObserver(() => {
      if (root.isConnected) return;
      cleanup.disconnect();
      input?.destroy().catch(() => {});
    });
    cleanup.observe(root.closest('#overlay'), {childList: true});
    root.innerHTML = `
      <div class="foil-source box">
        <label><span class="label">PDF met voertuigbelettering op schaal 1:30</span>
          <input class="field" type="file" accept=".pdf,application/pdf" data-foil-file>
        </label>
        <div data-foil-source-name class="subtext"></div>
        <div data-foil-preview hidden>
          <div class="foil-toolbar">
            <label><span class="label">Pagina</span><select class="field" data-foil-page></select></label>
            <label><span class="label">Foliesoort bij scan</span><select class="field" data-foil-type><option value="print">Printfolie</option><option value="cut">Snijfolie</option></select></label>
            <button type="button" class="btn" data-foil-scan>Gebied herkennen</button>
            <button type="button" class="btn" data-foil-reset>Hele pagina selecteren</button>
          </div>
          <p class="subtext">Sleep over de PDF om het gebied met belettering af te bakenen. Een nieuwe scan vervangt de onderdelen op deze pagina.</p>
          <div class="foil-pdf-frame"><span class="foil-crop" hidden></span><div class="foil-marks"></div></div>
        </div>
      </div>
      <div data-foil-message role="status"></div>
      <div data-foil-pieces></div>
      <div data-foil-rolls></div>
      <div class="actions"><button type="button" class="btn primary" data-foil-save data-save-action>Goedkeuren en opslaan</button>
        <button type="button" class="btn" data-foil-back>Terug naar planregel</button></div>`;
    const get = selector => root.querySelector(selector);
    const frame = get('.foil-pdf-frame');
    frame.prepend(canvas);
    const crop = get('.foil-crop');
    const marks = get('.foil-marks');
    root.closest('.drawer').querySelector('.screen-back').setAttribute('data-foil-back', '');
    root.closest('.drawer').querySelector('.screen-back').removeAttribute('data-action');

    function feedback(message = '', error = false) {
      status = message;
      const element = get('[data-foil-message]');
      element.className = message ? (error ? 'note foil-error' : 'note') : '';
      element.textContent = message;
    }

    function state(value) {
      busy = value;
      root.setAttribute('aria-busy', String(value));
    }

    function boxStyle(box) {
      return `left:${box.x / canvas.width * 100}%;top:${box.y / canvas.height * 100}%;width:${box.w / canvas.width * 100}%;height:${box.h / canvas.height * 100}%`;
    }

    function paintSource() {
      get('[data-foil-source-name]').textContent = draft.source ? `${draft.source.name} · schaal 1:30` : '';
      get('[data-foil-preview]').hidden = !pageReady;
      if (!pageReady) return;
      crop.hidden = !selection;
      crop.style.cssText = selection ? boxStyle(selection) : '';
      marks.innerHTML = draft.pieces.filter(item => item.page === pageNumber && item.box).map(item =>
        `<span class="${selected.has(item.id) ? 'selected' : ''}" style="${boxStyle(item.box)}"><b>${item.id}</b></span>`).join('');
    }

    function paintPieces() {
      const rows = draft.pieces.map(item => {
        const id = item.id;
        return `<tr><td><label class="foil-item"><input type="checkbox" data-foil-select="${id}" aria-label="Selecteer onderdeel ${id}" ${selected.has(id) ? 'checked' : ''}> ${id}${item.page ? ' · p. ' + item.page : ''}</label></td>
          <td><input type="color" value="${color(item.color)}" data-foil-item="${id}" data-key="color" aria-label="Kleur onderdeel ${id}"></td>
          <td><select class="field" data-foil-item="${id}" data-key="material" aria-label="Foliesoort onderdeel ${id}"><option value="print" ${item.material === 'print' ? 'selected' : ''}>Print</option><option value="cut" ${item.material === 'cut' ? 'selected' : ''}>Snij</option></select>
          <small>${item.articleRef ? esc(item.articleName + ' · ' + item.articleWidth + ' cm') : 'Standaardrol'}</small></td>
          ${['w', 'h'].map((key, index) => `<td><input class="field" type="number" min="0.01" max="5000" step="any" inputmode="decimal" value="${item[key]}" data-foil-item="${id}" data-key="${key}" aria-label="${index ? 'Lengte' : 'Breedte'} onderdeel ${id} in cm"></td>`).join('')}
          <td><input type="checkbox" data-foil-item="${id}" data-key="rotate" aria-label="Onderdeel ${id} mag 90 graden draaien" ${item.rotate ? 'checked' : ''}></td></tr>`;
      }).join('');
      get('[data-foil-pieces]').innerHTML = `<section class="box"><h3>Onderdelen op ware grootte</h3>
        <div class="foil-toolbar">
          <label><span class="label">Randmarge (cm)</span><input type="number" class="field" min="0" max="25" step="any" value="${draft.edge}" data-foil-margin="edge"></label>
          <label><span class="label">Tussenruimte (cm)</span><input type="number" class="field" min="0" max="25" step="any" value="${draft.gap}" data-foil-margin="gap"></label>
          <button type="button" class="btn" data-foil-pack ${rows ? '' : 'disabled'}>Indeling berekenen</button>
        </div>
        ${rows ? `<div class="table-scroll"><table class="foil-table"><thead><tr><th>Deel</th><th>Kleur</th><th>Folie</th><th>Breedte (cm)</th><th>Lengte (cm)</th><th>Draaien</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
        ${rows && typeof Vehicle !== 'undefined' ? `<div class="foil-toolbar">
          <label><span class="label">Folieartikel voor geselecteerde onderdelen</span>
            <input class="field" data-foil-article-query value="${esc(articleQuery)}" placeholder="Kleur, bestelnummer of leverancier" autocomplete="off">
          </label>
          <button type="button" class="btn small" data-foil-article-clear>Standaardrol gebruiken</button>
        </div><div data-foil-article-results aria-live="polite"></div>` : ''}
        <div class="actions">
          <button type="button" class="btn small" data-foil-add data-add-action>Onderdeel toevoegen</button>
          <button type="button" class="btn small" data-foil-combine ${selected.size < 2 ? 'disabled' : ''}>Samenvoegen</button>
          <button type="button" class="btn small" data-foil-remove ${selected.size ? '' : 'disabled'}>Selectie verwijderen</button>
        </div></section>`;
      paintArticles();
    }

    function paintArticles() {
      const results = get('[data-foil-article-results]');
      if (!results) return;
      const parts = draft.pieces.filter(p => selected.has(p.id));
      if (!parts.length || parts.some(p => p.material !== parts[0].material)) {
        results.textContent = 'Vink eerst onderdelen met dezelfde foliesoort aan.';
        return;
      }
      if (!articleQuery.trim()) {
        results.textContent = '';
        return;
      }
      const found = Vehicle.search(articleQuery, parts[0].material === 'print' ? 'printfolie' : 'snijfolie')
        .filter(a => a.width > 0 && a.width <= 500).slice(0, 15);
      results.innerHTML = found.map(a => `<button type="button" class="btn small" data-foil-article="${esc(a.ref)}">${esc(articleLabel(a) + ' · ' + a.width + ' cm')}</button>`).join('') ||
        'Geen folieartikel gevonden.';
    }

    function articleLabel(article) {
      return [article.name, article.supplier || 'leverancier onbekend', article.orderNumber || article.code].filter(Boolean).join(' · ');
    }

    function setArticle(button) {
      const parts = draft.pieces.filter(p => selected.has(p.id));
      if (!parts.length) throw Error('Vink eerst de onderdelen aan.');
      if (button.dataset.foilArticle) {
        const article = Vehicle.material(button.dataset.foilArticle);
        const kind = article.kind === 'printfolie' ? 'print' : 'cut';
        if (!article.width || parts.some(p => p.material !== kind)) throw Error('Kies een artikel van dezelfde foliesoort.');
        for (const part of parts) Object.assign(part, {articleRef: article.ref, articleName: articleLabel(article), articleWidth: article.width});
      } else {
        for (const part of parts) {
          delete part.articleRef;
          delete part.articleName;
          delete part.articleWidth;
        }
      }
      draft.placements = {};
      update();
    }

    function paintRolls() {
      let problem = '';
      try {
        rolls = Object.keys(draft.placements).length ? engine.measure(draft.pieces, draft.placements, draft.edge, draft.gap) : [];
      } catch (error) {
        problem = error.message;
        rolls = [];
      }
      get('[data-foil-save]').disabled = !rolls.length || !target(plan(p.id))?.line?.central;
      const output = get('[data-foil-rolls]');
      if (!rolls.length && !problem) {
        output.innerHTML = !target(plan(p.id))?.line?.central ?
          '<p class="note">Neem deze order eerst centraal over om de folie-indeling te kunnen opslaan.</p>' : '';
        return;
      }
      const groups = engine.groupByRoll(draft.pieces);
      if (!groups.has(activeRoll)) activeRoll = groups.keys().next().value;
      const items = groups.get(activeRoll) || [];
      const roll = rolls.find(r => engine.rollKey(r) === activeRoll);
      if (!items.some(item => item.id === selectedItem)) selectedItem = items[0]?.id;
      const item = items.find(item => item.id === selectedItem);
      const position = item && draft.placements[item.id];
        const drawnHeight = roll ? Math.max(roll.length, roll.meters * 100) : 0;
      const visual = roll ? `<div class="foil-map" aria-label="Bovenaanzicht van de rol">
        <div class="foil-roll" style="width:${roll.width * 2}px;height:${Math.max(2, drawnHeight * 2)}px">
          ${roll.items.map(piece => `<button type="button" class="foil-shape ${piece.id === selectedItem ? 'selected' : ''}" data-foil-position-select="${piece.id}" title="Onderdeel ${piece.id}" aria-label="Kies onderdeel ${piece.id}" style="left:${piece.x * 2}px;top:${piece.y * 2}px;width:${piece.w * 2}px;height:${piece.h * 2}px;background:${color(roll.color)}"><span>${piece.id}</span></button>`).join('')}
        </div></div>` : '';
      output.innerHTML = `<section class="box"><h3>Rolindeling</h3>
        ${rolls.length ? `<div class="table-scroll"><table><thead><tr><th>Kleur</th><th>Folie</th><th>Rolbreedte</th><th>Benodigd</th><th>Benutting</th></tr></thead><tbody>${rolls.map(r => `<tr><td><span class="foil-swatch" style="background:${color(r.color)}"></span> ${esc(r.color)}</td><td>${esc(r.articleName || label(r.material))}</td><td>${r.width} cm</td><td><strong>${number(r.meters)} m</strong></td><td>${r.usePercent}%</td></tr>`).join('')}</tbody></table></div>` : ''}
        ${problem ? `<p class="note foil-error" role="alert">${esc(problem)}</p>` : ''}
        <div class="foil-toolbar">
          <label><span class="label">Rol bekijken</span><select class="field" data-foil-roll>${[...groups].map(([key, [i]]) => `<option value="${esc(key)}" ${key === activeRoll ? 'selected' : ''}>${esc(i.articleName || label(i.material))} · ${esc(i.color)}</option>`).join('')}</select></label>
          <label><span class="label">Onderdeel</span><select class="field" data-foil-piece>${items.map(i => `<option value="${i.id}" ${i.id === selectedItem ? 'selected' : ''}>Deel ${i.id}</option>`).join('')}</select></label>
        </div>
        ${position ? `<div class="foil-toolbar">
          <label><span class="label">Vanaf links (cm)</span><input type="number" step="any" class="field" data-foil-offset="x" value="${fieldNumber(position.x)}"></label>
          <label><span class="label">Vanaf rolbegin (cm)</span><input type="number" step="any" class="field" data-foil-offset="y" value="${fieldNumber(position.y)}"></label>
          <label class="foil-turn"><input type="checkbox" data-foil-offset="turned" ${position.turned ? 'checked' : ''} ${item.rotate ? '' : 'disabled'}> 90° gedraaid</label>
          <button type="button" class="btn" data-foil-position>Positie toepassen</button>
        </div>` : ''}
        ${visual ? `<p class="subtext">Rol ${roll.width} cm breed · gemeten lengte ${number(roll.length)} cm. De vakken en benutting zijn gebaseerd op de buitenmaten.</p>${visual}` : ''}
        ${!target(plan(p.id))?.line?.central ? '<p class="note">Neem deze order eerst centraal over om de folie-indeling te kunnen opslaan.</p>' : ''}
      </section>`;
    }

    function update() {
      paintSource();
      paintPieces();
      paintRolls();
    }

    function scan() {
      const area = selection || {x: 0, y: 0, w: canvas.width, h: canvas.height};
      const result = engine.detectPieces(canvas.getContext('2d').getImageData(area.x, area.y, area.w, area.h), unit);
      if (!result.pieces.length) throw Error('Geen onderdelen in dit gebied gevonden. Pas het gebied aan of voeg onderdelen handmatig toe.');
      const other = draft.pieces.filter(item => item.page !== pageNumber);
      if (result.truncated || other.length + result.pieces.length > engine.MAX_PIECES)
        throw Error('Te veel kleurvlakken gevonden. Kies een kleiner gebied of gebruik een PDF met alleen de belettering.');
      const material = get('[data-foil-type]').value;
      draft.pieces = other.concat(result.pieces.map(({box, count, ...part}) => ({
        ...part, id: nextId++, material, page: pageNumber, unit, rotate: false,
        box: {...box, x: box.x + area.x, y: box.y + area.y}
      })));
      selected.clear();
      draft.placements = {};
      const found = `${result.pieces.length} onderdelen gevonden op pagina ${pageNumber}.`;
      try {
        draft.placements = engine.pack(draft.pieces, draft.edge, draft.gap, StickerLayout);
        feedback(found + ' Controleer kleur, maat en draairichting.');
      } catch (error) {
        feedback(found + ' ' + error.message, true);
      }
      update();
    }

    async function loadPage(shouldScan) {
      pageReady = false;
      paintSource();
      selection = null;
      unit = await pdf.renderPage(input.doc, pageNumber, canvas);
      if (!root.isConnected) return;
      pageReady = true;
      paintSource();
      if (shouldScan) scan();
    }

    async function loadFile(file) {
      const loaded = await pdf.readPdf(file);
      if (!root.isConnected) {
        await loaded.destroy();
        return;
      }
      if (input) await input.destroy();
      input = loaded;
      pageNumber = 1;
      nextId = 1;
      draft.source = {name: file.name, pages: input.doc.numPages};
      draft.pieces = [];
      draft.placements = {};
      selected.clear();
      update();
      const pages = get('[data-foil-page]');
      pages.replaceChildren();
      for (let n = 1; n <= input.doc.numPages; n++) pages.add(new Option(String(n), String(n)));
      await loadPage(true);
    }

    function point(event) {
      const area = frame.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(canvas.width, Math.round((event.clientX - area.left) / area.width * canvas.width))),
        y: Math.max(0, Math.min(canvas.height, Math.round((event.clientY - area.top) / area.height * canvas.height)))
      };
    }
    frame.addEventListener('pointerdown', event => {
      if (busy || event.button !== 0) return;
      origin = point(event);
      frame.setPointerCapture(event.pointerId);
    });
    frame.addEventListener('pointermove', event => {
      if (!origin) return;
      const end = point(event);
      selection = {x: Math.min(origin.x, end.x), y: Math.min(origin.y, end.y), w: Math.abs(end.x - origin.x), h: Math.abs(end.y - origin.y)};
      paintSource();
    });
    for (const name of ['pointerup', 'pointercancel']) frame.addEventListener(name, () => {
      origin = null;
      if (selection && (!selection.w || !selection.h)) selection = null;
      paintSource();
    });

    async function approve() {
      originalApproval = saveApproval(p.id, originalApproval, draft, engine);
      await CloudStorage.sync().catch(error => {
        throw Error('De lokale kopie is bewaard. Centraal opslaan is nog niet bevestigd. ' + error.message);
      });
      if (plan(p.id)?.foilLayout?.approvalId !== originalApproval)
        throw Error('De centrale opslag heeft deze goedkeuring niet bevestigd. Open de planregel opnieuw.');
      if (root.isConnected) feedback('Goedgekeurde folie-indeling en rolmeters zijn centraal opgeslagen.');
    }

    async function action(callback) {
      if (busy) return;
      feedback();
      state(true);
      try {
        await callback();
      } catch (error) {
        if (root.isConnected) feedback(error.message, true);
      } finally {
        if (root.isConnected) state(false);
      }
    }

    root.closest('.drawer').addEventListener('click', event => {
      const b = event.target.closest('button');
      if (!b || busy) return;
      if (b.hasAttribute('data-foil-back')) return Planning.open(p.id);
      if (b.hasAttribute('data-foil-reset')) {
        selection = null;
        return paintSource();
      }
      if (b.hasAttribute('data-foil-scan')) return action(scan);
      if (b.hasAttribute('data-foil-pack')) return action(() => {
        draft.placements = engine.pack(draft.pieces, draft.edge, draft.gap, StickerLayout);
        paintRolls();
      });
      if (b.hasAttribute('data-foil-save')) return action(approve);
      if (b.hasAttribute('data-foil-article') || b.hasAttribute('data-foil-article-clear')) return action(() => setArticle(b));
      if (b.dataset.foilPositionSelect) {
        selectedItem = Number(b.dataset.foilPositionSelect);
        return paintRolls();
      }
      if (b.hasAttribute('data-foil-position')) {
        const placements = {...draft.placements, [selectedItem]: {
          x: get('[data-foil-offset="x"]').valueAsNumber,
          y: get('[data-foil-offset="y"]').valueAsNumber,
          turned: get('[data-foil-offset="turned"]').checked
        }};
        try {
          engine.measure(draft.pieces, placements, draft.edge, draft.gap);
        } catch (error) {
          return feedback(error.message, true);
        }
        draft.placements = placements;
        feedback();
        return paintRolls();
      }
      if (b.hasAttribute('data-foil-add')) {
        if (draft.pieces.length >= engine.MAX_PIECES) return feedback('Het maximum aantal onderdelen is bereikt.', true);
        draft.pieces.push({id: nextId++, color: '#000000', material: get('[data-foil-type]').value, w: 10, h: 10, rotate: false});
      } else if (b.hasAttribute('data-foil-remove')) {
        draft.pieces = draft.pieces.filter(item => !selected.has(item.id));
      } else if (b.hasAttribute('data-foil-combine')) {
        try {
          const group = engine.combine(draft.pieces.filter(item => selected.has(item.id)));
          draft.pieces = [...draft.pieces.filter(item => !selected.has(item.id)), group];
        } catch (error) {
          return feedback(error.message, true);
        }
      } else return;
      draft.placements = {};
      selected.clear();
      feedback();
      update();
    });

    root.addEventListener('input', event => {
      if (!event.target.hasAttribute('data-foil-article-query')) return;
      articleQuery = event.target.value;
      paintArticles();
    });
    root.addEventListener('change', event => {
      if (busy) return;
      const node = event.target;
      if (node.hasAttribute('data-foil-file') && node.files.length) return action(async () => {
        const file = node.files[0];
        node.value = '';
        if (draft.pieces.length && !window.confirm('De onderdelen in deze bewerking vervangen door de nieuwe PDF?')) return;
        await loadFile(file);
      });
      if (node.hasAttribute('data-foil-page')) return action(async () => {
        pageNumber = Number(node.value);
        await loadPage(!draft.pieces.some(item => item.page === pageNumber));
      });
      if (node.dataset.foilSelect) {
        const id = Number(node.dataset.foilSelect);
        if (node.checked) selected.add(id);
        else selected.delete(id);
        get('[data-foil-combine]').disabled = selected.size < 2;
        get('[data-foil-remove]').disabled = !selected.size;
        paintArticles();
        return paintSource();
      }
      if (node.hasAttribute('data-foil-roll')) {
        activeRoll = node.value;
        selectedItem = null;
        return paintRolls();
      }
      if (node.hasAttribute('data-foil-piece')) {
        selectedItem = Number(node.value);
        return paintRolls();
      }
      if (node.dataset.foilMargin) draft[node.dataset.foilMargin] = node.valueAsNumber;
      else if (node.dataset.foilItem) {
        const item = draft.pieces.find(i => i.id === Number(node.dataset.foilItem));
        if (node.dataset.key === 'material' && item.material !== node.value) {
          delete item.articleRef;
          delete item.articleName;
          delete item.articleWidth;
          node.closest('td').querySelector('small').textContent = 'Standaardrol';
        }
        item[node.dataset.key] = node.type === 'checkbox' ? node.checked : node.type === 'number' ? node.valueAsNumber : node.value;
        if (node.dataset.key === 'material') paintArticles();
      } else return;
      draft.placements = {};
      paintRolls();
      if (status) feedback();
    });

    update();
    if (saved?.approvedAt) feedback('Goedgekeurd op ' + DateFields.timestamp(saved.approvedAt,{time:true,seconds:true}) + '.');
  }

  document.addEventListener('click', event => {
    const b = event.target.closest?.('[data-foil-open]');
    if (b) open(b.dataset.foilOpen);
  });
  return {button, orderLinks};
})();
