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
      const r = indexedDB.open('study-notes', 1);
      r.onupgradeneeded = () => {
        const db = r.result;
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
  { tool: 'pen', penKind: 'fountain', penColor: INKS[2], hlColor: HL_INKS[0], width: { pen: 1, highlighter: 1, eraser: 1 }, pencilOnly: true, customPen: [], customHl: [] },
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
    ['刪除', () => showMenu(`確定要刪除「${it.name}」？`, [
      [it.type === 'folder' ? '刪除資料夾和裡面所有筆記' : '刪除這本筆記本', async () => {
        for (const x of [it, ...descendants(it.id)]) {
          if (x.type === 'notebook') for (const pid of x.pageIds) await DB.del('pages', pid);
          await DB.del('items', x.id);
        }
        await loadItems(); renderHome(); toast('已刪除');
      }, 'danger'],
    ]), 'danger'],
  ]);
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
  if (act === 'soon') return toast(`「${b.dataset.name}」${b.querySelector('em').textContent}會加入`);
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
function drawPaper(ctx, paper, s, tone) {
  ctx.fillStyle = TONES[tone] || '#fff'; ctx.fillRect(0, 0, PAGE_W * s, PAGE_H * s);
  ctx.save(); ctx.scale(s, s);
  const gap = 40;
  if (paper === 'lined') {
    ctx.strokeStyle = '#c9d6ea'; ctx.lineWidth = 1.2;
    for (let y = 140; y < PAGE_H - 40; y += gap) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(PAGE_W, y); ctx.stroke(); }
    ctx.strokeStyle = '#f0b4b4'; ctx.beginPath(); ctx.moveTo(110, 0); ctx.lineTo(110, PAGE_H); ctx.stroke();
  } else if (paper === 'grid') {
    ctx.strokeStyle = '#dde3ec'; ctx.lineWidth = 1;
    for (let y = gap; y < PAGE_H; y += gap) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(PAGE_W, y); ctx.stroke(); }
    for (let x = gap; x < PAGE_W; x += gap) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, PAGE_H); ctx.stroke(); }
  } else if (paper === 'dots') {
    ctx.fillStyle = '#b8c0cc';
    for (let y = gap; y < PAGE_H; y += gap) for (let x = gap; x < PAGE_W; x += gap) { ctx.beginPath(); ctx.arc(x, y, 2, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.restore();
}

// 筆劃格式：{ t: 'pen'|'hl', c: 顏色, w: 粗細, p: [x, y, 壓力, x, y, 壓力, ...] }（頁面座標）
function drawStroke(ctx, st, s) {
  const p = st.p, n = p.length / 3;
  if (!n) return;
  ctx.save(); ctx.scale(s, s);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (st.t === 'hl') {
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.45; ctx.strokeStyle = st.c; ctx.lineWidth = st.w;
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    for (let i = 1; i < n; i++) ctx.lineTo(p[i * 3], p[i * 3 + 1]);
    if (n === 1) ctx.lineTo(p[0] + 0.1, p[1]);
    ctx.stroke();
  } else {
    ctx.strokeStyle = st.c; ctx.fillStyle = st.c;
    const wOf = st.k === 'ball' ? () => st.w : (pr) => st.w * (0.35 + pr * 1.1);
    if (n === 1) { ctx.beginPath(); ctx.arc(p[0], p[1], wOf(p[2]) / 2, 0, Math.PI * 2); ctx.fill(); ctx.restore(); return; }
    // 以中點做二次曲線，讓線條平滑；每段依壓力改變粗細
    let mx = p[0], my = p[1];
    for (let i = 1; i < n; i++) {
      const x0 = p[(i - 1) * 3], y0 = p[(i - 1) * 3 + 1];
      const x1 = p[i * 3], y1 = p[i * 3 + 1];
      const nx = (x0 + x1) / 2, ny = (y0 + y1) / 2;
      ctx.lineWidth = wOf((p[(i - 1) * 3 + 2] + p[i * 3 + 2]) / 2);
      ctx.beginPath(); ctx.moveTo(mx, my);
      if (i === n - 1) { ctx.quadraticCurveTo(x0, y0, x1, y1); }
      else { ctx.quadraticCurveTo(x0, y0, nx, ny); }
      ctx.stroke();
      mx = nx; my = ny;
    }
  }
  ctx.restore();
}

// ================= 編輯器 =================
const ed = {
  nb: null, pages: [], pageEls: new Map(), scale: 1, dpr: 1,
  undo: [], redo: [], saveTimers: new Map(), observer: null,
};

async function openNotebook(id) {
  const nb = await DB.get('items', id); if (!nb) return;
  ed.nb = nb;
  ed.pages = await Promise.all(nb.pageIds.map(pid => DB.get('pages', pid)));
  ed.pages = ed.pages.filter(Boolean);
  ed.undo = []; ed.redo = [];
  $('#nb-title').textContent = nb.name;
  $('#home').classList.add('hidden'); $('#editor').classList.remove('hidden');
  buildToolbar(); layoutPages(); updateUndoButtons();
  $('#pages').scrollTop = 0;
}

async function closeNotebook() {
  await flushSaves();
  if (ed.observer) ed.observer.disconnect();
  $('#pages').innerHTML = ''; ed.pageEls.clear();
  $('#editor').classList.add('hidden'); $('#home').classList.remove('hidden');
  await loadItems(); renderHome();
}
$('#btn-back').onclick = closeNotebook;

const ICON = {
  fountain: '<svg viewBox="0 0 24 24"><path d="M12 3l5 7-5 11-5-11z"/><path d="M12 10v5"/><circle cx="12" cy="10" r="1"/></svg>',
  ball: '<svg viewBox="0 0 24 24"><path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M4 20l5-1"/></svg>',
  highlighter: '<svg viewBox="0 0 24 24"><path d="M9 15l-3 3h5l1-1"/><path d="M9 15l8-11 4 3-8 11z"/><path d="M3 21h18"/></svg>',
  eraser: '<svg viewBox="0 0 24 24"><path d="M8 20h12"/><path d="M4 15l9-11 7 6-9 10H8z"/><path d="M9 9l7 6"/></svg>',
};
function buildToolbar() {
  const tool = settings.tool;
  document.querySelectorAll('.tool').forEach(b => {
    b.classList.toggle('on', b.dataset.tool === tool);
    b.onclick = () => { settings.tool = b.dataset.tool; saveSettings(); buildToolbar(); };
  });
  // 筆的種類
  const kinds = $('#pen-kinds'); kinds.innerHTML = '';
  const kindList = tool === 'pen' ? [['fountain', '鋼筆（有壓力感應）'], ['ball', '原子筆（粗細固定）']] : [[tool, '']];
  kindList.forEach(([k, title]) => {
    const b = document.createElement('button'); b.className = 'pk' + (tool !== 'pen' || settings.penKind === k ? ' on' : '');
    b.innerHTML = ICON[k]; b.title = title;
    if (tool === 'pen') b.onclick = () => { settings.penKind = k; saveSettings(); buildToolbar(); toast(title); };
    kinds.append(b);
  });
  // 粗細
  const widths = $('#widths'); widths.innerHTML = '';
  [0, 1, 2].forEach(i => {
    const b = document.createElement('button'); b.className = 'wd' + (settings.width[tool] === i ? ' on' : '');
    b.innerHTML = `<i style="height:${[2, 4, 7][i]}px"></i>`;
    b.onclick = () => { settings.width[tool] = i; saveSettings(); buildToolbar(); };
    widths.append(b);
  });
  // 顏色
  const colors = $('#colors'); colors.innerHTML = '';
  const hl = tool === 'highlighter';
  $('#colors-sep').classList.toggle('hidden', tool === 'eraser');
  colors.classList.toggle('hidden', tool === 'eraser');
  const palette = [...(hl ? HL_INKS : INKS), ...(hl ? settings.customHl : settings.customPen)];
  const cur = hl ? settings.hlColor : settings.penColor;
  palette.forEach(c => {
    const b = document.createElement('button'); b.className = 'cl' + (c === cur ? ' on' : '');
    b.innerHTML = `<i style="background:${c}"></i>`;
    b.onclick = () => { if (hl) settings.hlColor = c; else settings.penColor = c; saveSettings(); buildToolbar(); };
    colors.append(b);
  });
  const add = document.createElement('button'); add.className = 'cl add'; add.innerHTML = '<i>＋</i>'; add.title = '自訂顏色';
  add.onclick = () => { const ci = $('#color-input'); ci.value = cur; ci.click(); };
  colors.append(add);
  $('#pages').classList.toggle('pencil-only', settings.pencilOnly);
}
$('#color-input').addEventListener('change', (e) => {
  const c = e.target.value, hl = settings.tool === 'highlighter';
  const list = hl ? settings.customHl : settings.customPen;
  if (![...(hl ? HL_INKS : INKS), ...list].includes(c)) { list.push(c); if (list.length > 6) list.shift(); }
  if (hl) settings.hlColor = c; else settings.penColor = c;
  saveSettings(); buildToolbar();
});
document.querySelectorAll('.tb.soon').forEach(b => b.onclick = () => toast(`「${b.dataset.soon}」之後會加入`));
$('#btn-more').onclick = () => showMenu('更多', [
  [(settings.pencilOnly ? '✓ ' : '') + '只用 Apple Pencil 書寫（手指用來捲動）', () => {
    settings.pencilOnly = !settings.pencilOnly; saveSettings(); buildToolbar();
    toast(settings.pencilOnly ? '只用 Apple Pencil 書寫，手指用來捲動' : '手指也可以書寫（要捲動請用兩旁空白處）');
  }],
]);

function layoutPages() {
  const wrap = $('#pages');
  if (ed.observer) ed.observer.disconnect();
  wrap.innerHTML = ''; ed.pageEls.clear();
  const avail = Math.min(wrap.clientWidth, 1100);
  ed.scale = avail / PAGE_W;
  ed.dpr = Math.min(window.devicePixelRatio || 1, 2);
  ed.observer = new IntersectionObserver(onPageVisibility, { root: wrap, rootMargin: '1200px 0px' });
  ed.pages.forEach(pg => addPageEl(pg));
  updateIndicator();
}

function addPageEl(pg) {
  const el = document.createElement('div'); el.className = 'page';
  el.style.width = PAGE_W * ed.scale + 'px'; el.style.height = PAGE_H * ed.scale + 'px';
  el.dataset.id = pg.id;
  $('#pages').append(el);
  ed.pageEls.set(pg.id, el);
  ed.observer.observe(el);
}

// 只為畫面附近的頁面建立畫布，避免 iPad 記憶體不足
function onPageVisibility(entries) {
  for (const en of entries) {
    const el = en.target, pg = ed.pages.find(p => p.id === el.dataset.id);
    if (!pg) continue;
    if (en.isIntersecting && !el.firstChild) {
      const cv = document.createElement('canvas');
      cv.width = Math.round(PAGE_W * ed.scale * ed.dpr); cv.height = Math.round(PAGE_H * ed.scale * ed.dpr);
      el.append(cv); attachDrawing(cv, pg); renderPage(pg);
    } else if (!en.isIntersecting && el.firstChild) {
      const cv = el.firstChild; cv.width = cv.height = 0; el.innerHTML = '';
    }
  }
}

function renderPage(pg) {
  const el = ed.pageEls.get(pg.id); const cv = el && el.querySelector('canvas'); if (!cv) return;
  const ctx = cv.getContext('2d'); const s = ed.scale * ed.dpr;
  drawPaper(ctx, pg.paper, s, pg.tone);
  for (const st of pg.strokes) drawStroke(ctx, st, s);
}

function attachDrawing(cv, pg) {
  let cur = null, overlay = null, erased = null, pid = null, raf = 0;
  const toPage = (e) => {
    const r = cv.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * PAGE_W, (e.clientY - r.top) / r.height * PAGE_H];
  };
  const pressureOf = (e) => (e.pointerType === 'pen' ? (e.pressure || 0.5) : 0.5);
  const allowed = (e) => e.pointerType === 'pen' || e.pointerType === 'mouse' || !settings.pencilOnly;

  const drawLive = () => {
    raf = 0; if (!overlay || !cur) return;
    const ctx = overlay.getContext('2d'); ctx.clearRect(0, 0, overlay.width, overlay.height);
    drawStroke(ctx, cur, ed.scale * ed.dpr);
  };

  cv.addEventListener('pointerdown', (e) => {
    if (!allowed(e) || pid !== null) return;
    e.preventDefault();
    pid = e.pointerId; cv.setPointerCapture(pid);
    const [x, y] = toPage(e);
    if (settings.tool === 'eraser') { erased = []; eraseAt(pg, x, y, erased); return; }
    const hl = settings.tool === 'highlighter';
    cur = { t: hl ? 'hl' : 'pen', k: hl ? undefined : settings.penKind, c: hl ? settings.hlColor : settings.penColor, w: WIDTHS[settings.tool][settings.width[settings.tool]], p: [x, y, pressureOf(e)] };
    overlay = document.createElement('canvas'); overlay.width = cv.width; overlay.height = cv.height;
    overlay.style.pointerEvents = 'none';
    cv.parentNode.append(overlay); drawLive();
  });

  cv.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    for (const ev of (evs.length ? evs : [e])) {
      const [x, y] = toPage(ev);
      if (erased) { eraseAt(pg, x, y, erased); continue; }
      const p = cur.p, lx = p[p.length - 3], ly = p[p.length - 2];
      if (Math.hypot(x - lx, y - ly) < 0.8) continue;
      p.push(x, y, pressureOf(ev));
    }
    if (cur && !raf) raf = requestAnimationFrame(drawLive);
  });

  const end = (e) => {
    if (e.pointerId !== pid) return;
    pid = null;
    if (erased) {
      if (erased.length) pushUndo({ pageId: pg.id, removed: erased });
      erased = null; return;
    }
    if (cur) {
      pg.strokes.push(cur);
      pushUndo({ pageId: pg.id, added: [cur] });
      cur = null;
      if (overlay) { overlay.remove(); overlay = null; }
      renderPage(pg); scheduleSave(pg);
    }
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
}

