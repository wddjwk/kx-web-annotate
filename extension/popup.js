import { DEFAULT_CONFIG, isSupportedUrl, normalizeConfig, urlAllowed } from './lib/config.js';
import { injectAnnotate, isInjected } from './lib/inject.js';

const els = {
  enabled: document.getElementById('enabled'),
  status: document.getElementById('status'),
  url: document.getElementById('url'),
  inject: document.getElementById('inject'),
  options: document.getElementById('options'),
  version: document.getElementById('version'),
  toast: document.getElementById('toast')
};

let config = normalizeConfig(DEFAULT_CONFIG);
let tab = null;
let toastTimer = 0;

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('on'), 1800);
}

function setStatus(text, kind) {
  els.status.textContent = text;
  els.status.dataset.kind = kind;
}

async function loadConfig() {
  const stored = await chrome.storage.sync.get('config');
  config = normalizeConfig(stored.config);
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs && tabs[0] ? tabs[0] : null;
}

async function render() {
  els.version.textContent = 'v' + chrome.runtime.getManifest().version;
  els.enabled.checked = config.enabled;
  tab = await getActiveTab();
  const url = (tab && tab.url) || '';
  els.url.textContent = url || '无法读取当前页面地址';
  els.url.title = url;

  if (!tab || !isSupportedUrl(url)) {
    setStatus('当前页面不支持批注', 'muted');
    els.inject.disabled = true;
    return;
  }
  if (!config.enabled) {
    setStatus('扩展已停用', 'off');
    els.inject.disabled = true;
    return;
  }
  if (!urlAllowed(url, config)) {
    setStatus('本页被规则排除', 'off');
    els.inject.disabled = true;
    return;
  }
  const running = await isInjected(tab.id);
  setStatus(running ? '已在本页运行' : '本页可以批注', 'on');
  els.inject.disabled = running;
}

els.enabled.addEventListener('change', async () => {
  config = normalizeConfig(Object.assign({}, config, { enabled: els.enabled.checked }));
  await chrome.storage.sync.set({ config });
  toast(config.enabled ? '已启用，打开的页面会自动应用' : '已停用，打开的页面会自动移除浮层');
  await render();
});

els.inject.addEventListener('click', async () => {
  if (!tab) return;
  els.inject.disabled = true;
  try {
    const result = await injectAnnotate(tab.id, tab.url);
    toast(result.ok ? '已加载，页面右上角出现钢笔按钮' : '当前页面无法注入');
  } catch (e) {
    toast('注入失败：' + (e && e.message ? e.message : e));
  }
  await render();
});

els.options.addEventListener('click', () => chrome.runtime.openOptionsPage());

loadConfig().then(render);