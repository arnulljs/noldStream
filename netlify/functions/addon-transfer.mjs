import { getStore } from '@netlify/blobs';

const lifetime = 5 * 60 * 1000;
const limit = 64 * 1024;
const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' };

function reply(status, body) {
  return new Response(JSON.stringify(body), { status, headers });
}

export default async function (request) {
  if (request.method !== 'POST') return reply(405, {});
  if (request.headers.get('Origin') !== new URL(request.url).origin ||
      request.headers.get('Content-Type') !== 'application/json') return reply(403, {});
  if (Number(request.headers.get('Content-Length')) > limit) return reply(413, {});
  let input;
  try {
    const body = await request.text();
    if (body.length > limit) return reply(413, {});
    input = JSON.parse(body);
  } catch {
    return reply(400, {});
  }
  if (!input || typeof input.id !== 'string' || !/^[a-f0-9]{64}$/.test(input.id)) {
    return reply(400, {});
  }
  const store = getStore({ name: 'addon-transfers', consistency: 'strong' });
  const key = 'transfer/' + input.id;
  if (input.action === 'create') {
    if (typeof input.iv !== 'string' || !/^[a-f0-9]{24}$/.test(input.iv) ||
        typeof input.data !== 'string' || !/^[a-f0-9]{32,}$/.test(input.data) ||
        input.data.length % 2) return reply(400, {});
    const result = await store.setJSON(key, {
      iv: input.iv, data: input.data, expires: Date.now() + lifetime
    }, { onlyIfNew: true });
    return reply(result.modified ? 201 : 409, {});
  }
  if (input.action !== 'consume') return reply(400, {});
  const entry = await store.getWithMetadata(key, { type: 'json' });
  if (!entry || entry.data.expires <= Date.now()) return reply(404, {});
  const claimed = await store.setJSON(key, { expires: 0 }, { onlyIfMatch: entry.etag });
  if (!claimed.modified) return reply(404, {});
  await store.delete(key);
  return reply(200, { iv: entry.data.iv, data: entry.data.data });
}
