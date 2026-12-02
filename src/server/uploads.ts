import { auth } from '@wix/essentials';
import { files } from '@wix/media';
import { staleUsage, updateUsage } from './sites';

export const TICKET_TTL_S = 3 * 3600;
export const UPLOADS_PER_VISITOR_DAY = 10;
export const UPLOADS_PER_SITE_DAY = 100;
export const LONGEST_FILE_S = 8 * 3600;

const searchFiles = auth.elevate(files.searchFiles);
const bulkDelete = auth.elevate(files.bulkDeleteFiles);

export function label(nonce: string): string {
  return `vs-${nonce}`;
}

export async function deleteUpload(nonce: string, fileId?: string): Promise<void> {
  const ids = new Set<string>(fileId ? [fileId] : []);
  if (!fileId) {
    const res = await searchFiles({ search: label(nonce), private: true, paging: { limit: 10 } });
    for (const f of res.files ?? []) if (f._id && (f.labels ?? []).includes(label(nonce))) ids.add(f._id);
  }
  if (ids.size) await bulkDelete([...ids], { permanent: true });
}

export async function sweepUploads(): Promise<void> {
  const stale = await staleUsage('slot', 'issued', TICKET_TTL_S * 1000 + 10 * 60_000, 5);
  for (const r of stale) {
    try {
      if (r.key) await deleteUpload(r.key, r.fileId || undefined);
      await updateUsage(r._id, { state: 'cleaned' });
    } catch (e) {
      console.error('VocalStack could not remove an unused upload', (e as Error).message);
    }
  }
}
