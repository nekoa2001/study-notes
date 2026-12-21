'use strict';
/* 學習筆記 — 第 1 步：首頁、建立新選單、資料夾、筆記本、QuickNote、手寫 */

// ---------- 常數 ----------
const PAGE_W = 1000, PAGE_H = 1414;           // 頁面座標（A4 比例）
const PAPERS = { blank: '空白', lined: '橫線', grid: '方格', dots: '點陣' };
const COVERS = ['#5b6cf0', '#ef6f6c', '#f4a259', '#5fb49c', '#8e7dbe', '#3d405b', '#c9cba3', '#9aa0a6'];
const INKS = ['#e53935', '#5aa9e6', '#1c1c1e', '#6a3fb5', '#f08a24', '#2a52be'];
const TONES = { cream: '#fbf7e9', white: '#ffffff' };
const HL_INKS = ['#ffe14d', '#7dff8a', '#7fd4ff', '#ff9ad5', '#ffb86b', '#c9a7ff'];
const WIDTHS = { pen: [2, 4, 7], highlighter: [16, 26, 38], eraser: [12, 24, 44] };
// 文字字型：都用 iPad 內建字型，離線也能用（英文字型遇到中文會自動改用蘋方）
const FONTS = {
  pingfang: ['蘋方 黑體', '"PingFang TC", "Heiti TC", sans-serif', 400],
  pingfangLight: ['蘋方 細體', '"PingFang TC", "Heiti TC", sans-serif', 300],
  pingfangBold: ['蘋方 粗體', '"PingFang TC", "Heiti TC", sans-serif', 600],
  noteworthy: ['Noteworthy（手寫）', 'Noteworthy, "PingFang TC", cursive', 400],
  chalkboard: ['Chalkboard SE（粉筆）', '"Chalkboard SE", "PingFang TC", cursive', 400],
  marker: ['Marker Felt（麥克筆）', '"Marker Felt", "PingFang TC", fantasy', 400],
  snell: ['Snell Roundhand（草寫）', '"Snell Roundhand", "PingFang TC", cursive', 400],
  avenir: ['Avenir Next', '"Avenir Next", "PingFang TC", sans-serif', 400],
  georgia: ['Georgia（襯線）', 'Georgia, "Times New Roman", "PingFang TC", serif', 400],
  typewriter: ['American Typewriter（打字機）', '"American Typewriter", "Courier New", "PingFang TC", monospace', 400],
  courier: ['Courier New（等寬）', '"Courier New", "PingFang TC", monospace', 400],
};
const TEXT_SIZES = [12, 14, 16, 20, 24, 28, 32, 40, 48, 64, 80];
const TEXT_PAD = 8;
function textFont(st) {
  const f = FONTS[st.font] || FONTS.pingfang;
  return `${st.i ? 'italic ' : ''}${st.b ? 700 : f[2]} ${st.size}px ${f[1]}`;
}
// 逐字換行（中文沒有空白，所以以字為單位）
function wrapText(ctx, text, maxW) {
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const ch of para) {
      if (line && ctx.measureText(line + ch).width > maxW) { lines.push(line); line = ch; }
      else line += ch;
    }
    lines.push(line);
  }
  return lines;
}
const measureCtx = document.createElement('canvas').getContext('2d');

// ---------- 工具 ----------
const $ = (s, el = document) => el.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const fmtDate = (t) => { const d = new Date(t); return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`; };
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), 2200);
}

// ---------- IndexedDB ----------
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('study-notes', 2);
      r.onupgradeneeded = (ev) => {
        const db = r.result;
        if (ev.oldVersion < 2 && !db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'id' });
        if (ev.oldVersion >= 1) return;
        const items = db.createObjectStore('items', { keyPath: 'id' });
        items.createIndex('parentId', 'parentId');
        const pages = db.createObjectStore('pages', { keyPath: 'id' });
        pages.createIndex('notebookId', 'notebookId');
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode);
      const out = fn(t.objectStore(store));
      t.oncomplete = () => res(out && 'result' in out ? out.result : out);
      t.onerror = () => rej(t.error);
    });
  },
  all(store) { return this.tx(store, 'readonly', s => s.getAll()); },
  get(store, id) { return this.tx(store, 'readonly', s => s.get(id)); },
  put(store, v) { return this.tx(store, 'readwrite', s => s.put(v)); },
  del(store, id) { return this.tx(store, 'readwrite', s => s.delete(id)); },
};

// ---------- 狀態 ----------
let items = [];                 // 所有資料夾與筆記本
let currentFolder = null;       // 首頁目前所在資料夾
const settings = Object.assign(
  { tool: 'pen', hlOnly: false, text: { size: 24, font: 'pingfang', b: false, i: false, align: 'left', lh: 1.4, c: '#1c1c1e', box: 'none' }, penKind: 'fountain', penColor: INKS[2], hlColor: HL_INKS[0], width: { pen: 1, highlighter: 1, eraser: 1 }, pencilOnly: true, customPen: [], customHl: [], eraserKind: 'partial', liveTranscript: true },
  JSON.parse(localStorage.getItem('settings') || '{}')
);
const saveSettings = () => localStorage.setItem('settings', JSON.stringify(settings));

// ================= 首頁 =================
async function loadItems() { items = await DB.all('items'); }

function pathTo(folderId) {
  const path = [];
  let f = items.find(i => i.id === folderId);
  while (f) { path.unshift(f); f = items.find(i => i.id === f.parentId); }
  return path;
}

function shortStamp() { const d = new Date(); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }
function renderHome() {
  const grid = $('#grid'); grid.innerHTML = '';
  const path = pathTo(currentFolder);
  $('#home-title').textContent = path.length ? path[path.length - 1].name : 'Sean的筆記';
  $('#btn-up').classList.toggle('hidden', !currentFolder);

  const crumbs = $('#crumbs'); crumbs.innerHTML = '';
  if (path.length) {
    const root = document.createElement('button'); root.textContent = 'Sean的筆記';
    root.onclick = () => { currentFolder = null; renderHome(); };
    crumbs.append(root);
    path.forEach((f, i) => {
      crumbs.append(' › ');
      if (i === path.length - 1) { crumbs.append(f.name); return; }
      const b = document.createElement('button'); b.textContent = f.name;
      b.onclick = () => { currentFolder = f.id; renderHome(); };
      crumbs.append(b);
    });
  }

  const list = items.filter(i => (i.parentId || null) === currentFolder)
    .sort((a, b) => (a.type === b.type ? b.updated - a.updated : a.type === 'folder' ? -1 : 1));
  $('#empty').classList.toggle('hidden', list.length > 0);

  for (const it of list) {
    const el = document.createElement('div'); el.className = 'item';
    if (it.type === 'folder') {
      const n = items.filter(i => i.parentId === it.id).length;
      el.innerHTML = `<button class="folder-cover">📁</button><div class="name"></div><div class="meta">${n} 個項目</div>`;
      el.firstChild.onclick = () => { currentFolder = it.id; renderHome(); };
    } else if (MOD_META[it.type]) {
      const meta = it.type === 'ledger' ? `${(it.entries || []).length} 筆` : it.type === 'deck' ? `${(it.cards || []).length} 張卡片` : fmtDate(it.updated);
      el.innerHTML = `<button class="cover mod-cover" style="background:${it.cover}"><span class="mod-icon">${MOD_META[it.type].icon}</span><span class="label-on-cover"></span></button>
        <div class="name"></div><div class="meta">${MOD_META[it.type].label} · ${meta}</div>`;
      el.querySelector('.label-on-cover').textContent = it.name;
      el.firstChild.onclick = () => openModule(it.id);
    } else {
      el.innerHTML = `<button class="cover" style="background:${it.cover}"><span class="label-on-cover"></span></button>
        <div class="name"></div><div class="meta">${fmtDate(it.updated)} · ${it.pageIds.length} 頁</div>`;
      el.querySelector('.label-on-cover').textContent = it.name;
      el.firstChild.onclick = () => openNotebook(it.id);
    }
    el.querySelector('.name').textContent = it.name;
    const more = document.createElement('button'); more.className = 'more'; more.textContent = '⋯';
    more.onclick = (e) => { e.stopPropagation(); itemMenu(it); };
    el.append(more);
    // 長按封面也能打開選單（重新命名、移動、刪除…）
    const cover = el.firstChild; let lp = null, fired = false;
    cover.addEventListener('pointerdown', () => { fired = false; lp = setTimeout(() => { fired = true; itemMenu(it); }, 550); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => cover.addEventListener(t, () => clearTimeout(lp)));
    cover.addEventListener('click', (e) => { if (fired) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    cover.addEventListener('contextmenu', (e) => e.preventDefault());
    grid.append(el);
  }
}

function descendants(id) {
  const out = [];
  for (const c of items.filter(i => i.parentId === id)) { out.push(c); out.push(...descendants(c.id)); }
  return out;
}

function itemMenu(it) {
  showMenu(it.name, [
    ['重新命名', async () => {
      const name = await prompt2('重新命名', it.name);
      if (!name) return;
      it.name = name; it.updated = Date.now(); await DB.put('items', it); renderHome();
    }],
    ['移動到…', () => moveMenu(it)],
    ...(it.type === 'notebook' ? [['合併到其他筆記本…', () => mergeMenu(it)], ['匯出 PDF', () => exportNotebookPdf(it.id)], ['備份這本筆記', () => backup([it.id])]] : []),
    ['刪除', () => showMenu(`確定要刪除「${it.name}」？`, [
      [it.type === 'folder' ? '刪除資料夾和裡面所有筆記' : '刪除這本筆記本', async () => {
        for (const x of [it, ...descendants(it.id)]) {
          if (x.type === 'notebook') for (const pid of [...x.pageIds, ...(x.trash || []).map(t => t.id)]) await DB.del('pages', pid);
          await DB.del('items', x.id);
        }
        await loadItems(); renderHome(); toast('已刪除');
      }, 'danger'],
    ]), 'danger'],
  ]);
}

// ---------- 合併筆記本 ----------
const nbLabel = (nb) => [...pathTo(nb.parentId).map(p => p.name), nb.name].join(' › ');
function mergeMenu(src) {
  const targets = items.filter(i => i.type === 'notebook' && i.id !== src.id);
  if (!targets.length) return toast('還沒有其他筆記本可以合併');
  showMenu(`把「${src.name}」的頁面加到…`, targets.map(t => [nbLabel(t), () =>
    showMenu(`合併到「${t.name}」後，原本的「${src.name}」要？`, [
      ['保留原筆記本', () => mergeNotebooks(src.id, t.id, false)],
      ['刪除原筆記本', () => mergeNotebooks(src.id, t.id, true), 'danger'],
    ])]));
}
// 把 src 的所有頁面複製到 dst 最後面
async function mergeNotebooks(srcId, dstId, deleteSrc) {
  const src = await DB.get('items', srcId), dst = await DB.get('items', dstId);
  const pages = (await Promise.all(src.pageIds.map(id => DB.get('pages', id)))).filter(Boolean);
  for (const pg of pages) {
    const copy = { ...pg, id: uid(), notebookId: dst.id };
    await DB.put('pages', copy); dst.pageIds.push(copy.id);
  }
  dst.updated = Date.now(); await DB.put('items', dst);
  if (deleteSrc) { for (const pg of pages) await DB.del('pages', pg.id); await DB.del('items', src.id); }
  await loadItems(); renderHome();
  toast(`已把 ${pages.length} 頁加到「${dst.name}」`);
  return pages.length;
}

function moveMenu(it) {
  const banned = new Set([it.id, ...descendants(it.id).map(d => d.id)]);
  const folders = items.filter(i => i.type === 'folder' && !banned.has(i.id));
  const label = (f) => pathTo(f.id).map(p => p.name).join(' › ');
  showMenu('移動到', [
    ['Sean的筆記（最上層）', null],
    ...folders.map(f => [label(f), f.id]),
  ].filter(([, id]) => id !== (it.parentId || null)).map(([name, id]) => [name, async () => {
    it.parentId = id; await DB.put('items', it); renderHome(); toast('已移動');
  }]));
}

// ---------- 通用對話框 ----------
function openDlg(id) { $(id).classList.remove('hidden'); }
function closeDlg(id) { $(id).classList.add('hidden'); }
document.querySelectorAll('.sheet-backdrop').forEach(bd => {
  bd.addEventListener('click', (e) => { if (e.target === bd || e.target.hasAttribute('data-close')) bd.classList.add('hidden'); });
});

function prompt2(title, value = '') {
  return new Promise(res => {
    $('#prompt-title').textContent = title;
    const inp = $('#prompt-input'); inp.value = value;
    openDlg('#dlg-prompt'); setTimeout(() => inp.focus(), 50);
    const done = (v) => { closeDlg('#dlg-prompt'); $('#prompt-ok').onclick = null; inp.onkeydown = null; res(v); };
    $('#prompt-ok').onclick = () => done(inp.value.trim());
    inp.onkeydown = (e) => { if (e.key === 'Enter') done(inp.value.trim()); };
    $('#dlg-prompt').onclick = (e) => { if (e.target.id === 'dlg-prompt' || e.target.hasAttribute('data-close')) done(null); };
  });
}

function showMenu(title, entries) {
  $('#menu-title').textContent = title;
  const box = $('#menu-items'); box.innerHTML = '';
  for (const [label, fn, cls] of entries) {
    const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls;
    b.onclick = () => { closeDlg('#dlg-menu'); fn(); };
    box.append(b);
  }
  openDlg('#dlg-menu');
}

// ---------- 建立新 ----------
$('#btn-new').onclick = () => openDlg('#sheet-new');
$('#btn-up').onclick = () => { currentFolder = (items.find(i => i.id === currentFolder) || {}).parentId || null; renderHome(); };

$('#sheet-new').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  closeDlg('#sheet-new');
  const act = b.dataset.act;
  if (act === 'quickrec') {
    const nb = await createNotebook('錄音筆記 ' + shortStamp(), '#ef6f6c', 'lined', 'cream');
    await openNotebook(nb.id); return startRecording();
  }
  if (act === 'import') return notebookFromFiles(await pickFiles({ accept: 'application/pdf,image/*', multiple: true }), null);
  if (act === 'images') return notebookFromFiles(await pickFiles({ accept: 'image/*', multiple: true }), '圖片 ' + shortStamp());
  if (act === 'camera') return notebookFromFiles(await pickFiles({ accept: 'image/*', capture: true }), (b.dataset.name || '拍照') + ' ' + shortStamp());
  if (['ledger', 'doc', 'deck'].includes(act)) {
    const def = { ledger: '我的記帳本', doc: '未命名文件', deck: '新的卡組' }[act];
    const name = await prompt2(`新${MOD_META[act].label}`, def); if (!name) return;
    const it = await createItem(act, name, act === 'ledger' ? { entries: [] } : act === 'deck' ? { cards: [] } : { html: '' });
    return openModule(it.id);
  }
  if (act === 'whiteboard') {
    const nb = await createNotebook('白板 ' + shortStamp(), '#3d405b', 'dots', 'white');
    nb.whiteboard = true; await DB.put('items', nb);
    const pg = await DB.get('pages', nb.pageIds[0]); pg.h = 2400; await DB.put('pages', pg);
    return openNotebook(nb.id);
  }
  if (act === 'folder') {
    const name = await prompt2('新資料夾', '');
    if (!name) return;
    const now = Date.now();
    await DB.put('items', { id: uid(), type: 'folder', name, parentId: currentFolder, created: now, updated: now });
    await loadItems(); renderHome();
  }
  if (act === 'notebook') openNotebookDialog();
  if (act === 'quicknote') {
    const d = new Date();
    const name = `QuickNote ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const nb = await createNotebook(name, '#9aa0a6', 'grid', 'cream');
    openNotebook(nb.id);
  }
});

