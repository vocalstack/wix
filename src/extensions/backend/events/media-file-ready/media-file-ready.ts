import { files } from '@wix/media';
import { startMediaJob } from '../../../../server/media';
import { site } from '../../../../server/sites';

export default files.onFileDescriptorFileReady(async (event) => {
  try {
    const instanceId = event.metadata?.instanceId ?? '';
    const file = event.data?.file;
    if (!instanceId || !file?._id || event.data?.triggeredByUndelete) return;
    if (file.mediaType !== 'AUDIO' && file.mediaType !== 'VIDEO') return;
    if ((file.labels ?? []).includes('vocalstack-upload')) return;
    const s = await site(instanceId);
    if (!s.apiKey || !s.settings.autoTranscribe) return;
    await startMediaJob({ ...s, apiKey: s.apiKey }, file._id, { auto: true });
  } catch (e) {
    console.error('VocalStack auto-transcribe failed', (e as Error).message);
  }
});
