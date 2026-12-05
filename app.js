const {PDFDocument, degrees} = PDFLib;
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
const $ = id => document.getElementById(id);
let tool, files = [];

const bytes = async f => new Uint8Array(await f.arrayBuffer());
const load = async f => PDFDocument.load(await bytes(f));
const view = async f => pdfjsLib.getDocument({data: await bytes(f), isEvalSupported: false}).promise;
const base = f => f.name.replace(/\.[^.]+$/, '');
function save(data, name, type = 'application/pdf') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], {type}));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// "1-3,5" -> [0,1,2,4]
function pages(text, n) {
  if (!text.trim()) return [...Array(n).keys()];
  return text.split(',').flatMap(part => {
    const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    const a = m && +m[1], b = m && +(m[2] || m[1]);
    if (!m || a < 1 || b > n || a > b) throw Error('Invalid page range: ' + part);
    return Array.from({length: b - a + 1}, (_, i) => a - 1 + i);
  });
}
async function pick(src, idx) {
  const out = await PDFDocument.create();
  (await out.copyPages(src, idx)).forEach(p => out.addPage(p));
  return out.save();
}
const canvas = (w, h) => Object.assign(document.createElement('canvas'), {width: Math.ceil(w), height: Math.ceil(h)});
async function render(doc, n, scale) {
  const page = await doc.getPage(n), vp = page.getViewport({scale});
  const c = canvas(vp.width, vp.height);
  await page.render({canvasContext: c.getContext('2d'), viewport: vp}).promise;
  return {c, vp, page};
}
const blobBytes = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? b.arrayBuffer().then(ok) : no(Error('Page too large')), type, q));
// Text as an image, so Hindi and other scripts work
function textImage(text, size, color, family = 'sans-serif', weight = '') {
  const k = 3, font = `${weight} ${size * k}px ${family}`;
  const m = canvas(1, 1).getContext('2d'); m.font = font;
  const c = canvas(m.measureText(text).width + 4, size * k * 1.5), x = c.getContext('2d');
  x.font = font; x.fillStyle = color; x.textBaseline = 'middle'; x.fillText(text, 2, c.height / 2);
  return {c, w: c.width / k, h: c.height / k};
}
// Place a canvas at on-screen coordinates (points, top-left origin), respecting page rotation
async function stamp(doc, page, vp, c, x, y, w, h, opacity = 1) {
  const img = await doc.embedPng(await blobBytes(c, 'image/png'));
  const [px, py] = vp.convertToPdfPoint(x, y + h);
  page.drawImage(img, {x: px, y: py, width: w, height: h, rotate: degrees(vp.rotation), opacity});
}
async function stampAll(f, fn) {
  const doc = await load(f), v = await view(f);
  for (let i = 0; i < doc.getPageCount(); i++)
    await fn(doc, doc.getPage(i), (await v.getPage(i + 1)).getViewport({scale: 1}), i);
  save(await doc.save(), base(f) + '-pdfzen.pdf');
}

