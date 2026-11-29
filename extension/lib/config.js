export const DEFAULT_CONFIG = Object.freeze({
  enabled: true,
  include: [],
  exclude: []
});

export function normalizeList(value) {
  const list = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/\r?\n/)
      : [];
  return list.map((item) => String(item).trim()).filter(Boolean);
}

export function normalizeConfig(raw) {
  const base = raw && typeof raw === 'object' ? raw : {};
  return {
    enabled: base.enabled !== false,
    include: normalizeList(base.include),
    exclude: normalizeList(base.exclude)
  };
}

export function compilePatterns(list) {
  const out = [];
  for (const source of normalizeList(list)) {
    try {
      out.push(new RegExp(source, 'i'));
    } catch (e) {
      // Invalid patterns are ignored at runtime; the options page blocks saving them.
    }
  }
  return out;
}

export function invalidPatterns(list) {
  return normalizeList(list).filter((source) => {
    try {
      new RegExp(source, 'i');
      return false;
    } catch (e) {
      return true;
    }
  });
}

export function isSupportedUrl(url) {
  return typeof url === 'string' && /^(https?|file):/i.test(url);
}

export function urlAllowed(url, rawConfig) {
  const config = normalizeConfig(rawConfig);
  if (!config.enabled || !isSupportedUrl(url)) return false;
  if (config.include.length) {
    const include = compilePatterns(config.include);
    // A non-empty include list with no valid patterns must not fall back to "all pages".
    if (!include.length || !include.some((re) => re.test(url))) return false;
  }
  const exclude = compilePatterns(config.exclude);
  return !exclude.some((re) => re.test(url));
}