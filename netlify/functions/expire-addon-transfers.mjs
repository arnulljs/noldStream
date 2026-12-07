import { getStore } from '@netlify/blobs';

export default async function () {
  const store = getStore({ name: 'addon-transfers', consistency: 'strong' });
  for await (const page of store.list({ prefix: 'transfer/', paginate: true })) {
    await Promise.all(page.blobs.map(async ({ key }) => {
      const value = await store.get(key, { type: 'json' });
      if (value && value.expires <= Date.now()) await store.delete(key);
    }));
  }
}
export const config = { schedule: '*/15 * * * *' };