let nbCover = COVERS[0], nbPaper = 'grid', nbTone = 'cream';
function openNotebookDialog(keep) {
  if (!keep) $('#nb-name').value = '';
  const sw = $('#cover-colors'); sw.innerHTML = '';
  COVERS.forEach(c => {
    const b = document.createElement('button'); b.className = 'swatch' + (c === nbCover ? ' on' : ''); b.style.background = c;
    b.onclick = () => { nbCover = c; sw.querySelectorAll('.swatch').forEach(x => x.classList.toggle('on', x === b)); };
    sw.append(b);
  });
  const pc = $('#paper-choices'); pc.innerHTML = '';
  Object.entries(PAPERS).forEach(([k, label]) => {
    const b = document.createElement('button'); b.className = 'paper-opt' + (k === nbPaper ? ' on' : '');
    const cv = document.createElement('canvas'); cv.width = 120; cv.height = 170;
    drawPaper(cv.getContext('2d'), k, 120 / PAGE_W, nbTone);
    b.append(cv, label);
    b.onclick = () => { nbPaper = k; pc.querySelectorAll('.paper-opt').forEach(x => x.classList.toggle('on', x === b)); };
    pc.append(b);
  });
  const tn = $('#tone-choices'); tn.innerHTML = '';
  Object.entries({ cream: '米黃', white: '白色' }).forEach(([k, label]) => {
    const b = document.createElement('button'); b.className = 'tone-opt' + (k === nbTone ? ' on' : '');
    b.innerHTML = `<i style="background:${TONES[k]}"></i>${label}`;
    b.onclick = () => { nbTone = k; openNotebookDialog(true); };
    tn.append(b);
  });
  openDlg('#dlg-notebook');
  if (arguments[0]) return;
  setTimeout(() => $('#nb-name').focus(), 50);
}
$('#nb-create').onclick = async () => {
  const name = $('#nb-name').value.trim() || '未命名筆記本';
  closeDlg('#dlg-notebook');
  const nb = await createNotebook(name, nbCover, nbPaper, nbTone);
  openNotebook(nb.id);
};

async function createNotebook(name, cover, paper, tone = 'cream') {
  const now = Date.now();
  const page = { id: uid(), notebookId: null, paper, tone, strokes: [] };
  const nb = { id: uid(), type: 'notebook', name, parentId: currentFolder, cover, paper, tone, pageIds: [page.id], created: now, updated: now };
  page.notebookId = nb.id;
  await DB.put('pages', page); await DB.put('items', nb);
  await loadItems();
  return nb;
}

// ================= 紙張與筆劃繪製 =================
const pageH = (pg) => pg.h || PAGE_H;
function drawPaper(ctx, paper, s, tone, H = PAGE_H) {
  ctx.fillStyle = TONES[tone] || '#fff'; ctx.fillRect(0, 0, PAGE_W * s, H * s);
  ctx.save(); ctx.scale(s, s);
  const gap = 40;
  if (paper === 'lined') {
    ctx.strokeStyle = '#c9d6ea'; ctx.lineWidth = 1.2;
    for (let y = 140; y < H - 40; y += gap) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(PAGE_W, y); ctx.stroke(); }
    ctx.strokeStyle = '#f0b4b4'; ctx.beginPath(); ctx.moveTo(110, 0); ctx.lineTo(110, H); ctx.stroke();
  } else if (paper === 'grid') {
    ctx.strokeStyle = '#dde3ec'; ctx.lineWidth = 1;
    for (let y = gap; y < H; y += gap) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(PAGE_W, y); ctx.stroke(); }
    for (let x = gap; x < PAGE_W; x += gap) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  } else if (paper === 'dots') {
    ctx.fillStyle = '#b8c0cc';
    for (let y = gap; y < H; y += gap) for (let x = gap; x < PAGE_W; x += gap) { ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

// 筆劃格式：{ t: 'pen'|'hl', c: 顏色, w: 粗細, p: [x, y, 壓力, x, y, 壓力, ...] }（頁面座標）
function drawStroke(ctx, st, s) {
  const p = st.p, n = p.length / 3;
  if (!n) return;
  ctx.save(); ctx.scale(s, s);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (st.t === 'text') { drawText(ctx, st); ctx.restore(); return; }
  if (st.t === 'img') { const im = getImg(st.blob); if (im) ctx.drawImage(im, st.p[0], st.p[1], st.p[3] - st.p[0], st.p[4] - st.p[1]); ctx.restore(); return; }
  if (st.t === 'hl') {
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.45; ctx.strokeStyle = st.c; ctx.lineWidth = st.w;
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 1; i < n; i++) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
    if (n === 1) ctx.lineTo(p[0] + 0.1, p[1]);
    ctx.stroke();
  } else {
    ctx.strokeStyle = st.c; ctx.fillStyle = st.c;
    const ws = penWidths(st);
    if (n === 1) { ctx.beginPath(); ctx.arc(p[0], p[1], ws[0] / 2, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return; }
    // 以中點做二次曲線，讓線條平滑；每段依壓力改變粗細
    let mx = p[0], my = p[1];
    for (let i = 1; i < n; i++) {
      const x0 = p[(i - 1) * 3], y0 = p[(i - 1) * 3 + 1];
      const x1 = p[i * 3], y1 = p[i * 3 + 1];
      const nx = (x0 + x1) / 2, ny = (y0 + y1) / 2;
      ctx.lineWidth = (ws[i - 1] + ws[i]) / 2;
      ctx.beginPath(); ctx.moveTo(mx, my);
      if (i === n - 1) { ctx.quadraticCurveTo(x0, y0, x1, y1); }
      else { ctx.quadraticCurveTo(x0, y0, nx, ny); }
      ctx.stroke();
      mx = nx; my = ny;
    }
  }
  ctx.restore();
}

// 筆的進階設定（0~1）：tip 筆頭尖度（頭尾漸細）、press 壓力靈敏度、flat 筆尖扁平度（依方向改變粗細）、stab 筆畫穩定
const PEN_DEFAULTS = {
  fountain: { tip: 0.5, press: 0.5, flat: 0.33, stab: 0.05 },
  ball: { tip: 0, press: 0, flat: 0, stab: 0.05 },
  brush: { tip: 0.7, press: 1, flat: 0, stab: 0.1 },
};
const PEN_NAMES = { fountain: '鋼筆', ball: '原子筆', brush: '畫筆' };
function penOpts(kind) { return Object.assign({}, PEN_DEFAULTS[kind] || PEN_DEFAULTS.fountain, (settings.penOpts || {})[kind]); }
// 算出每個點的筆畫粗細
function penWidths(st) {
  const p = st.p, n = p.length / 3, w = st.w, o = st.o, out = new Array(n);
  if (!o) {   // 舊版筆劃（沒有進階設定）照原本的方式畫
    const wOf = st.k === 'ball' ? () => w : st.k === 'brush' ? (pr) => w * (0.1 + pr * 2.2) : (pr) => w * (0.35 + pr * 1.1);
    for (let i = 0; i < n; i++) out[i] = wOf(p[i * 3 + 2]);
    return out;
  }
  const cum = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2]));
  const total = cum[n - 1], L = o.tip * (w * 8 + 24), NIB = -Math.PI / 4;
  for (let i = 0; i < n; i++) {
    const pr = Math.max(0, Math.min(1, p[i * 3 + 2]));
    let f = 1 - o.press * 0.75 + o.press * 1.5 * pr;
    if (L > 0 && n > 1) { const d = Math.min(cum[i], total - cum[i]); f *= Math.min(1, 0.12 + 0.88 * d / L); }
    if (o.flat > 0 && n > 1) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      const th = Math.atan2(p[b * 3 + 1] - p[a * 3 + 1], p[b * 3] - p[a * 3]);
      f *= 1 - o.flat * 0.85 * (1 - Math.abs(Math.sin(th - NIB)));
    }
    out[i] = Math.max(0.3, w * f);
  }
  return out;
}

function drawText(ctx, st) {
  const x0 = st.p[0], y0 = st.p[1], bw = st.p[3] - x0, bh = st.p[4] - y0;
  if (st.box === 'bg' || st.box === 'both') { ctx.fillStyle = '#fff3b0'; ctx.fillRect(x0, y0, bw, bh); }
  if (st.box === 'border' || st.box === 'both') { ctx.strokeStyle = st.c; ctx.lineWidth = 2; ctx.strokeRect(x0, y0, bw, bh); }
  if (!st.text) return;
  ctx.font = textFont(st); ctx.fillStyle = st.c; ctx.textBaseline = 'top';
  ctx.textAlign = st.align;
  const inner = bw - TEXT_PAD * 2, lh = st.size * st.lh;
  const tx = st.align === 'center' ? x0 + bw / 2 : st.align === 'right' ? x0 + bw - TEXT_PAD : x0 + TEXT_PAD;
  wrapText(ctx, st.text, inner).forEach((line, i) => ctx.fillText(line, tx, y0 + TEXT_PAD + i * lh + (lh - st.size) / 2));
}
function textHeight(st, bw) {
  measureCtx.font = textFont(st);
  const n = wrapText(measureCtx, st.text || ' ', bw - TEXT_PAD * 2).length;
  return n * st.size * st.lh + TEXT_PAD * 2;
}

// ================= 編輯器 =================
const ed = {
  nb: null, pages: [], pageEls: new Map(),
  base: 1, zoom: 1, scale: 1, dpr: 1, px: 1,   // scale = base × zoom（螢幕 px / 頁面單位）；px = 畫布解析度
  undo: [], redo: [], saveTimers: new Map(), observer: null,
  sel: null,            // 套索選取 { pg, strokes: [], box: {x,y,w,h} }
  cancelTouch: null,    // 手指書寫時，雙指縮放開始要取消
};
const MAX_PX = 3;       // 畫布解析度上限，避免 iPad 記憶體不足

async function openNotebook(id) {
  const nb = await DB.get('items', id); if (!nb) return;
  ed.nb = nb;
  ed.pages = (await Promise.all(nb.pageIds.map(pid => DB.get('pages', pid)))).filter(Boolean);
  ed.undo = []; ed.redo = []; ed.sel = null; ed.zoom = 1;
  $('#nb-title').textContent = nb.name;
  $('#home').classList.add('hidden'); $('#editor').classList.remove('hidden');
  buildToolbar(); layoutPages(); updateUndoButtons();
  $('#pages').scrollTop = 0;
}

async function closeNotebook() {
  stopRecording(); $('#player-close').click();
  finishText();
  await flushSaves();
  if (ed.observer) ed.observer.disconnect();
  $('#pages-inner').innerHTML = ''; ed.pageEls.clear(); ed.sel = null;
  closeThumbs();
  $('#editor').classList.add('hidden'); $('#home').classList.remove('hidden');
  await loadItems(); renderHome();
}
$('#btn-back').onclick = closeNotebook;

// ---------- 工具列與調色盤 ----------
const ICON = {
  fountain: '<svg viewBox="0 0 24 24"><path d="M12 3l5 7-5 11-5-11z"/><path d="M12 10v5"/><circle cx="12" cy="10" r="1"/></svg>',
  ball: '<svg viewBox="0 0 24 24"><path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M4 20l5-1"/></svg>',
  highlighter: '<svg viewBox="0 0 24 24"><path d="M9 15l-3 3h5l1-1"/><path d="M9 15l8-11 4 3-8 11z"/><path d="M3 21h18"/></svg>',
  partial: '<svg viewBox="0 0 24 24"><path d="M8 20h12"/><path d="M4 15l9-11 7 6-9 10H8z"/><path d="M9 9l7 6"/></svg>',
  stroke: '<svg viewBox="0 0 24 24"><path d="M3 17c3-6 6-6 9 0s6 6 9 0" stroke-dasharray="2 2.5"/><path d="M5 5l14 14M19 5L5 19"/></svg>',
  brush: '<svg viewBox="0 0 24 24"><path d="M14 4l6 6-7 7-6-6z"/><path d="M7 11c-3 1-4 4-4 9 5 0 8-1 9-4"/></svg>',
  hlonly: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="6" rx="3"/><circle cx="17" cy="8" r="2"/><rect x="3" y="13" width="18" height="6" rx="3"/><circle cx="7" cy="16" r="2"/></svg>',
  lasso: '<svg viewBox="0 0 24 24"><path d="M12 4c5 0 8 2 8 5s-3 5-8 5-8-2-8-5 3-5 8-5z" stroke-dasharray="3 2"/><path d="M6 13c-1 2 0 4 2 4s2 2 1 4"/></svg>',
  penset: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
};
function buildToolbar() {
  const tool = settings.tool;
  document.querySelectorAll('.tool').forEach(b => {
    b.classList.toggle('on', b.dataset.tool === tool);
    b.onclick = () => {
      finishText();
      settings.tool = b.dataset.tool; saveSettings(); if (settings.tool !== 'lasso') clearSel(); buildToolbar();
      if (settings.tool === 'text') toast('輕點頁面新增文字框，點已有的文字框可以編輯');
    };
  });
  // 種類
  const kinds = $('#pen-kinds'); kinds.innerHTML = '';
  const kindList = tool === 'pen' ? [['fountain', '鋼筆（再點一次可以調整）'], ['ball', '原子筆（再點一次可以調整）'], ['brush', '畫筆（再點一次可以調整）']]
    : tool === 'eraser' ? [['partial', '局部橡皮擦'], ['stroke', '整條橡皮擦']]
    : tool === 'text' ? [] : [[tool, '']];
  const curKind = tool === 'pen' ? settings.penKind : tool === 'eraser' ? settings.eraserKind : tool;
  kindList.forEach(([k, title]) => {
    const b = document.createElement('button'); b.className = 'pk' + (curKind === k ? ' on' : '');
    b.innerHTML = ICON[k]; b.title = title;
    if (kindList.length > 1) b.onclick = () => {
      if (tool === 'pen' && curKind === k) return openPop(b, penSettingsView());
      if (tool === 'pen') settings.penKind = k; else settings.eraserKind = k;
      saveSettings(); buildToolbar(); toast(title);
    };
    kinds.append(b);
  });
  if (tool === 'eraser') {
    const t = document.createElement('button'); t.className = 'pk' + (settings.hlOnly ? ' on' : '');
    t.innerHTML = ICON.hlonly; t.title = '只擦螢光筆';
    t.onclick = () => { settings.hlOnly = !settings.hlOnly; saveSettings(); buildToolbar(); toast(settings.hlOnly ? '只擦螢光筆：開' : '只擦螢光筆：關'); };
    kinds.append(t);
  }
  if (tool === 'pen') {
    const t = document.createElement('button'); t.className = 'pk'; t.title = '筆的設定';
    t.innerHTML = ICON.penset; t.onclick = () => openPop(t, penSettingsView());
    kinds.append(t);
  }
  if (tool === 'text') buildTextPalette(kinds);
  // 粗細
  const widths = $('#widths'); widths.innerHTML = '';
  const noW = tool === 'lasso' || tool === 'text';
  widths.classList.toggle('hidden', noW); $('#widths-sep').classList.toggle('hidden', noW);
  if (!noW) [0, 1, 2].forEach(i => {
    const b = document.createElement('button'); b.className = 'wd' + (settings.width[tool] === i ? ' on' : '');
    b.innerHTML = tool === 'eraser' ? `<b style="width:${[10, 18, 28][i]}px;height:${[10, 18, 28][i]}px"></b>` : `<i style="height:${[2, 4, 7][i]}px"></i>`;
    b.onclick = () => { settings.width[tool] = i; saveSettings(); buildToolbar(); };
    widths.append(b);
  });
  // 顏色（套索時：點顏色會改選取筆跡的顏色）
  const colors = $('#colors'); colors.innerHTML = '';
  const hl = tool === 'highlighter';
  $('#colors-sep').classList.toggle('hidden', tool === 'eraser');
  colors.classList.toggle('hidden', tool === 'eraser');
  const palette = [...(hl ? HL_INKS : INKS), ...(hl ? settings.customHl : settings.customPen)];
  const cur = tool === 'lasso' ? null : tool === 'text' ? curTextStyle().c : hl ? settings.hlColor : settings.penColor;
  palette.forEach(c => {
    const b = document.createElement('button'); b.className = 'cl' + (c === cur ? ' on' : '');
    b.innerHTML = `<i style="background:${c}"></i>`;
    b.onclick = () => pickColor(c);
    colors.append(b);
  });
  const add = document.createElement('button'); add.className = 'cl add'; add.innerHTML = '<i>＋</i>'; add.title = '自訂顏色';
  add.onclick = () => { const ci = $('#color-input'); ci.value = cur || '#000000'; ci.click(); };
  colors.append(add);
  $('#pages').classList.toggle('pencil-only', settings.pencilOnly);
}
function pickColor(c) {
  if (settings.tool === 'lasso') { recolorSel(c); return; }
  if (settings.tool === 'text') { setTextStyle({ c }); return; }
  if (settings.tool === 'highlighter') settings.hlColor = c; else settings.penColor = c;
  saveSettings(); buildToolbar();
}
$('#color-input').addEventListener('change', (e) => {
  const c = e.target.value, hl = settings.tool === 'highlighter';
  const list = hl ? settings.customHl : settings.customPen;
  if (![...(hl ? HL_INKS : INKS), ...list].includes(c)) { list.push(c); if (list.length > 6) list.shift(); }
  saveSettings(); pickColor(c); buildToolbar();
});
document.querySelectorAll('.tb.soon').forEach(b => b.onclick = () => toast(`「${b.dataset.soon}」之後會加入`));
$('#btn-more').onclick = (e) => openPop(e.currentTarget, pagePanel(currentPageIndex()));

