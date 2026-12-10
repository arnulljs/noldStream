const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const installed = [];
const timers = new Map();
let timerID = 0;
const noldStream = { store: { get: (key, fallback) => key === 'addons' ? installed : fallback } };
const context = vm.createContext({
  window: { noldStream }, location: { protocol: 'https:' },
  setTimeout(callback, delay) { timers.set(++timerID, { callback, delay }); return timerID; },
  clearTimeout(id) { timers.delete(id); }
});
vm.runInContext(fs.readFileSync('public/js/addons.js', 'utf8'), context);
const api = noldStream.addons;
const manifest = { id: 'test', name: 'Test', version: '1.0.0', types: ['movie'],
  idPrefixes: ['tt'], catalogs: [], resources: ['meta', { name: 'stream', types: ['series'] }] };
assert.ok(api.validate(manifest));
assert.equal(api.validate({ ...manifest, resources: [null] }), false);
const requestBeforeSetupTest = api.request;
api.request = (url, done) => done(null, { ...manifest, types: [], resources: [],
  behaviorHints: { configurable: true, configurationRequired: true } });
let setupError;
api.install('https://example.invalid/stremio/manifest.json', error => { setupError = error; });
assert.match(setupError, /requires setup/);
assert.equal(installed.length, 0);
api.request = requestBeforeSetupTest;
assert.equal(api.supports(manifest, 'meta', 'movie', 'tt001'), true);
assert.equal(api.supports(manifest, 'meta', 'movie', 'media:001'), false);
assert.equal(api.supports(manifest, 'stream', 'series', 'episode:0001'), true);
assert.equal(api.endpoint('https://example.invalid/config/manifest.json?token=a%2Bb', 'catalog',
  'series', 'test titles', { search: '火 &?', skip: 12 }),
  'https://example.invalid/config/catalog/series/test%20titles/search=%E7%81%AB%20%26%3F&skip=12.json?token=a%2Bb');
assert.equal(api.endpoint('https://example.invalid/manifest.json', 'stream', 'series', 'ep:1'),
  'https://example.invalid/stream/series/ep%3A1.json');
assert.equal(api.source({ url: 'javascript:foo' }, 'Provider').url, null);
assert.equal(api.source({ url: 'http://example.invalid/clip.mp4' }, 'Provider').url, null);
assert.equal(api.source({ infoHash: 'x' }, 'Provider').reason, 'Torrent source');
assert.equal(api.source({ url: 'https://example.invalid/clip.mp4', behaviorHints: { proxyHeaders: {
  request: { Authorization: 'fixture-secret' }
} } }, 'Provider').reason, 'Requires custom request headers');
assert.equal(api.source({ url: 'https://example.invalid/opaque?private=this', behaviorHints: {
  notWebReady: true, proxyHeaders: { request: {}, response: {} }
} }, 'Provider').caution, true);
for (const [value, kind, playable] of [
  [{ url: 'https://example.invalid/clip.mp4' }, 'https', true],
  [{ url: 'https://example.invalid/hevc.mp4' }, 'https', true],
  [{ url: 'https://example.invalid/show.m3u8?secret=value' }, 'hls', true],
  [{ url: 'https://example.invalid/redirect' }, 'https', true],
  [{ url: 'https://example.invalid/opaque' }, 'https', true],
  [{ infoHash: 'fixture', fileIdx: 0, sources: ['tracker:fixture'] }, 'torrent', false],
  [{ url: 'magnet:?xt=urn:btih:fixture' }, 'magnet', false],
  [{ externalUrl: { url: 'https://example.invalid/film' } }, 'external', false],
  [{ ytId: 'fixture' }, 'youtube', false],
  [{ nzbUrl: 'https://example.invalid/nzb', servers: ['fixture'] }, 'archive', false],
  [{ zipUrls: [{ url: 'https://example.invalid/file' }] }, 'archive', false],
  [{ url: 'rtmp://example.invalid/live' }, 'unsupported', false],
  [{ name: 'missing' }, 'unknown', false]
]) {
  const classified = api.source(value, 'Fixture');
  assert.equal(classified.kind, kind);
  assert.equal(Boolean(classified.url), playable);
}
assert.equal(api.source({ url: 'https://example.invalid/clip.mp4', title: '4K' }, 'Provider').quality, 2160);
assert.equal(api.endpoint('https://example.invalid/config/manifest.json?next=/manifest.json', 'meta', 'movie', 'test'),
  'https://example.invalid/config/meta/movie/test.json?next=/manifest.json');
