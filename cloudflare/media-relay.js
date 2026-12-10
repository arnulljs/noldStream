const HOST = 'https://addon.notorrent2.workers.dev';
const SELF = 'https://noldstream-media-relay.presence-probe.workers.dev';
const MAX_PLAYLIST = 1024 * 1024;

function allowedMediaURL(value) {
  let target;
  try { target = new URL(value); } catch { return null; }
  if (target.protocol !== 'https:' ||
      !(target.hostname === 'dramasfree.com' || target.hostname.endsWith('.dramasfree.com'))) return null;
  return target;
}

function requestHeaders(request) {
  const headers = new Headers({ Accept: '*/*' });
  const range = request.headers.get('Range');
  if (range && /^bytes=\d*-\d*$/.test(range)) headers.set('Range', range);
  for (const name of ['User-Agent', 'Origin', 'Referer', 'Accept-Language']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  return headers;
}

function corsHeaders(source) {
  const headers = new Headers();
  for (const name of ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges']) {
    const value = source.get(name);
    if (value) headers.set(name, value);
  }
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Expose-Headers', 'Content-Range,Accept-Ranges,Content-Length');
  headers.set('Cache-Control', 'no-store');
  return headers;
}

function failure(status) {
  return new Response('', { status, headers: {
    'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store'
  } });
}

async function relay(target, request) {
  try {
    const upstream = await fetch(target.href, { headers: requestHeaders(request), redirect: 'follow' });
    const final = allowedMediaURL(upstream.url);
    if (!final) return failure(502);
    const contentType = (upstream.headers.get('Content-Type') || '').toLowerCase();
    if (contentType.indexOf('mpegurl') >= 0 || contentType.indexOf('vnd.apple') >= 0) {
      const body = await upstream.text();
      if (body.length > MAX_PLAYLIST || body.indexOf('#EXTM3U') !== 0) return failure(502);
      let invalidReference = false;
      const rewritten = body.split(/\r?\n/).map((line) => {
        if (!line) return line;
        if (line.charAt(0) === '#') {
          return line.replace(/URI="([^"]+)"/g, (match, uri) => {
            let child = null;
            try { child = allowedMediaURL(new URL(uri, final.href).href); } catch (ignored) { /* Reject below. */ }
            if (!child) { invalidReference = true; return match; }
            return 'URI="' + SELF + '/asset?u=' + encodeURIComponent(child.href) + '"';
          });
        }
        let child = null;
        try { child = allowedMediaURL(new URL(line, final.href).href); } catch (ignored) { /* Reject below. */ }
        if (!child) { invalidReference = true; return line; }
        return SELF + '/asset?u=' + encodeURIComponent(child.href);
      }).join('\n');
      if (invalidReference) return failure(502);
      const headers = corsHeaders(upstream.headers);
      headers.set('Content-Type', 'application/vnd.apple.mpegurl');
      headers.delete('Content-Length');
      return new Response(rewritten, { status: upstream.status, headers });
    }
    return new Response(upstream.body, { status: upstream.status, headers: corsHeaders(upstream.headers) });
  } catch {
    return failure(502);
  }
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return failure(405);
    if (url.pathname === '/media') {
      const p = url.searchParams.get('p');
      if (!p || p.length > 4096 || !/^[A-Za-z0-9._~%+=/-]+$/.test(p)) return failure(400);
      return relay(new URL('/redirect?p=' + encodeURIComponent(p), HOST), request);
    }
    if (url.pathname === '/asset') {
      const target = allowedMediaURL(url.searchParams.get('u') || '');
      if (!target) return failure(400);
      return relay(target, request);
    }
    return failure(404);
  }
};