// ================= 浮動面板（GoodNotes 風格的「更多」與筆的設定） =================
const PI = {
  fav: '<path d="M6 3h12v18l-6-5-6 5z"/>',
  faved: '<path d="M6 3h12v18l-6-5-6 5z" class="fill"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-3-6.3"/><path d="M20 4v5h-5"/>',
  rotl: '<path d="M4 12a8 8 0 1 0 3-6.3"/><path d="M4 4v5h5"/>',
  outline: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h1M4 12h1M4 18h1"/>',
  template: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/>',
  goto: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12h8M13 8l4 4-4 4"/>',
  order: '<path d="M8 20V4M4 8l4-4 4 4M16 4v16M12 16l4 4 4-4"/>',
  items: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><path d="M15 4l5 5M20 4l-5 5"/>',
  clear: '<path d="M6 3h8l4 4v14H6z"/><path d="M9.5 12.5l5 5M14.5 12.5l-5 5"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
  pencil: '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M4 20l5-1"/>',
  zoom: '<circle cx="11" cy="11" r="7"/><path d="M16 16l5 5M8 11h6"/>',
  import: '<path d="M12 3v12M8 11l4 4 4-4"/><path d="M4 17v3h16v-3"/>',
  add: '<path d="M6 3h8l4 4v14H6z"/><path d="M12 10v7M8.5 13.5h7"/>',
  up: '<path d="M12 20V4M6 10l6-6 6 6"/>', down: '<path d="M12 4v16M6 14l6 6 6-6"/>',
};
const pop = { stack: [], anchor: null };
function openPop(anchor, view) {
  finishText();
  pop.stack = [view]; pop.anchor = anchor;
  $('#pop-wrap').classList.remove('hidden');
  const box = $('#pop'), r = anchor.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
  const w = Math.min(360, vw - 16); box.style.width = w + 'px';
  let left, top;
  if (r.top < 110) { top = r.bottom + 8; left = Math.min(Math.max(8, r.right - w + 10), vw - w - 8); }   // 工具列按鈕：往下開
  else { left = Math.min(r.right + 12, vw - w - 8); top = Math.max(8, Math.min(r.top - 40, vh - 420)); }   // 調色盤：往右開
  box.style.left = left + 'px'; box.style.top = top + 'px';
  box.style.maxHeight = (vh - top - 12) + 'px';
  popRender();
}
function popPush(view) { pop.stack.push(view); popRender(); }
function popBack() { pop.stack.pop(); popRender(); }
function closePop() { $('#pop-wrap').classList.add('hidden'); pop.stack = []; $('#pop').innerHTML = ''; }
function popRender() {
  const v = pop.stack[pop.stack.length - 1]; if (!v) return closePop();
  const box = $('#pop'), keep = box.scrollTop; box.innerHTML = '';
  const head = document.createElement('div'); head.className = 'pop-head';
  if (pop.stack.length > 1) { const b = document.createElement('button'); b.className = 'pop-back'; b.textContent = '‹'; b.onclick = popBack; head.append(b); }
  const h = document.createElement('h3'); h.textContent = typeof v.title === 'function' ? v.title() : v.title; head.append(h);
  box.append(head, v.build());
  box.scrollTop = keep;
}
$('#pop-wrap').addEventListener('pointerdown', (e) => { if (e.target.id === 'pop-wrap') closePop(); });
const svgI = (k) => `<svg viewBox="0 0 24 24">${PI[k] || ''}</svg>`;
function popEl(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
function popGroup(...rows) { const g = popEl('div', 'pop-group'); rows.filter(Boolean).forEach(r => g.append(r)); return g; }
function popLabel(t) { const e = popEl('div', 'pop-label'); e.textContent = t; return e; }
// 一列選項：{ icon, label, right, sub（有 ›）, danger, off, check, onClick }
function popRow(o) {
  const b = popEl('button', 'pop-row' + (o.danger ? ' danger' : '') + (o.off ? ' off' : ''));
  if (o.icon) b.append(popEl('span', 'pi', svgI(o.icon)));
  const l = popEl('span', 'pl'); l.textContent = o.label; b.append(l);
  if (o.right !== undefined) { const r = popEl('span', 'pr'); r.textContent = o.right; b.append(r); }
  if (o.check) b.append(popEl('span', 'pc', '✓'));
  if (o.sub) b.append(popEl('span', 'pchev', '›'));
  if (!o.off) b.onclick = o.onClick;
  return b;
}
const pageThumb = (pg, w) => {
  const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = Math.round(w * 2 * pageH(pg) / PAGE_W);
  cv.style.width = w + 'px';
  const draw = () => drawPageContent(cv.getContext('2d'), pg, cv.width / PAGE_W);
  draw(); ensureImages(pg).then(draw);
  return cv;
};

// ---------- 頁面的「更多」選單 ----------
function pagePanel(i) {
  return { title: '更多', build: () => {
    const pg = ed.pages[i], frag = document.createDocumentFragment();
    if (!pg) return frag;
    const inOutline = (ed.nb.outline || []).some(o => o.pageId === pg.id);
    const head = popEl('div', 'pop-pagehead'); const t = popEl('span'); t.textContent = `頁 ${i + 1}`;
    head.append(t, pageThumb(pg, 34));
    frag.append(popGroup(head,
      popRow({ icon: pg.fav ? 'faved' : 'fav', label: pg.fav ? '從最愛中移除' : '加入最愛', onClick: () => {
        pg.fav = !pg.fav; scheduleSave(pg); refreshThumbs(); closePop(); toast(pg.fav ? '已加入最愛（側邊欄「書籤」可以看到）' : '已從最愛移除');
      } }),
      popRow({ icon: 'copy', label: '複製頁面', onClick: async () => { closePop(); await duplicatePage(i); } }),
      popRow({ icon: 'rotate', label: '轉動頁面', sub: true, onClick: () => popPush(rotateView(i)) }),
      popRow({ icon: 'outline', label: inOutline ? '從大綱中移除' : '將頁面添加至大綱中', onClick: async () => { closePop(); await toggleOutline(pg, i); } }),
      popRow({ icon: 'template', label: '變更範本', sub: true, onClick: () => popPush(templateView(i)) }),
      popRow({ icon: 'goto', label: '前往頁面', right: `(1 – ${ed.pages.length})`, onClick: async () => {
        closePop();
        const v = await prompt2(`前往第幾頁？（1 – ${ed.pages.length}）`, String(i + 1)); if (v === null || v === '') return;
        const n = parseInt(String(v).replace(/[０-９]/g, d => String.fromCharCode(d.charCodeAt(0) - 0xFEE0)), 10);
        if (!(n >= 1 && n <= ed.pages.length)) return toast('沒有這一頁');
        scrollToPage(n - 1); refreshThumbs();
      } }),
      popRow({ icon: 'order', label: '移動頁面', sub: true, off: ed.pages.length < 2, onClick: () => popPush(orderView(i)) }),
      popRow({ icon: 'add', label: '在後面插入新頁面', onClick: async () => { closePop(); await insertPage(i + 1); refreshThumbs(); scrollToPage(i + 1); } }),
    ));
    frag.append(popLabel('將頁面清除或丟到垃圾桶'));
    frag.append(popGroup(
      popRow({ icon: 'items', label: '刪除特定項目', sub: true, onClick: () => popPush(clearItemsView(i)) }),
      popRow({ icon: 'clear', label: '清除頁面', danger: true, off: !pg.strokes.length, onClick: () => {
        const b = pg.strokes.slice(); pg.strokes = []; clearSel(); commit(pg, b); refreshThumbs(); closePop();
        toast('已清除這一頁（按復原可以救回來）');
      } }),
      popRow({ icon: 'trash', label: '將頁面移至垃圾桶', danger: true, onClick: () => { closePop(); trashPage(i); } }),
    ));
    const nTrash = (ed.nb.trash || []).length;
    frag.append(popLabel('筆記本'));
    frag.append(popGroup(
      popRow({ icon: 'pencil', label: '只用 Apple Pencil 書寫', check: settings.pencilOnly, onClick: () => {
        settings.pencilOnly = !settings.pencilOnly; saveSettings(); buildToolbar(); popRender();
        toast(settings.pencilOnly ? '只用 Apple Pencil 書寫，手指用來捲動' : '一根手指書寫，兩根手指捲動和縮放');
      } }),
      popRow({ icon: 'zoom', label: '縮放回到符合寬度', onClick: () => { closePop(); setZoom(1); } }),
      popRow({ icon: 'import', label: '匯入其他筆記本的頁面', onClick: () => { closePop(); importPagesMenu(); } }),
      popRow({ icon: 'trash', label: '頁面垃圾桶', right: nTrash ? String(nTrash) : '', sub: true, onClick: () => popPush(trashView()) }),
    ));
    return frag;
  } };
}
function importPagesMenu() {
  const srcs = items.filter(i => i.type === 'notebook' && i.id !== ed.nb.id);
  if (!srcs.length) return toast('還沒有其他筆記本');
  showMenu('要加入哪一本的頁面？（會加在最後面，原筆記本保留）', srcs.map(n => [nbLabel(n), async () => {
    await flushSaves();
    await mergeNotebooks(n.id, ed.nb.id, false);
    const id = ed.nb.id, at = ed.pages.length;
    await openNotebook(id); scrollToPage(Math.min(at, ed.pages.length - 1));
  }]));
}

// 複製整頁（包含 PDF 背景、紙張、大小）
async function duplicatePage(i) {
  await flushSaves();
  const src = ed.pages[i];
  const pg = { ...src, id: uid(), fav: false, strokes: src.strokes.map(s => ({ ...s })) };
  ed.pages.splice(i + 1, 0, pg);
  await DB.put('pages', pg); await savePageOrder();
  addPageEl(pg, i + 1); updateIndicator(); refreshThumbs(); scrollToPage(i + 1);
  toast(`已複製成第 ${i + 2} 頁`);
}

// ---------- 轉動頁面 ----------
function rotateView(i) {
  const go = async (deg) => { closePop(); await rotatePage(ed.pages[i], deg); };
  return { title: '轉動頁面', build: () => popGroup(
    popRow({ icon: 'rotate', label: '順時針轉 90°', onClick: () => go(90) }),
    popRow({ icon: 'rotl', label: '逆時針轉 90°', onClick: () => go(-90) }),
    popRow({ icon: 'rotate', label: '轉 180°', onClick: () => go(180) }),
  ) };
}
const pageProps = (pg) => ({ h: pg.h, bg: pg.bg, paper: pg.paper, tone: pg.tone });
// 頁面大小或背景改變時，重新調整畫布
function refreshPageEl(pg) {
  const el = ed.pageEls.get(pg.id); if (!el) return;
  el.style.width = PAGE_W * ed.scale + 'px'; el.style.height = pageH(pg) * ed.scale + 'px';
  el.querySelectorAll('canvas').forEach(cv => { if (!cv.classList.contains('overlay')) sizeCanvas(cv, pg); });
  renderPage(pg);
}
function commitPage(pg, before, pb) {
  pushUndo({ pageId: pg.id, before, after: pg.strokes.slice(), pb, pa: pageProps(pg) });
  refreshPageEl(pg); scheduleSave(pg); refreshThumbs();
}
async function rotateBlob(id, deg, type) {
  const im = imgCache.get(id); if (!im || im === 'loading') return id;
  const cv = document.createElement('canvas'), q = deg !== 180;
  cv.width = q ? im.naturalHeight : im.naturalWidth; cv.height = q ? im.naturalWidth : im.naturalHeight;
  const ctx = cv.getContext('2d');
  if (type === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); }
  ctx.translate(cv.width / 2, cv.height / 2); ctx.rotate(deg * Math.PI / 180);
  ctx.drawImage(im, -im.naturalWidth / 2, -im.naturalHeight / 2);
  const blob = await new Promise(r => cv.toBlob(r, type, 0.9)); cv.width = cv.height = 0;
  return blob ? saveBlob(blob) : id;
}
// 直式頁面轉 90° 會變成橫式（寬度固定，所以內容會等比例縮小）
async function rotatePage(pg, deg) {
  clearSel(); toast('正在轉動頁面…');
  await ensureImages(pg);
  const W = PAGE_W, H = pageH(pg), q = deg !== 180;
  const k = q ? W / H : 1, nh = q ? Math.round(W * k) : H;
  const map = deg === 180 ? (x, y) => [W - x, H - y] : deg === 90 ? (x, y) => [(H - y) * k, x * k] : (x, y) => [y * k, (W - x) * k];
  const before = pg.strokes.slice(), pb = pageProps(pg);
  const out = [];
  for (const st of pg.strokes) {
    if (st.t === 'text') {   // 文字框保持正向，只移動位置
      const [cx, cy] = map((st.p[0] + st.p[3]) / 2, (st.p[1] + st.p[4]) / 2);
      const bw = (st.p[3] - st.p[0]) * k / 2, bh = (st.p[4] - st.p[1]) * k / 2;
      out.push({ ...st, p: [cx - bw, cy - bh, 0, cx + bw, cy + bh, 0], size: Math.max(6, Math.round(st.size * k * 10) / 10) });
    } else if (st.t === 'img') {
      const [ax, ay] = map(st.p[0], st.p[1]), [bx, by] = map(st.p[3], st.p[4]);
      out.push({ ...st, blob: await rotateBlob(st.blob, deg, 'image/png'), p: [Math.min(ax, bx), Math.min(ay, by), 0, Math.max(ax, bx), Math.max(ay, by), 0] });
    } else {
      const p = st.p.slice();
      for (let j = 0; j < p.length; j += 3) { const [x, y] = map(p[j], p[j + 1]); p[j] = x; p[j + 1] = y; }
      out.push({ ...st, p, w: st.w * k });
    }
  }
  if (pg.bg) pg.bg = await rotateBlob(pg.bg, deg, 'image/jpeg');
  if (q || pg.h) pg.h = nh;
  pg.strokes = out;
  await ensureImages(pg);
  commitPage(pg, before, pb);
  toast('已轉動頁面（按復原可以轉回來）');
}

// ---------- 大綱 ----------
function outlineEntries() {
  const idx = new Map(ed.pages.map((p, i) => [p.id, i]));
  return (ed.nb.outline || []).filter(o => idx.has(o.pageId)).map(o => ({ ...o, index: idx.get(o.pageId) })).sort((a, b) => a.index - b.index);
}
async function toggleOutline(pg, i) {
  const ol = ed.nb.outline = ed.nb.outline || [];
  const at = ol.findIndex(o => o.pageId === pg.id);
  if (at >= 0) { ol.splice(at, 1); await savePageOrder(); refreshThumbs(); return toast('已從大綱移除'); }
  const title = await prompt2('大綱標題', `第 ${i + 1} 頁`); if (!title) return;
  ol.push({ pageId: pg.id, title }); await savePageOrder();
  thumbTab = 'outline'; openThumbs();
  toast('已加入大綱（側邊欄「大綱」可以看到）');
}
function outlineMenu(o) {
  showMenu(o.title, [
    ['重新命名', async () => {
      const t = await prompt2('大綱標題', o.title); if (!t) return;
      const x = ed.nb.outline.find(e => e.pageId === o.pageId); if (x) x.title = t;
      await savePageOrder(); openThumbs();
    }],
    ['從大綱移除', async () => { ed.nb.outline = ed.nb.outline.filter(e => e.pageId !== o.pageId); await savePageOrder(); openThumbs(); }, 'danger'],
  ]);
}