const risky = api.source({
  url: 'https://example.invalid/media.mkv?token=4k',
  name: 'Provider', description: '1080p x265 10-bit HDR DTS'
}, 'Provider');
assert.equal(risky.quality, 1080);
assert.equal(risky.risk, true);
const compatible = api.source({
  url: 'https://example.invalid/clip.mp4', behaviorHints: { filename: 'Show.720p.x264.AAC.mp4' }
}, 'Provider');
assert.equal(compatible.avc, true);
assert.ok(api.sourceRank(compatible, 1080) < api.sourceRank(risky, 1080));
const native1080 = api.source({ url: 'https://example.invalid/clip.1080p.x264.mp4' }, 'Provider');
assert.ok(api.sourceRank(native1080, 1080) < api.sourceRank(compatible, 1080));
const catalogs = Array.from({ length: 6 }, (_, id) => ({ type: 'movie', id: String(id), extraSupported: ['search'] }));
catalogs[0].extraRequired = ['skip'];
installed.push({ url: 'https://example.invalid/manifest.json', manifest: { ...manifest, catalogs: [
  ...catalogs, { type: 'movie', id: 'genre', extraRequired: ['search', 'genre'] }, { type: 'movie', id: 'plain' }
] } });
const jobs = api.searchCatalogs();
assert.equal(jobs.length, 6);
const requests = [];
api.request = (url, callback) => {
  const request = { url, callback, cancelled: false };
  requests.push(request);
  return () => { request.cancelled = true; };
};
function fire(delay) {
  const [id, timer] = [...timers].find(([, timer]) => timer.delay === delay);
  timers.delete(id);
  timer.callback();
}
const outcomes = [];
let remaining;
api.search(jobs, 'A & B', (job, error) => outcomes.push([job.catalog.id, error]), count => { remaining = count; });
fire(0);
assert.equal(requests.length, 4);
assert.match(requests[0].url, /search=A%20%26%20B&skip=0/);
requests[1].callback(null, { metas: [] });
assert.equal(requests.length, 5);
requests[2].callback(null, { streams: [] });
assert.equal(requests.length, 6);
assert.deepEqual(outcomes, [['1', null], ['2', 'Invalid catalog response']]);
fire(15000);
assert.equal(remaining, 4);
assert.equal(requests.filter(request => request.cancelled).length, 4);
requests[0].callback(null, { metas: [] });
assert.equal(outcomes.length, 2);
const imdbProvider = { url: 'https://example.invalid/config/manifest.json?fixture=1',
  manifest: { ...manifest, resources: [{ name: 'stream', types: ['movie'], idPrefixes: ['tt'] }] } };
installed.push(imdbProvider);
const applicable = api.streamProviders('movie', 'tmdb:123', 'tt0000123');
assert.deepEqual(Array.from(applicable), [imdbProvider]);
const stop = api.streams(applicable, 'movie', 'tmdb:123', () => {}, () => {}, 'tt0000123');
fire(0);
assert.equal(requests.at(-1).url, 'https://example.invalid/config/stream/movie/tt0000123.json?fixture=1');
stop();
for (const [body, expected] of [[{ streams: 'bad' }, 'Invalid stream response'], [{ streams: [] }, null]]) {
  let result;
  api.streams(applicable, 'movie', 'tt0000123', (_, error, sources, count) => {
    result = [error, sources.length, count];
  }, () => {});
  fire(0);
  requests.at(-1).callback(null, body);
  assert.deepEqual(result, [expected, 0, 0]);
}
console.log('Addon contract tests passed.');

// Exercise the hosted legacy-TLS path through the same-origin managed relay.
context.location.hostname = 'noldstream.netlify.app';
const attempts = [];
context.XMLHttpRequest = class {
  open(method, url) { this.url = url; }
  send() { attempts.push(this); }
  complete(status, text) {
    this.readyState = 4;
    this.status = status;
    this.responseText = text;
    this.onreadystatechange();
  }
};
const endpoint = 'https://addon.notorrent2.workers.dev/stream/series/tt0460649%3A1%3A1.json';
attempts.length = 0;
let relayError;
requestBeforeSetupTest(endpoint, error => { relayError = error; });
assert.match(attempts[0].url, /^\/\.netlify\/functions\/provider-relay\?kind=addon&path=/);
assert.equal(decodeURIComponent(attempts[0].url.split('path=')[1]), '/stream/series/tt0460649%3A1%3A1.json');
attempts[0].complete(403, '');
assert.equal(attempts.length, 1);
assert.match(relayError, /HTTP 403/);
