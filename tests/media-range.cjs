const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const page = 'https://app.example/transport-check.html';
const app = {};
vm.runInNewContext(fs.readFileSync('public/optional/transport-stream.js', 'utf8'), {
  window: { noldStream: app },
  location: new URL(page),
  document: { createElement: () => ({
    set href(url) { this.url = new URL(url, page); },
    get href() { return this.url.href; },
    get protocol() { return this.url.protocol; }
  }) }
});

function read(url, deliver) {
  const events = [];
  const request = {
    status: 0,
    readyState: 0,
    getAllResponseHeaders() { return this.headers || ''; },
    open(method, value) { this.method = method; this.url = value; },
    setRequestHeader(name, value) { this.range = [name, value]; },
    send() { deliver(this); },
    abort() { this.onabort(); }
  };
  let result;
  app.readMediaRange(request, url, 188, 564, 100, (...args) => { result = args; }, entry => events.push(entry));
  return { result, request, events };
}
let probe = read('http://media.example/signed?key=private', () => assert.fail('mixed content request sent'));
assert.equal(probe.result[0], 'mixed-content');
assert.doesNotMatch(JSON.stringify(probe.events), /private|example/);
const signed = 'https://media.example/stream?key=fixture%2Bproof&keep=two';
probe = read(signed, request => {
  request.readyState = 2;
  request.status = 206;
  request.headers = 'content-type: video/mp2t\r\ncontent-range: bytes 188-751/940\r\n';
  request.onreadystatechange();
  request.readyState = 4;
  request.response = new Uint8Array(564).buffer;
  request.onload();
});
assert.equal(probe.request.method, 'GET');
assert.equal(probe.request.url, signed);
assert.deepEqual(probe.request.range, ['Range', 'bytes=188-751']);
assert.equal(probe.request.withCredentials, undefined);
assert.equal(probe.result[0], 'partial');
assert.equal(probe.result[2].length, 564);
assert.doesNotMatch(JSON.stringify(probe.events), /fixture|example/);
probe = read(signed, request => {
  request.status = 206;
  request.readyState = 2;
  request.headers = 'content-length: 999999999\r\n';
  request.onreadystatechange();
});
assert.equal(probe.result[0], 'range-too-large');
assert.equal(probe.events.at(-1).event, 'abort');
probe = read(signed, request => request.onabort());
assert.equal(probe.result[0], 'aborted');
console.log('Media range contract passed.');
