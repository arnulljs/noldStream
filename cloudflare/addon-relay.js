const HOST = 'https://addon.notorrent2.workers.dev';
const MEDIA = 'https://noldstream-media-relay.presence-probe.workers.dev';
const ALLOWED = /^\/(?:manifest\.json|(?:catalog|meta|stream)\/(?:movie|series)\/[a-zA-Z0-9_%:.,=+!~-]+(?:\/[a-zA-Z0-9_%:.,=+!&~-]+)?\.json)$/;
function failure(status) {
  return new Response('', { status, headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' } });
}
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return failure(405);
    if (url.pathname !== '/addon') return failure(404);
    const path = url.searchParams.get('path');
    if (!path || path.length > 1024 || !ALLOWED.test(path) || new URL(HOST + path).pathname !== path) {
      return failure(400);
    }
    const headers = new Headers({ Accept: 'application/json' });
    for (const name of ['User-Agent', 'Origin', 'Referer', 'Accept-Language']) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    try {
      const upstream = await fetch(HOST + path, { headers, redirect: 'manual' });
      if (!upstream.ok) return failure(upstream.status);
      const body = await upstream.text();
      if (body.length > 2000000) return failure(502);
      const data = JSON.parse(body);
      if (Array.isArray(data.streams)) {
        data.streams = data.streams.map((stream) => {
          if (!stream.url || !stream.url.startsWith(HOST + '/redirect?p=')) return stream;
          const source = new URL(stream.url);
          return { ...stream, url: MEDIA + '/media?p=' + encodeURIComponent(source.searchParams.get('p')) };
        });
      }
      return new Response(JSON.stringify(data), {
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
      });
    } catch {
      return failure(502);
    }
  }
};