const range = '<label>Pages (e.g. 1-3,5) <input id="range"></label>';
const TOOLS = [
 {name: 'PDF Text Editor', help: 'Add or replace text, whiteout, draw and sign.', editor: true},
 {name: 'Merge PDF', help: 'Drag pages (or use the arrows) to set the order. Rotate or remove any page.', multi: true, organise: true, run: async () => {
   if (!order.length) throw Error('No pages left');
   const out = await PDFDocument.create(), src = new Map();
   for (const f of new Set(order.map(o => o.f))) {
     const d = await load(f), idx = order.filter(o => o.f === f).map(o => o.i);
     src.set(f, new Map((await out.copyPages(d, idx)).map((p, k) => [idx[k], p])));
   }
   for (const o of order) { const p = out.addPage(src.get(o.f).get(o.i)); p.setRotation(degrees((p.getRotation().angle + o.rot) % 360)); }
   save(await out.save(), 'merged.pdf'); }},
 {name: 'Split PDF', help: 'Every page becomes its own PDF (ZIP).', run: async ([f]) => {
   const s = await load(f), zip = new JSZip();
   for (const i of s.getPageIndices()) zip.file(`page-${i + 1}.pdf`, await pick(s, [i]));
   save(await zip.generateAsync({type: 'blob'}), base(f) + '-split.zip', 'application/zip'); }},
 {name: 'Extract / Reorder', help: 'Keep chosen pages, in the order you type them.', opts: range, run: async ([f]) => {
   const s = await load(f);
   save(await pick(s, pages($('range').value, s.getPageCount())), base(f) + '-pages.pdf'); }},
 {name: 'Delete Pages', help: 'Remove chosen pages.', opts: range, run: async ([f]) => {
   if (!$('range').value.trim()) throw Error('Enter pages to delete');
   const s = await load(f), del = new Set(pages($('range').value, s.getPageCount()));
   const keep = s.getPageIndices().filter(i => !del.has(i));
   if (!keep.length) throw Error('Cannot delete every page');
   save(await pick(s, keep), base(f) + '-trimmed.pdf'); }},
 {name: 'Rotate PDF', help: 'Rotate all pages.', opts: '<label>Angle <select id="angle"><option>90</option><option>180</option><option>270</option></select></label>', run: async ([f]) => {
   const d = await load(f);
   d.getPages().forEach(p => p.setRotation(degrees((p.getRotation().angle + +$('angle').value) % 360)));
   save(await d.save(), base(f) + '-rotated.pdf'); }},
 {name: 'Image to PDF', help: 'JPG, PNG or WebP into one PDF.', multi: true, accept: 'image/*', run: async () => {
   const out = await PDFDocument.create();
   for (const f of files) {
     const bmp = await createImageBitmap(f), c = canvas(bmp.width, bmp.height), x = c.getContext('2d');
     x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0);
     const img = await out.embedJpg(await blobBytes(c, 'image/jpeg', .92));
     out.addPage([img.width * .75, img.height * .75]).drawImage(img, {x: 0, y: 0, width: img.width * .75, height: img.height * .75});
   }
   save(await out.save(), 'images.pdf'); }},
 {name: 'PDF to JPG', help: 'Each page as an image (ZIP).', run: async ([f]) => {
   const v = await view(f), zip = new JSZip();
   for (let i = 1; i <= v.numPages; i++) zip.file(`page-${i}.jpg`, await blobBytes((await render(v, i, 2)).c, 'image/jpeg', .9));
   save(await zip.generateAsync({type: 'blob'}), base(f) + '-jpg.zip', 'application/zip'); }},
 {name: 'Compress PDF', help: 'Best for scanned files. Pages become images, so text is no longer selectable.', run: async ([f]) => {
   const v = await view(f), out = await PDFDocument.create();
   for (let i = 1; i <= v.numPages; i++) {
     const {c, vp} = await render(v, i, 1.3), img = await out.embedJpg(await blobBytes(c, 'image/jpeg', .6));
     const w = vp.width / 1.3, h = vp.height / 1.3;
     out.addPage([w, h]).drawImage(img, {x: 0, y: 0, width: w, height: h});
   }
   const data = await out.save();
   if (data.length >= f.size) throw Error('This file is already small; compression would not help.');
   save(data, base(f) + '-small.pdf'); }},
 {name: 'Watermark', help: 'Add faded text on every page.', opts: '<label>Text <input id="wm" value="PDFZEN"></label>', run: async ([f]) => {
   const t = textImage($('wm').value, 48, '#666');
   await stampAll(f, (d, p, vp) => { const k = Math.min(1, vp.width * .8 / t.w);
     return stamp(d, p, vp, t.c, (vp.width - t.w * k) / 2, (vp.height - t.h * k) / 2, t.w * k, t.h * k, .3); }); }},
 {name: 'Page Numbers', help: 'Number every page at the bottom.', run: async ([f]) => stampAll(f, (d, p, vp, i) => {
   const t = textImage(String(i + 1), 12, '#000');
   return stamp(d, p, vp, t.c, (vp.width - t.w) / 2, vp.height - t.h - 12, t.w, t.h); })},
 {name: 'PDF to Text', help: 'Extract selectable text. Scanned pages need OCR (not included).', run: async ([f]) => {
   const v = await view(f); let s = '';
   for (let i = 1; i <= v.numPages; i++) {
     const t = await (await v.getPage(i)).getTextContent();
     s += t.items.map(x => x.str + (x.hasEOL ? '\n' : '')).join('') + '\n\n';
   }
   if (!s.trim()) throw Error('No selectable text found');
   save(s, base(f) + '.txt', 'text/plain;charset=utf-8'); }}
];

