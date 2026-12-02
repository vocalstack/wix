import { appInstances } from '@wix/app-management';
import { setSettings, site } from '../../../../server/sites';

export default appInstances.onAppInstanceInstalled(async (event) => {
  const instanceId = event.metadata?.instanceId ?? '';
  const origin = event.data?.originInstanceId ?? '';
  if (!instanceId || !origin || origin === instanceId) return;
  try {
    const from = await site(origin);
    const mine = await site(instanceId);
    if (mine.apiKey) return;
    await setSettings(instanceId, from.settings);
  } catch (e) {
    console.error('VocalStack could not copy settings from the original site', (e as Error).message);
  }
});
