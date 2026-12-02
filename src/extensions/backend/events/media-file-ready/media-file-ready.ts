import { files } from '@wix/media';
import { durationOf, startMediaJob } from '../../../../server/media';
import { releaseUsage, reserveUsage, site, usedToday } from '../../../../server/sites';
import { LONGEST_FILE_S } from '../../../../server/uploads';

const VISITORS = ['ANONYMOUS_VISITOR', 'MEMBER'];

export default files.onFileDescriptorFileReady(async (event) => {
  try {
    const instanceId = event.metadata?.instanceId ?? '';
    const file = event.data?.file;
    if (!instanceId || !file?._id || event.data?.triggeredByUndelete) return;
    if (file.mediaType !== 'AUDIO' && file.mediaType !== 'VIDEO') return;
    if ((file.labels ?? []).includes('vocalstack-upload')) return;
    const id = event.metadata?.identity;
    if (VISITORS.includes(String(id?.identityType ?? '')) || id?.anonymousVisitorId || id?.memberId) return;
    if (String(file.parentFolderId ?? '').toLowerCase().startsWith('visitor-uploads')) return;
    const s = await site(instanceId);
    if (!s.apiKey || !s.settings.autoTranscribe) return;
    const cap = s.settings.autoMaxMinutesPerDay * 60;
    const left = Math.max(0, cap - (await usedToday('auto')));
    const measured = durationOf(file);
    const reserved = measured ? Math.max(60, Math.ceil(measured)) : Math.min(left, LONGEST_FILE_S);
    if (reserved < 60 || reserved > left || reserved > LONGEST_FILE_S) return;
    let usageId = '';
    try {
      usageId = (await reserveUsage('auto', reserved, cap, { _id: `auto-${file._id}`, fileId: file._id }))._id;
    } catch {
      return;
    }
    try {
      const job = await startMediaJob({ ...s, apiKey: s.apiKey }, file._id, { auto: true, maxDurationS: reserved, usageId });
      if (job.usageId !== usageId) await releaseUsage(usageId);
    } catch (e) {
      await releaseUsage(usageId);
      throw e;
    }
  } catch (e) {
    console.error('VocalStack auto-transcribe failed', (e as Error).message);
  }
});