// Editor. Edits are stored in page points (top-left origin).
const S = 1.5;
let ed = null, drag = null;
async function openEditor(f) {
  ed = null; selected = null; $('editor').hidden = true;
  ed = {file: f, doc: await view(f), n: 1, edits: []};
  $('editor').hidden = false; await show();
}
async function show() {
  const {c, vp, page} = await render(ed.doc, ed.n, S);
  const t = await page.getTextContent();
  closeInput();
  const fontName = id => { try { return page.commonObjs.get(id).name || ''; } catch { return ''; } };
  ed.items = t.items.filter(i => i.str.trim()).map(i => {
    const m = pdfjsLib.Util.transform(vp.transform, i.transform), size = Math.hypot(m[2], m[3]) / S;
    const name = fontName(i.fontName);
    return {key: ed.n + ':' + m[4] + ':' + m[5], str: i.str, family: t.styles[i.fontName]?.fontFamily || 'sans-serif',
      weight: (/italic|oblique/i.test(name) ? 'italic ' : '') + (/bold|black/i.test(name) ? 'bold' : ''), x: m[4] / S, y: m[5] / S - size, w: i.width, h: size * 1.25, size};
  });
  for (const el of [$('base'), $('over')]) { el.width = c.width; el.height = c.height; }
  $('base').getContext('2d').drawImage(c, 0, 0);
  $('pageNo').textContent = `${ed.n} / ${ed.doc.numPages}`;
  paint();
}
function drawEdit(x, e) {
  if (e.type === 'text') x.drawImage(e.img.c, e.x, e.y, e.img.w, e.img.h);
  else if (e.type === 'white') { x.fillStyle = '#fff'; x.fillRect(e.x, e.y, e.w, e.h); }
  else { x.strokeStyle = e.color; x.lineWidth = 2; x.lineCap = x.lineJoin = 'round'; x.beginPath();
    e.pts.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke(); }
}
function paint(extra) {
  const x = $('over').getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, x.canvas.width, x.canvas.height); x.setTransform(S, 0, 0, S, 0, 0);
  ed.edits.filter(e => e.page === ed.n).concat(extra || []).forEach(e => drawEdit(x, e));
  if (selected && selected.page === ed.n && ed.edits.includes(selected)) {
    x.save(); x.strokeStyle = '#0f766e'; x.lineWidth = 1; x.setLineDash([4, 3]);
    x.strokeRect(selected.x - 2, selected.y - 2, selected.img.w + 4, selected.img.h + 4); x.restore();
  }
}
const point = ev => { const r = $('over').getBoundingClientRect(); return [(ev.clientX - r.left) / S, (ev.clientY - r.top) / S]; };
const rect = (a, b) => ({type: 'white', page: ed.n, x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1])});
let finish = null, selected = null;
function newText(x, y, color, size) {
  const doc = ed, page = ed.n, box = document.createElement('input');
  box.id = 'inline'; box.placeholder = 'Type, then Enter';
  Object.assign(box.style, {left: x * S + 'px', top: (y - size * .75) * S + 'px', width: '220px', font: `${size * S}px sans-serif`, color});
  $('stage').append(box); box.focus();
  finish = cancel => {
    finish = null; const str = box.value; box.remove();
    if (cancel || !str || ed !== doc) return;
    const img = textImage(str, size, color);
    selected = {type: 'text', free: true, str, size, color, page, x, y: y - img.h / 2, img};
    ed.edits.push(selected); paint();
  };
  box.onkeydown = e => { if (e.key === 'Enter') finish?.(); if (e.key === 'Escape') finish?.(true); };
  box.onblur = () => finish?.();
}
function restyle() {
  if (!selected) return;
  selected.size = +$('size').value || selected.size; selected.color = $('color').value;
  selected.img = textImage(selected.str, selected.size, selected.color); paint();
}
$('size').oninput = $('color').oninput = restyle;
$('remove').onclick = () => { if (!selected) return; ed.edits = ed.edits.filter(e => e !== selected); selected = null; paint(); };
$('mode').onchange = () => { closeInput(); selected = null; if (ed) paint(); };
function closeInput() { finish?.(); }
// Type directly on top of the clicked line
function editLine(i, color) {
  closeInput();
  const page = ed.n, doc = ed, old = ed.edits.find(e => e.key === i.key && e.type === 'text');
  const white = ed.edits.find(e => e.key === i.key && e.type === 'white');
  const start = old ? old.str : white ? '' : i.str;
  const box = document.createElement('input');
  box.id = 'inline'; box.value = start;
  Object.assign(box.style, {left: i.x * S + 'px', top: i.y * S + 'px', width: Math.max(i.w * S + 40, 80) + 'px', height: i.h * S + 'px',
    font: `${i.weight} ${i.size * S}px ${i.family}`, color});
  $('stage').append(box); box.focus();
  finish = (cancel) => {
    finish = null; const s = box.value; box.remove();
    if (cancel || s === start || ed !== doc) return;
    ed.edits = ed.edits.filter(e => e.key !== i.key);
    const group = i.key + ':' + Date.now(), common = {group, key: i.key, page};
    ed.edits.push({...common, type: 'white', x: i.x, y: i.y, w: i.w, h: i.h});
    if (s) { const img = textImage(s, i.size, color, i.family, i.weight);
      ed.edits.push({...common, type: 'text', str: s, x: i.x - 2 / 3, y: i.y + i.size - img.h / 2 - i.size * .35, img}); }
    paint();
  };
  box.onkeydown = e => { if (e.key === 'Enter') finish?.(); if (e.key === 'Escape') finish?.(true); };
  box.onblur = () => finish?.();
}
$('over').onpointerdown = ev => {
  const [x, y] = point(ev), mode = $('mode').value, color = $('color').value, size = +$('size').value || 14;
  if (mode === 'text') {
    ev.preventDefault();
    if (finish) { closeInput(); return; }
    const hit = [...ed.edits].reverse().find(e => e.free && e.page === ed.n && x >= e.x - 6 && x <= e.x + e.img.w + 6 && y >= e.y - 6 && y <= e.y + e.img.h + 6);
    if (hit) { selected = hit; drag = {move: hit, dx: x - hit.x, dy: y - hit.y}; $('over').setPointerCapture(ev.pointerId); }
    else if (selected) selected = null;
    else newText(x, y, color, size);
    paint();
  } else if (mode === 'replace') {
    const i = ed.items.find(i => x >= i.x && x <= i.x + i.w && y >= i.y && y <= i.y + i.h);
    if (!i) return void ($('status').textContent = 'Tap directly on a line of text.');
    ev.preventDefault();
    editLine(i, color);
  } else {
    $('over').setPointerCapture(ev.pointerId);
    drag = mode === 'draw' ? {type: 'draw', page: ed.n, color, pts: [[x, y]]} : {start: [x, y]};
  }
};
$('over').onpointermove = ev => {
  if (!drag) return;
  if (drag.move) { const [x, y] = point(ev); drag.move.x = x - drag.dx; drag.move.y = y - drag.dy; paint(); return; }
  if (drag.pts) { drag.pts.push(point(ev)); paint(drag); } else paint(rect(drag.start, point(ev)));
};
$('over').onpointerup = ev => { if (!drag) return; if (drag.move) { drag = null; return; } ed.edits.push(drag.pts ? drag : rect(drag.start, point(ev))); drag = null; paint(); };
$('over').onpointercancel = () => { drag = null; paint(); };
$('undo').onclick = () => { closeInput(); const e = ed.edits.pop(); if (e?.group) ed.edits = ed.edits.filter(a => a.group !== e.group); paint(); };
$('prev').onclick = () => { closeInput(); if (ed.n > 1) { ed.n--; show(); } };
$('next').onclick = () => { closeInput(); if (ed.n < ed.doc.numPages) { ed.n++; show(); } };
async function exportEdits() {
  closeInput();
  await stampAll(ed.file, async (doc, page, vp, i) => {
    const list = ed.edits.filter(e => e.page === i + 1);
    if (!list.length) return;
    const c = canvas(vp.width * 3, vp.height * 3), x = c.getContext('2d');
    x.scale(3, 3); list.forEach(e => drawEdit(x, e));
    await stamp(doc, page, vp, c, 0, 0, vp.width, vp.height);
  });
}

