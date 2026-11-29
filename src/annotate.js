/* ============================================================
   annotate.js — KX 网页批注 / 压感画笔浮层（单标签引入）
   项目：KX-网页批注（kx-web-annotate）
   引入：<script src="annotate/annotate.js"></script>
        （自动注入 annotate.css 与 perfect-freehand.js，纯浮层不占布局）
   依赖算法：perfect-freehand（MIT，tldraw/excalidraw 同源压感笔画）
   压感：Pointer Events（pointerType/pressure/getCoalescedEvents）→ Windows Ink
   形态：长胶囊（横排保留滑杆+数字输入；竖排仅数字输入、收窄）；
         右端(竖排底端)折叠图标；收起悬浮球=画笔图标，位置四角可选。
   橡皮四模式（下拉重选；主按钮直接启用当前模式，默认选区像素擦除）：
         像素擦除 / 笔记擦除 / 选区像素擦除 / 选区笔记擦除
   粗细：整数刻度 1–50，实际笔宽=(刻度+1)/2（间隔等同 0.5，但显示整数）。
   设置：深浅主题 / 工具条方位 / 收起图标四角 / 仅图标。
   墨迹：按页面坐标存储与渲染，随页面滚动移动（画布为视口大小的 fixed 浮层）。
   配置：window.ANNOTATE_CONFIG（storageKey / color / size / theme / barPos /
         fabCorner / iconsOnly / pressure / singleKeyEditOnly / collapsed /
         skipStyle / cssUrl / baseUrl）。
   接口：window.Annotate（... / destroy() / version）。
   ============================================================ */
