import { appInstances } from '@wix/app-management';
import { setSettings, storedSettings } from '../../../../server/sites';

export default appInstances.onAppInstanceInstalled(async (event) => {
  try {
    const instanceId = event.metadata?.instanceId ?? '';
    const origin = event.data?.originInstanceId ?? '';
    if (!instanceId || !origin || origin === instanceId) return;
    if (await storedSettings(instanceId)) return;
    const from = await storedSettings(origin);
    if (!from) return;
    await setSettings(instanceId, from);
  } catch (e) {
    console.error('VocalStack could not copy settings from the original site', (e as Error).message);
  }
});