// Previews
let order = [], dragged = null, version = 0;
async function preview() {
  const v = ++version, found = [];
  order = []; $('thumbs').replaceChildren();
  if (!tool || tool.editor) return;
  const old = new Map();
  for (const f of files) {
    if (f.type.startsWith('image/')) { const c = await createImageBitmap(f), t = canvas(160, 160 * c.height / c.width); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height); found.push({f, i: 0, rot: 0, c: t}); continue; }
    const d = await view(f);
    for (let n = 1; n <= d.numPages; n++) {
      if (v !== version) return;
      const w = (await d.getPage(n)).getViewport({scale: 1}).width;
      found.push({f, i: n - 1, rot: 0, c: (await render(d, n, 160 / w)).c});
    }
  }
  if (v !== version) return;
  order = found; grid();
}
function move(from, to) { if (to < 0 || to >= order.length) return; order.splice(to, 0, ...order.splice(from, 1)); grid(); }
function grid() {
  $('thumbs').replaceChildren(...order.map((o, k) => {
    const d = document.createElement('figure'), cap = document.createElement('figcaption');
    cap.textContent = `${k + 1}. ${o.f.name} (p${o.i + 1})`;
    o.c.style.transform = `rotate(${o.rot}deg)`; d.append(o.c, cap);
    if (tool.organise) {
      d.draggable = true;
      d.ondragstart = e => { dragged = k; e.dataTransfer.setData('text/plain', k); };
      d.ondragover = e => e.preventDefault();
      d.ondrop = e => { e.preventDefault(); if (dragged !== null) move(dragged, k); dragged = null; };
      const bar = document.createElement('div');
      for (const [label, title, fn] of [['←', 'Move earlier', () => move(k, k - 1)], ['→', 'Move later', () => move(k, k + 1)],
          ['⟳', 'Rotate', () => { o.rot = (o.rot + 90) % 360; grid(); }], ['✕', 'Remove', () => { order.splice(k, 1); grid(); }]]) {
        const b = document.createElement('button'); b.textContent = label; b.title = title; b.onclick = fn; bar.append(b);
      }
      d.append(bar);
    }
    return d;
  }));
}