// ---------- 變更範本 ----------
function templateView(i) {
  return { title: '變更範本', build: () => {
    const pg = ed.pages[i], frag = document.createDocumentFragment();
    const set = (patch, all) => {
      const targets = all ? ed.pages : [pg];
      const acts = targets.map(p => { const pb = pageProps(p), b = p.strokes.slice(); Object.assign(p, patch); refreshPageEl(p); scheduleSave(p); return { pageId: p.id, before: b, after: b, pb, pa: pageProps(p) }; });
      pushUndo(acts.length === 1 ? acts[0] : { multi: acts });
      refreshThumbs(); popRender();
    };
    const grid = popEl('div', 'pop-papers');
    Object.entries(PAPERS).forEach(([k, name]) => {
      const b = popEl('button', 'pop-paper' + (pg.paper === k ? ' on' : ''));
      const cv = document.createElement('canvas'); cv.width = 84; cv.height = 112;
      drawPaper(cv.getContext('2d'), k, 0.3, pg.tone, PAGE_H);
      const l = popEl('span'); l.textContent = name; b.append(cv, l);
      b.onclick = () => set({ paper: k });
      grid.append(b);
    });
    frag.append(popLabel('紙張'), grid);
    frag.append(popLabel('紙張顏色'), popGroup(
      ...Object.entries({ cream: '奶油色', white: '白色' }).map(([k, name]) => popRow({ label: name, check: (pg.tone || 'cream') === k, onClick: () => set({ tone: k }) })),
    ));
    if (pg.bg) frag.append(popEl('p', 'pop-note', '這一頁有 PDF／圖片背景，紙張會被背景蓋住。'));
    frag.append(popGroup(popRow({ label: '把這個範本套用到所有頁面', onClick: () => { set({ paper: pg.paper, tone: pg.tone }, true); toast('已套用到所有頁面'); } })));
    return frag;
  } };
}

// ---------- 移動頁面 ----------
function orderView(i) {
  const move = async (to) => {
    closePop();
    const [p] = ed.pages.splice(i, 1); ed.pages.splice(to, 0, p);
    await savePageOrder(); layoutPages(); refreshThumbs(); scrollToPage(to); toast(`已移到第 ${to + 1} 頁`);
  };
  const last = ed.pages.length - 1;
  return { title: '移動頁面', build: () => popGroup(
    popRow({ icon: 'up', label: '往前移一頁', off: i === 0, onClick: () => move(i - 1) }),
    popRow({ icon: 'down', label: '往後移一頁', off: i === last, onClick: () => move(i + 1) }),
    popRow({ icon: 'up', label: '移到第一頁', off: i === 0, onClick: () => move(0) }),
    popRow({ icon: 'down', label: '移到最後一頁', off: i === last, onClick: () => move(last) }),
  ) };
}

// ---------- 刪除特定項目 ----------
function clearItemsView(i) {
  const kinds = [['pen', '筆跡（鋼筆、原子筆、畫筆）'], ['hl', '螢光筆'], ['text', '文字框'], ['img', '圖片']];
  return { title: '刪除特定項目', build: () => {
    const pg = ed.pages[i], frag = document.createDocumentFragment();
    const rows = kinds.map(([t, name]) => {
      const n = pg.strokes.filter(s => s.t === t).length;
      return popRow({ label: name, right: n ? String(n) : '沒有', off: !n, danger: !!n, onClick: () => {
        const b = pg.strokes.slice(); pg.strokes = pg.strokes.filter(s => s.t !== t); clearSel(); commit(pg, b); refreshThumbs(); popRender();
        toast(`已刪除這一頁的${name.replace(/（.*/, '')}（按復原可以救回來）`);
      } });
    });
    if (pg.bg) rows.push(popRow({ label: 'PDF／圖片背景', danger: true, onClick: () => {
      const pb = pageProps(pg), b = pg.strokes.slice(); delete pg.bg; commitPage(pg, b, pb); popRender();
      toast('已刪除背景（按復原可以救回來）');
    } }));
    frag.append(popGroup(...rows));
    return frag;
  } };
}

// ---------- 頁面垃圾桶 ----------
function dropUndoFor(id) {
  const keep = (a) => a.multi ? (a.multi = a.multi.filter(x => x.pageId !== id)).length : a.pageId !== id;
  ed.undo = ed.undo.filter(keep); ed.redo = ed.redo.filter(keep); updateUndoButtons();
}
async function trashPage(i) {
  if (ed.pages.length < 2) return toast('筆記本至少要保留一頁');
  await flushSaves();
  const [pg] = ed.pages.splice(i, 1);
  (ed.nb.trash = ed.nb.trash || []).unshift({ id: pg.id, at: Date.now(), from: i });
  await savePageOrder(); dropUndoFor(pg.id); clearSel();
  layoutPages(); refreshThumbs(); scrollToPage(Math.min(i, ed.pages.length - 1));
  toast('已移到垃圾桶（「更多 › 頁面垃圾桶」可以復原）');
}
function trashView() {
  return { title: '頁面垃圾桶', build: () => {
    const wrap = popEl('div'), list = ed.nb.trash || [];
    if (!list.length) { wrap.append(popEl('p', 'pop-note', '垃圾桶是空的。')); return wrap; }
    const g = popEl('div', 'pop-group'); wrap.append(g);
    list.forEach(t => {
      const row = popEl('div', 'pop-trash');
      const info = popEl('span', 'pl'); info.textContent = `原本第 ${t.from + 1} 頁 · ${fmtDate(t.at)}`;
      const back = popEl('button', 'chip-btn'); back.textContent = '復原';
      const del = popEl('button', 'chip-btn danger'); del.textContent = '永久刪除';
      const ph = popEl('span', 'pt');
      row.append(ph, info, back, del); g.append(row);
      DB.get('pages', t.id).then(pg => { if (pg) ph.append(pageThumb(pg, 30)); });
      back.onclick = async () => {
        const pg = await DB.get('pages', t.id);
        ed.nb.trash = ed.nb.trash.filter(x => x.id !== t.id);
        if (pg) { const at = Math.min(t.from, ed.pages.length); ed.pages.splice(at, 0, pg); await savePageOrder(); layoutPages(); refreshThumbs(); scrollToPage(at); toast(`已復原成第 ${at + 1} 頁`); }
        else await savePageOrder();
        popRender();
      };
      del.onclick = () => showMenu('永久刪除這一頁？刪除後無法復原', [['永久刪除', async () => {
        ed.nb.trash = ed.nb.trash.filter(x => x.id !== t.id);
        ed.nb.outline = (ed.nb.outline || []).filter(o => o.pageId !== t.id);
        await DB.del('pages', t.id); await savePageOrder(); toast('已永久刪除');
        if (pop.stack.length) popRender();
      }, 'danger']]);
    });
    if (list.length > 1) wrap.append(popGroup(popRow({ label: '清空垃圾桶', danger: true, onClick: () => showMenu(`永久刪除垃圾桶裡的 ${list.length} 頁？`, [['全部永久刪除', async () => {
      for (const t of ed.nb.trash) await DB.del('pages', t.id);
      const gone = new Set(ed.nb.trash.map(t => t.id));
      ed.nb.outline = (ed.nb.outline || []).filter(o => !gone.has(o.pageId));
      ed.nb.trash = []; await savePageOrder(); toast('已清空垃圾桶');
    }, 'danger']]) })));
    return wrap;
  } };
}

// ---------- 筆的設定（鋼筆／原子筆／畫筆） ----------
function penSettingsView() {
  return { title: () => PEN_NAMES[settings.penKind] || '筆', build: () => {
    const kind = settings.penKind, o = penOpts(kind), frag = document.createDocumentFragment();
    const prev = document.createElement('canvas'); prev.className = 'pen-preview';
    const dpr = Math.min(window.devicePixelRatio || 1, 2); prev.width = 320 * dpr; prev.height = 96 * dpr;
    const drawPrev = () => {
      const ctx = prev.getContext('2d'); ctx.clearRect(0, 0, prev.width, prev.height);
      const p = [];
      for (let j = 0; j <= 60; j++) { const t = j / 60; p.push(30 + t * 260, 48 - Math.sin(t * Math.PI * 2) * 22, 0.25 + 0.7 * Math.sin(t * Math.PI)); }
      drawStroke(ctx, { t: 'pen', k: kind, c: settings.penColor, w: WIDTHS.pen[settings.width.pen] * 1.6, o, p }, dpr);
    };
    frag.append(prev);
    const kinds = popEl('div', 'pen-kinds');
    Object.entries(PEN_NAMES).forEach(([k, name]) => {
      const b = popEl('button', 'pen-kind' + (k === kind ? ' on' : ''), ICON[k] + `<span>${name}</span>`);
      b.onclick = () => { settings.penKind = k; saveSettings(); buildToolbar(); popRender(); };
      kinds.append(b);
    });
    frag.append(kinds);
    const g = popEl('div', 'pop-group pen-sliders');
    [['tip', '筆頭尖度'], ['press', '壓力靈敏度'], ['flat', '筆尖扁平度'], ['stab', '筆畫穩定']].forEach(([key, name]) => {
      const row = popEl('label', 'pen-slider');
      const top = popEl('div', 'ps-top'); const l = popEl('span'); l.textContent = name; const v = popEl('span', 'ps-val');
      top.append(l, v);
      const inp = document.createElement('input'); inp.type = 'range'; inp.min = 0; inp.max = 100; inp.step = 1; inp.value = Math.round(o[key] * 100);
      const show = () => { v.textContent = inp.value + '%'; inp.style.setProperty('--p', inp.value + '%'); };
      inp.oninput = () => { o[key] = inp.value / 100; show(); drawPrev(); };
      inp.onchange = () => { settings.penOpts = settings.penOpts || {}; settings.penOpts[kind] = { ...o }; saveSettings(); };
      show(); row.append(top, inp); g.append(row);
    });
    frag.append(g);
    frag.append(popEl('p', 'pop-note', '調整只會套用到之後寫的字，已經寫好的不會改變。'));
    frag.append(popGroup(popRow({ label: '恢復預設值', onClick: () => { if (settings.penOpts) delete settings.penOpts[kind]; saveSettings(); popRender(); } })));
    frag.append(popLabel('設定'));
    frag.append(popGroup(popRow({ icon: 'pencil', label: '只用 Apple Pencil 書寫', check: settings.pencilOnly, onClick: () => {
      settings.pencilOnly = !settings.pencilOnly; saveSettings(); buildToolbar(); popRender();
    } })));
    requestAnimationFrame(drawPrev); drawPrev();
    return frag;
  } };
}

// ---------- 文字工具 ----------
const ALIGN_ICON = {
  left: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 10h10M4 14h16M4 18h10"/></svg>',
  center: '<svg viewBox="0 0 24 24"><path d="M4 6h16M7 10h10M4 14h16M7 18h10"/></svg>',
  right: '<svg viewBox="0 0 24 24"><path d="M4 6h16M10 10h10M4 14h16M10 18h10"/></svg>',
};
let textEdit = null;   // { pg, orig, style, x, y, bw, ta }
function curTextStyle() { return textEdit ? textEdit.style : settings.text; }
function buildTextPalette(box) {
  const st = curTextStyle();
  const btn = (html, title, fn, on) => {
    const b = document.createElement('button'); b.className = 'pk txt' + (on ? ' on' : ''); b.innerHTML = html; b.title = title; b.onclick = fn; box.append(b);
  };
  btn(`<span class="tsize">${st.size}</span>`, '字級', () => showMenu('字級', TEXT_SIZES.map(n => [(n === st.size ? '✓ ' : '') + n, () => setTextStyle({ size: n })])));
  btn('<span class="tfont">Aa</span>', '字型', () => showMenu('字型', Object.entries(FONTS).map(([k, f]) => [(k === st.font ? '✓ ' : '') + f[0], () => setTextStyle({ font: k })])));
  btn('<span class="tb-b">B</span>', '粗體', () => setTextStyle({ b: !st.b }), st.b);
  btn('<span class="tb-i">I</span>', '斜體', () => setTextStyle({ i: !st.i }), st.i);
  btn(ALIGN_ICON[st.align], '對齊', () => setTextStyle({ align: { left: 'center', center: 'right', right: 'left' }[st.align] }));
  btn('<svg viewBox="0 0 24 24"><path d="M11 6h9M11 12h9M11 18h9M5 4v16M3 6l2-2 2 2M3 18l2 2 2-2"/></svg>', '行距',
    () => showMenu('行距', [1.0, 1.2, 1.4, 1.7, 2.0].map(v => [(v === st.lh ? '✓ ' : '') + v.toFixed(1) + ' 倍', () => setTextStyle({ lh: v })])));
  btn('<svg viewBox="0 0 24 24"><rect x="4" y="5" width="16" height="14" rx="1"/><path d="M8 10h8M12 10v6"/></svg>', '文字框樣式',
    () => showMenu('文字框樣式', [['none', '無'], ['border', '外框'], ['bg', '底色'], ['both', '外框＋底色']].map(([k, l]) => [(k === st.box ? '✓ ' : '') + l, () => setTextStyle({ box: k })])),
    st.box !== 'none');
  if (textEdit) btn('<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>', '完成', () => finishText());
}
function setTextStyle(patch) {
  Object.assign(settings.text, patch); saveSettings();
  if (textEdit) { Object.assign(textEdit.style, patch); styleTextArea(); }
  buildToolbar();
}
function openTextEditor(pg, orig, x, y) {
  finishText();
  const el = ed.pageEls.get(pg.id); if (!el) return;
  const style = orig ? { size: orig.size, font: orig.font, b: orig.b, i: orig.i, align: orig.align, lh: orig.lh, c: orig.c, box: orig.box } : { ...settings.text };
  const bw = orig ? orig.p[3] - orig.p[0] : Math.max(200, Math.min(600, PAGE_W - x - 30));
  const ta = document.createElement('textarea'); ta.className = 'text-edit';
  ta.value = orig ? orig.text : '';
  textEdit = { pg, orig, style, x: orig ? orig.p[0] : x, y: orig ? orig.p[1] : y, bw, ta };
  el.append(ta); styleTextArea();
  if (orig) renderPage(pg, { hide: new Set([orig]), show: [] });
  ta.addEventListener('input', sizeTextArea);
  ta.addEventListener('pointerdown', (e) => e.stopPropagation());
  setTimeout(() => ta.focus(), 30);
  buildToolbar();
}
function styleTextArea() {
  if (!textEdit) return;
  const { ta, style: st, x, y, bw } = textEdit, s = ed.scale, f = FONTS[st.font] || FONTS.pingfang;
  Object.assign(ta.style, {
    left: x * s + 'px', top: y * s + 'px', width: bw * s + 'px',
    fontSize: st.size * s + 'px', lineHeight: st.lh, fontFamily: f[1], fontWeight: st.b ? 700 : f[2],
    fontStyle: st.i ? 'italic' : 'normal', textAlign: st.align, color: st.c, padding: TEXT_PAD * s + 'px',
    background: st.box === 'bg' || st.box === 'both' ? '#fff3b0' : 'rgba(255,255,255,.6)',
    borderColor: st.box === 'border' || st.box === 'both' ? st.c : '#4f46e5',
  });
  sizeTextArea();
}
function sizeTextArea() { const ta = textEdit && textEdit.ta; if (!ta) return; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }
function finishText() {
  if (!textEdit) return;
  const { pg, orig, style, x, y, bw, ta } = textEdit;
  textEdit = null; ta.remove();
  const text = ta.value.replace(/\s+$/, '');
  const before = pg.strokes.slice();
  if (!text) {
    if (orig) { pg.strokes = pg.strokes.filter(s => s !== orig); commit(pg, before); } else renderPage(pg);
  } else {
    const item = { t: 'text', w: 0, text, ...style, p: [x, y, 0, x + bw, y, 0] };
    item.p[4] = y + textHeight(item, bw);
    if (orig) {
      const same = orig.text === text && Object.keys(style).every(k => orig[k] === style[k]);
      if (same) renderPage(pg); else { pg.strokes = pg.strokes.map(s => s === orig ? item : s); commit(pg, before); }
    } else { pg.strokes.push(item); commit(pg, before); }
  }
  if (settings.tool === 'text') buildToolbar();
}
function textAt(pg, x, y) {
  for (let i = pg.strokes.length - 1; i >= 0; i--) {
    const st = pg.strokes[i];
    if (st.t === 'text' && x >= st.p[0] && x <= st.p[3] && y >= st.p[1] && y <= st.p[4]) return st;
  }
  return null;
}

// ---------- 版面與縮放 ----------
function layoutPages() {
  const wrap = $('#pages'), inner = $('#pages-inner');
  if (ed.observer) ed.observer.disconnect();
  finishText();
  inner.innerHTML = ''; ed.pageEls.clear(); ed.sel = null;
  ed.base = Math.min(wrap.clientWidth, 1100) / PAGE_W;
  ed.dpr = Math.min(window.devicePixelRatio || 1, 2);
  computeScale();
  ed.observer = new IntersectionObserver(onPageVisibility, { root: wrap, rootMargin: '600px 300px' });
  ed.pages.forEach((pg, i) => addPageEl(pg, i));
  updateIndicator();
}
function computeScale() { ed.scale = ed.base * ed.zoom; ed.px = Math.min(ed.scale * ed.dpr, MAX_PX); }

