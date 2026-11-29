import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CONFIG,
  invalidPatterns,
  normalizeConfig,
  normalizeList,
  urlAllowed
} from '../extension/lib/config.js';

test('默认配置允许任意 http(s) 页面', () => {
  assert.equal(urlAllowed('https://example.com/a', DEFAULT_CONFIG), true);
  assert.equal(urlAllowed('http://example.com/', DEFAULT_CONFIG), true);
});

test('不支持浏览器内部页面与空地址', () => {
  assert.equal(urlAllowed('chrome://extensions', DEFAULT_CONFIG), false);
  assert.equal(urlAllowed('edge://settings', DEFAULT_CONFIG), false);
  assert.equal(urlAllowed('', DEFAULT_CONFIG), false);
});

test('全局停用后全部禁止', () => {
  assert.equal(urlAllowed('https://example.com/', { enabled: false }), false);
});

test('包含列表只放行匹配页面', () => {
  const config = { include: ['^https://example\\.com/'] };
  assert.equal(urlAllowed('https://example.com/x', config), true);
  assert.equal(urlAllowed('https://other.com/x', config), false);
});

test('排除列表优先于包含列表', () => {
  const config = { include: ['example\\.com'], exclude: ['example\\.com/private'] };
  assert.equal(urlAllowed('https://example.com/a', config), true);
  assert.equal(urlAllowed('https://example.com/private/x', config), false);
});

test('匹配不区分大小写', () => {
  assert.equal(urlAllowed('https://EXAMPLE.com/', { include: ['^https://example\\.com'] }), true);
});

test('包含列表全部无效时拒绝而不是放行全部', () => {
  assert.equal(urlAllowed('https://example.com/', { include: ['(['] }), false);
});

test('排除列表中的无效正则被忽略', () => {
  assert.equal(urlAllowed('https://example.com/', { exclude: ['(['] }), true);
});

test('normalizeList 支持 textarea 文本', () => {
  assert.deepEqual(normalizeList('a\n\n b \n'), ['a', 'b']);
});

test('invalidPatterns 报告非法正则', () => {
  assert.deepEqual(invalidPatterns(['^ok$', '([', '', '  ']), ['([']);
});

test('file:// 页面可在匹配时放行', () => {
  assert.equal(urlAllowed('file:///D:/x.html', { include: ['\\.html$'] }), true);
  assert.equal(urlAllowed('file:///D:/x.html', DEFAULT_CONFIG), true);
});

test('normalizeConfig 补齐结构并忽略脏数据', () => {
  assert.deepEqual(normalizeConfig(null), { enabled: true, include: [], exclude: [] });
  assert.deepEqual(
    normalizeConfig({ enabled: false, include: 'a\n b', exclude: ['c'] }),
    { enabled: false, include: ['a', 'b'], exclude: ['c'] }
  );
});