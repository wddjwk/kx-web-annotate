import { DEFAULT_CONFIG, isSupportedUrl, normalizeConfig, urlAllowed } from './lib/config.js';
import { destroyAnnotate, injectAnnotate } from './lib/inject.js';

const busy = new Set();

async function readConfig() {
  const stored = await chrome.storage.sync.get('config');
  return normalizeConfig(stored.config);
}

async function applyToTab(tab) {
  if (!tab || tab.id == null || !isSupportedUrl(tab.url) || busy.has(tab.id)) return;
  busy.add(tab.id);
  try {
    const config = await readConfig();
    if (urlAllowed(tab.url, config)) {
      await injectAnnotate(tab.id, tab.url);
    } else {
      await destroyAnnotate(tab.id);
    }
  } catch (e) {
    console.warn('[KX-网页批注] 无法应用页面规则：', tab.url, e);
  } finally {
    busy.delete(tab.id);
  }
}

async function applyToAllTabs() {
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map(applyToTab));
}

chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.sync.get('config');
  await chrome.storage.sync.set({
    config: stored.config ? normalizeConfig(stored.config) : normalizeConfig(DEFAULT_CONFIG)
  });
  await applyToAllTabs();
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete') applyToTab(tab);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'sync' && changes.config) applyToAllTabs();
});