function addPageEl(pg, index) {
  const el = document.createElement('div'); el.className = 'page';
  el.style.width = PAGE_W * ed.scale + 'px'; el.style.height = pageH(pg) * ed.scale + 'px';
  el.dataset.id = pg.id;
  const inner = $('#pages-inner');
  inner.insertBefore(el, inner.children[index] || null);
  ed.pageEls.set(pg.id, el);
  ed.observer.observe(el);
}

// 只為畫面附近的頁面建立畫布，避免 iPad 記憶體不足
function onPageVisibility(entries) {
  for (const en of entries) {
    const el = en.target, pg = ed.pages.find(p => p.id === el.dataset.id);
    if (!pg) continue;
    const has = el.querySelector('canvas');
    if (en.isIntersecting && !has) {
      const cv = document.createElement('canvas');
      sizeCanvas(cv, pg); el.prepend(cv); attachDrawing(cv, pg); renderPage(pg);
    } else if (!en.isIntersecting && has) {
      if (ed.sel && ed.sel.pg === pg) clearSel();
      has.width = has.height = 0; el.innerHTML = '';
    }
  }
}
function sizeCanvas(cv, pg) { cv.width = Math.round(PAGE_W * ed.px); cv.height = Math.round(pageH(pg) * ed.px); }
function resizePageEls() { for (const pg of ed.pages) { const el = ed.pageEls.get(pg.id); if (el) { el.style.width = PAGE_W * ed.scale + 'px'; el.style.height = pageH(pg) * ed.scale + 'px'; } } }

// 縮放：先用 CSS 改大小（流暢），停手後再以新解析度重畫
function setZoom(z, cx, cy) {
  z = Math.max(0.5, Math.min(3, z));
  const wrap = $('#pages'), r = wrap.getBoundingClientRect();
  if (cx === undefined) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
  const ox = cx - r.left, oy = cy - r.top, k = z / ed.zoom;
  const sx = (wrap.scrollLeft + ox) * k - ox, sy = (wrap.scrollTop + oy) * k - oy;
  ed.zoom = z; computeScale();
  resizePageEls();
  wrap.scrollLeft = sx; wrap.scrollTop = sy;
  updateSelBox(); styleTextArea();
  clearTimeout(setZoom._t); setZoom._t = setTimeout(rerenderCanvases, 180);
}
function rerenderCanvases() {
  for (const pg of ed.pages) {
    const el = ed.pageEls.get(pg.id), cv = el && el.querySelector('canvas');
    if (cv && (cv.width !== Math.round(PAGE_W * ed.px))) { sizeCanvas(cv, pg); renderPage(pg); }
  }
}

function renderPage(pg, override) {
  const el = ed.pageEls.get(pg.id); const cv = el && el.querySelector('canvas'); if (!cv) return;
  drawPageContent(cv.getContext('2d'), pg, cv.width / PAGE_W, override);
}
function drawPageContent(ctx, pg, s, override) {
  drawPaper(ctx, pg.paper, s, pg.tone, pageH(pg));
  if (pg.bg) { const im = getImg(pg.bg); if (im) ctx.drawImage(im, 0, 0, PAGE_W * s, pageH(pg) * s); }
  for (const st of pg.strokes) if (!override || !override.hide.has(st)) drawStroke(ctx, st, s);
  if (override) for (const st of override.show) drawStroke(ctx, st, s);
}

// ---------- 書寫、橡皮擦、套索 ----------
function attachDrawing(cv, pg) {
  let mode = null, pid = null, raf = 0, overlay = null;
  let cur = null;                 // 書寫中的筆劃
  let before = null;              // 橡皮擦開始前的筆劃
  let lasso = null;               // 套索路徑
  let drag = null;                // 移動 / 縮放選取
  let stab = 0, lastRaw = null;   // 筆畫穩定
  const toPage = (e) => {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * PAGE_W, (e.clientY - r.top) / r.height * pageH(pg)];
  };
  const pressureOf = (e) => (e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5);
  const allowed = (e) => e.pointerType === 'pen' || e.pointerType === 'mouse' || !settings.pencilOnly || settings.tool === 'text';
  const makeOverlay = () => {
    overlay = document.createElement('canvas'); overlay.width = cv.width; overlay.height = cv.height;
    overlay.className = 'overlay'; cv.after(overlay);
  };
  const drawLive = () => {
    raf = 0; if (!overlay) return;
    const ctx = overlay.getContext('2d'), s = overlay.width / PAGE_W;
    ctx.clearRect(0, 0, overlay.width, overlay.height);
    if (cur) drawStroke(ctx, cur, s);
    if (lasso) {
      ctx.save(); ctx.scale(s, s); ctx.setLineDash([8, 6]); ctx.lineWidth = 2; ctx.strokeStyle = '#4f46e5';
      ctx.fillStyle = 'rgba(79,70,229,.06)';
      ctx.beginPath(); lasso.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  };
  const cleanup = () => { if (overlay) { overlay.remove(); overlay = null; } cur = null; lasso = null; drag = null; before = null; mode = null; pid = null; ed.cancelTouch = null; };

  cv.addEventListener('pointerdown', (e) => {
    if (!allowed(e) || pid !== null) return;
    e.preventDefault();
    pid = e.pointerId; cv.setPointerCapture(pid);
    if (e.pointerType === 'touch') ed.cancelTouch = () => { if (mode === 'draw') { cleanup(); } };
    const [x, y] = toPage(e);
    const tool = settings.tool;
    if (tool === 'text') { mode = 'text'; drag = { x0: x, y0: y, cx: e.clientX, cy: e.clientY }; return; }
    finishText();
    if (tool === 'lasso') {
      const hit = ed.sel && ed.sel.pg === pg ? selHit(x, y) : null;
      if (hit) { mode = 'drag'; drag = { kind: hit, x0: x, y0: y, box: { ...ed.sel.box } }; return; }
      clearSel(); mode = 'lasso'; lasso = [[x, y]]; makeOverlay(); drawLive(); return;
    }
    clearSel();
    if (tool === 'eraser') { mode = 'erase'; before = pg.strokes.slice(); eraseAt(pg, x, y); return; }
    const hl = tool === 'highlighter';
    mode = 'draw';
    cur = { t: hl ? 'hl' : 'pen', c: hl ? settings.hlColor : settings.penColor, w: WIDTHS[tool][settings.width[tool]], p: [x, y, pressureOf(e)] };
    if (!hl) { cur.k = settings.penKind; const o = penOpts(cur.k); cur.o = { tip: o.tip, press: o.press, flat: o.flat }; stab = o.stab; }
    else stab = 0;
    lastRaw = null;
    makeOverlay(); drawLive();
  });

  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid || !mode) return;
    const evs = (e.getCoalescedEvents && e.getCoalescedEvents().length) ? e.getCoalescedEvents() : [e];
    if (mode === 'drag') { const [x, y] = toPage(e); dragSel(drag, x, y); return; }
    if (mode === 'text') { if (Math.hypot(e.clientX - drag.cx, e.clientY - drag.cy) > 10) drag.moved = true; return; }
    for (const ev of evs) {
      const [x, y] = toPage(ev);
      if (mode === 'erase') { eraseAt(pg, x, y); continue; }
      if (mode === 'lasso') { const l = lasso[lasso.length - 1]; if (Math.hypot(x - l[0], y - l[1]) > 4) lasso.push([x, y]); continue; }
      const p = cur.p, lx = p[p.length - 3], ly = p[p.length - 2];
      lastRaw = [x, y, pressureOf(ev)];
      // 筆畫穩定：讓筆尖稍微「跟在」手後面，抖動會被抹平
      const a = 1 - stab * 0.9, sx = lx + (x - lx) * a, sy = ly + (y - ly) * a;
      if (Math.hypot(sx - lx, sy - ly) < 0.8) continue;
      p.push(sx, sy, lastRaw[2]);
    }
    if (overlay && !raf) raf = requestAnimationFrame(drawLive);
  });

  const end = (e) => {
    if (e.pointerId !== pid) return;
    if (mode === 'text' && e.type === 'pointerup' && !drag.moved) {
      if (textEdit) finishText();
      else { const hit = textAt(pg, drag.x0, drag.y0); openTextEditor(pg, hit, drag.x0, drag.y0); }
    }
    if (mode === 'erase') { if (before.length !== pg.strokes.length || before.some((s, i) => s !== pg.strokes[i])) commit(pg, before); }
    else if (mode === 'draw' && cur) {
      const p = cur.p;
      if (lastRaw && stab > 0 && Math.hypot(lastRaw[0] - p[p.length - 3], lastRaw[1] - p[p.length - 2]) > 0.8) p.push(...lastRaw);
      const b = pg.strokes.slice(); pg.strokes.push(cur); commit(pg, b);
    }
    else if (mode === 'lasso' && lasso) selectByLasso(pg, lasso);
    else if (mode === 'drag') { if (drag.raf) cancelAnimationFrame(drag.raf); if (drag.result) replaceSel(drag.result); }
    cleanup();
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
}

// 存一筆可復原的變更（筆劃物件不會被修改，只會被替換）
function commit(pg, before) {
  pushUndo({ pageId: pg.id, before, after: pg.strokes.slice() });
  renderPage(pg); scheduleSave(pg);
}

// 橡皮擦：整條模式刪掉碰到的筆劃；局部模式只擦掉碰到的那一段
function eraseAt(pg, x, y) {
  const r = WIDTHS.eraser[settings.width.eraser] / 2;
  const partial = settings.eraserKind !== 'stroke';
  let changed = false;
  const out = [];
  for (const st of pg.strokes) {
    if (st.t === 'text' || st.t === 'img' || (settings.hlOnly && st.t !== 'hl')) { out.push(st); continue; }
    const hitR = r + st.w / 2, p = st.p;
    let hit = false;
    for (let k = 0; k < p.length; k += 3) {
      const bx = k + 3 < p.length ? p[k + 3] : p[k], by = k + 3 < p.length ? p[k + 4] : p[k + 1];
      if (distSeg(x, y, p[k], p[k + 1], bx, by) <= hitR) { hit = true; break; }
    }
    if (!hit) { out.push(st); continue; }
    changed = true;
    if (!partial) continue;
    // 先把點加密，再把落在橡皮擦範圍內的點切掉
    const dense = densify(p, 2), pieces = [];
    let piece = [];
    for (let k = 0; k < dense.length; k += 3) {
      if (Math.hypot(dense[k] - x, dense[k + 1] - y) <= r + st.w / 4) { if (piece.length >= 6) pieces.push(piece); piece = []; }
      else piece.push(dense[k], dense[k + 1], dense[k + 2]);
    }
    if (piece.length >= 6) pieces.push(piece);
    for (const pp of pieces) out.push({ ...st, p: pp });
  }
  if (changed) { pg.strokes = out; renderPage(pg); scheduleSave(pg); }
}
function densify(p, step) {
  const out = [p[0], p[1], p[2]];
  for (let k = 3; k < p.length; k += 3) {
    const ax = p[k - 3], ay = p[k - 2], bx = p[k], by = p[k + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let i = 1; i <= n; i++) { const t = i / n; out.push(ax + (bx - ax) * t, ay + (by - ay) * t, p[k - 1] + (p[k + 2] - p[k - 1]) * t); }
  }
  return out;
}
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// ---------- 套索選取 ----------
function inPoly(x, y, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function bboxOf(strokes) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const st of strokes) for (let k = 0; k < st.p.length; k += 3) {
    const h = st.w / 2;
    x0 = Math.min(x0, st.p[k] - h); y0 = Math.min(y0, st.p[k + 1] - h);
    x1 = Math.max(x1, st.p[k] + h); y1 = Math.max(y1, st.p[k + 1] + h);
  }
  return { x: x0 - 8, y: y0 - 8, w: x1 - x0 + 16, h: y1 - y0 + 16 };
}
function selectByLasso(pg, poly) {
  if (poly.length < 3) return;
  const picked = pg.strokes.filter(st => {
    if (st.t === 'text' || st.t === 'img') return inPoly((st.p[0] + st.p[3]) / 2, (st.p[1] + st.p[4]) / 2, poly);
    const n = st.p.length / 3; let inside = 0;
    for (let k = 0; k < st.p.length; k += 3) if (inPoly(st.p[k], st.p[k + 1], poly)) inside++;
    return inside / n >= 0.6;
  });
  if (!picked.length) { toast('沒有圈到筆跡'); return; }
  ed.sel = { pg, strokes: picked, box: bboxOf(picked) };
  showSelBox();
}
const HANDLE = 22;  // 縮放把手大小（螢幕 px）
function selHit(x, y) {
  const b = ed.sel.box, hr = HANDLE / ed.scale;
  if (Math.hypot(x - (b.x + b.w), y - (b.y + b.h)) <= hr * 1.4) return 'scale';
  if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return 'move';
  return null;
}
function transformStrokes(strokes, fn, wk = 1) {
  return strokes.map(st => {
    const p = st.p.slice();
    for (let k = 0; k < p.length; k += 3) { const [nx, ny] = fn(p[k], p[k + 1]); p[k] = nx; p[k + 1] = ny; }
    return st.t === 'text' ? { ...st, p, size: Math.max(6, Math.round(st.size * wk * 10) / 10) } : { ...st, p, w: st.w * wk };
  });
}
function dragSel(drag, x, y) {
  const b0 = drag.box, sel = ed.sel;
  let fn, wk = 1, box;
  if (drag.kind === 'move') {
    const dx = x - drag.x0, dy = y - drag.y0;
    fn = (px, py) => [px + dx, py + dy];
    box = { x: b0.x + dx, y: b0.y + dy, w: b0.w, h: b0.h };
  } else {
    const k = Math.max(0.15, Math.max((x - b0.x) / b0.w, (y - b0.y) / b0.h));
    fn = (px, py) => [b0.x + (px - b0.x) * k, b0.y + (py - b0.y) * k];
    wk = k; box = { x: b0.x, y: b0.y, w: b0.w * k, h: b0.h * k };
  }
  drag.result = transformStrokes(sel.strokes, fn, wk);
  sel.box = box;
  if (!drag.raf) drag.raf = requestAnimationFrame(() => {
    drag.raf = 0; renderPage(sel.pg, { hide: new Set(sel.strokes), show: drag.result }); updateSelBox();
  });
}
function replaceSel(newStrokes) {
  const sel = ed.sel, pg = sel.pg, before = pg.strokes.slice();
  const map = new Map(sel.strokes.map((s, i) => [s, newStrokes[i]]));
  pg.strokes = pg.strokes.map(s => map.get(s) || s);
  sel.strokes = newStrokes; sel.box = bboxOf(newStrokes);
  commit(pg, before); updateSelBox();
}
function recolorSel(c) {
  if (!ed.sel) { toast('先用套索圈選筆跡，再點顏色'); return; }
  replaceSel(ed.sel.strokes.map(st => ({ ...st, c })));
}
function showSelBox() {
  const el = ed.pageEls.get(ed.sel.pg.id);
  let box = el.querySelector('.sel-box');
  if (!box) {
    box = document.createElement('div'); box.className = 'sel-box';
    box.innerHTML = `<div class="sel-menu"><button data-a="copy">複製</button><button data-a="del">刪除</button><button data-a="done">完成</button></div><i class="sel-handle"></i>`;
    box.querySelector('.sel-menu').addEventListener('click', (e) => {
      const a = e.target.dataset.a; if (!a || !ed.sel) return;
      const pg = ed.sel.pg;
      if (a === 'del') { const b = pg.strokes.slice(), set = new Set(ed.sel.strokes); pg.strokes = pg.strokes.filter(s => !set.has(s)); clearSel(); commit(pg, b); }
      if (a === 'copy') {
        const copies = transformStrokes(ed.sel.strokes, (x, y) => [x + 30, y + 30]);
        const b = pg.strokes.slice(); pg.strokes.push(...copies);
        ed.sel.strokes = copies; ed.sel.box = bboxOf(copies); commit(pg, b); updateSelBox();
      }
      if (a === 'done') clearSel();
    });
    el.append(box);
  }
  updateSelBox();
}
function updateSelBox() {
  if (!ed.sel) return;
  const el = ed.pageEls.get(ed.sel.pg.id), box = el && el.querySelector('.sel-box');
  if (!box) return;
  const b = ed.sel.box, s = ed.scale;
  Object.assign(box.style, { left: b.x * s + 'px', top: b.y * s + 'px', width: b.w * s + 'px', height: b.h * s + 'px' });
}
function clearSel() {
  if (!ed.sel) return;
  const el = ed.pageEls.get(ed.sel.pg.id), box = el && el.querySelector('.sel-box');
  if (box) box.remove();
  ed.sel = null;
}