// 筆劃橡皮擦：碰到的整條筆劃會被刪除
function eraseAt(pg, x, y, erased) {
  const r = WIDTHS.eraser[settings.width.eraser] / 2;
  let changed = false;
  for (let i = pg.strokes.length - 1; i >= 0; i--) {
    const st = pg.strokes[i], p = st.p, hit = r + st.w / 2;
    let found = false;
    for (let k = 0; k < p.length; k += 3) {
      const ax = p[k], ay = p[k + 1];
      const bx = k + 3 < p.length ? p[k + 3] : ax, by = k + 3 < p.length ? p[k + 4] : ay;
      if (distSeg(x, y, ax, ay, bx, by) <= hit) { found = true; break; }
    }
    if (found) { erased.push({ stroke: st, index: i }); pg.strokes.splice(i, 1); changed = true; }
  }
  if (changed) { renderPage(pg); scheduleSave(pg); }
}
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

// ---------- 復原 / 重做 ----------
function pushUndo(a) { ed.undo.push(a); if (ed.undo.length > 200) ed.undo.shift(); ed.redo = []; updateUndoButtons(); }
function updateUndoButtons() { $('#btn-undo').disabled = !ed.undo.length; $('#btn-redo').disabled = !ed.redo.length; }
function applyAction(a, reverse) {
  const pg = ed.pages.find(p => p.id === a.pageId); if (!pg) return;
  // 撤銷「新增」= 移除；撤銷「刪除」= 放回原位置
  if (a.added) {
    if (reverse) for (const st of a.added) { const i = pg.strokes.indexOf(st); if (i >= 0) pg.strokes.splice(i, 1); }
    else pg.strokes.push(...a.added);
  }
  if (a.removed) {
    if (reverse) [...a.removed].reverse().forEach(({ stroke, index }) => pg.strokes.splice(index, 0, stroke));
    else a.removed.forEach(({ stroke }) => { const i = pg.strokes.indexOf(stroke); if (i >= 0) pg.strokes.splice(i, 1); });
  }
  renderPage(pg); scheduleSave(pg);
  const el = ed.pageEls.get(pg.id);
  if (el && !el.firstChild) el.scrollIntoView({ block: 'center' });
}
$('#btn-undo').onclick = () => { const a = ed.undo.pop(); if (!a) return; applyAction(a, true); ed.redo.push(a); updateUndoButtons(); };
$('#btn-redo').onclick = () => { const a = ed.redo.pop(); if (!a) return; applyAction(a, false); ed.undo.push(a); updateUndoButtons(); };