(function () {
  'use strict';
  if (window.__annotateLoaded) return;
  window.__annotateLoaded = true;

  var VERSION = '0.1.0';
  var PRE = window.ANNOTATE_CONFIG || {};
  var scriptEl = document.currentScript;
  var DIR = PRE.baseUrl || (scriptEl && scriptEl.src ? scriptEl.src.replace(/[^/]*$/, '') : 'annotate/');
  var styleEl = null;
  var GLOBAL_ON = [];

  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    GLOBAL_ON.push([target, type, fn, opts]);
  }

  function injectStyles() {
    if (PRE.skipStyle) return;
    if (document.querySelector('link[href*="annotate.css"], style[data-kx-annotate]')) return;
    if (window.__KX_ANNOTATE_CSS__) {
      styleEl = document.createElement('style');
      styleEl.setAttribute('data-kx-annotate', '');
      styleEl.textContent = window.__KX_ANNOTATE_CSS__;
      document.head.appendChild(styleEl);
      return;
    }
    styleEl = document.createElement('link');
    styleEl.rel = 'stylesheet';
    styleEl.href = PRE.cssUrl || (DIR + 'annotate.css');
    document.head.appendChild(styleEl);
  }
  try { injectStyles(); } catch (e) { }

  function whenReady(fn) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn);
    else fn();
  }
  function boot() { whenReady(init); }
  if (window.getStroke) boot();
  else {
    var pf = document.createElement('script');
    pf.src = DIR + 'perfect-freehand.js';
    pf.onload = boot;
    pf.onerror = function () { whenReady(function () { console.warn('[annotate] perfect-freehand 加载失败'); }); };
    document.head.appendChild(pf);
  }

  function init() {
    if (window.__annotateInited) return;
    window.__annotateInited = true;
    var CFG = window.ANNOTATE_CONFIG || {};
    var COLORS = [
      { name: '黑', hex: '#1c2430' }, { name: '红', hex: '#e5484d' },
      { name: '蓝', hex: '#2f7de1' }, { name: '橙', hex: '#f5871f' },
      { name: '绿', hex: '#2fa36b' }, { name: '紫', hex: '#8b5cf6' }
    ];
    var KEY_ACTIONS = [
      { id: 'live', label: '切换编辑模式', def: 'ctrl+e' },
      { id: 'ink', label: '切换显示墨迹', def: 'ctrl+r' },
      { id: 'clear', label: '删除全部批注', def: 'ctrl+alt+d' },
      { id: 'settings', label: '打开/关闭设置', def: 'ctrl+,' },
      { id: 'undo', label: '撤销', def: 'ctrl+z' },
      { id: 'redo', label: '重做', def: 'ctrl+shift+z' },
      { id: 'pen', label: '画笔（编辑模式）', def: '1' },
      { id: 'eraser', label: '橡皮（编辑模式）', def: '2' },
      { id: 'thicker', label: '加粗（编辑模式）', def: '+' },
      { id: 'thinner', label: '减细（编辑模式）', def: '-' }
    ];
    function defKeys() { var o = {}; KEY_ACTIONS.forEach(function (a) { o[a.id] = a.def; }); return o; }
    function comboOf(e) {
      var k = e.key;
      if (k === ' ') k = 'space';
      k = k.toLowerCase();
      if (k === 'control' || k === 'alt' || k === 'shift' || k === 'meta') return null;
      var parts = [];
      if (e.ctrlKey || e.metaKey) parts.push('ctrl');
      if (e.altKey) parts.push('alt');
      if (e.shiftKey && k !== '+') parts.push('shift');
      parts.push(k);
      return parts.join('+');
    }
    function fmtKey(c) {
      if (c === '+' || c === '-') return c;
      return c.split('+').filter(Boolean).map(function (t) {
        if (t === 'ctrl') return 'Ctrl';
        if (t === 'alt') return 'Alt';
        if (t === 'shift') return 'Shift';
        if (t === 'space') return 'Space';
        return t.length === 1 ? t.toUpperCase() : t;
      }).join(' + ');
    }
    var DEF_CFG = { theme: 'light', barPos: 'top', fabCorner: 'top-right', iconsOnly: false, pressure: true, singleKeyEditOnly: true, collapsed: false, keys: defKeys() };
    var cfg = Object.assign({}, DEF_CFG);
    try { Object.assign(cfg, JSON.parse(localStorage.getItem('annotate:config') || '{}')); } catch (e) { }
    Object.assign(cfg, pick(CFG, ['theme', 'barPos', 'fabCorner', 'iconsOnly', 'pressure', 'singleKeyEditOnly', 'collapsed']));
    cfg.keys = Object.assign(defKeys(), cfg.keys || {}, pick(CFG, ['keys']).keys || {});

    var state = {
      tool: 'pen', eraserMode: 'lassoPixel',
      color: CFG.color || COLORS[1].hex,
      size: clamp(Math.round(CFG.size || 7), 1, 50),
      pressure: cfg.pressure !== false,
      live: false, inkVisible: true,
      strokes: [], history: [], future: [], current: null,
      eraseSnap: null, eraseChanged: false
    };
    var storeKey = 'annotate:' + (CFG.storageKey || location.pathname);
    function pick(o, ks) { var r = {}; ks.forEach(function (k) { if (o[k] !== undefined) r[k] = o[k]; }); return r; }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function penWidth() { return (state.size + 1) / 2; }
    function eraserWidth() { return penWidth() * 3; }
    function isDragStroke() { return state.tool === 'eraser' && state.eraserMode === 'stroke'; }
    function isLassoMode(m) { return m === 'lassoPixel' || m === 'lassoStroke'; }

    /* ---------- DOM ---------- */
    var root = document.createElement('div'); root.id = 'ann-root';
    var canvas = document.createElement('canvas'); canvas.id = 'ann-canvas';
    var bar = document.createElement('div'); bar.id = 'ann-bar';
    var fab = document.createElement('button'); fab.id = 'ann-fab'; fab.type = 'button'; fab.title = '展开批注工具';
    var menu = document.createElement('div'); menu.id = 'ann-menu';
    var panel = document.createElement('div'); panel.id = 'ann-panel';
    var toastEl = document.createElement('div'); toastEl.id = 'ann-toast';
    root.appendChild(canvas); root.appendChild(bar); root.appendChild(fab);
    root.appendChild(menu); root.appendChild(panel); root.appendChild(toastEl);
    var sizeVal = document.createElement('div'); sizeVal.id = 'ann-sizeval';
    root.appendChild(sizeVal);
    document.body.appendChild(root);
    var ctx = canvas.getContext('2d');
    var dpr = 1;

    function ico(d) { return '<svg class="ann-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>'; }
    var I = {
      live: ico('<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4Z"/>'),
      pen: ico('<path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/>'),
      eraser: ico('<path d="M20 20H7L3 16c-.8-.8-.8-2 0-2.8L13 3.2c.8-.8 2-.8 2.8 0L21 8.4c.8.8.8 2 0 2.8L11 21"/><path d="M6 11l7 7"/>'),
      caret: ico('<path d="m6 9 6 6 6-6"/>'),
      stroke: ico('<path d="M3 17c3-6 6-6 9 0s6 6 9 0"/><path d="m16 5 5 5"/><path d="m21 5-5 5"/>'),
      lasso: ico('<path d="M7 22a5 5 0 0 1-2-4"/><path d="M7 16.93c.96.43 1.96.74 2.99.91"/><path d="M3.34 14A6.8 6.8 0 0 1 2 10c0-4.42 4.48-8 10-8s10 3.58 10 8a7.19 7.19 0 0 1-.33 2"/><circle cx="5" cy="16" r="2"/>'),
      lassoStroke: ico('<path d="M7 22a5 5 0 0 1-2-4"/><path d="M7 16.93c.96.43 1.96.74 2.99.91"/><path d="M3.34 14A6.8 6.8 0 0 1 2 10c0-4.42 4.48-8 10-8s10 3.58 10 8a7.19 7.19 0 0 1-.33 2"/><circle cx="5" cy="16" r="2"/><path d="M9 10c2-3 4-3 6 0"/>'),
      undo: ico('<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>'),
      redo: ico('<path d="M21 7v6h-6"/><path d="M3 17a9 9 0 0 1 15-6.7L21 13"/>'),
      trash: ico('<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/>'),
      eye: ico('<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/>'),
      eyeoff: ico('<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><path d="M1 1l22 22"/>'),
      down: ico('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>'),
      wave: ico('<path d="M2 12c2-6 4-6 6 0s4 6 6 0 4-6 6 0"/>'),
      gear: ico('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'),
      fold: ico('<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>')
    };
    function btn(id, html, title) {
      var b = document.createElement('button');
      b.id = id; b.type = 'button'; b.innerHTML = html; b.title = title;
      bar.appendChild(b); return b;
    }
    function sep() { var s = document.createElement('span'); s.className = 'ann-sep'; bar.appendChild(s); }

    var bLive = btn('ann-live', I.live + '<span class="ann-label">批注</span>', '开启/关闭批注模式');
    sep();
    var bPen = btn('ann-pen', I.pen + '<span class="ann-label">画笔</span>', '画笔');
    var erWrap = document.createElement('span'); erWrap.className = 'ann-erwrap';
    var bEraser = document.createElement('button');
    bEraser.id = 'ann-eraser'; bEraser.type = 'button';
    bEraser.innerHTML = I.eraser + '<span class="ann-label">橡皮</span>';
    bEraser.title = '橡皮擦：启用当前擦除方式';
    var bErCaret = document.createElement('button');
    bErCaret.id = 'ann-ercaret'; bErCaret.type = 'button'; bErCaret.className = 'ann-caretbtn';
    bErCaret.innerHTML = I.caret; bErCaret.title = '重新选择擦除方式';
    erWrap.appendChild(bEraser); erWrap.appendChild(bErCaret);
    bar.appendChild(erWrap);
    sep();
    var colorWrap = document.createElement('span'); colorWrap.className = 'ann-colors';
    var swatches = COLORS.map(function (c) {
      var b = document.createElement('button');
      b.className = 'ann-swatch'; b.type = 'button'; b.style.background = c.hex; b.style.color = c.hex;
      b.title = c.name; b.dataset.color = c.hex; b.setAttribute('aria-label', c.name);
      colorWrap.appendChild(b); return b;
    });
    var custom = document.createElement('input');
    custom.type = 'color'; custom.className = 'ann-swatch'; custom.value = '#ff2d78'; custom.title = '自定义颜色';
    colorWrap.appendChild(custom); bar.appendChild(colorWrap);
    sep();
    var sizeWrap = document.createElement('span'); sizeWrap.className = 'ann-size';
    var sizeDotWrap = document.createElement('span'); sizeDotWrap.className = 'ann-dotwrap';
    var sizeDot = document.createElement('span'); sizeDot.className = 'ann-dot';
    sizeDotWrap.appendChild(sizeDot);
    var sizeRange = document.createElement('input');
    sizeRange.type = 'range'; sizeRange.min = 1; sizeRange.max = 50; sizeRange.step = 1;
    sizeRange.title = '笔画粗细'; sizeRange.setAttribute('aria-label', '笔画粗细滑杆');
    var sizeNum = document.createElement('input');
    sizeNum.type = 'number'; sizeNum.min = 1; sizeNum.max = 50; sizeNum.step = 1;
    sizeNum.title = '笔画粗细（整数刻度）'; sizeNum.setAttribute('aria-label', '笔画粗细');
    sizeWrap.appendChild(sizeDotWrap); sizeWrap.appendChild(sizeRange); sizeWrap.appendChild(sizeNum);
    bar.appendChild(sizeWrap);
    sep();
    var bUndo = btn('ann-undo', I.undo, '撤销 (Ctrl+Z)');
    var bRedo = btn('ann-redo', I.redo, '重做 (Ctrl+Shift+Z)');
    var bClear = btn('ann-clear', I.trash, '清空全部批注');
    sep();
    var bEye = btn('ann-eye', I.eye, '显示/隐藏墨迹');
    var bExport = btn('ann-export', I.down, '导出批注 PNG');
    var bSettings = btn('ann-settings', I.gear, '设置');
    var bFold = btn('ann-fold', I.fold, '收起工具条');
    fab.innerHTML = I.pen;

    /* ---------- 橡皮四模式下拉 ---------- */
    var ER_MODES = [
      { k: 'lassoPixel', icon: I.lasso, name: '选区像素擦除', hint: '画一个区域，擦掉区域内墨迹（默认）' },
      { k: 'lassoStroke', icon: I.lassoStroke, name: '选区笔记擦除', hint: '画一个区域，整条删除区内笔记' },
      { k: 'pixel', icon: I.eraser, name: '像素擦除', hint: '拖动像橡皮一样局部擦掉' },
      { k: 'stroke', icon: I.stroke, name: '笔记擦除', hint: '碰到哪条整条删除哪条' }
    ];
    menu.innerHTML = ER_MODES.map(function (m) {
      return '<button type="button" data-mode="' + m.k + '">' + m.icon +
        '<span class="ann-mtext"><b>' + m.name + '</b><i>' + m.hint + '</i></span>' +
        '<span class="ann-check">✓</span></button>';
    }).join('');
    function modeName(k) { var m = ER_MODES.filter(function (x) { return x.k === k; })[0]; return m ? m.name : k; }
    function syncMenu() {
      menu.querySelectorAll('button').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.mode === state.eraserMode));
      });
    }
    function openMenu() {
      syncMenu();
      menu.classList.add('ann-on');
      var r = bEraser.getBoundingClientRect();
      var pos = bar.dataset.pos;
      menu.style.transform = '';
      if (pos === 'bottom') { menu.style.left = r.left + 'px'; menu.style.top = (r.top - 8) + 'px'; menu.style.transform = 'translateY(-100%)'; }
      else if (pos === 'left') { menu.style.left = (r.right + 8) + 'px'; menu.style.top = r.top + 'px'; }
      else if (pos === 'right') { menu.style.left = (r.left - 8) + 'px'; menu.style.top = r.top + 'px'; menu.style.transform = 'translateX(-100%)'; }
      else { menu.style.left = r.left + 'px'; menu.style.top = (r.bottom + 8) + 'px'; }
      var mr = menu.getBoundingClientRect();
      var dx = 0, dy = 0;
      if (mr.right > window.innerWidth - 8) dx = (window.innerWidth - 8) - mr.right;
      if (mr.left < 8) dx = 8 - mr.left;
      if (mr.bottom > window.innerHeight - 8) dy = (window.innerHeight - 8) - mr.bottom;
      if (mr.top < 8) dy = 8 - mr.top;
      if (dx || dy) menu.style.transform = (menu.style.transform ? menu.style.transform + ' ' : '') + 'translate(' + dx + 'px,' + dy + 'px)';
    }
    function closeMenu() { menu.classList.remove('ann-on'); syncButtons(); }
    menu.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      state.eraserMode = b.dataset.mode; state.tool = 'eraser';
      closeMenu(); syncButtons();
      toast(modeName(state.eraserMode));
    });
    bEraser.addEventListener('click', function (e) {
      e.stopPropagation();
      setTool('eraser'); closeMenu();
      toast('橡皮：' + modeName(state.eraserMode));
    });
    bErCaret.addEventListener('click', function (e) {
      e.stopPropagation();
      if (menu.classList.contains('ann-on')) closeMenu(); else openMenu();
      syncButtons();
    });
    listen(document, 'pointerdown', function (e) {
      if (menu.classList.contains('ann-on') && !menu.contains(e.target) && !erWrap.contains(e.target)) closeMenu();
      if (panel.classList.contains('ann-on') && !panel.contains(e.target) && !bSettings.contains(e.target)) panel.classList.remove('ann-on');
    });

    /* ---------- 设置面板 ---------- */
    panel.innerHTML =
      '<h4>' + I.gear + '批注设置<button class="ann-close" type="button" aria-label="关闭">×</button></h4>' +
      '<div class="ann-row"><span class="ann-cap">主题</span><div class="ann-seg" data-k="theme">' +
      '<button type="button" data-v="light">浅色</button><button type="button" data-v="dark">深色</button></div></div>' +
      '<div class="ann-row"><span class="ann-cap">工具栏位置</span><div class="ann-seg" data-k="barPos">' +
      '<button type="button" data-v="top">上</button><button type="button" data-v="bottom">下</button>' +
      '<button type="button" data-v="left">左</button><button type="button" data-v="right">右</button></div></div>' +
      '<div class="ann-row"><span class="ann-cap">收起图标位置</span><div class="ann-seg" data-k="fabCorner">' +
      '<button type="button" data-v="top-left">左上</button><button type="button" data-v="top-right">右上</button>' +
      '<button type="button" data-v="bottom-left">左下</button><button type="button" data-v="bottom-right">右下</button></div></div>' +
      '<div class="ann-row ann-switchrow"><span class="ann-cap" style="margin:0">压力感应（数位笔）</span>' +
      '<button type="button" class="ann-switch" data-k="pressure" aria-pressed="true"></button></div>' +
      '<div class="ann-row ann-switchrow"><span class="ann-cap" style="margin:0">工具只展示图标</span>' +
      '<button type="button" class="ann-switch" data-k="iconsOnly" aria-pressed="false"></button></div>' +
      '<div class="ann-row"><button type="button" class="ann-foldhead" id="ann-keys-toggle" aria-expanded="false">' +
      '<span class="ann-cap" style="margin:0">快捷键（点击键位重新绑定）</span><span class="ann-foldcaret">' + I.caret + '</span></button>' +
      '<div id="ann-keyswrap" class="ann-keyswrap"><div id="ann-keys"></div>' +
      '<div class="ann-switchrow" style="margin-top:8px"><span class="ann-cap" style="margin:0">单键仅编辑模式生效（1/2/+/−）</span>' +
      '<button type="button" class="ann-switch" data-k="singleKeyEditOnly" aria-pressed="true"></button></div></div></div>' +
      '<button type="button" class="ann-reset">恢复默认设置</button>';
    var pClose = panel.querySelector('.ann-close');
    var pReset = panel.querySelector('.ann-reset');
    function saveCfg() { try { localStorage.setItem('annotate:config', JSON.stringify(cfg)); } catch (e) { } }
    function applyCfg() {
      root.dataset.theme = cfg.theme;
      bar.dataset.pos = cfg.barPos;
      fab.dataset.corner = cfg.fabCorner;
      root.classList.toggle('ann-icons-only', !!cfg.iconsOnly);
      panel.querySelectorAll('.ann-seg').forEach(function (seg) {
        var k = seg.dataset.k;
        seg.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(cfg[k] === b.dataset.v)); });
      });
      panel.querySelectorAll('.ann-switch').forEach(function (sw) {
        sw.setAttribute('aria-pressed', String(!!cfg[sw.dataset.k]));
      });
      state.pressure = cfg.pressure !== false;
      closeMenu(); syncButtons();
    }
    panel.querySelectorAll('.ann-seg').forEach(function (seg) {
      seg.addEventListener('click', function (e) {
        var b = e.target.closest('button'); if (!b) return;
        cfg[seg.dataset.k] = b.dataset.v; applyCfg(); saveCfg();
      });
    });
    panel.querySelectorAll('.ann-switch').forEach(function (sw) {
      sw.addEventListener('click', function () { cfg[sw.dataset.k] = !cfg[sw.dataset.k]; applyCfg(); saveCfg(); });
    });
    pReset.addEventListener('click', function () { cfg = Object.assign({}, DEF_CFG, { keys: defKeys() }); applyCfg(); saveCfg(); renderKeys(); toast('已恢复默认设置'); });
    pClose.addEventListener('click', function () { panel.classList.remove('ann-on'); capturing = null; renderKeys(); });
    bSettings.addEventListener('click', function (e) { e.stopPropagation(); togglePanel(); });

    /* ---------- 快捷键配置 ---------- */
    var capturing = null;
    var keysBox = panel.querySelector('#ann-keys');
    function renderKeys() {
      keysBox.innerHTML = KEY_ACTIONS.map(function (a) {
        return '<div class="ann-keyrow"><span>' + a.label + '</span>' +
          '<button type="button" class="ann-key' + (capturing === a.id ? ' ann-capturing' : '') + '" data-id="' + a.id + '">' +
          (capturing === a.id ? '按下新键…' : fmtKey(cfg.keys[a.id] || a.def)) + '</button></div>';
      }).join('');
    }
    keysBox.addEventListener('click', function (e) {
      var b = e.target.closest('.ann-key'); if (!b) return;
      e.stopPropagation();
      capturing = (capturing === b.dataset.id) ? null : b.dataset.id;
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      renderKeys();
    });
    var keysToggle = panel.querySelector('#ann-keys-toggle');
    var keysWrap = panel.querySelector('#ann-keyswrap');
    keysToggle.addEventListener('click', function () {
      var on = !keysWrap.classList.contains('ann-on');
      keysWrap.classList.toggle('ann-on', on);
      keysToggle.setAttribute('aria-expanded', String(on));
      if (!on) { capturing = null; renderKeys(); }
    });
    function togglePanel() {
      var on = !panel.classList.contains('ann-on');
      if (on) { keysWrap.classList.remove('ann-on'); keysToggle.setAttribute('aria-expanded', 'false'); capturing = null; }
      renderKeys(); panel.classList.toggle('ann-on', on);
    }
    /* 滑杆粗细数字气泡：悬浮 / 拖动时显示 */
    var valHover = false, valDrag = false;
    function placeSizeVal() {
      var r = sizeRange.getBoundingClientRect();
      if (!r.width) { sizeVal.classList.remove('ann-on'); return; }
      var f = (state.size - 1) / 49;
      sizeVal.textContent = String(state.size);
      sizeVal.style.left = (r.left + f * r.width) + 'px';
      if (bar.dataset.pos === 'bottom') sizeVal.style.top = (r.top - 6 - sizeVal.offsetHeight) + 'px';
      else sizeVal.style.top = (r.bottom + 6) + 'px';
    }
    function valRefresh() {
      var on = valHover || valDrag || valWheel;
      sizeVal.classList.toggle('ann-on', on);
      if (on) placeSizeVal();
    }
    sizeRange.addEventListener('pointerenter', function () { valHover = true; valRefresh(); });
    sizeRange.addEventListener('pointerleave', function () { valHover = false; valRefresh(); });
    sizeRange.addEventListener('pointerdown', function () { valDrag = true; valRefresh(); });
    /* 拖动结束释放焦点，避免滑杆捕获后续 1/2 等按键 */
    sizeRange.addEventListener('pointerup', function () { valDrag = false; sizeRange.blur(); valRefresh(); });
    sizeRange.addEventListener('change', function () { sizeRange.blur(); valRefresh(); });
    listen(window, 'pointerup', function () { valDrag = false; valRefresh(); });
    sizeRange.addEventListener('focus', function () { valHover = true; valRefresh(); });
    sizeRange.addEventListener('blur', function () { valHover = false; valRefresh(); });
    /* 滚轮调粗细：仅滑杆与当前色预览块捕获滚轮，其余区域正常滚动页面 */
    var valWheel = false, wheelAcc = 0, wheelHide = null;
    function onThicknessWheel(e) {
      e.preventDefault(); e.stopPropagation();
      var dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 120 : 1);
      if ((dy < 0 && wheelAcc < 0) || (dy > 0 && wheelAcc > 0)) wheelAcc = 0;
      wheelAcc -= dy;
      var changed = false;
      while (wheelAcc >= 100) { wheelAcc -= 100; setSize(state.size + 1); changed = true; }
      while (wheelAcc <= -100) { wheelAcc += 100; setSize(state.size - 1); changed = true; }
      if (changed) {
        valWheel = true; valRefresh();
        clearTimeout(wheelHide);
        wheelHide = setTimeout(function () { valWheel = false; valRefresh(); }, 700);
      }
    }
    sizeRange.addEventListener('wheel', onThicknessWheel, { passive: false });
    sizeDotWrap.addEventListener('wheel', onThicknessWheel, { passive: false });
    sizeRange.title = '笔画粗细（拖动 / 滚轮）';
    sizeDotWrap.title = '当前颜色与实际粗细（滚轮调节）';
    var SINGLE = ['pen', 'eraser', 'thicker', 'thinner'];
    function runAction(id) {
      switch (id) {
        case 'live': setLive(!state.live); break;
        case 'ink': state.inkVisible = !state.inkVisible; syncButtons(); requestRender(); toast(state.inkVisible ? '显示墨迹' : '隐藏墨迹'); break;
        case 'clear': clearAll(); break;
        case 'settings': togglePanel(); break;
        case 'undo': undo(); break;
        case 'redo': redo(); break;
        case 'pen': setTool('pen'); break;
        case 'eraser': setTool('eraser'); break;
        case 'thicker': setSize(state.size + 1); break;
        case 'thinner': setSize(state.size - 1); break;
      }
    }

    /* ---------- 几何 ---------- */
    function pointInPoly(x, y, poly) {
      var inside = false;
      for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        var xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
      }
      return inside;
    }
    function segCross(a, b, c, d) {
      function o(p, q, r) { var v = (q[1] - p[1]) * (r[0] - q[0]) - (q[0] - p[0]) * (r[1] - q[1]); return v > 0 ? 1 : v < 0 ? 2 : 0; }
      var o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
      return o1 !== o2 && o3 !== o4;
    }
    function strokeInRegion(s, poly) {
      var P = s.points;
      for (var i = 0; i < P.length; i++) if (pointInPoly(P[i][0], P[i][1], poly)) return true;
      for (var e = 0; e < poly.length; e++) {
        var c = poly[e], d = poly[(e + 1) % poly.length];
        if (pointInPoly(c[0], c[1], P)) return true;
        for (var k = 0; k < P.length - 1; k++) if (segCross(P[k], P[k + 1], c, d)) return true;
      }
      return false;
    }
    function distSeg(px, py, ax, ay, bx, by) {
      var dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
      var t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
      t = clamp(t, 0, 1);
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    }

    /* ---------- 渲染 ---------- */
    function strokePath(s, last) {
      var p = new Path2D();
      if (s.mode === 'lassoPixel') {
        if (!s.points.length) return p;
        p.moveTo(s.points[0][0], s.points[0][1]);
        for (var i = 1; i < s.points.length; i++) p.lineTo(s.points[i][0], s.points[i][1]);
        p.closePath(); return p;
      }
      var poly = window.getStroke(s.points, {
        size: s.size, thinning: s.tool === 'eraser' ? 0 : 0.62,
        smoothing: 0.5, streamline: 0.5, simulatePressure: !!s.sim, last: !!last
      });
      if (!poly.length) return p;
      p.moveTo(poly[0][0], poly[0][1]);
      for (var j = 1; j < poly.length; j++) p.lineTo(poly[j][0], poly[j][1]);
      p.closePath(); return p;
    }
    function paintStroke(c, s) {
      if (!s.path) return;
      c.globalCompositeOperation = (s.tool === 'eraser') ? 'destination-out' : 'source-over';
      c.fillStyle = s.color; c.fill(s.path);
    }
    function paintLassoPreview(c, s) {
      if (!s.points.length) return;
      c.globalCompositeOperation = 'source-over';
      c.beginPath();
      c.moveTo(s.points[0][0], s.points[0][1]);
      for (var i = 1; i < s.points.length; i++) c.lineTo(s.points[i][0], s.points[i][1]);
      c.closePath();
      c.fillStyle = 'rgba(229,72,77,.14)'; c.fill();
      c.setLineDash([6, 4]); c.strokeStyle = '#e5484d'; c.lineWidth = 1.6; c.stroke();
      c.setLineDash([]);
    }
    var rafId = 0;
    function requestRender() {
      if (rafId) return;
      rafId = requestAnimationFrame(function () { rafId = 0; render(); });
    }
    function render() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!state.inkVisible) return;
      var sx = window.scrollX || 0, sy = window.scrollY || 0;
      ctx.setTransform(dpr, 0, 0, dpr, -sx * dpr, -sy * dpr);
      for (var i = 0; i < state.strokes.length; i++) paintStroke(ctx, state.strokes[i]);
      if (state.current) {
        if (isLassoMode(state.current.mode)) paintLassoPreview(ctx, state.current);
        else paintStroke(ctx, state.current);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      canvas.width = Math.round(window.innerWidth * dpr);
      canvas.height = Math.round(window.innerHeight * dpr);
      render();
    }

    /* ---------- 持久化 ---------- */
    function save() {
      try {
        localStorage.setItem(storeKey, JSON.stringify(state.strokes.map(function (s) {
          return { t: s.tool, m: s.mode || '', c: s.color, z: s.size, s: s.sim ? 1 : 0, p: s.points };
        })));
      } catch (e) { }
    }
    function load() {
      var raw = null; try { raw = localStorage.getItem(storeKey); } catch (e) { }
      if (!raw) return;
      try {
        state.strokes = JSON.parse(raw).map(function (o) {
          var s = { tool: o.t, mode: o.m || (o.t === 'eraser' ? 'pixel' : ''), color: o.c, size: o.z, sim: !!o.s, points: o.p };
          s.path = strokePath(s, true); return s;
        });
      } catch (e) { state.strokes = []; }
    }

    /* ---------- 历史 ---------- */
    function pushHistory(snap) {
      state.history.push(snap);
      if (state.history.length > 80) state.history.shift();
      state.future.length = 0;
    }
    function commit() { pushHistory(state.strokes.slice()); syncButtons(); }
    function undo() {
      if (!state.history.length) return;
      state.future.push(state.strokes); state.strokes = state.history.pop();
      save(); requestRender(); syncButtons(); toast('已撤销');
    }
    function redo() {
      if (!state.future.length) return;
      state.history.push(state.strokes); state.strokes = state.future.pop();
      save(); requestRender(); syncButtons(); toast('已重做');
    }
    function clearAll() {
      if (!state.strokes.length) { toast('没有可清空的批注'); return; }
      commit(); state.strokes = []; save(); requestRender(); toast('已清空（可撤销）');
    }

    /* ---------- 擦除 ---------- */
    function eraseAt(pt) {
      var r = eraserWidth() / 2, keep = [];
      for (var i = 0; i < state.strokes.length; i++) {
        var s = state.strokes[i], hit = false, th = r + s.size / 2, P = s.points;
        if (P.length === 1) hit = Math.hypot(pt[0] - P[0][0], pt[1] - P[0][1]) <= th;
        for (var j = 0; j < P.length - 1 && !hit; j++) {
          if (distSeg(pt[0], pt[1], P[j][0], P[j][1], P[j + 1][0], P[j + 1][1]) <= th) hit = true;
        }
        if (hit) state.eraseChanged = true; else keep.push(s);
      }
      if (state.eraseChanged) state.strokes = keep;
    }
    function eraseRegion(poly) {
      var keep = state.strokes.filter(function (s) { return !strokeInRegion(s, poly); });
      if (keep.length !== state.strokes.length) {
        pushHistory(state.strokes.slice());
        state.strokes = keep; save();
      }
    }

    /* ---------- 指针 ---------- */
    function pressureOf(e) {
      if (!state.pressure) return 0.5;
      if (e.pointerType === 'pen') return e.pressure > 0 ? e.pressure : 0.5;
      return 0.5;
    }
    function pagePoint(e) { return [e.clientX + (window.scrollX || 0), e.clientY + (window.scrollY || 0), pressureOf(e)]; }
    function down(e) {
      if (!state.live) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.preventDefault();
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { }
      if (isDragStroke()) {
        state.eraseSnap = state.strokes.slice(); state.eraseChanged = false;
        eraseAt(pagePoint(e)); requestRender(); return;
      }
      state.current = {
        tool: state.tool,
        mode: state.tool === 'eraser' ? state.eraserMode : '',
        color: state.color,
        size: state.tool === 'eraser' ? eraserWidth() : penWidth(),
        sim: state.pressure && e.pointerType !== 'pen',
        points: [pagePoint(e)]
      };
      if (!isLassoMode(state.current.mode)) state.current.path = strokePath(state.current, false);
      requestRender();
    }
    function move(e) {
      if (!state.live) return;
      var evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      if (!evs.length) evs = [e];
      if (isDragStroke()) {
        if (!state.eraseSnap) return;
        e.preventDefault();
        for (var i = 0; i < evs.length; i++) eraseAt(pagePoint(evs[i]));
        requestRender(); return;
      }
      if (!state.current) return;
      e.preventDefault();
      for (var k = 0; k < evs.length; k++) state.current.points.push(pagePoint(evs[k]));
      if (!isLassoMode(state.current.mode)) state.current.path = strokePath(state.current, false);
      requestRender();
    }
    function up(e) {
      if (!state.live) return;
      if (isDragStroke()) {
        if (state.eraseSnap) {
          if (state.eraseChanged) { pushHistory(state.eraseSnap); save(); }
          state.eraseSnap = null; state.eraseChanged = false;
          syncButtons(); requestRender();
        }
        return;
      }
      if (!state.current) return;
      e.preventDefault();
      var s = state.current; state.current = null;
      if (isLassoMode(s.mode)) {
        if (s.points.length < 3) { requestRender(); return; }
        if (s.mode === 'lassoPixel') {
          s.path = strokePath(s, true);
          commit(); state.strokes.push(s); save();
        } else {
          eraseRegion(s.points);
        }
        requestRender(); return;
      }
      if (s.points.length === 1) s.points.push([s.points[0][0] + 0.6, s.points[0][1] + 0.6, s.points[0][2]]);
      s.path = strokePath(s, true);
      commit(); state.strokes.push(s); save(); requestRender();
    }
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('contextmenu', function (e) { if (state.live) e.preventDefault(); });

    /* ---------- UI ---------- */
    var lastEye = null;
    function syncButtons() {
      bLive.setAttribute('aria-pressed', String(state.live));
      bPen.setAttribute('aria-pressed', String(state.tool === 'pen'));
      bEraser.setAttribute('aria-pressed', String(state.tool === 'eraser'));
      bErCaret.setAttribute('aria-pressed', String(menu.classList.contains('ann-on')));
      bEraser.title = '橡皮擦：' + modeName(state.eraserMode);
      erWrap.classList.toggle('ann-active', state.tool === 'eraser');
      bErCaret.classList.toggle('ann-open', menu.classList.contains('ann-on'));
      if (lastEye !== state.inkVisible) { bEye.innerHTML = state.inkVisible ? I.eye : I.eyeoff; lastEye = state.inkVisible; }
      bEye.setAttribute('aria-pressed', String(!state.inkVisible));
      bUndo.disabled = !state.history.length;
      bRedo.disabled = !state.future.length;
      swatches.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.color === state.color)); });
      var dw = clamp(penWidth(), 2, 26);
      sizeDot.style.width = dw + 'px'; sizeDot.style.height = dw + 'px';
      sizeDot.style.background = state.color;
      if (document.activeElement !== sizeNum) sizeNum.value = String(state.size);
      if (document.activeElement !== sizeRange) sizeRange.value = String(state.size);
      canvas.classList.toggle('ann-live', state.live);
      canvas.classList.toggle('ann-eraser', state.tool === 'eraser');
      syncMenu();
      valRefresh();
    }
    var toastTimer = null;
    function toast(msg) {
      toastEl.textContent = msg; toastEl.classList.add('ann-on');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toastEl.classList.remove('ann-on'); }, 1400);
    }
    function setLive(on) { state.live = on; syncButtons(); toast(on ? '批注模式：用笔/鼠标书写' : '阅读模式：可滚动与选择'); }
    function setTool(t) { state.tool = t; syncButtons(); }
    function setColor(c) { state.color = c; if (state.tool === 'eraser') state.tool = 'pen'; syncButtons(); }
    function setSize(v) { state.size = clamp(Math.round(v) || 1, 1, 50); syncButtons(); }

    bLive.addEventListener('click', function () { setLive(!state.live); });
    bPen.addEventListener('click', function () { setTool('pen'); closeMenu(); });
    swatches.forEach(function (b) { b.addEventListener('click', function () { setColor(b.dataset.color); }); });
    custom.addEventListener('input', function () { setColor(custom.value); });
    sizeRange.addEventListener('input', function () { setSize(+sizeRange.value); });
    sizeNum.addEventListener('input', function () { setSize(parseInt(sizeNum.value, 10)); });
    sizeNum.addEventListener('blur', function () { sizeNum.value = String(state.size); });
    bUndo.addEventListener('click', undo);
    bRedo.addEventListener('click', redo);
    bClear.addEventListener('click', clearAll);
    bEye.addEventListener('click', function () { state.inkVisible = !state.inkVisible; syncButtons(); requestRender(); });
    bFold.addEventListener('click', function () { bar.classList.add('ann-hidden'); fab.classList.add('ann-show'); closeMenu(); });
    fab.addEventListener('click', function () { bar.classList.remove('ann-hidden'); fab.classList.remove('ann-show'); });
    bExport.addEventListener('click', exportPNG);

    function exportPNG() {
      var pts = [];
      state.strokes.forEach(function (s) { if (s.tool !== 'eraser') pts = pts.concat(s.points); });
      if (!pts.length) { toast('没有可导出的笔迹'); return; }
      var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      pts.forEach(function (p) {
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
      });
      var pad = 40; minX -= pad; minY -= pad; maxX += pad; maxY += pad;
      var off = document.createElement('canvas'); var sc = 2;
      off.width = Math.ceil(maxX - minX) * sc; off.height = Math.ceil(maxY - minY) * sc;
      var oc = off.getContext('2d');
      oc.setTransform(sc, 0, 0, sc, -minX * sc, -minY * sc);
      state.strokes.forEach(function (s) { paintStroke(oc, s); });
      var a = document.createElement('a');
      a.download = '批注-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.png';
      a.href = off.toDataURL('image/png'); a.click(); toast('已导出 PNG');
    }

    listen(document, 'keydown', function (e) {
      if (capturing) {
        e.preventDefault(); e.stopPropagation();
        if (e.key === 'Escape') { capturing = null; renderKeys(); return; }
        var nc = comboOf(e);
        if (nc) { cfg.keys[capturing] = nc; saveCfg(); }
        capturing = null; renderKeys();
        return;
      }
      var tag = (e.target && e.target.tagName) || '';
      var isRange = tag === 'INPUT' && e.target.type === 'range';
      if ((/INPUT|TEXTAREA|SELECT/.test(tag) && !isRange) || e.target.isContentEditable) return;
      if (e.key === 'Escape') {
        if (menu.classList.contains('ann-on')) closeMenu();
        else if (panel.classList.contains('ann-on')) { panel.classList.remove('ann-on'); renderKeys(); }
        else if (state.live) setLive(false);
        return;
      }
      var c = comboOf(e);
      if (!c) return;
      var act = null;
      for (var i = 0; i < KEY_ACTIONS.length; i++) if (cfg.keys[KEY_ACTIONS[i].id] === c) { act = KEY_ACTIONS[i].id; break; }
      if (!act) return;
      if (SINGLE.indexOf(act) >= 0 && cfg.singleKeyEditOnly && !state.live) return;
      e.preventDefault();
      runAction(act);
    });

    listen(window, 'scroll', function () { closeMenu(); requestRender(); if (sizeVal.classList.contains('ann-on')) placeSizeVal(); }, { passive: true });
    listen(window, 'resize', function () { closeMenu(); resize(); if (sizeVal.classList.contains('ann-on')) placeSizeVal(); });

    load(); applyCfg(); resize(); syncButtons();
    if (cfg.collapsed) { bar.classList.add('ann-hidden'); fab.classList.add('ann-show'); }

    function destroy() {
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      clearTimeout(toastTimer);
      clearTimeout(wheelHide);
      for (var i = 0; i < GLOBAL_ON.length; i++) {
        var g = GLOBAL_ON[i];
        try { g[0].removeEventListener(g[1], g[2], g[3]); } catch (e) { }
      }
      GLOBAL_ON.length = 0;
      if (root.parentNode) root.parentNode.removeChild(root);
      if (styleEl && styleEl.parentNode) styleEl.parentNode.removeChild(styleEl);
      window.__annotateInited = false;
      window.__annotateLoaded = false;
      try { delete window.Annotate; } catch (e) { window.Annotate = undefined; }
    }

    window.Annotate = {
      version: VERSION,
      undo: undo, redo: redo, clear: clearAll, exportPNG: exportPNG,
      setLive: setLive, setTool: setTool, setColor: setColor, setSize: setSize,
      setEraserMode: function (m) { state.eraserMode = m; state.tool = 'eraser'; syncButtons(); },
      setConfig: function (c) { Object.assign(cfg, c); applyCfg(); saveCfg(); },
      penWidth: penWidth, render: render, destroy: destroy, state: state, config: cfg
    };
  }
})();