// ---------- 復原 / 重做 ----------
function pushUndo(a) { ed.undo.push(a); if (ed.undo.length > 200) ed.undo.shift(); ed.redo = []; updateUndoButtons(); }
function updateUndoButtons() { $('#btn-undo').disabled = !ed.undo.length; $('#btn-redo').disabled = !ed.redo.length; }
function applyAction(a, reverse) {
  finishText();
  if (a.multi) { a.multi.forEach(x => applyAction(x, reverse)); return; }
  const pg = ed.pages.find(p => p.id === a.pageId); if (!pg) return;
  clearSel();
  pg.strokes = (reverse ? a.before : a.after).slice();
  if (a.pb) { Object.assign(pg, reverse ? a.pb : a.pa); refreshPageEl(pg); }
  renderPage(pg); scheduleSave(pg);
  const el = ed.pageEls.get(pg.id);
  if (el && !el.querySelector('canvas')) el.scrollIntoView({ block: 'center' });
}
$('#btn-undo').onclick = () => { const a = ed.undo.pop(); if (!a) return; applyAction(a, true); ed.redo.push(a); updateUndoButtons(); };
$('#btn-redo').onclick = () => { const a = ed.redo.pop(); if (!a) return; applyAction(a, false); ed.undo.push(a); updateUndoButtons(); };

// ---------- 頁面：新增、縮圖、排序、刪除 ----------
function currentPageIndex() {
  const wrap = $('#pages'); const mid = wrap.scrollTop + wrap.clientHeight / 2;
  let idx = 0;
  ed.pages.forEach((pg, i) => { const el = ed.pageEls.get(pg.id); if (el && el.offsetTop <= mid) idx = i; });
  return idx;
}
async function savePageOrder() {
  ed.nb.pageIds = ed.pages.map(p => p.id); ed.nb.updated = Date.now();
  await DB.put('items', ed.nb);
}
async function insertPage(index, strokes = []) {
  const pg = { id: uid(), notebookId: ed.nb.id, paper: ed.nb.paper, tone: ed.nb.tone, strokes };
  ed.pages.splice(index, 0, pg);
  await DB.put('pages', pg); await savePageOrder();
  addPageEl(pg, index); updateIndicator();
  return pg;
}
$('#btn-addpage').onclick = async () => {
  const pg = await insertPage(currentPageIndex() + 1);
  ed.pageEls.get(pg.id).scrollIntoView({ behavior: 'smooth', block: 'start' });
  toast('已在目前頁面後面新增一頁');
};
function scrollToPage(i) { const el = ed.pageEls.get(ed.pages[i].id); if (el) el.scrollIntoView({ block: 'start' }); }

$('#btn-thumbs').onclick = () => { $('#thumbs').classList.contains('hidden') ? openThumbs() : closeThumbs(); };
function closeThumbs() { if ($('#thumbs').classList.contains('hidden')) return; $('#thumbs').classList.add('hidden'); $('#btn-thumbs').classList.remove('on'); refit(); }
// 側邊欄開關後，頁面重新符合寬度
function refit() {
  if (!ed.nb) return;
  ed.base = Math.min($('#pages').clientWidth, 1100) / PAGE_W; computeScale();
  resizePageEls();
  updateSelBox(); rerenderCanvases();
}
let thumbTab = 'pages';
function openThumbs() {
  const wasHidden = $('#thumbs').classList.contains('hidden');
  $('#thumbs').classList.remove('hidden'); $('#btn-thumbs').classList.add('on');
  if (wasHidden) refit();
  document.querySelectorAll('#thumb-tabs button').forEach(b => {
    b.classList.toggle('on', b.dataset.t === thumbTab);
    b.onclick = () => { thumbTab = b.dataset.t; openThumbs(); };
  });
  const list = $('#thumb-list'); list.innerHTML = '';
  const cur = currentPageIndex();
  if (thumbTab === 'outline') {
    const rows = outlineEntries();
    if (!rows.length) list.innerHTML = '<p class="thumb-empty">還沒有大綱。<br>在頁面的「更多」選單按「將頁面添加至大綱中」。</p>';
    for (const o of rows) {
      const r = document.createElement('div'); r.className = 'outline-row' + (o.index === cur ? ' on' : '');
      const t = document.createElement('span'); t.className = 'ol-title'; t.textContent = o.title;
      const n = document.createElement('span'); n.className = 'ol-page'; n.textContent = o.index + 1;
      const more = document.createElement('button'); more.textContent = '⋯';
      more.onclick = (e) => { e.stopPropagation(); outlineMenu(o); };
      r.onclick = () => { scrollToPage(o.index); if (window.innerWidth < 700) closeThumbs(); else openThumbs(); };
      r.append(t, n, more); list.append(r);
    }
    return;
  }
  const favOnly = thumbTab === 'fav';
  if (favOnly && !ed.pages.some(p => p.fav)) list.innerHTML = '<p class="thumb-empty">還沒有書籤。<br>在頁面的「更多」選單按「加入最愛」。</p>';
  ed.pages.forEach((pg, i) => {
    if (favOnly && !pg.fav) return;
    const item = document.createElement('div'); item.className = 'thumb' + (i === cur ? ' on' : '');
    const cv = document.createElement('canvas'); cv.width = 150; cv.height = Math.round(150 * pageH(pg) / PAGE_W);
    const draw = () => drawPageContent(cv.getContext('2d'), pg, 150 / PAGE_W);
    draw(); ensureImages(pg).then(draw);
    const cap = document.createElement('div'); cap.className = 'thumb-cap';
    cap.innerHTML = `<span>${i + 1}</span>` + (pg.fav ? '<span class="fav-mark">★</span>' : '');
    const more = document.createElement('button'); more.textContent = '⋯';
    more.onclick = (e) => { e.stopPropagation(); openPop(more, pagePanel(i)); };
    cap.append(more);
    cv.onclick = () => { scrollToPage(i); if (window.innerWidth < 700) closeThumbs(); else openThumbs(); };
    item.append(cv, cap); list.append(item);
  });
}
function refreshThumbs() { if (!$('#thumbs').classList.contains('hidden')) openThumbs(); }

// ---------- 儲存 ----------
function scheduleSave(pg) {
  clearTimeout(ed.saveTimers.get(pg.id));
  ed.saveTimers.set(pg.id, setTimeout(() => savePage(pg), 400));
}
async function savePage(pg) {
  ed.saveTimers.delete(pg.id);
  if (!ed.pages.includes(pg)) return;
  await DB.put('pages', pg);
  ed.nb.updated = Date.now(); await DB.put('items', ed.nb);
}
async function flushSaves() {
  for (const id of [...ed.saveTimers.keys()]) { clearTimeout(ed.saveTimers.get(id)); const pg = ed.pages.find(p => p.id === id); if (pg) await savePage(pg); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSaves(); });

// ---------- 頁碼 ----------
function updateIndicator() { $('#page-ind').textContent = `${currentPageIndex() + 1} / ${ed.pages.length}`; }
$('#pages').addEventListener('scroll', () => requestAnimationFrame(updateIndicator), { passive: true });

// ---------- 手勢：Apple Pencil 不捲動、雙指縮放 ----------
let pinch = null;
const fingers = (e) => [...e.touches].filter(t => t.touchType !== 'stylus');
const pinchInfo = (f) => ({ d: Math.hypot(f[0].clientX - f[1].clientX, f[0].clientY - f[1].clientY), x: (f[0].clientX + f[1].clientX) / 2, y: (f[0].clientY + f[1].clientY) / 2 });
$('#pages').addEventListener('touchstart', (e) => {
  const f = fingers(e);
  if (f.length === 2) {
    if (ed.cancelTouch) ed.cancelTouch();
    const i = pinchInfo(f); pinch = { d0: i.d, z0: ed.zoom, x: i.x, y: i.y };
    e.preventDefault(); return;
  }
  if (!e.target.closest('.page')) return;
  const stylus = [...e.touches].some(t => t.touchType === 'stylus');
  if (stylus || !settings.pencilOnly) e.preventDefault();
}, { passive: false });
$('#pages').addEventListener('touchmove', (e) => {
  const f = fingers(e);
  if (pinch && f.length === 2) {
    e.preventDefault();
    const i = pinchInfo(f), wrap = $('#pages');
    wrap.scrollLeft -= i.x - pinch.x; wrap.scrollTop -= i.y - pinch.y;   // 雙指同時平移
    pinch.x = i.x; pinch.y = i.y;
    setZoom(pinch.z0 * i.d / pinch.d0, i.x, i.y);
    return;
  }
  if (!e.target.closest('.page')) return;
  const stylus = [...e.touches].some(t => t.touchType === 'stylus');
  if (stylus || (!settings.pencilOnly && !pinch)) e.preventDefault();
}, { passive: false });
$('#pages').addEventListener('touchend', (e) => { if (fingers(e).length < 2) pinch = null; });
// 阻止 Safari 整頁縮放
['gesturestart', 'gesturechange'].forEach(t => document.addEventListener(t, (e) => e.preventDefault()));

// 旋轉 iPad 時重新排版
let resizeT;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    if (!ed.nb || $('#editor').classList.contains('hidden')) return;
    const w = $('#pages'), top = w.scrollTop / Math.max(1, w.scrollHeight);
    layoutPages(); w.scrollTop = top * w.scrollHeight;
  }, 200);
});

// ================= 第 2 步：圖片、PDF、匯出、備份 =================
// ---------- 圖片快取 ----------
const imgCache = new Map();   // blobId -> HTMLImageElement（已載入）或 'loading'
function getImg(id) {
  const v = imgCache.get(id);
  if (v && v !== 'loading') return v;
  if (!v) {
    imgCache.set(id, 'loading');
    DB.get('blobs', id).then(rec => {
      if (!rec) { imgCache.delete(id); return; }
      const im = new Image();
      im.onload = () => { imgCache.set(id, im); onImgLoaded(id); };
      im.src = URL.createObjectURL(rec.blob);
    });
  }
  return null;
}
function onImgLoaded(id) {
  if (!ed.nb) return;
  for (const pg of ed.pages) if (pg.bg === id || pg.strokes.some(s => s.t === 'img' && s.blob === id)) renderPage(pg);
}
async function ensureImages(pg) {
  const ids = [pg.bg, ...pg.strokes.filter(s => s.t === 'img').map(s => s.blob)].filter(Boolean);
  await Promise.all(ids.map(id => new Promise(res => {
    if (getImg(id)) return res();
    const t = setInterval(() => { const v = imgCache.get(id); if (!v || v !== 'loading') { clearInterval(t); res(); } }, 50);
  })));
}
async function saveBlob(blob) { const id = uid(); await DB.put('blobs', { id, blob }); return id; }

// 選檔案（iPad 會出現：照片圖庫、拍照、選擇檔案〔含 Google 雲端硬碟〕）
// iPad Safari：檔案選擇框要用一直存在、沒有 display:none 的 input，並在點擊當下直接觸發
function pickFiles({ accept, multiple = false, capture = false }) {
  return new Promise(res => {
    let inp = document.getElementById('file-picker');
    if (!inp) { inp = document.createElement('input'); inp.type = 'file'; inp.id = 'file-picker'; inp.className = 'hidden-input'; document.body.append(inp); }
    inp.accept = accept; inp.multiple = multiple; inp.value = '';
    if (capture) inp.setAttribute('capture', 'environment'); else inp.removeAttribute('capture');
    inp.onchange = () => { const f = [...inp.files]; inp.onchange = null; res(f); };
    inp.click();
  });
}

// 把圖片縮到合理大小再存（避免 iPad 記憶體爆掉）
async function normalizeImage(file, maxSide = 2200) {
  const url = URL.createObjectURL(file);
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const k = Math.min(1, maxSide / Math.max(im.naturalWidth, im.naturalHeight));
  const cv = document.createElement('canvas'); cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
  cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
  URL.revokeObjectURL(url);
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.88));
  return { blob, w: cv.width, h: cv.height };
}

// ---------- PDF 匯入（pdf.js，已放在 lib/ 裡，離線可用） ----------
let pdfjsLib = null;
async function loadPdfJs() {
  if (pdfjsLib) return pdfjsLib;
  pdfjsLib = await import('./lib/pdf.min.mjs');
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('lib/pdf.worker.min.mjs', location.href).href;
  return pdfjsLib;
}
// 回傳每一頁的 { bg, h }
async function pdfToPages(file, onProgress) {
  const lib = await loadPdfJs();
  const doc = await lib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: new URL('lib/cmaps/', location.href).href, cMapPacked: true,
    standardFontDataUrl: new URL('lib/standard_fonts/', location.href).href,
  }).promise;
  const out = [];
  for (let i = 1; i <= doc.numPages; i++) {
    onProgress && onProgress(i, doc.numPages);
    const page = await doc.getPage(i);
    const vp0 = page.getViewport({ scale: 1 });
    const scale = Math.min(2000 / vp0.width, 2800 / vp0.height);
    const vp = page.getViewport({ scale });
    const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.85));
    cv.width = cv.height = 0; page.cleanup();
    out.push({ bg: await saveBlob(blob), h: Math.round(PAGE_W * vp0.height / vp0.width) });
  }
  doc.destroy();
  return out;
}
async function imagesToPages(files) {
  const out = [];
  for (const f of files) {
    const { blob, w, h } = await normalizeImage(f);
    out.push({ bg: await saveBlob(blob), h: Math.round(PAGE_W * h / w) });
  }
  return out;
}
// 把檔案（PDF 或圖片）轉成頁面
async function filesToPages(files) {
  const pages = [];
  for (const f of files) {
    if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
      pages.push(...await pdfToPages(f, (i, n) => toast(`正在匯入「${f.name}」第 ${i} / ${n} 頁…`)));
    } else if (f.type.startsWith('image/') || /\.(jpe?g|png|heic|gif|webp)$/i.test(f.name)) {
      toast('正在匯入圖片…'); pages.push(...await imagesToPages([f]));
    } else toast(`「${f.name}」不是 PDF 或圖片，已略過`);
  }
  return pages;
}
// 從檔案建立新筆記本
async function notebookFromFiles(files, name) {
  if (!files.length) return;
  name = name || files[0].name.replace(/\.[^.]+$/, '');
  try {
    const bgPages = await filesToPages(files);
    if (!bgPages.length) return;
    const now = Date.now();
    const nb = { id: uid(), type: 'notebook', name, parentId: currentFolder, cover: COVERS[5], paper: 'blank', tone: 'white', pageIds: [], created: now, updated: now };
    for (const bp of bgPages) {
      const pg = { id: uid(), notebookId: nb.id, paper: 'blank', tone: 'white', strokes: [], bg: bp.bg, h: bp.h };
      await DB.put('pages', pg); nb.pageIds.push(pg.id);
    }
    await DB.put('items', nb); await loadItems();
    toast(`已匯入 ${bgPages.length} 頁`);
    openNotebook(nb.id);
  } catch (err) { console.error(err); toast('匯入失敗：' + (err.message || err)); }
}
// 在目前筆記本後面加入 PDF／圖片頁面
async function appendFilesToNotebook(files) {
  if (!files.length) return;
  try {
    const bgPages = await filesToPages(files);
    const at = currentPageIndex() + 1;
    for (let i = 0; i < bgPages.length; i++) {
      const bp = bgPages[i];
      const pg = { id: uid(), notebookId: ed.nb.id, paper: 'blank', tone: 'white', strokes: [], bg: bp.bg, h: bp.h };
      ed.pages.splice(at + i, 0, pg); await DB.put('pages', pg);
    }
    await savePageOrder(); layoutPages(); scrollToPage(at);
    toast(`已加入 ${bgPages.length} 頁`);
  } catch (err) { console.error(err); toast('匯入失敗：' + (err.message || err)); }
}

