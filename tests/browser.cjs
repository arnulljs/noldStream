const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');

const executable = process.env.BROWSER_BIN ||
  (process.platform === 'win32' ? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe' : 'chromium');
const python = process.env.PYTHON_BIN || 'python';
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'noldStream-edge-'));
const children = [];
const errors = [];
let socket;
function launch(command, args) {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  children.push(child);
  child.stderr.on('data', () => {});
  child.on('error', error => errors.push(String(error)));
  return child;
}
async function until(fn, label, timeout = 12000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await fn();
    if (value) return value;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + label + '. ' + errors.join(' | '));
}
function outputUntil(child, pattern, stream = 'stdout') {
  let output = '';
  child[stream].on('data', chunk => { output += chunk; });
  return until(() => output.match(pattern), String(pattern));
}
async function main() {
  const server = launch(python, ['-u', 'dev/server.py', '--port', '0']);
  const [, origin] = await outputUntil(server, /(http:\/\/127\.0\.0\.1:\d+)/);
  const media = launch(python, ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1', '--directory', 'public']);
  const [, mediaPort] = await outputUntil(media, /port (\d+)/);
  const mediaOrigin = 'http://127.0.0.1:' + mediaPort;
  const fixture = launch(python, ['-u', 'fixtures/addon.py', '--media-origin', mediaOrigin]);
  const [, manifest] = await outputUntil(fixture, /Addon fixture: (http:[^\r\n]+)/);
  const browser = launch(executable, ['--headless=new', '--disable-gpu', '--disable-background-networking',
    '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank']);
  const [, port] = await outputUntil(browser, /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/, 'stderr');
  const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  const ws = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  socket = ws;
  await Promise.race([once(ws, 'open'), delay(8000, null, { ref: false }).then(() => { throw Error('CDP connection timed out'); })]);
  const pending = new Map();
  let id = 0;
  ws.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    if (pending.has(message.id)) {
      pending.get(message.id)(message);
      pending.delete(message.id);
    }
  });
  async function call(method, params = {}) {
    const next = ++id;
    const msg = await new Promise(resolve => {
      const timer = setTimeout(() => resolve({ error: 'CDP timed out: ' + method }), 8000);
      pending.set(next, message => { clearTimeout(timer); resolve(message); });
      ws.send(JSON.stringify({ id: next, method, params }));
    });
    if (msg.error) throw Error(JSON.stringify(msg.error));
    return msg.result;
  }
  async function js(expression) {
    const result = await call('Runtime.evaluate', { expression, returnByValue: true });
    if (result.exceptionDetails) throw Error(expression + ': ' + result.exceptionDetails.text);
    return result.result.value;
  }
  async function key(name, code) {
    await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: name, windowsVirtualKeyCode: code });
    await call('Input.dispatchKeyEvent', { type: 'keyUp', key: name, windowsVirtualKeyCode: code });
  }
  async function focus(id) {
    assert.equal(await js('document.activeElement.id'), id);
  }
  await call('Runtime.enable');
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', {
    width: 1280, height: 720, deviceScaleFactor: 1.5, mobile: false
  });
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: 'window.fetch=window.Promise=window.MediaKeys=window.AbortController=window.WebAssembly=undefined;'
  });
  await call('Page.navigate', { url: origin + '/?mode=desktop' });
  await until(() => js("document.activeElement && document.activeElement.id === 'featured'"), 'home');
  const screenshots = process.env.NOLDSTREAM_SCREENSHOTS;
  async function capture(name) {
    if (!screenshots) return;
    fs.mkdirSync(screenshots, { recursive: true });
    const shot = await call('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(screenshots, name + '.png'), Buffer.from(shot.data, 'base64'));
  }
  await capture('home');
  assert.equal(await js("(function () {" +
    "var heading=document.querySelector('.stage-copy h1'), description=document.querySelector('.stage-copy>p:not(.stage-meta)');" +
    "var card=document.querySelector('#card-0'), title=heading.textContent, summary=description.textContent;" +
    "var caption=card.querySelector('.card-title'), label=caption.textContent;" +
    "var top=card.getBoundingClientRect().top, height=card.offsetHeight, scroll=window.pageYOffset;" +
    "var button=document.querySelector('.stage-copy .primary'), actionTop=button.getBoundingClientRect().top;" +
    "var summaryGap=description.getBoundingClientRect().top-heading.getBoundingClientRect().bottom;" +
    "heading.textContent='A much longer home preview title with enough words to wrap several times';" +
    "description.textContent=new Array(100).join('Longer description. ');" +
    "caption.textContent=heading.textContent;" +
    "var stable=card.getBoundingClientRect().top===top && card.offsetHeight===height && window.pageYOffset===scroll &&" +
    "button.getBoundingClientRect().top===actionTop &&" +
    "description.getBoundingClientRect().top-heading.getBoundingClientRect().bottom===summaryGap &&" +
    "actionTop-description.getBoundingClientRect().bottom>=12;" +
    "description.textContent='';stable=stable && button.getBoundingClientRect().top===actionTop;" +
    "heading.textContent=title;description.textContent=summary;caption.textContent=label;return stable;})()"), true);
  assert.equal(await js('document.title'), 'noldStream');
  const posterTransform = "getComputedStyle(document.querySelector('#card-0 .poster')).transform";
  const [x, y] = await js("Array.from(document.querySelector('#card-0').getClientRects(), r => [r.left + 16, r.top + 16])[0]");
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await until(() => js(posterTransform + " !== 'none'"), 'poster hover animation');
  await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 0, y: 0 });
  await key('ArrowDown', 40);
  await focus('card-0');
  await until(() => js(posterTransform + " !== 'none'"), 'poster keyboard focus animation');
  await call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  assert.equal(await js(posterTransform), 'none');
  assert.equal(await js("getComputedStyle(document.activeElement).outlineStyle"), 'solid');
  await call('Emulation.setEmulatedMedia', { features: [] });
  await key('ArrowUp', 38);
  await focus('featured');
  await key('Enter', 13);
  await focus('choose');
  await capture('details');
  await key('Enter', 13);
  await focus('play');
  await key('Enter', 13);
  await focus('');
  await until(() => js("document.querySelector('video').currentTime > 0.2"), 'native MP4 playback');
  assert.deepEqual(await js("['width','height','top'].map(k => document.querySelector('video').style[k])"),
    ['1280px', '544px', '88px']);
  await key('ArrowRight', 39);
  await key('ArrowRight', 39);
  await key('ArrowRight', 39);
  assert.equal(await js('document.activeElement.textContent'), '+10 s');
  await key('Enter', 13);
  await until(() => js("document.querySelector('video').currentTime > 9"), 'actual seek');
  await key('Escape', 27);
  await focus('play');
  assert.match(await js("document.getElementById('resume').textContent"), /^Resume at (10|11|12) s$/);
  await key('ArrowUp', 38);
  await focus('resume');
  await key('Enter', 13);
  await until(() => js("document.querySelector('video').currentTime > 9"), 'resume playback');
  const stamp = path.join('public', 'js', 'app.js');
  const original = fs.readFileSync(stamp);
  async function telemetry() { return (await (await fetch(origin + '/api/dev/sessions')).json()); }
  await until(async () => (await telemetry()).some(record => record.event.kind === 'heartbeat'), 'dev heartbeat');
  try {
    fs.appendFileSync(stamp, '\n// browser reload test\n');
    await until(() => js("document.getElementById('update').textContent.includes('Update ready')"), 'deferred reload');
    assert.equal(await js("!!document.querySelector('video')"), true);
    await key('Escape', 27);
    await until(() => js("!!document.getElementById('featured')"), 'idle reload');
  } finally {
    fs.writeFileSync(stamp, original);
  }
  assert.ok((await telemetry()).some(record => record.event.data.state === 'seeked'));
  await key('ArrowDown', 40);
  await focus('card-0');
  await key('ArrowRight', 39);
  await focus('card-1');
  assert.equal(await js("document.querySelector('.feature-stage h1').textContent"), 'Afterlight');
  await key('Enter', 13);
  await key('Enter', 13);
  await focus('episode-0');
  await key('ArrowDown', 40);
  await focus('episode-1');
  await key('Enter', 13);
  assert.match(await js("document.querySelector('main').textContent"), /Low Tide/);
  await key('Escape', 27);
  await focus('episode-1');
  await js("document.getElementById('nav-settings').focus()");
  await key('Enter', 13);
  await focus('graphics');
  if (screenshots) fs.mkdirSync(screenshots, { recursive: true });
  for (const [index, mode] of ['performance', 'balanced', 'enhanced'].entries()) {
    await js("document.getElementById('graphics').focus()");
    await key('Home', 36);
    for (let step = 0; step < index; step++) await key('ArrowDown', 40);
    await until(() => js("document.body.className === '" + mode + "'"), 'graphics mode ' + mode);
    await key('Escape', 27);
    assert.equal(await js("localStorage.getItem('noldStream.v1.graphics')"), JSON.stringify(mode));
    if (screenshots) {
      await js("document.getElementById('nav-home').click()");
      const shot = await call('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(screenshots, mode + '.png'), Buffer.from(shot.data, 'base64'));
    }
    await js("document.getElementById('nav-settings').focus()");
    await key('Enter', 13);
  }
  await key('Escape', 27);
  for (const [width, height] of [[1920, 1080], [540, 640]]) {
    await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    assert.equal(await js('document.documentElement.scrollWidth <= innerWidth'), true);
  }
  await js("document.getElementById('nav-addons').focus()");
  await key('Enter', 13);
  await call('Input.insertText', { text: manifest });
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('catalog-0-0')"), 'cross-origin manifest');
  assert.match(await js("document.querySelector('#view [role=status]').textContent"), /Installed noldStream Test Addon/);
  assert.equal(await js("document.querySelector('main').textContent.includes('fixture=1')"), false);
  await key('Tab', 9);
  await focus('add-manifest');
  await key('ArrowDown', 40);
  await focus('catalog-0-0');
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('card-0')"), 'cross-origin catalog');
  await call('Input.insertText', { text: 'Test Film' });
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('card-0')"), 'cross-origin catalog search');
  await key('Tab', 9);
  await focus('search-catalog');
  await key('ArrowDown', 40);
  await focus('card-0');
  await key('Enter', 13);
  await until(() => js("document.querySelector('main').textContent.includes('separate origin')"), 'cross-origin meta');
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('source-0')"), 'cross-origin sources');
  await capture('sources');
  assert.match(await js("document.querySelector('main').textContent"), /Torrent source/);
  await key('Enter', 13);
  await until(() => js("document.querySelector('video').currentTime > 0.2"), 'addon native playback');
  assert.equal(await js("document.querySelector('video').currentSrc"), mediaOrigin + '/media/wide.mp4');
  await key('Escape', 27);
  await key('Escape', 27);
  await key('Escape', 27);
  await key('Escape', 27);
  await until(() => js("!!document.getElementById('remove-addon-0')"), 'addon settings');
  await js("document.getElementById('remove-addon-0').focus()");
  await key('Enter', 13);
  assert.equal(await js("!!document.getElementById('remove-addon-0')"), false);
  for (const [index, profile] of ['configured', 'second', 'broken', 'slow'].entries()) {
    await js("document.querySelector('input[type=password]').focus()");
    await call('Input.insertText', { text: manifest.replace('/configured/', '/' + profile + '/') });
    await key('Enter', 13);
    await until(() => js("!!document.getElementById('remove-addon-" + index + "')"), profile + ' manifest');
  }
  await js("document.getElementById('nav-search').focus()");
  await key('Enter', 13);
  await focus('query');
  await call('Input.insertText', { text: 'Test Film' });
  await until(() => js("document.querySelector('[role=status]').textContent.includes('2 results so far')"),
    'deduplicated results before the slow provider finishes');
  await until(() => js("document.querySelector('main').textContent.includes('HTTP 503')"), 'provider failure');
  await until(() => js("document.querySelector('main').textContent.includes('Request timed out')"), 'provider timeout');
  assert.equal(await js("document.querySelectorAll('#view .card').length"), 2);
  await js("document.getElementById('query').select()");
  await call('Input.insertText', { text: 'Beyond the Signal' });
  await until(() => js("document.querySelector('[role=status]').textContent === '1 result'"), 'replacement query');
  assert.equal(await js("document.querySelector('#card-0').textContent"), 'Beyond the Signal');
  await js("document.getElementById('query').select()");
  await call('Input.insertText', { text: 'Test Film' });
  await until(() => js("document.querySelector('[role=status]').textContent.includes('so far')"), 'in-flight query');
  await js("document.getElementById('query').select()");
  await call('Input.insertText', { text: 'Beyond the Signal' });
  await until(() => js("document.querySelector('[role=status]').textContent === '1 result'"), 'cancelled stale search');
  assert.equal(await js("document.querySelector('#card-0').textContent"), 'Beyond the Signal');
  await js("document.getElementById('query').select()");
  await call('Input.insertText', { text: 'Test Film' });
  await until(() => js("document.querySelector('#card-0')?.getAttribute('aria-label') === 'CORS Test Film'"),
    'search result with external streams');
  await js("document.getElementById('card-0').focus()");
  await key('Enter', 13);
  await until(() => js("document.activeElement.id === 'choose'"), 'addon title details');
  await key('Enter', 13);
  await until(() => js("document.querySelector('[role=status]').textContent.includes('Still checking addons')"),
    'playable source before slow provider finishes');
  assert.equal(await js("document.querySelectorAll('#view button[id^=source-]').length"), 1);
  await until(() => js("document.querySelector('main').textContent.includes('Broken Fixture: HTTP 503')"),
    'individual stream provider failure');
  await focus('source-0');
  await key('Enter', 13);
  await until(() => js("document.querySelector('video').currentTime > 0.2"), 'direct play with partial source results');
  assert.equal(await js("document.querySelector('video').currentSrc"), mediaOrigin + '/media/wide.mp4');
  await key('Escape', 27);
  await js("document.getElementById('nav-home').click()");
  await until(() => js("!!document.getElementById('card-library-movie-0')"), 'merged live Home shelf');
  assert.equal(await js("!!document.querySelector('.home-directory,.catalog-group,#featured')"), false);
  await js("document.getElementById('nav-discover').click()");
  assert.equal(await js("document.querySelector('main h1').textContent"), 'Discover');
  await until(() => js("!!document.getElementById('card-library-movie-0')"), 'merged Discover titles');
  assert.equal(await js("!!document.querySelector('.catalog-group')"), false);
  assert.equal(await js("Array.from(document.querySelectorAll('.title-card')).filter(card => card.getAttribute('aria-label') === 'CORS Test Film').length"), 1);
  await js("document.getElementById('nav-addons').click()");
  const catalogBounds = await js("['catalog-0-0', 'catalog-0-1'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left, r.top]; })");
  assert.equal(catalogBounds[0][1], catalogBounds[1][1]);
  assert.ok(catalogBounds[0][0] < catalogBounds[1][0]);
  await js("document.getElementById('catalog-0-1').focus()");
  await key('Enter', 13);
  await until(() => js("document.querySelector('.title-grid .title-card')?.getAttribute('aria-label') === 'Beacon Station'"),
    'series poster grid');
  if (screenshots) {
    const shot = await call('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(screenshots, 'addon-series.png'), Buffer.from(shot.data, 'base64'));
  }
  await key('Enter', 13);
  await until(() => js("document.activeElement.id === 'choose'"), 'episode metadata from another installed addon');
  await key('Enter', 13);
  assert.deepEqual(await js("Array.from(document.querySelectorAll('.season-choice'), item => item.textContent)"), ['Season 1', 'Season 2']);
  await key('ArrowRight', 39);
  await focus('season-1');
  await key('Enter', 13);
  assert.match(await js("document.getElementById('episode-1').textContent"), /A New Watch/);
  await key('ArrowLeft', 37);
  await key('Enter', 13);
  assert.match(await js("document.getElementById('episode-0').textContent"), /The Lantern/);
  await key('ArrowDown', 40);
  await focus('episode-0');
  await key('Enter', 13);
  await until(() => js("document.activeElement.id === 'source-0'"), 'streams keyed by provider episode ID');
  await key('Enter', 13);
  await until(() => js("(document.querySelector('video')?.currentTime || 0) > 0.2"), 'native episode playback');
  await key('Escape', 27);
  await js("document.getElementById('nav-addons').click()");
  await call('Input.insertText', { text: manifest.replace('/configured/', '/media-variants/') });
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('catalog-4-0')"), 'mixed stream fixture installed');
  await js("document.getElementById('catalog-4-0').click()");
  await until(() => js("!!document.getElementById('card-0')"), 'mixed stream fixture catalog');
  await js("document.getElementById('card-0').click()");
  await until(() => js("!!document.getElementById('choose')"), 'mixed stream fixture details');
  await js("document.getElementById('choose').click()");
  await until(() => js("document.querySelector('#view').textContent.includes('Native HLS candidate')"), 'HLS classification');
  for (const name of ['Extensionless fixture', 'Redirect fixture']) {
    await until(() => js("Array.from(document.querySelectorAll('#view button')).some(button => button.textContent.includes(" + JSON.stringify(name) + "))"), name);
    await js("Array.from(document.querySelectorAll('#view button')).find(button => button.textContent.includes(" + JSON.stringify(name) + ")).click()");
    await until(() => js("(document.querySelector('video')?.currentTime || 0) > 0.2"), name + ' native playback');
    await key('Escape', 27);
  }
  await until(async () => (await telemetry()).some(record => record.event.kind === 'addon-request' &&
    record.event.data.addon === 'Media-Variants Fixture' && record.event.data.classifications?.['magnet: Magnet link']),
    'sanitized stream inspection')
  const inspection = (await telemetry()).find(record => record.event.kind === 'addon-request' &&
    record.event.data.addon === 'Media-Variants Fixture' && record.event.data.streams);
  assert.ok(inspection.event.data.fields.includes('behaviorHints'));
  assert.doesNotMatch(JSON.stringify(inspection), /private=this|secret-test-value|fixture-video|fixture=1/);
  await until(() => js("!!document.getElementById('inspect-sources')"), 'inspect unsupported sources');
  await js("document.getElementById('inspect-sources').click()");
  assert.match(await js("document.querySelector('#view').textContent"), /External webpage/);
  const staticServer = launch(python, ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1', '--directory', 'public']);
  const [, staticPort] = await outputUntil(staticServer, /port (\d+)/);
  server.kill();
  const staticOrigin = 'http://127.0.0.1:' + staticPort;
  const staticAddon = launch(python, ['-u', 'fixtures/addon.py', '--media-origin', staticOrigin]);
  const [, staticManifest] = await outputUntil(staticAddon, /Addon fixture: (http:[^\r\n]+)/);
  await call('Page.navigate', { url: staticOrigin + '/' });
  await until(() => js("!!document.getElementById('manage-addons') && !window.noldStream.dev"), 'static mode');
  await key('Enter', 13);
  await call('Input.insertText', { text: staticManifest });
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('catalog-0-0')"), 'addon from static frontend');
  await key('Tab', 9);
  await key('ArrowDown', 40);
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('card-0')"), 'static frontend catalog');
  await key('ArrowDown', 40);
  await key('ArrowDown', 40);
  await focus('card-0');
  await key('Enter', 13);
  await until(() => js("document.activeElement.id === 'choose'"), 'static frontend metadata');
  await key('Enter', 13);
  await until(() => js("document.activeElement.id === 'source-0'"), 'static frontend sources');
  await key('Enter', 13);
  await until(() => js("document.querySelector('video').currentTime > 0.2"), 'native play with dev server stopped');
  await key('Escape', 27);
  await js("document.getElementById('nav-addons').click()");
  await js("document.getElementById('remove-addon-0').click()");
  await call('Input.insertText', { text: staticManifest.replace('/configured/', '/no-cors/') });
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('catalog-0-0')"), 'manifest with a blocked stream endpoint');
  await js("document.getElementById('catalog-0-0').click()");
  await until(() => js("!!document.getElementById('card-0')"), 'catalog from addon with blocked streams');
  await js("document.getElementById('card-0').click()");
  await until(() => js("!!document.getElementById('choose')"), 'title from addon with blocked streams');
  await js("document.getElementById('choose').click()");
  await until(() => js("document.querySelector('#view [role=status]').textContent.includes('load sources from')"),
    'blocked source request is distinguished from an empty response');
  assert.match(await js("document.querySelector('main').textContent"), /Network or CORS failure/);
  await js("document.getElementById('nav-addons').click()");
  await call('Input.insertText', { text: staticManifest.replace('/configured/', '/stream-only/') });
  await key('Enter', 13);
  await until(() => js("document.querySelector('#view [role=status]').textContent.includes('has no catalog of its own')"),
    'installation confirmation for an addon without a catalog');
  assert.equal(await js("!!document.getElementById('remove-addon-1')"), true);
  assert.equal(await js("!!document.getElementById('catalog-1-0')"), false);
  await js("document.getElementById('remove-addon-0').click()");
  await js("document.getElementById('remove-addon-0').click()");
  await call('Input.insertText', { text: staticManifest.replace('/configured/', '/torrent-only/') });
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('catalog-0-1')"), 'torrent-only fixture installed');
  await js("document.getElementById('catalog-0-1').click()");
  await until(() => js("!!document.getElementById('card-0')"), 'series without episode metadata');
  await js("document.getElementById('card-0').click()");
  await until(() => js("!!document.getElementById('retry-episodes')"), 'missing episode metadata guidance');
  assert.equal(await js("!!document.getElementById('choose')"), false);
  await js("document.getElementById('nav-addons').click()");
  await js("document.getElementById('catalog-0-0').click()");
  await until(() => js("!!document.getElementById('card-0')"), 'torrent-only movie catalog');
  await js("document.getElementById('card-0').click()");
  await until(() => js("!!document.getElementById('choose')"), 'torrent-only movie details');
  await js("document.getElementById('choose').click()");
  await until(() => js("document.querySelector('#view [role=status]').textContent.includes('Only torrent sources')"),
    'torrent-only explanation');
  assert.equal(await js("document.querySelectorAll('.source-outcomes p').length"), 1);
  assert.match(await js("document.querySelector('.source-outcomes').textContent"), /15 × Torrent source/);
  assert.equal(await js("!!document.querySelector('#view button[id^=source-]')"), false);
  await js("document.getElementById('nav-addons').click()");
  await call('Input.insertText', { text: staticManifest.replace('/configured/', '/tmdb-slow/') });
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('remove-addon-1')"), 'TMDB-style metadata fixture installed');
  await js("document.getElementById('catalog-0-1').click()");
  await until(() => js("!!document.getElementById('card-1')"), 'series with IMDb catalog ID');
  await js("document.getElementById('card-1').click()");
  await until(() => js("!!document.getElementById('choose')"),
    'TMDB same-origin metadata fallback after the configured request times out', 16000);
  await js("document.getElementById('choose').click()");
  assert.match(await js("document.getElementById('episode-0').textContent"), /Episode from Canonical Metadata/);
  await js("document.getElementById('nav-addons').click()");
  await js("document.getElementById('remove-addon-1').click()");
  await js("document.getElementById('catalog-0-1').click()");
  await until(() => js("!!document.getElementById('card-2')"), 'catalog series with an explicit IMDb alias');
  await js("document.getElementById('card-2').click()");
  await until(() => js("!!document.getElementById('episode-addons')"), 'missing metadata action');
  await js("document.getElementById('episode-addons').click()");
  await call('Input.insertText', { text: staticManifest.replace('/configured/', '/imdb-only/') });
  await key('Enter', 13);
  await until(() => js("document.activeElement.id === 'retry-with-addon'"), 'return after metadata addon install');
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('choose')"), 'independent metadata addon matched IMDb alias');
  await js("document.getElementById('choose').click()");
  assert.match(await js("document.getElementById('episode-0').textContent"), /Episode From Independent Host/);
  if (process.env.NOLDSTREAM_PUBLIC_METADATA) {
    await js("document.getElementById('nav-addons').click()");
    await js("document.getElementById('remove-addon-1').click()");
    await call('Input.insertText', { text: process.env.NOLDSTREAM_PUBLIC_METADATA });
    await key('Enter', 13);
    await until(() => js("!!document.getElementById('remove-addon-1')"), 'public metadata addon installation');
    await js("window.testEpisodeCount = 0; window.noldStream.addons.metadata({ id: 'tmdb:18347', imdbId: 'tt1439629', type: 'series' }, function (meta) { window.testEpisodeCount = meta && meta.videos.length; }); true");
    await until(() => js("window.testEpisodeCount > 100"), 'public Community episode listing');
    console.log('Public Community metadata verified:', await js("window.testEpisodeCount"), 'episodes.');
  }
  await js("document.getElementById('nav-addons').click()");
  await call('Input.insertText', { text: staticManifest.replace('/configured/', '/bad-media/') });
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('catalog-2-0')"), 'playback failure fixture installed');
  await js("document.getElementById('catalog-2-0').click()");
  await until(() => js("!!document.getElementById('card-0')"), 'playback failure fixture catalog');
  await js("document.getElementById('card-0').click()");
  await until(() => js("!!document.getElementById('choose')"), 'playback failure fixture title');
  await js("document.getElementById('choose').click()");
  await until(() => js("document.querySelector('#view .line')?.textContent.includes('Invalid video 1080p')"),
    'invalid source first');
  await js("document.querySelector('#view .line').click()");
  await until(() => js("document.querySelector('.controls [role=status]')?.textContent.includes('Retry or choose another source')"),
    'media error with an actionable retry');
  await until(() => js("document.querySelector('video').paused"), 'pause after media failure');
  assert.equal(await js("Array.from(document.querySelectorAll('.controls button')).find(button => button.textContent === 'Retry').hidden"), false);
  await key('Escape', 27);
  await until(() => js("Array.from(document.querySelectorAll('#view button')).some(button => button.textContent.includes('Direct 720p'))"),
    'alternate source after failure');
  assert.match(await js("document.querySelector('#view').textContent"), /Playback failed on the last attempt/);
  await js("Array.from(document.querySelectorAll('#view button')).find(button => button.textContent.includes('Direct 720p')).click()");
  await until(() => js("(document.querySelector('video')?.currentTime || 0) > 0.2"), 'alternate source plays');
  await key('Escape', 27);
  await js("document.getElementById('nav-addons').click()");
  await js("while (document.getElementById('remove-addon-0')) document.getElementById('remove-addon-0').click(); true");
  await call('Input.insertText', { text: staticManifest.replace('/configured/', '/large-catalog/') });
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('catalog-0-0')"), 'large catalog fixture installed');
  await js("document.getElementById('nav-discover').click()");
  await until(() => js("!!document.querySelector('[aria-label=\"Series 0\"]')"), 'fast catalog rendered during slow catalog request');
  assert.equal(await js("!!document.querySelector('[aria-label=\"Film 0\"]')"), false);
  await js("document.getElementById('discover-filter-series').click()");
  await until(() => js("document.querySelector('.title-grid').children.length === 24"), 'first complete-response page');
  assert.match(await js("document.querySelector('#view [role=status]').textContent"), /Titles 1–24/);
  await js("document.getElementById('discover-next').click()");
  await until(() => js("!!document.querySelector('[aria-label=\"Series 24\"]')"), 'next complete-response page');
  assert.equal(await js("document.querySelector('.title-grid').children.length"), 24);
  await js("document.getElementById('discover-prev').click()");
  assert.equal(await js("!!document.querySelector('[aria-label=\"Series 0\"]')"), true);
  await js("document.getElementById('discover-filter-movie').click()");
  await until(() => js("!!document.querySelector('[aria-label=\"Film 23\"]')"), 'catalog skip offset accumulates entire responses');
  await js("document.getElementById('discover-next').click()");
  await until(() => js("!!document.querySelector('[aria-label=\"Film 45\"]')"), 'final remote page');
  await until(() => js("document.getElementById('discover-next').hidden"), 'end of remote catalog confirmed');
  await js("document.getElementById('nav-addons').click()");
  await js("while (document.getElementById('remove-addon-0')) document.getElementById('remove-addon-0').click(); true");
  await call('Input.insertText', { text: staticManifest.replace('/configured/', '/movie-library/') });
  await key('Enter', 13);
  await until(() => js("!!document.getElementById('catalog-0-0')"), 'movie library installed');
  await js("document.getElementById('nav-home').click()");
  await until(() => js("performance.getEntriesByType('resource').some(r => r.name.indexOf('/movie/library/skip=120.json') !== -1)"), '150-film startup batch');
  await until(() => js("performance.getEntriesByType('resource').some(r => r.name.indexOf('/series/series-library/skip=120.json') !== -1)"), '150-series startup batch');
  assert.equal(await js("document.querySelectorAll('[id^=card-library-movie-]').length"), 24);
  assert.equal(await js("document.querySelectorAll('[id^=card-library-series-]').length"), 24);
  assert.equal(await js("!!document.getElementById('home-films-next')"), false);
  await js("document.getElementById('home-genre-2').click()");
  await until(() => js("document.querySelector('.home-shelf .card').getAttribute('aria-label') === 'Library Film 1'"), 'Home comedy genre');
  await js("document.getElementById('home-series-genre-2').click()");
  await until(() => js("document.querySelector('[id^=card-library-series-]').getAttribute('aria-label') === 'Library Series 1'"), 'Home series comedy genre');
  await js("document.getElementById('nav-discover').click();document.getElementById('discover-filter-movie').click()");
  await js("document.getElementById('discover-genre-1').click()");
  await until(() => js("document.querySelector('.title-grid .card')?.getAttribute('aria-label') === 'Library Film 0'"), 'Discover action genre');
  assert.equal(await js("document.querySelectorAll('.title-grid .card').length"), 24);
  assert.equal(await js("!!document.querySelector('[aria-label=\"Library Film 1\"]')"), false);
  await js("document.getElementById('discover-genre-3').click()");
  await until(() => js("!!document.querySelector('[aria-label=\"Remote Drama\"]')"), 'advertised remote genre without embedded tags');
  assert.equal(await js("!!document.querySelector('[aria-label=\"Library Film 0\"]')"), false);
  await js("document.getElementById('discover-filter-series').click()");
  await until(() => js("!!document.querySelector('[aria-label=\"Library Series 0\"]')"), 'series library loaded');
  await js("document.getElementById('discover-series-genre-2').click()");
  await until(() => js("document.querySelector('.title-grid .card')?.getAttribute('aria-label') === 'Library Series 1'"), 'series comedy genre');
  await delay(4500);
  assert.deepEqual(await js("performance.getEntriesByType('resource').filter(r => r.name.indexOf('/api/dev/') >= 0).length"), 0);
  const transportServer = launch(python, ['-u', 'dev/server.py', '--port', '0']);
  const [, transportOrigin] = await outputUntil(transportServer, /(http:\/\/127\.0\.0\.1:\d+)/);
  const crossServer = launch(python, ['-u', 'dev/media_fixture.py', '--port', '0']);
  const [, crossOrigin] = await outputUntil(crossServer, /Media fixture: (http:[^\r\n]+)/);
  const failures = [];
  ws.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.method === 'Network.loadingFailed') failures.push(message.params);
  });
  await call('Network.enable');
  await call('Page.addScriptToEvaluateOnNewDocument', { source:
    'window.ReadableStream=window.Worker=window.BigInt=window.TextDecoder=undefined;' });
  await call('Page.navigate', { url: transportOrigin + '/transport-check.html' });
  await until(() => js("document.getElementById('range') && document.querySelector('pre').textContent.includes('Choose')"), 'transport diagnostics');
  async function diagnostic(id) {
    await call('Runtime.evaluate', { expression: "document.getElementById(" + JSON.stringify(id) + ").click()", userGesture: true });
  }
  async function diagnosticURL(action, url) {
    await js("document.getElementById('url').value=" + JSON.stringify(url));
    await diagnostic(action);
  }
  async function range(url, expected) {
    await diagnosticURL('range', url);
    await until(() => js("document.querySelector('pre').textContent.includes(" + JSON.stringify(expected) + ")"), expected);
    return js("document.querySelector('pre').textContent");
  }
  await range('', 'HTTP 206, 564 bytes. Content-Range visible: yes. MPEG-TS sync: yes.');
  await diagnosticURL('range-playback', crossOrigin + '/ts');
  await until(() => js("document.querySelector('pre').textContent.includes('HTTP 206, 770048 bytes')"), 'conversion-sized range');
  for (const [endpoint, expected] of [
    ['mp4', 'MPEG-TS sync: no'], ['ts', 'MPEG-TS sync: yes'], ['mp4-no-cors', 'XHR status 0'],
    ['ts-no-cors', 'XHR status 0'], ['hidden-range', 'Content-Range visible: no. MPEG-TS sync: yes.'],
    ['redirect', '"redirected":true'], ['blocked-redirect', 'XHR status 0'],
    ['signed?key=fixture%2Bproof&keep=two', 'MPEG-TS sync: yes'],
    ['expired', 'HTTP 410'], ['wrong-mime', '"mime":"text/plain"'], ['invalid', 'MPEG-TS sync: no'],
    ['ignored-range', 'ignored the byte range (HTTP 200)'], ['oversize', 'exceeded the requested byte range'],
    ['slow', 'timed out during a byte-range request'], ['hls', 'MPEG-TS sync: no']
  ]) {
    const report = await range(crossOrigin + '/' + endpoint, expected);
    assert.doesNotMatch(report, /fixture%2Bproof|https?:\/\//);
  }
  assert.ok(failures.some(failure => failure.corsErrorStatus?.corsError === 'MissingAllowOriginHeader'));
  await range(crossOrigin.replace('http:', 'https:') + '/ts', 'XHR status 0');
  assert.ok(failures.some(failure => /ERR_SSL|ERR_CONNECTION_RESET/.test(failure.errorText)));
  const preflight = await js("window.preflightOutcome='pending';new function () {var xhr=new XMLHttpRequest();" +
    "xhr.open('GET'," + JSON.stringify(crossOrigin + '/preflight') + ",true);" +
    "xhr.setRequestHeader('Range','bytes=0-563');xhr.setRequestHeader('X-Fixture-Legacy-Preflight','1');" +
    "xhr.onerror=function(){window.preflightOutcome=xhr.status;};xhr.send();};true");
  assert.equal(preflight, true);
  await until(() => js("window.preflightOutcome === 0"), 'rejected OPTIONS preflight');
  const mediaRequests = await (await fetch(crossOrigin + '/observations')).json();
  assert.ok(mediaRequests.some(entry => entry.case === 'preflight' && entry.method === 'OPTIONS' && entry.status === 403));
  assert.ok(!mediaRequests.some(entry => entry.case === 'preflight' && entry.method === 'GET'));
  assert.ok(mediaRequests.filter(entry => entry.case === 'signed').every(entry => entry.method === 'GET' && entry.range));
  for (const file of ['wide.mp4', 'transport-probe.ts', 'transport-probe.mkv', 'transport-probe.m3u8', 'transport-fragmented.mp4']) {
    await call('Runtime.evaluate', { expression:
      "document.querySelector('[data-file=" + JSON.stringify(file) + "]').click()", userGesture: true });
    await until(() => js("document.querySelector('video').currentTime > 0.5 || !!document.querySelector('video').error"), file);
    const error = await js("document.querySelector('video').error?.code || 0");
    if (/\.mp4$/.test(file)) assert.equal(error, 0);
    console.log('Native fixture', file, error ? 'media error ' + error : 'playing');
  }
  for (const endpoint of ['mp4', 'mp4-no-cors', 'ts', 'ts-no-cors', 'redirect', 'hls']) {
    await diagnosticURL('native-url', crossOrigin + '/' + endpoint);
    await until(() => js("document.querySelector('video').currentTime > 0.5 || !!document.querySelector('video').error"), 'native remote ' + endpoint);
    const error = await js("document.querySelector('video').error?.code || 0");
    if (/^mp4|^hls/.test(endpoint)) assert.equal(error, 0);
    console.log('Native cross-origin', endpoint, error ? 'media error ' + error : 'playing');
  }
  await diagnostic('mse');
  await until(() => js("document.querySelector('video').currentTime > 0.5"), 'explicit fMP4 SourceBuffer append');
  await call('Performance.enable');
  const metrics = async () => Object.fromEntries((await call('Performance.getMetrics')).metrics.map(metric => [metric.name, metric.value]));
  const baseline = await metrics();
  await diagnostic('convert');
  await until(() => js("document.querySelector('video').currentTime > 1"), 'MPEG-TS conversion', 30000);
  await js("document.querySelector('video').playbackRate=3");
  await until(() => js("document.querySelector('video').currentTime > 44"), 'sustained MPEG-TS conversion', 28000);
  const transport = await js("document.querySelector('pre').textContent");
  assert.match(transport, /Evictions: [1-9]/);
  assert.equal(await js("document.querySelector('video').error"), null);
  console.log(transport.split('\nSanitized range trace')[0]);
  await until(() => js("document.querySelector('video').ended"), '96-second conversion reaches ended', 25000);
  const measured = await metrics();
  console.log('Renderer task time delta (s):', measured.TaskDuration - baseline.TaskDuration,
    'JS heap snapshots (bytes):', baseline.JSHeapUsedSize, measured.JSHeapUsedSize);
  for (const codec of ['hevc', 'ac3', 'eac3']) {
    await call('Runtime.evaluate', { expression:
      "document.querySelector('[data-mse=" + JSON.stringify(codec) + "]').click()", userGesture: true });
    await until(() => js("document.querySelector('video').currentTime > 0.5 || " +
      "/failed|rejected|Media error/.test(document.querySelector('pre').textContent)"), 'MSE ' + codec);
    console.log('MSE fixture', codec, await js("document.querySelector('video').currentTime > 0.5 ? 'playing' : " +
      "document.querySelector('pre').textContent.split(String.fromCharCode(10))[0]"));
  }
  await diagnostic('stop');
  assert.equal(await js("document.querySelector('video').hasAttribute('src')"), false);
  await call('Page.navigate', { url: transportOrigin + '/?mode=desktop' });
  await until(() => js("window.noldStream && noldStream.player && document.querySelector('main')"), 'app transport test');
  for (const [endpoint, expected] of [
    ['hidden-range', null], ['wrong-mime', null], ['ts-no-cors', 'XHR status 0'],
    ['expired', 'HTTP 410'], ['invalid', 'first bytes are not standalone MPEG-TS']
  ]) {
    await call('Runtime.evaluate', { expression:
      "if(window.closeTestPlayer){window.closeTestPlayer();document.querySelector('main').innerHTML='';}" +
      "window.closeTestPlayer=noldStream.player(document.querySelector('main'),{url:" + JSON.stringify(crossOrigin + '/' + endpoint) +
      ",label:'Synthetic TS'},'transport-test',0)", userGesture: true });
    if (expected) {
      await until(() => js("document.querySelector('.controls [role=status]').textContent.includes(" +
        JSON.stringify(expected) + ")"), 'app fallback ' + endpoint);
    } else {
      await until(() => js("document.querySelector('video') && document.querySelector('video').currentTime > 1"), 'app fallback ' + endpoint, 30000);
    }
  }
  assert.deepEqual(errors, []);
  ws.close();
  console.log('Desktop Edge passed: keyboard flow, episodes, MP4 playback, geometry, seek, resume, telemetry, deferred reload, cross-origin addon flow and native playback with the dev server stopped.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  if (socket) socket.close();
  for (const child of children.reverse()) child.kill();
});
