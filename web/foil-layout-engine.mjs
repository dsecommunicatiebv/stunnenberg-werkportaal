// Centimeters at production size. PDF user units are normalized by PDF.js.
export const SCALE = 30;
export const CM_PER_POINT = 2.54 / 72 * SCALE;
export const ROLLS = Object.freeze({print: {width: 137, step: 50}, cut: {width: 126, step: 100}});
export const MAX_PIECES = 200;
const epsilon = 1e-7;
const roundUp = n => Math.ceil((n - epsilon) * 100) / 100;
const distance = (a, b) => a.reduce((sum, value, i) => sum + (value - b[i]) ** 2, 0);

export function detectPieces({data, width, height}, cmPerPixel) {
  const size = width * height;
  const buckets = Array.from({length: 4096}, () => [0, 0, 0, 0]);
  const bin = (r, g, b) => (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
  const pixels = new Uint16Array(size);
  for (let i = 0, j = 0; i < size; i++, j += 4) {
    if (data[j + 3] < 210) continue;
    const key = bin(data[j], data[j + 1], data[j + 2]);
    pixels[i] = key + 1;
    const stats = buckets[key];
    stats[0]++;
    stats[1] += data[j];
    stats[2] += data[j + 1];
    stats[3] += data[j + 2];
  }
  const colors = [];
  const minimum = Math.min(32, Math.max(5, Math.floor(size * 0.000004)));
  const averages = buckets.map(([n, ...rgb]) => n ? rgb.map(v => Math.round(v / n)) : null);
  const order = buckets.map(([n], i) => i).filter(i => buckets[i][0] >= minimum)
    .sort((a, b) => buckets[b][0] - buckets[a][0]);
  for (const i of order) {
    if (colors.length === 32) break;
    if (colors.every(rgb => distance(rgb, averages[i]) > 38 ** 2)) colors.push(averages[i]);
  }
  const classes = averages.map(rgb => {
    if (!rgb) return 0;
    let best = 52 ** 2;
    let label = 0;
    for (const [i, color] of colors.entries()) {
      const d = distance(rgb, color);
      if (d < best) {
        label = i + 1;
        best = d;
      }
    }
    return label;
  });
  const queue = new Int32Array(size);
  const pieces = [];
  for (let i = 0; i < size; i++) pixels[i] = pixels[i] ? classes[pixels[i] - 1] : 0;
  for (let i = 0; i < size; i++) {
    const label = pixels[i];
    if (!label) continue;
    let count = 1, x0 = i % width, x1 = x0, y0 = Math.floor(i / width), y1 = y0;
    queue[0] = i;
    pixels[i] = 0;
    for (let head = 0; head < count; head++) {
      const pos = queue[head], x = pos % width, y = Math.floor(pos / width);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const neighbor = ny * width + nx;
          if (pixels[neighbor] !== label) continue;
          pixels[neighbor] = 0;
          queue[count++] = neighbor;
        }
      }
    }
    if (count < minimum) continue;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, rgb = colors[label - 1];
    const edges = Number(x0 === 0) + Number(x1 === width - 1) + Number(y0 === 0) + Number(y1 === height - 1);
    if (edges >= 3 && Math.min(...rgb) >= 230 && count > size / 2) continue;
    pieces.push({color: '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join(''),
      box: {x: x0, y: y0, w, h}, w: roundUp(w * cmPerPixel), h: roundUp(h * cmPerPixel), count});
  }
  pieces.sort((a, b) => b.count - a.count);
  return {pieces: pieces.slice(0, MAX_PIECES), truncated: pieces.length > MAX_PIECES};
}

export const rollKey = piece => piece.material + '|' + piece.color.toLowerCase() +
  (piece.articleRef ? '|' + piece.articleRef + '|' + piece.articleWidth : '');

export function groupByRoll(pieces) {
  const groups = new Map();
  for (const piece of pieces) {
    const key = rollKey(piece);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(piece);
  }
  return groups;
}

export function pack(pieces, edge, gap, layoutEngine) {
  checkMargins(edge, gap);
  checkPieces(pieces);
  const grouped = groupByRoll(pieces);
  const placements = {};
  for (const group of grouped.values()) {
    const width = (group[0].articleWidth ?? ROLLS[group[0].material].width) - 2 * edge;
    // The existing rectangle optimizer has a 20-format cap and one rotation setting.
    // For larger or mixed-direction groups use the direction-aware shelf search.
    const sameDirection = group.every(p => p.rotate === group[0].rotate);
    const fallback = shelf(group, width, gap);
    if (group.length <= 20 && sameDirection && fallback) {
      const result = layoutEngine.calculate({
        width, gap, rotate: group[0].rotate,
        formats: group.map(p => ({width: p.w, height: p.h, qty: 1}))
      });
      const sheet = result.sheets[0];
      if (sheet && sheet.height <= fallback.length + epsilon) {
        for (const item of sheet.items) {
          placements[group[item.format].id] = {x: item.x + edge, y: item.y + edge, turned: item.rotated};
        }
        continue;
      }
    }
    if (!fallback) throw Error('Een onderdeel past niet op de rol. Controleer de maat, marge of draairichting.');
    for (const {id, x, y, turned} of fallback.items) placements[id] = {x: x + edge, y: y + edge, turned};
  }
  return placements;
}

