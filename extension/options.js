import { DEFAULT_CONFIG, invalidPatterns, normalizeConfig, normalizeList } from './lib/config.js';

const $ = (id) => document.getElementById(id);
const els = {
  enabled: $('enabled'),
  include: $('include'),
  exclude: $('exclude'),
  save: $('save'),
  reset: $('reset'),
  msg: $('msg'),
  includeInfo: $('include-info'),
  excludeInfo: $('exclude-info'),
  version: $('version'),
  footVersion: $('foot-version')
};

let msgTimer = 0;

function describe(list, emptyText) {
  const items = normalizeList(list);
  const invalid = invalidPatterns(list);
  if (!items.length) return { text: emptyText, bad: false };
  if (invalid.length) return { text: '有 ' + invalid.length + ' 条无效正则：' + invalid.join('，'), bad: true };
  return { text: '共 ' + items.length + ' 条规则', bad: false };
}

function validate() {
  const include = describe(els.include.value, '当前：全部页面');
  const exclude = describe(els.exclude.value, '当前：不排除任何页面');
  els.includeInfo.textContent = include.text;
  els.includeInfo.classList.toggle('bad', include.bad);
  els.excludeInfo.textContent = exclude.text;
  els.excludeInfo.classList.toggle('bad', exclude.bad);
  els.save.disabled = include.bad || exclude.bad;
}

function fill(config) {
  els.enabled.checked = config.enabled;
  els.include.value = config.include.join('\n');
  els.exclude.value = config.exclude.join('\n');
  validate();
}

function flash(text, ok) {
  els.msg.textContent = text;
  els.msg.classList.toggle('bad', !ok);
  clearTimeout(msgTimer);
  msgTimer = setTimeout(() => { els.msg.textContent = ''; }, 2800);
}

async function load() {
  const stored = await chrome.storage.sync.get('config');
  fill(normalizeConfig(stored.config));
  const version = 'v' + chrome.runtime.getManifest().version;
  els.version.textContent = version;
  els.footVersion.textContent = version;
}

els.save.addEventListener('click', async () => {
  const config = normalizeConfig({
    enabled: els.enabled.checked,
    include: els.include.value,
    exclude: els.exclude.value
  });
  await chrome.storage.sync.set({ config });
  flash('已保存，并对已打开且符合规则的页面即时生效', true);
});

els.reset.addEventListener('click', async () => {
  if (!confirm('恢复默认配置？默认在全部网页展示。')) return;
  const config = normalizeConfig(DEFAULT_CONFIG);
  await chrome.storage.sync.set({ config });
  fill(config);
  flash('已恢复默认配置', true);
});

for (const el of [els.include, els.exclude]) {
  el.addEventListener('input', validate);
}

load();