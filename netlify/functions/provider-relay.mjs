import { get } from 'node:https';
import { Readable } from 'node:stream';

const ADDON_WORKER = 'https://noldstream-addon-relay.presence-probe.workers.dev';
const MEDIA_WORKER = 'noldstream-media-relay.presence-probe.workers.dev';
const ADDON_PATH = /^\/(?:manifest\.json|(?:catalog|meta|stream)\/(?:movie|series)\/[a-zA-Z0-9_%:.,=+!~-]+(?:\/[a-zA-Z0-9_%:.,=+!&~-]+)?\.json)$/;
const MAX_JSON = 2 * 1024 * 1024;
const MAX_PLAYLIST = 1024 * 1024;

function response(status, body, headers) {
  const resultHeaders = new Headers(headers || {});
  resultHeaders.set('Cache-Control', 'no-store');
  resultHeaders.set('Access-Control-Allow-Origin', '*');
  return new Response(body || null, { status, headers: resultHeaders });
}

function addonRequest(target, request) {
  return new Promise((resolve, reject) => {
    const headers = { Accept: 'application/json' };
    ['User-Agent', 'Origin', 'Referer', 'Accept-Language'].forEach((name) => {
      const value = request.headers.get(name);
      if (value) headers[name] = value;
    });
    const signal = AbortSignal.timeout(10000);
    get(target, { headers, signal }, (upstream) => {
      resolve({
        ok: upstream.statusCode === 200,
        status: upstream.statusCode || 502,
        headers: new Headers(upstream.headers),
        body: Readable.toWeb(upstream)
      });
    }).on('error', reject);
  });
}

async function readBounded(body, limit) {
  if (!body || !body.getReader) throw new Error('Missing response body');
  const reader = body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error('Response exceeded limit');
    }
    chunks.push(Buffer.from(part.value));
  }
  return Buffer.concat(chunks, size);
}

function sameOriginMediaURL(raw, base, origin) {
  let target;
  try { target = new URL(raw, base); } catch { return null; }
  if (target.protocol !== 'https:' || target.hostname !== MEDIA_WORKER ||
      (target.pathname !== '/media' && target.pathname !== '/asset')) return null;
  return origin + '/.netlify/functions/provider-relay?kind=media&url=' + encodeURIComponent(target.href);
}

function rewritePlaylist(text, base, origin) {
  if (text.indexOf('#EXTM3U') !== 0) throw new Error('Invalid HLS playlist');
  let invalid = false;
  const output = text.split(/\r?\n/).map((line) => {
    if (!line) return line;
    if (line.charAt(0) === '#') {
      return line.replace(/URI="([^"]+)"/g, (match, uri) => {
        const rewritten = sameOriginMediaURL(uri, base, origin);
        if (!rewritten) { invalid = true; return match; }
        return 'URI="' + rewritten + '"';
      });
    }
    const rewritten = sameOriginMediaURL(line, base, origin);
    if (!rewritten) { invalid = true; return line; }
    return rewritten;
  }).join('\n');
  if (invalid) throw new Error('Unapproved playlist reference');
  return output;
}

function rewriteStreamURLs(data, origin) {
  function rewrite(stream) {
    if (!stream || typeof stream.url !== 'string') return;
    const mapped = sameOriginMediaURL(stream.url, 'https://' + MEDIA_WORKER + '/', origin);
    if (mapped) stream.url = mapped;
  }
  if (Array.isArray(data.streams)) data.streams.forEach(rewrite);
  if (Array.isArray(data.videos)) data.videos.forEach((video) => {
    if (video && Array.isArray(video.streams)) video.streams.forEach(rewrite);
  });
}

function validMediaWorkerURL(value) {
  let target;
  try { target = new URL(value); } catch { return null; }
  if (target.protocol !== 'https:' || target.hostname !== MEDIA_WORKER || target.port ||
      target.username || target.password || target.hash) return null;
  if (target.pathname === '/media') {
    const p = target.searchParams.get('p');
    return p && p.length <= 4096 && /^[A-Za-z0-9._~%+=/-]+$/.test(p) &&
      Array.from(target.searchParams.keys()).length === 1 ? target : null;
  }
  if (target.pathname === '/asset') {
    const source = target.searchParams.get('u');
    let media;
    try { media = new URL(source); } catch { return null; }
    const host = media.hostname;
    const allowed = media.protocol === 'https:' && !media.port && !media.username && !media.password &&
      (host === 'dramasfree.com' || host.endsWith('.dramasfree.com'));
    return allowed && Array.from(target.searchParams.keys()).length === 1 ? target : null;
  }
  return null;
}

async function mediaRequest(target, request, origin) {
  const headers = new Headers({ Accept: '*/*' });
  const range = request.headers.get('Range');
  if (range && /^bytes=\d*-\d*$/.test(range)) headers.set('Range', range);
  for (const name of ['User-Agent', 'Accept-Language']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('Origin', origin);
  headers.set('Referer', origin + '/');
  const upstream = await fetch(target.href, { headers, redirect: 'error' });
  if (!upstream.ok) {
    if (upstream.body) await upstream.body.cancel();
    return response(upstream.status, '', { 'Content-Type': 'text/plain' });
  }
  const type = (upstream.headers.get('Content-Type') || '').toLowerCase();
  const outHeaders = new Headers({ 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  ['Content-Range', 'Accept-Ranges', 'Content-Length'].forEach((name) => {
    const value = upstream.headers.get(name);
    if (value) outHeaders.set(name, value);
  });
  if (type.indexOf('mpegurl') >= 0 || type.indexOf('vnd.apple') >= 0) {
    const bytes = await readBounded(upstream.body, MAX_PLAYLIST);
    const playlist = rewritePlaylist(bytes.toString('utf8'), upstream.url || target.href, origin);
    outHeaders.set('Content-Type', 'application/vnd.apple.mpegurl');
    outHeaders.delete('Content-Length');
    return new Response(playlist, { status: upstream.status, headers: outHeaders });
  }
  if (upstream.body) {
    outHeaders.set('Content-Type', type || 'application/octet-stream');
    return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
  }
  return response(502, '', outHeaders);
}

export default async function (request) {
  if (request.method !== 'GET') return response(405, '');
  const query = new URL(request.url).searchParams;
  const kind = query.get('kind');
  const origin = new URL(request.url).origin;
  if (kind === 'media') {
    const target = validMediaWorkerURL(query.get('url') || '');
    if (!target) return response(400, '');
    try { return await mediaRequest(target, request, origin); }
    catch { return response(502, ''); }
  }
  if (kind !== 'addon') return response(400, '');
  const path = query.get('path');
  if (!path || path.length > 1024 || !ADDON_PATH.test(path)) return response(400, '');
  try {
    const target = new URL(ADDON_WORKER + '/addon?path=' + encodeURIComponent(path));
    const upstream = await addonRequest(target, request);
    if (!upstream.ok || !upstream.body) return response(upstream.status, '');
    const bytes = await readBounded(upstream.body, MAX_JSON);
    const data = JSON.parse(bytes.toString('utf8'));
    rewriteStreamURLs(data, origin);
    return response(200, JSON.stringify(data), { 'Content-Type': 'application/json', 'X-Content-Type-Options': 'nosniff' });
  } catch {
    return response(502, '');
  }
}
