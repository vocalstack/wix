import type { APIRoute } from '@wix/custom-extensions/types';
import { body, handle, owner } from '../server/http';
import { cleanSettings, setSettings, site } from '../server/sites';

export const GET: APIRoute = handle(async () => (await site((await owner()).instanceId)).settings);

export const PUT: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const s = await site(me.instanceId);
  await setSettings(me.instanceId, cleanSettings(await body<unknown>(request), s.settings));
  return (await site(me.instanceId)).settings;
});