// ---------- 在頁面上插入圖片（可用套索移動、縮放） ----------
async function insertImageOnPage(files) {
  if (!files.length) return;
  const pg = ed.pages[currentPageIndex()]; if (!pg) return;
  const before = pg.strokes.slice();
  let y = 120;
  for (const f of files) {
    const { blob, w, h } = await normalizeImage(f, 1800);
    const id = await saveBlob(blob);
    const bw = Math.min(600, PAGE_W - 200), bh = bw * h / w;
    const x = (PAGE_W - bw) / 2;
    pg.strokes.push({ t: 'img', w: 0, blob: id, p: [x, y, 0, x + bw, y + bh, 0] });
    y += Math.min(bh + 30, 400);
  }
  commit(pg, before);
  settings.tool = 'lasso'; saveSettings(); buildToolbar();
  toast('已插入圖片。用套索圈起來可以移動和縮放');
}
$('#btn-image').onclick = () => showMenu('插入圖片', [
  ['從照片或檔案選擇', async () => insertImageOnPage(await pickFiles({ accept: 'image/*', multiple: true }))],
  ['拍照', async () => insertImageOnPage(await pickFiles({ accept: 'image/*', capture: true }))],
  ['加入 PDF 或圖片當新頁面', async () => appendFilesToNotebook(await pickFiles({ accept: 'application/pdf,image/*', multiple: true }))],
]);

