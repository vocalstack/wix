import { appInstances } from '@wix/app-management';
import { forget, site } from '../../../../server/sites';
import { VocalStack } from '../../../../server/vocalstack';

export default appInstances.onAppInstanceRemoved(async (event) => {
  const instanceId = event.metadata?.instanceId ?? '';
  if (!instanceId) return;
  try {
    const s = await site(instanceId);
    if (s.apiKey && s.keySource === 'connect') await new VocalStack(s.apiKey).json('/v1/connect/revoke', { method: 'POST' }).catch(() => undefined);
  } catch (e) {
    console.error('VocalStack could not revoke the key', (e as Error).message);
  }
  try {
    await forget(instanceId);
  } catch (e) {
    console.error('VocalStack could not forget the site', (e as Error).message);
  }
});
