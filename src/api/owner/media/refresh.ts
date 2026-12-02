import type { APIRoute } from '@wix/custom-extensions/types';
import { body, handle, owner } from '../../../server/http';
import { jobsFor, pendingJobs, PENDING, refreshJob, unsyncedJobs, type Job } from '../../../server/media';
import { connected } from '../../../server/sites';
import { transcriptsFor } from '../../../server/transcripts';

const MAX_CHECKS = 4;

export const POST: APIRoute = handle(async ({ request }) => {
  const me = await owner();
  const b = await body<{ fileIds?: unknown }>(request);
  const ids = Array.isArray(b.fileIds) ? b.fileIds.map(String).slice(0, 50) : [];
  const s = await connected(me.instanceId);
  const asked = ids.length ? await jobsFor(ids) : [];
  const due = asked.filter((j) => PENDING.includes(j.state));
  const extra = due.length < MAX_CHECKS ? await pendingJobs(MAX_CHECKS - due.length) : [];
  const toCheck = [...due, ...extra.filter((j) => !due.some((d) => d._id === j._id))].slice(0, MAX_CHECKS);
  const out = new Map<string, Job>(asked.map((j) => [j.fileId, j]));
  let syncLeft = 1;
  for (const j of toCheck) {
    const r = await refreshJob(s, j, syncLeft > 0);
    if (r.synced) syncLeft--;
    out.set(r.job.fileId, r.job);
  }
  if (syncLeft > 0) {
    const [waiting] = await unsyncedJobs(1);
    if (waiting) {
      const r = await refreshJob(s, waiting, true);
      out.set(r.job.fileId, r.job);
    }
  }
  const jobs = [...out.values()].filter((j) => !ids.length || ids.includes(j.fileId));
  const rows = await transcriptsFor(jobs.map((j) => j.transcriptionId ?? '').filter(Boolean));
  const published = new Set(rows.map((r) => r.transcriptionId));
  return { jobs: jobs.map((j) => ({ ...j, published: Boolean(j.transcriptionId && published.has(j.transcriptionId)) })) };
});