// ---------- 匯出 PDF（自己產生 PDF，不需要外部套件） ----------
function buildPdf(pages) {   // pages: [{ jpeg: Uint8Array, wPx, hPx, wPt, hPt }]
  const enc = new TextEncoder(), chunks = [], offsets = [];
  let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); len += b.length; };
  const obj = (n, body) => { offsets[n] = len; push(`${n} 0 obj\n`); body(); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length, kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push(`<< /Type /Pages /Count ${n} /Kids [${kids}] >>`));
  pages.forEach((p, i) => {
    const po = 3 + i * 3, co = po + 1, io = po + 2;
    const content = `q ${p.wPt.toFixed(2)} 0 0 ${p.hPt.toFixed(2)} 0 0 cm /Im0 Do Q`;
    obj(po, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.wPt.toFixed(2)} ${p.hPt.toFixed(2)}] /Resources << /XObject << /Im0 ${io} 0 R >> >> /Contents ${co} 0 R >>`));
    obj(co, () => { push(`<< /Length ${content.length} >>\nstream\n`); push(content); push('\nendstream'); });
    obj(io, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.wPx} /Height ${p.hPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg); push('\nendstream');
    });
  });
  const xref = len, total = 3 + n * 3;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: 'application/pdf' });
}
async function renderPageToJpeg(pg, widthPx = 1600) {
  await ensureImages(pg);
  const h = pageH(pg), s = widthPx / PAGE_W;
  const cv = document.createElement('canvas'); cv.width = widthPx; cv.height = Math.round(h * s);
  drawPageContent(cv.getContext('2d'), pg, s);
  const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.9));
  const out = { jpeg: new Uint8Array(await blob.arrayBuffer()), wPx: cv.width, hPx: cv.height, wPt: 595.28, hPt: 595.28 * h / PAGE_W };
  cv.width = cv.height = 0;
  return out;
}
async function exportNotebookPdf(nbId) {
  if (ed.nb && ed.nb.id === nbId) await flushSaves();
  const nb = await DB.get('items', nbId);
  const pages = (await Promise.all(nb.pageIds.map(id => DB.get('pages', id)))).filter(Boolean);
  const out = [];
  for (let i = 0; i < pages.length; i++) { toast(`正在產生 PDF ${i + 1} / ${pages.length}…`); out.push(await renderPageToJpeg(pages[i])); }
  const file = new File([buildPdf(out)], `${nb.name}.pdf`, { type: 'application/pdf' });
  offerFile(file, `「${nb.name}」的 PDF 已準備好`);
}
// iPad 需要你再點一次才能打開分享選單（Safari 的安全限制）
function offerFile(file, title) {
  const canShare = navigator.canShare && navigator.canShare({ files: [file] });
  showMenu(title, [
    ...(canShare ? [['分享／儲存到「檔案」或 Google 雲端硬碟', () => navigator.share({ files: [file], title: file.name }).catch(() => {})]] : []),
    ['下載檔案', () => { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }],
  ]);
}
$('#btn-share').onclick = () => showMenu('分享', [
  ['匯出這本筆記成 PDF', () => exportNotebookPdf(ed.nb.id)],
  ['備份這本筆記', () => backup([ed.nb.id])],
]);

// ---------- 備份與還原 ----------
const blobToB64 = (b) => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });
async function backup(onlyIds) {
  await flushSaves();
  toast('正在準備備份檔…');
  const all = await DB.all('items');
  let chosen = all;
  if (onlyIds) {
    const set = new Set(onlyIds);
    chosen = all.filter(i => set.has(i.id)).map(i => ({ ...i, parentId: null }));
  }
  const pages = [];
  for (const it of chosen.filter(i => i.type === 'notebook')) for (const id of [...it.pageIds, ...(it.trash || []).map(t => t.id)]) { const p = await DB.get('pages', id); if (p) pages.push(p); }
  const blobIds = new Set();
  for (const p of pages) { if (p.bg) blobIds.add(p.bg); for (const s of p.strokes) if (s.t === 'img') blobIds.add(s.blob); }
  for (const it of chosen) for (const r of it.recordings || []) blobIds.add(r.id);
  const blobs = [];
  for (const id of blobIds) { const b = await DB.get('blobs', id); if (b) blobs.push({ id, data: await blobToB64(b.blob) }); }
  const data = { app: 'sean-notes', version: 1, created: Date.now(), items: chosen, pages, blobs };
  const d = new Date(), stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const name = onlyIds ? `${chosen[0].name}-備份-${stamp}.json` : `Sean的筆記-全部備份-${stamp}.json`;
  offerFile(new File([JSON.stringify(data)], name, { type: 'application/json' }), '備份檔已準備好，建議存到 Google 雲端硬碟');
  localStorage.setItem('lastBackup', String(Date.now()));
}
async function restore() {
  const [f] = await pickFiles({ accept: 'application/json,.json' });
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data.app !== 'sean-notes') throw new Error('這不是 Sean的筆記 的備份檔');
    toast('正在還原…');
    for (const b of data.blobs || []) { const blob = await (await fetch(b.data)).blob(); await DB.put('blobs', { id: b.id, blob }); }
    for (const p of data.pages || []) await DB.put('pages', p);
    const existing = new Set((await DB.all('items')).map(i => i.id));
    for (const it of data.items || []) {
      if (it.parentId && !data.items.some(x => x.id === it.parentId) && !existing.has(it.parentId)) it.parentId = null;
      await DB.put('items', it);
    }
    await loadItems(); renderHome();
    toast(`已還原 ${data.items.filter(i => i.type === 'notebook').length} 本筆記`);
  } catch (err) { toast('還原失敗：' + (err.message || err)); }
}
$('#btn-settings').onclick = () => {
  const last = +localStorage.getItem('lastBackup');
  showMenu(`設定與備份（版本 ${APP_VERSION}）` + (last ? `，上次備份：${fmtDate(last)}` : '，還沒備份過'), [
    ['備份全部筆記（存到 Google 雲端硬碟）', () => backup()],
    ['從備份檔還原', () => restore()],
    [(settings.liveTranscript ? '✓ ' : '') + '錄音時即時轉成文字（效果不好可以關掉）', () => { settings.liveTranscript = !settings.liveTranscript; saveSettings(); toast(settings.liveTranscript ? '已開啟即時轉文字' : '已關閉即時轉文字'); }],
    ['檢查更新並重新載入', async () => { const r = await navigator.serviceWorker?.getRegistration(); if (r) await r.update().catch(() => {}); await flushSaves(); location.reload(); }],
  ]);
};

// ================= 第 3 步：快速錄音＋即時語音轉文字 =================
const rec = { mr: null, chunks: [], start: 0, timer: 0, sr: null, transcript: '', interim: '', stream: null };
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const fmtDur = (ms) => { const s = Math.round(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

$('#btn-mic').onclick = () => {
  if (rec.mr) return stopRecording();
  const list = ed.nb.recordings || [];
  showMenu('錄音', [
    ['● 開始錄音', startRecording],
    [`錄音清單（${list.length}）`, recordingList],
    [(settings.liveTranscript ? '✓ ' : '') + '錄音時即時轉成文字', () => {
      settings.liveTranscript = !settings.liveTranscript; saveSettings();
      toast(settings.liveTranscript ? '已開啟即時轉文字' : '已關閉即時轉文字');
    }],
  ]);
};

async function startRecording() {
  if (!navigator.mediaDevices || !window.MediaRecorder) return toast('這台裝置不支援錄音');
  try {
    rec.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) { return toast('沒有麥克風權限：請到「設定 → Safari → 麥克風」允許'); }
  const type = MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : (MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '');
  rec.mr = new MediaRecorder(rec.stream, type ? { mimeType: type } : undefined);
  rec.chunks = []; rec.transcript = ''; rec.interim = ''; rec.start = Date.now();
  rec.mr.ondataavailable = (e) => { if (e.data.size) rec.chunks.push(e.data); };
  rec.mr.onstop = saveRecording;
  rec.mr.start(1000);
  $('#rec-bar').classList.remove('hidden'); $('#btn-mic').classList.add('recording');
  rec.timer = setInterval(updateRecBar, 500); updateRecBar();
  if (settings.liveTranscript) startTranscribe();
}
function updateRecBar() {
  $('#rec-time').textContent = fmtDur(Date.now() - rec.start);
  const t = (rec.transcript + rec.interim).trim();
  $('#rec-text').textContent = settings.liveTranscript ? (t ? t.slice(-60) : (SR ? '正在聽…' : '這台裝置不支援即時轉文字')) : '';
}
function startTranscribe() {
  if (!SR) return;
  const sr = new SR(); rec.sr = sr;
  sr.lang = 'zh-TW'; sr.continuous = true; sr.interimResults = true;
  sr.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) rec.transcript += r[0].transcript + '。'; else interim += r[0].transcript;
    }
    rec.interim = interim; updateRecBar();
  };
  sr.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { rec.sr = null; toast('無法使用語音轉文字，錄音照常進行'); } };
  // iPad 的語音辨識會自己停下來，錄音中就自動重新開始
  sr.onend = () => { if (rec.mr && rec.sr === sr) { rec.transcript += rec.interim; rec.interim = ''; try { sr.start(); } catch (_) {} } };
  try { sr.start(); } catch (_) {}
}
function stopRecording() {
  if (!rec.mr) return;
  const sr = rec.sr; rec.sr = null; if (sr) try { sr.stop(); } catch (_) {}
  rec.mr.stop(); rec.stream.getTracks().forEach(t => t.stop());
  clearInterval(rec.timer);
  $('#rec-bar').classList.add('hidden'); $('#btn-mic').classList.remove('recording');
}
async function saveRecording() {
  const mr = rec.mr; rec.mr = null;
  const blob = new Blob(rec.chunks, { type: mr.mimeType || 'audio/mp4' });
  const transcript = (rec.transcript + rec.interim).trim();
  const id = await saveBlob(blob);
  const nb = ed.nb; if (!nb) return;
  nb.recordings = nb.recordings || [];
  const d = new Date();
  nb.recordings.push({ id, created: Date.now(), dur: Date.now() - rec.start, transcript, name: `錄音 ${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` });
  nb.updated = Date.now(); await DB.put('items', nb);
  if (transcript) showMenu('錄音已儲存', [['把逐字稿加到目前頁面', () => insertTranscript(transcript)], ['先不用', () => {}]]);
  else toast('錄音已儲存，點麥克風可以看錄音清單');
}
$('#rec-stop').onclick = stopRecording;

function insertTranscript(text) {
  const pg = ed.pages[currentPageIndex()]; if (!pg) return;
  const before = pg.strokes.slice();
  const style = { ...settings.text, size: 20, box: 'bg' };
  const x = 80, bw = PAGE_W - 160;
  const y = Math.min(pageH(pg) - 200, 100 + pg.strokes.filter(s => s.t === 'text').length * 40);
  const item = { t: 'text', w: 0, text, ...style, p: [x, y, 0, x + bw, y, 0] };
  item.p[4] = y + textHeight(item, bw);
  pg.strokes.push(item); commit(pg, before);
  toast('已把逐字稿加成文字框，可以用套索移動');
}
function recordingList() {
  const list = (ed.nb.recordings || []).slice().reverse();
  if (!list.length) return toast('這本筆記還沒有錄音');
  showMenu('錄音清單', list.map(r => [`▶︎ ${r.name}（${fmtDur(r.dur)}）${r.transcript ? '・有逐字稿' : ''}`, () => recordingMenu(r)]));
}
function recordingMenu(r) {
  showMenu(r.name, [
    ['播放', () => playRecording(r)],
    ...(r.transcript ? [['把逐字稿加到目前頁面', () => insertTranscript(r.transcript)]] : []),
    ['重新命名', async () => { const n = await prompt2('錄音名稱', r.name); if (n) { r.name = n; await DB.put('items', ed.nb); } }],
    ['分享／儲存音檔', async () => { const b = await DB.get('blobs', r.id); if (b) offerFile(new File([b.blob], `${r.name}.${b.blob.type.includes('webm') ? 'webm' : 'm4a'}`, { type: b.blob.type }), '音檔已準備好'); }],
    ['刪除這段錄音', () => showMenu(`確定刪除「${r.name}」？`, [['刪除', async () => {
      ed.nb.recordings = ed.nb.recordings.filter(x => x !== r); await DB.put('items', ed.nb); await DB.del('blobs', r.id); toast('已刪除');
    }, 'danger']]), 'danger'],
  ]);
}
async function playRecording(r) {
  const b = await DB.get('blobs', r.id); if (!b) return toast('找不到音檔');
  const a = $('#rec-audio'); if (a.src) URL.revokeObjectURL(a.src);
  a.src = URL.createObjectURL(b.blob);
  $('#player-name').textContent = r.name; $('#player').classList.remove('hidden');
  a.play().catch(() => {});
}
$('#player-close').onclick = () => { const a = $('#rec-audio'); a.pause(); $('#player').classList.add('hidden'); };

// ================= 第 3 步：記帳本、文本文檔、學習卡組、白板 =================
const MOD_META = {
  ledger: { icon: '💰', label: '記帳本', cover: '#5fb49c' },
  doc: { icon: '📄', label: '文本文檔', cover: '#8e7dbe' },
  deck: { icon: '🗂️', label: '學習卡組', cover: '#f4a259' },
};
let mod = null;   // 目前打開的項目
async function createItem(type, name, extra) {
  const now = Date.now();
  const it = { id: uid(), type, name, parentId: currentFolder, cover: MOD_META[type].cover, created: now, updated: now, ...extra };
  await DB.put('items', it); await loadItems();
  return it;
}
let modSaveT = 0;
function saveMod() {
  clearTimeout(modSaveT);
  modSaveT = setTimeout(() => { if (mod) { mod.updated = Date.now(); DB.put('items', mod); } }, 300);
}
async function openModule(id) {
  mod = await DB.get('items', id); if (!mod) return;
  $('#mod-title').textContent = mod.name;
  $('#home').classList.add('hidden'); $('#module').classList.remove('hidden');
  $('#mod-actions').innerHTML = ''; $('#mod-body').innerHTML = ''; $('#mod-body').className = 'mod-body ' + mod.type;
  ({ ledger: renderLedger, doc: renderDoc, deck: renderDeck })[mod.type]();
}
$('#mod-back').onclick = async () => {
  clearTimeout(modSaveT); if (mod) { if (mod.type === 'doc') mod.html = $('#doc-edit').innerHTML; mod.updated = Date.now(); await DB.put('items', mod); }
  mod = null; $('#module').classList.add('hidden'); $('#home').classList.remove('hidden');
  await loadItems(); renderHome();
};
function modAction(label, fn) { const b = document.createElement('button'); b.className = 'chip'; b.textContent = label; b.onclick = fn; $('#mod-actions').append(b); return b; }
// 通用表單對話框
function formDialog(title, bodyEl, okLabel, onOk, extraBtn) {
  const bd = document.createElement('div'); bd.className = 'sheet-backdrop';
  const dlg = document.createElement('div'); dlg.className = 'dialog form'; bd.append(dlg);
  dlg.innerHTML = `<h2></h2>`; dlg.querySelector('h2').textContent = title; dlg.append(bodyEl);
  const act = document.createElement('div'); act.className = 'actions';
  if (extraBtn) { const x = document.createElement('button'); x.className = 'ghost danger-text'; x.textContent = extraBtn[0]; x.onclick = () => { bd.remove(); extraBtn[1](); }; act.append(x); const sp = document.createElement('div'); sp.className = 'spacer'; act.append(sp); }
  const c = document.createElement('button'); c.className = 'ghost'; c.textContent = '取消'; c.onclick = () => bd.remove();
  const ok = document.createElement('button'); ok.className = 'primary-btn'; ok.textContent = okLabel;
  ok.onclick = async () => { if ((await onOk()) !== false) bd.remove(); };
  act.append(c, ok); dlg.append(act); document.body.append(bd);
  bd.addEventListener('click', (e) => { if (e.target === bd) bd.remove(); });
  return bd;
}

// ---------- 記帳本 ----------
const EXP_CATS = [['餐飲', '#ef6f6c'], ['交通', '#5b6cf0'], ['書籍文具', '#f4a259'], ['娛樂', '#8e7dbe'], ['日用品', '#5fb49c'], ['衣服', '#e88ad4'], ['房租水電', '#3d405b'], ['其他', '#9aa0a6']];
const INC_CATS = [['零用錢', '#5fb49c'], ['打工', '#5b6cf0'], ['獎學金', '#f4a259'], ['其他', '#9aa0a6']];
const catColor = (type, name) => ((type === 'in' ? INC_CATS : EXP_CATS).find(c => c[0] === name) || ['', '#9aa0a6'])[1];
const money = (n) => '$' + Math.round(n).toLocaleString('zh-TW');
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let ledgerMonth = null;
function renderLedger() {
  mod.entries = mod.entries || [];
  if (!ledgerMonth) { const d = new Date(); ledgerMonth = [d.getFullYear(), d.getMonth()]; }
  $('#mod-actions').innerHTML = '';
  modAction('＋ 記一筆', () => entryDialog());
  modAction('匯出 CSV', exportLedgerCsv);
  const [y, m] = ledgerMonth;
  const key = `${y}-${String(m + 1).padStart(2, '0')}`;
  const list = mod.entries.filter(e => e.date.startsWith(key)).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
  const out = list.filter(e => e.type === 'out').reduce((s, e) => s + e.amount, 0);
  const inc = list.filter(e => e.type === 'in').reduce((s, e) => s + e.amount, 0);
  const body = $('#mod-body'); body.innerHTML = '';
  const head = document.createElement('div'); head.className = 'ledger-head';
  head.innerHTML = `<button class="icon-btn" data-m="-1">‹</button><h2>${y} 年 ${m + 1} 月</h2><button class="icon-btn" data-m="1">›</button>`;
  head.querySelectorAll('button').forEach(b => b.onclick = () => { const d = new Date(y, m + +b.dataset.m, 1); ledgerMonth = [d.getFullYear(), d.getMonth()]; renderLedger(); });
  body.append(head);
  const sum = document.createElement('div'); sum.className = 'ledger-sum';
  sum.innerHTML = `<div><span>支出</span><b class="neg">${money(out)}</b></div><div><span>收入</span><b class="pos">${money(inc)}</b></div><div><span>結餘</span><b>${money(inc - out)}</b></div>`;
  body.append(sum);
  // 圓餅圖（支出分類）
  const byCat = {};
  list.filter(e => e.type === 'out').forEach(e => byCat[e.cat] = (byCat[e.cat] || 0) + e.amount);
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  if (cats.length) {
    const wrap = document.createElement('div'); wrap.className = 'ledger-chart';
    const cv = document.createElement('canvas'); cv.width = 440; cv.height = 440; cv.style.width = cv.style.height = '220px';
    const ctx = cv.getContext('2d'); let a0 = -Math.PI / 2;
    cats.forEach(([c, v]) => {
      const a1 = a0 + v / out * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(220, 220); ctx.arc(220, 220, 200, a0, a1); ctx.closePath(); ctx.fillStyle = catColor('out', c); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.stroke(); a0 = a1;
    });
    ctx.beginPath(); ctx.arc(220, 220, 110, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.fillStyle = '#1c1c1e'; ctx.font = '600 34px -apple-system, "PingFang TC", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(money(out), 220, 205); ctx.font = '26px -apple-system, "PingFang TC", sans-serif'; ctx.fillStyle = '#8e8e93'; ctx.fillText('本月支出', 220, 250);
    const legend = document.createElement('div'); legend.className = 'legend';
    cats.forEach(([c, v]) => { const r = document.createElement('div'); r.innerHTML = `<i style="background:${catColor('out', c)}"></i><span>${c}</span><b>${money(v)}</b><em>${Math.round(v / out * 100)}%</em>`; legend.append(r); });
    wrap.append(cv, legend); body.append(wrap);
  }
  // 明細
  const ul = document.createElement('div'); ul.className = 'ledger-list';
  if (!list.length) ul.innerHTML = '<p class="muted">這個月還沒有紀錄，按右上角「＋ 記一筆」開始記帳。</p>';
  let lastDate = '';
  for (const e of list) {
    if (e.date !== lastDate) { lastDate = e.date; const h = document.createElement('div'); h.className = 'ledger-date'; h.textContent = e.date.slice(5).replace('-', '/'); ul.append(h); }
    const r = document.createElement('button'); r.className = 'ledger-row';
    r.innerHTML = `<i style="background:${catColor(e.type, e.cat)}"></i><span class="c"></span><span class="n"></span><b class="${e.type === 'in' ? 'pos' : 'neg'}">${e.type === 'in' ? '+' : '-'}${money(e.amount)}</b>`;
    r.querySelector('.c').textContent = e.cat; r.querySelector('.n').textContent = e.note || '';
    r.onclick = () => entryDialog(e);
    ul.append(r);
  }
  body.append(ul);
}
function entryDialog(e) {
  const st = e ? { ...e } : { type: 'out', amount: '', cat: '餐飲', date: ymd(new Date()), note: '' };
  const f = document.createElement('div'); f.className = 'entry-form';
  const draw = () => {
    const cats = st.type === 'in' ? INC_CATS : EXP_CATS;
    if (!cats.some(c => c[0] === st.cat)) st.cat = cats[0][0];
    f.innerHTML = `<div class="seg"><button data-t="out" class="${st.type === 'out' ? 'on' : ''}">支出</button><button data-t="in" class="${st.type === 'in' ? 'on' : ''}">收入</button></div>
      <label>金額<input id="en-amount" type="number" inputmode="decimal" min="0" placeholder="0"></label>
      <div class="label">分類</div><div class="cat-chips">${cats.map(([c, col]) => `<button data-c="${c}" class="${c === st.cat ? 'on' : ''}" style="--c:${col}">${c}</button>`).join('')}</div>
      <label>日期<input id="en-date" type="date"></label>
      <label>備註<input id="en-note" type="text" placeholder="例如：午餐便當"></label>`;
    f.querySelector('#en-amount').value = st.amount; f.querySelector('#en-date').value = st.date; f.querySelector('#en-note').value = st.note;
    const keep = () => { st.amount = f.querySelector('#en-amount').value; st.date = f.querySelector('#en-date').value; st.note = f.querySelector('#en-note').value; };
    f.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { keep(); st.type = b.dataset.t; draw(); });
    f.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { keep(); st.cat = b.dataset.c; draw(); });
  };
  draw();
  formDialog(e ? '編輯紀錄' : '記一筆', f, '儲存', () => {
    const amount = parseFloat(f.querySelector('#en-amount').value);
    if (!(amount > 0)) { toast('請輸入金額'); return false; }
    const rec = { id: e ? e.id : uid(), created: e ? e.created : Date.now(), type: st.type, cat: st.cat, amount, date: f.querySelector('#en-date').value || ymd(new Date()), note: f.querySelector('#en-note').value.trim() };
    mod.entries = e ? mod.entries.map(x => x.id === e.id ? rec : x) : [...mod.entries, rec];
    ledgerMonth = [+rec.date.slice(0, 4), +rec.date.slice(5, 7) - 1];
    saveMod(); renderLedger();
  }, e ? ['刪除', () => { mod.entries = mod.entries.filter(x => x.id !== e.id); saveMod(); renderLedger(); toast('已刪除'); }] : null);
  setTimeout(() => f.querySelector('#en-amount').focus(), 50);
}
function exportLedgerCsv() {
  const rows = [['日期', '收支', '分類', '金額', '備註'], ...mod.entries.slice().sort((a, b) => a.date.localeCompare(b.date)).map(e => [e.date, e.type === 'in' ? '收入' : '支出', e.cat, e.amount, e.note])];
  const csv = '\ufeff' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  offerFile(new File([csv], `${mod.name}.csv`, { type: 'text/csv' }), 'CSV 已準備好（可用 Excel 或 Google 試算表打開）');
}

// ---------- 文本文檔 ----------
function renderDoc() {
  const bar = $('#mod-actions');
  const cmds = [['標題', () => document.execCommand('formatBlock', false, 'h2')], ['內文', () => document.execCommand('formatBlock', false, 'p')],
    ['B', () => document.execCommand('bold')], ['I', () => document.execCommand('italic')], ['U', () => document.execCommand('underline')],
    ['• 清單', () => document.execCommand('insertUnorderedList')], ['1. 清單', () => document.execCommand('insertOrderedList')],
    ['螢光', () => document.execCommand('hiliteColor', false, '#fff176')], ['紅字', () => document.execCommand('foreColor', false, '#d12f2f')],
    ['匯出 PDF', () => exportDocPdf()]];
  for (const [l, fn] of cmds) { const b = modAction(l, fn); b.addEventListener('mousedown', e => e.preventDefault()); b.addEventListener('touchstart', e => { e.preventDefault(); fn(); saveDoc(); }, { passive: false }); }
  const ed2 = document.createElement('div'); ed2.id = 'doc-edit'; ed2.className = 'doc-edit'; ed2.contentEditable = 'true';
  ed2.innerHTML = mod.html || '<h2>標題</h2><p>在這裡開始打字。可以用 iPad 鍵盤上的麥克風直接說話輸入。</p>';
  ed2.addEventListener('input', saveDoc);
  $('#mod-body').append(ed2);
}
function saveDoc() { if (mod && $('#doc-edit')) { mod.html = $('#doc-edit').innerHTML; saveMod(); } }
async function exportDocPdf() {
  saveDoc();
  // 用畫布把文件排成 A4 頁面
  const W = 1240, H = Math.round(W * 1.414), M = 110, pages = [];
  let cv, ctx, y;
  const newPage = () => { cv = document.createElement('canvas'); cv.width = W; cv.height = H; ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.textBaseline = 'top'; y = M; pages.push(cv); };
  newPage();
  const blocks = [...$('#doc-edit').childNodes];
  for (const node of blocks) {
    const tag = node.nodeName;
    const items = tag === 'UL' || tag === 'OL' ? [...node.children].map((li, i) => (tag === 'UL' ? '• ' : `${i + 1}. `) + li.innerText) : [node.textContent];
    const size = tag === 'H2' || tag === 'H1' ? 44 : 30, weight = tag === 'H2' || tag === 'H1' ? 700 : 400;
    ctx.font = `${weight} ${size}px -apple-system, "PingFang TC", sans-serif`;
    for (const text of items) {
      for (const line of wrapText(ctx, text, W - M * 2)) {
        if (y + size * 1.6 > H - M) { newPage(); ctx.font = `${weight} ${size}px -apple-system, "PingFang TC", sans-serif`; }
        ctx.fillStyle = '#1c1c1e'; ctx.fillText(line, M, y); y += size * 1.6;
      }
    }
    y += size * 0.5;
  }
  const out = [];
  for (const c of pages) { const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92)); out.push({ jpeg: new Uint8Array(await b.arrayBuffer()), wPx: W, hPx: H, wPt: 595.28, hPt: 841.89 }); }
  offerFile(new File([buildPdf(out)], `${mod.name}.pdf`, { type: 'application/pdf' }), 'PDF 已準備好');
}

// ---------- 學習卡組 ----------
function renderDeck() {
  mod.cards = mod.cards || [];
  $('#mod-actions').innerHTML = '';
  modAction('＋ 新增卡片', () => cardDialog());
  modAction('▶︎ 開始複習', () => studyDeck());
  const body = $('#mod-body'); body.innerHTML = '';
  const known = mod.cards.filter(c => (c.box || 0) >= 3).length;
  const info = document.createElement('p'); info.className = 'muted deck-info';
  info.textContent = mod.cards.length ? `共 ${mod.cards.length} 張，已熟悉 ${known} 張。點卡片可以編輯。` : '還沒有卡片。按右上角「＋ 新增卡片」，正面寫題目，背面寫答案。';
  body.append(info);
  const grid = document.createElement('div'); grid.className = 'card-grid';
  for (const c of mod.cards) {
    const b = document.createElement('button'); b.className = 'fcard';
    b.innerHTML = `<div class="f"></div><div class="b"></div><span class="lv">${'●'.repeat(Math.min(c.box || 0, 5))}${'○'.repeat(5 - Math.min(c.box || 0, 5))}</span>`;
    b.querySelector('.f').textContent = c.front; b.querySelector('.b').textContent = c.back;
    b.onclick = () => cardDialog(c);
    grid.append(b);
  }
  body.append(grid);
}
function cardDialog(c) {
  const f = document.createElement('div');
  f.innerHTML = `<label>正面（題目）<textarea id="cd-front" rows="3"></textarea></label><label>背面（答案）<textarea id="cd-back" rows="4"></textarea></label>`;
  f.querySelector('#cd-front').value = c ? c.front : ''; f.querySelector('#cd-back').value = c ? c.back : '';
  const save = (again) => {
    const front = f.querySelector('#cd-front').value.trim(), back = f.querySelector('#cd-back').value.trim();
    if (!front) { toast('請輸入正面'); return false; }
    if (c) Object.assign(c, { front, back }); else mod.cards.push({ id: uid(), front, back, box: 0 });
    saveMod(); renderDeck();
    if (again) setTimeout(() => cardDialog(), 50);
  };
  formDialog(c ? '編輯卡片' : '新增卡片', f, c ? '儲存' : '儲存並繼續新增', () => save(!c),
    c ? ['刪除', () => { mod.cards = mod.cards.filter(x => x !== c); saveMod(); renderDeck(); }] : null);
  setTimeout(() => f.querySelector('#cd-front').focus(), 50);
}
// 複習：不熟的卡片優先出現（簡易間隔重複）
function studyDeck() {
  if (!mod.cards.length) return toast('先新增幾張卡片');
  const queue = mod.cards.slice().sort((a, b) => (a.box || 0) - (b.box || 0) || Math.random() - 0.5).slice(0, 20);
  let i = 0, flipped = false, right = 0;
  const body = $('#mod-body');
  const show = () => {
    body.innerHTML = '';
    if (i >= queue.length) {
      body.innerHTML = `<div class="study-done"><h2>複習完成！</h2><p>${queue.length} 張裡答對 ${right} 張</p></div>`;
      const b = document.createElement('button'); b.className = 'primary-btn'; b.textContent = '回到卡片列表'; b.onclick = renderDeck;
      body.firstChild.append(b); return;
    }
    const c = queue[i];
    const card = document.createElement('button'); card.className = 'study-card' + (flipped ? ' flipped' : '');
    card.innerHTML = `<div class="side"></div><span class="hint">${flipped ? '答案' : '點一下翻面'}</span>`;
    card.querySelector('.side').textContent = flipped ? c.back : c.front;
    card.onclick = () => { flipped = !flipped; show(); };
    const prog = document.createElement('p'); prog.className = 'muted'; prog.textContent = `${i + 1} / ${queue.length}`;
    body.append(prog, card);
    if (flipped) {
      const row = document.createElement('div'); row.className = 'study-btns';
      const no = document.createElement('button'); no.className = 'ghost big no'; no.textContent = '還不熟';
      const ok = document.createElement('button'); ok.className = 'primary-btn big'; ok.textContent = '我會了';
      no.onclick = () => { c.box = 0; i++; flipped = false; saveMod(); show(); };
      ok.onclick = () => { c.box = (c.box || 0) + 1; right++; i++; flipped = false; saveMod(); show(); };
      row.append(no, ok); body.append(row);
    }
  };
  $('#mod-actions').innerHTML = ''; modAction('結束複習', renderDeck);
  show();
}

// ---------- 版本更新 ----------
const APP_VERSION = '2.0（2026/12/21）';
function setupUpdates() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true; flushSaves().finally(() => location.reload());
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    setInterval(check, 30 * 60 * 1000);
  }).catch(() => {});
}

// ================= 啟動 =================
(async function start() {
  await DB.open();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  await loadItems(); renderHome();
  const last = +localStorage.getItem('lastBackup');
  if (items.some(i => i.type === 'notebook') && (!last || Date.now() - last > 7 * 864e5)) setTimeout(() => toast('提醒：超過 7 天沒備份了，右上角 ⚙︎ 可以備份到 Google 雲端硬碟'), 800);
  setupUpdates();
  $('#app-ver').textContent = '版本 ' + APP_VERSION;
})();