// ---------- 新增頁面 ----------
$('#btn-addpage').onclick = async () => {
  const pg = { id: uid(), notebookId: ed.nb.id, paper: ed.nb.paper, tone: ed.nb.tone, strokes: [] };
  ed.pages.push(pg); ed.nb.pageIds.push(pg.id); ed.nb.updated = Date.now();
  await DB.put('pages', pg); await DB.put('items', ed.nb);
  addPageEl(pg); updateIndicator();
  ed.pageEls.get(pg.id).scrollIntoView({ behavior: 'smooth', block: 'start' });
};

// ---------- 儲存 ----------
function scheduleSave(pg) {
  clearTimeout(ed.saveTimers.get(pg.id));
  ed.saveTimers.set(pg.id, setTimeout(() => savePage(pg), 400));
}
async function savePage(pg) {
  ed.saveTimers.delete(pg.id);
  await DB.put('pages', pg);
  ed.nb.updated = Date.now(); await DB.put('items', ed.nb);
}
async function flushSaves() {
  const ids = [...ed.saveTimers.keys()];
  for (const id of ids) { clearTimeout(ed.saveTimers.get(id)); const pg = ed.pages.find(p => p.id === id); if (pg) await savePage(pg); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flushSaves(); });

// ---------- 頁碼 ----------
function updateIndicator() {
  const wrap = $('#pages'); const mid = wrap.scrollTop + wrap.clientHeight / 2;
  let idx = 0;
  ed.pages.forEach((pg, i) => { const el = ed.pageEls.get(pg.id); if (el && el.offsetTop <= mid) idx = i; });
  $('#page-ind').textContent = `${idx + 1} / ${ed.pages.length}`;
}
$('#pages').addEventListener('scroll', () => requestAnimationFrame(updateIndicator), { passive: true });

// iPad：Apple Pencil 拖曳時不要捲動頁面
['touchstart', 'touchmove'].forEach(type => $('#pages').addEventListener(type, (e) => {
  if (!e.target.closest('.page')) return;
  const stylus = [...e.touches].some(t => t.touchType === 'stylus');
  if (stylus || !settings.pencilOnly) e.preventDefault();
}, { passive: false }));

// 旋轉 iPad 時重新排版
let resizeT;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => { if (ed.nb && !$('#editor').classList.contains('hidden')) { const top = $('#pages').scrollTop / Math.max(1, $('#pages').scrollHeight); layoutPages(); $('#pages').scrollTop = top * $('#pages').scrollHeight; } }, 200);
});

// ================= 啟動 =================
(async function start() {
  await DB.open();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  await loadItems(); renderHome();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