// UI
function list() {
  $('list').replaceChildren(...files.map((f, i) => {
    const li = document.createElement('li'); li.textContent = f.name;
    for (const [label, fn] of [['↑', () => i && files.splice(i - 1, 0, ...files.splice(i, 1))], ['✕', () => files.splice(i, 1)]]) {
      const b = document.createElement('button'); b.textContent = label; b.onclick = () => { fn(); list(); if (tool.editor && !files.length) { closeInput(); ed = null; $('editor').hidden = true; } guard(preview); }; li.append(b);
    }
    return li;
  }));
}
function open(t) {
  tool = t; files = []; ed = null; order = []; version++; $('thumbs').replaceChildren(); list();
  $('grid').hidden = !!t; $('work').hidden = !t;
  if (!t) return;
  $('title').textContent = t.name; $('help').textContent = t.help; $('opts').innerHTML = t.opts || '';
  Object.assign($('file'), {value: '', multiple: !!t.multi, accept: t.accept || '.pdf,application/pdf'});
  $('editor').hidden = true; $('status').textContent = '';
}
async function guard(fn) {
  $('status').textContent = 'Working...'; $('run').disabled = true;
  try { await fn(); $('status').textContent = 'Ready.'; }
  catch (e) { $('status').textContent = /encrypt|password/i.test(e.message) ? 'Password-protected PDFs are not supported.' : 'Error: ' + e.message; }
  $('run').disabled = false;
}
function add(chosen) {
  if (!chosen.length) return;
  files = tool.multi ? files.concat(chosen) : [chosen[0]]; list();
  guard(tool.editor ? () => openEditor(files[0]) : preview);
}
$('file').onchange = e => { add([...e.target.files]); e.target.value = ''; };
$('drop').ondragover = e => e.preventDefault();
$('drop').ondrop = e => { e.preventDefault(); add([...e.dataTransfer.files]); };
$('run').onclick = () => guard(async () => {
  if (tool.editor) { if (!ed) throw Error('Choose a file first'); await exportEdits(); }
  else { if (!files.length) throw Error('Choose a file first'); await tool.run(files); }
});
$('home').onclick = () => open(null);
for (const t of TOOLS) {
  const b = document.createElement('button'); b.className = 'card';
  b.innerHTML = `<b>${t.name}</b><small>${t.help}</small>`; b.onclick = () => open(t); $('grid').append(b);
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// Install button
let installEvent = null;
if (matchMedia('(display-mode: standalone)').matches || navigator.standalone) $('install').hidden = true;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; });
addEventListener('appinstalled', () => { $('install').hidden = true; });
$('install').onclick = async () => {
  if (installEvent) { const e = installEvent; installEvent = null; await e.prompt(); return; }
  alert(/iphone|ipad/i.test(navigator.userAgent)
    ? 'iPhone/iPad: Safari > Share > Add to Home Screen'
    : 'Chrome: menu (3 dots) > Cast, save and share > Install page as app. Mac Safari: File > Add to Dock. If already installed, open PDFZEN from your apps.');
};
