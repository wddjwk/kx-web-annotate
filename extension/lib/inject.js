const CSS_FILE = 'vendor/annotate.css';
const PF_FILE = 'vendor/perfect-freehand.js';
const CORE_FILE = 'vendor/annotate.js';

export async function isInjected(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => !!(window.__annotateInited || window.__annotateLoaded)
    });
    return !!(results && results[0] && results[0].result);
  } catch (e) {
    return false;
  }
}

export async function injectAnnotate(tabId, url) {
  if (!/^(https?|file):/i.test(url || '')) return { ok: false, reason: 'unsupported' };
  if (await isInjected(tabId)) return { ok: true, already: true };

  await chrome.scripting.insertCSS({ target: { tabId }, files: [CSS_FILE] });
  await chrome.scripting.executeScript({ target: { tabId }, files: [PF_FILE] });
  await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      window.ANNOTATE_CONFIG = Object.assign({}, window.ANNOTATE_CONFIG || {}, {
        skipStyle: true,
        collapsed: true
      });
    }
  });
  await chrome.scripting.executeScript({ target: { tabId }, files: [CORE_FILE] });
  return { ok: true };
}

export async function destroyAnnotate(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        if (window.Annotate && window.Annotate.destroy) window.Annotate.destroy();
      }
    });
  } catch (e) {
    // Tab not injectable (chrome://, store pages, ...) — nothing to destroy.
  }
  try {
    await chrome.scripting.removeCSS({ target: { tabId }, files: [CSS_FILE] });
  } catch (e) {
    // Same as above.
  }
}