function shelf(group, width, gap) {
  const orders = [
    (a, b) => b.w * b.h - a.w * a.h,
    (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h),
    (a, b) => b.h - a.h,
    (a, b) => b.w - a.w
  ];
  const shapes = new Map(group.map(p => [p.id, [
    {w: p.w, h: p.h, turned: false}, ...(p.rotate && p.w !== p.h ? [{w: p.h, h: p.w, turned: true}] : [])
  ].filter(o => o.w <= width + epsilon)]));
  if ([...shapes.values()].some(o => !o.length)) return null;
  let best = null;
  for (const order of orders) for (const wider of [false, true]) {
    const rows = [], items = [];
    let length = 0;
    for (const {id} of [...group].sort(order)) {
      let choice;
      for (const row of rows) for (const o of shapes.get(id)) {
        if (row.x + o.w > width + epsilon || o.h > row.h + epsilon) continue;
        const waste = (row.h - o.h) * o.w + (width - row.x - o.w) * row.h;
        if (!choice || waste < choice.waste) choice = {row, o, waste};
      }
      if (!choice) {
        const o = [...shapes.get(id)].sort((a, b) => wider ? b.w - a.w : a.h - b.h)[0];
        const row = {x: 0, y: rows.length ? length + gap : 0, h: o.h};
        rows.push(row);
        length = row.y + row.h;
        choice = {row, o};
      }
      const {row, o} = choice;
      items.push({id, x: row.x, y: row.y, turned: o.turned});
      row.x += o.w + gap;
    }
    if (!best || best.length > length) best = {length, items};
  }
  return best;
}

function checkMargins(edge, gap) {
  if (![edge, gap].every(n => Number.isFinite(n) && n >= 0 && n <= 25))
    throw Error('Vul voor de randmarge en tussenruimte een maat tussen 0 en 25 cm in.');
}

function checkPieces(pieces) {
  if (!pieces.length || pieces.length > MAX_PIECES || new Set(pieces.map(p => p.id)).size !== pieces.length)
    throw Error('Gebruik 1 t/m ' + MAX_PIECES + ' onderdelen.');
  for (const p of pieces) {
    if (!Object.hasOwn(ROLLS, p.material) || !/^#[0-9a-f]{6}$/i.test(p.color) ||
        (p.articleRef !== undefined && (typeof p.articleRef !== 'string' || !/^[\w:.-]{1,180}$/.test(p.articleRef) ||
          !Number.isFinite(p.articleWidth) || p.articleWidth <= 0 || p.articleWidth > 500)) ||
        (p.articleWidth !== undefined && !p.articleRef) ||
        ![p.w, p.h].every(n => Number.isFinite(n) && n > 0 && n <= 5000))
      throw Error('Controleer de maten, kleur en folie bij onderdeel ' + p.id + '.');
  }
}

export function measure(pieces, placements, edge, gap) {
  checkMargins(edge, gap);
  checkPieces(pieces);
  const grouped = groupByRoll(pieces);
  return [...grouped.values()].map(group => {
    const {material, color, articleRef, articleName, articleWidth} = group[0];
    const {width: defaultWidth, step} = ROLLS[material];
    const width = articleWidth ?? defaultWidth;
    const items = group.map(p => {
      const {x, y, turned} = placements[p.id] || {};
      const w = turned ? p.h : p.w, h = turned ? p.w : p.h;
      if (![x, y].every(Number.isFinite) || x < edge - epsilon || y < edge - epsilon ||
          x + w + edge > width + epsilon || y + h > 1100000 || (turned && !p.rotate))
        throw Error('Onderdeel ' + p.id + ' valt buiten de rolmarge of is verkeerd gedraaid.');
      return {id: p.id, x, y, w, h, turned: !!turned};
    });
    for (const [i, a] of items.entries()) for (const b of items.slice(0, i)) {
      if (a.x + a.w + gap > b.x + epsilon && b.x + b.w + gap > a.x + epsilon &&
          a.y + a.h + gap > b.y + epsilon && b.y + b.h + gap > a.y + epsilon)
        throw Error('Onderdelen ' + a.id + ' en ' + b.id + ' overlappen of hebben te weinig tussenruimte.');
    }
    const length = Math.max(...items.map(p => p.y + p.h)) + edge;
    const meters = Math.ceil((length - epsilon) / step) * step / 100;
    const area = items.reduce((sum, p) => sum + p.w * p.h, 0);
    return {material, color, width, length, meters, ...(articleRef?{articleRef,articleName,articleWidth}:{}), usePercent: Math.round(area / (width * meters * 100) * 100), items};
  });
}

export function combine(pieces) {
  const first = pieces[0];
  if (pieces.length < 2 || pieces.some(p => p.page !== first.page || !p.box || p.color !== first.color || rollKey(p) !== rollKey(first)))
    throw Error('Selecteer minimaal twee PDF-onderdelen van dezelfde pagina, kleur en folievariant.');
  const x = Math.min(...pieces.map(p => p.box.x)), y = Math.min(...pieces.map(p => p.box.y));
  const w = Math.max(...pieces.map(p => p.box.x + p.box.w)) - x;
  const h = Math.max(...pieces.map(p => p.box.y + p.box.h)) - y;
  return {...first, box: {x, y, w, h}, w: roundUp(w * first.unit), h: roundUp(h * first.unit),
    rotate: pieces.every(p => p.rotate)};
}
