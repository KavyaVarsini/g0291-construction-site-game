'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function makeClassList(initial = []) {
  const set = new Set(initial.filter(Boolean));
  return {
    add: (...tokens) => tokens.forEach((t) => set.add(t)),
    remove: (...tokens) => tokens.forEach((t) => set.delete(t)),
    replaceAll(str) {
      set.clear();
      String(str || '')
        .split(/\s+/)
        .filter(Boolean)
        .forEach((t) => set.add(t));
    },
    toggle: (token, force) => {
      if (force === undefined) {
        if (set.has(token)) {
          set.delete(token);
          return false;
        }
        set.add(token);
        return true;
      }
      if (force) set.add(token);
      else set.delete(token);
      return Boolean(force);
    },
    contains: (token) => set.has(token),
    toString: () => [...set].join(' '),
  };
}

function createNoopCanvasContext() {
  return {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    globalAlpha: 1,
    lineDashOffset: 0,
    clearRect: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    ellipse: () => {},
    rect: () => {},
    roundRect: () => {},
    fill: () => {},
    stroke: () => {},
    fillText: () => {},
    measureText: (t) => ({ width: String(t || '').length * 7 }),
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    setTransform: () => {},
    setLineDash: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  };
}

function createElement(tagName, id = '', initialClasses = []) {
  const listeners = new Map();
  const attrs = new Map();
  const children = [];
  let _innerHTML = '';
  let _textContent = '';

  const classList = makeClassList(initialClasses);
  const el = {
    tagName: String(tagName || 'div').toUpperCase(),
    id,
    classList,
    get className() {
      return classList.toString();
    },
    set className(val) {
      classList.replaceAll(val);
    },
    dataset: {},
    style: {},
    disabled: false,
    checked: false,
    value: '',
    children,
    parentElement: null,
    get innerHTML() {
      return _innerHTML;
    },
    set innerHTML(val) {
      _innerHTML = String(val || '');
      children.length = 0;
    },
    get textContent() {
      return _textContent;
    },
    set textContent(val) {
      _textContent = String(val ?? '');
    },
    appendChild(child) {
      if (child) {
        child.parentElement = el;
        children.push(child);
      }
      return child;
    },
    setAttribute(k, v) {
      attrs.set(k, String(v));
      if (k === 'id') el.id = String(v);
    },
    getAttribute(k) {
      return attrs.has(k) ? attrs.get(k) : null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(event) {
      const evt = event || { type: 'click', target: el, preventDefault: () => {}, stopPropagation: () => {} };
      if (!evt.target) evt.target = el;
      if (!evt.preventDefault) evt.preventDefault = () => {};
      if (!evt.stopPropagation) evt.stopPropagation = () => {};
      const list = listeners.get(evt.type) || [];
      for (const fn of list) fn(evt);
      return true;
    },
    click() {
      if (el.disabled) return;
      el.dispatchEvent({ type: 'click', target: el, preventDefault: () => {}, stopPropagation: () => {} });
    },
    closest() {
      return null;
    },
    scrollIntoView() {},
    getContext() {
      return createNoopCanvasContext();
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1060, height: 620 };
    },
    querySelector(sel) {
      if (sel === '.js-task-fill' || sel === '.js-task-deadline' || sel === '.worker-unassign') {
        return createElement('span');
      }
      return null;
    },
  };
  return el;
}

/**
 * Boots the real browser scripts (index.html IDs + js/*.js + js/main.js) inside an isolated VM
 * for deterministic UI/DOM/navigation testing without modifying production code.
 */
function createBootedApp(initialSave = null) {
  const rootDir = path.resolve(__dirname, '..', '..');
  const html = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');

  const elementsById = new Map();
  const tagRegex = /<([a-zA-Z0-9-]+)([^>]*)>/g;
  let m;
  while ((m = tagRegex.exec(html)) !== null) {
    const tag = m[1];
    const attrs = m[2] || '';
    const idMatch = attrs.match(/\bid="([^"]+)"/);
    if (idMatch) {
      const id = idMatch[1];
      const classMatch = attrs.match(/\bclass="([^"]+)"/);
      const classes = classMatch ? classMatch[1].split(/\s+/) : [];
      const el = createElement(tag, id, classes);
      if (attrs.includes('checked')) el.checked = true;
      const valMatch = attrs.match(/\bvalue="([^"]+)"/);
      if (valMatch) el.value = valMatch[1];
      elementsById.set(id, el);
    }
  }

  const metaTheme = createElement('meta');
  metaTheme.setAttribute('name', 'theme-color');
  metaTheme.setAttribute('content', '#38BDF8');

  const tutorialTag = createElement('span', '', ['tutorial-tag']);
  const bodyEl = createElement('body');
  bodyEl.dataset.theme = 'blueprint';

  const storageMem = {};
  if (initialSave) {
    storageMem.g0291_construction_site_save_v1 = JSON.stringify(initialSave);
  }

  const windowListeners = new Map();
  const documentObj = {
    body: bodyEl,
    getElementById: (id) => elementsById.get(id) || null,
    createElement: (tag) => createElement(tag),
    querySelector: (sel) => {
      if (sel === '#tutorial-banner .tutorial-tag') return tutorialTag;
      if (sel === 'meta[name="theme-color"]') return metaTheme;
      if (sel && sel.startsWith('#')) return elementsById.get(sel.slice(1)) || null;
      return null;
    },
  };

  const sandbox = {
    console,
    Math,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    JSON,
    Set,
    Map,
    Error,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: () => 1,
    performance: { now: () => 1000 },
    navigator: { onLine: true },
    document: documentObj,
    localStorage: {
      getItem: (k) => (k in storageMem ? storageMem[k] : null),
      setItem: (k, v) => {
        storageMem[k] = String(v);
      },
    },
    location: { protocol: 'file:' },
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
    dispatchEvent(evt) {
      const list = windowListeners.get(evt.type) || [];
      for (const fn of list) fn(evt);
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const scripts = [
    'js/audio.js',
    'js/collision.js',
    'js/resources.js',
    'js/workers.js',
    'js/tasks.js',
    'js/levels.js',
    'js/game.js',
    'js/ui.js',
    'js/main.js',
  ];

  const context = vm.createContext(sandbox);
  for (const rel of scripts) {
    const code = fs.readFileSync(path.join(rootDir, rel), 'utf8');
    vm.runInContext(code, context, { filename: rel });
  }

  return {
    window: sandbox,
    document: documentObj,
    app: sandbox.__G0291_APP,
    el: (id) => elementsById.get(id),
    metaTheme,
    tutorialTag,
    storageMem,
    dispatchWindowKey: (code, extra = {}) => {
      sandbox.dispatchEvent({
        type: 'keydown',
        code,
        ctrlKey: false,
        metaKey: false,
        preventDefault: () => {},
        ...extra,
      });
    },
  };
}

module.exports = { createBootedApp };
