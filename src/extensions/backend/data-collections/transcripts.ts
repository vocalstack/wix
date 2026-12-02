import type { DataCollection } from '@wix/custom-extensions';

export const collectionIdSuffix = 'transcripts';

export default {
  idSuffix: collectionIdSuffix,
  displayName: 'Transcripts',
  displayField: 'title',
  fields: [
    { key: 'title', displayName: 'Title', type: 'TEXT' },
    { key: 'transcriptionId', displayName: 'VocalStack transcription', type: 'TEXT' },
    { key: 'code', displayName: 'Share code', type: 'TEXT' },
    { key: 'mediaFileId', displayName: 'Media file', type: 'TEXT' },
    { key: 'mediaUrl', displayName: 'Media URL', type: 'URL' },
    { key: 'mediaType', displayName: 'Media type', type: 'TEXT' },
    { key: 'status', displayName: 'Status', type: 'TEXT' },
    { key: 'language', displayName: 'Language', type: 'TEXT' },
    { key: 'durationSeconds', displayName: 'Duration (s)', type: 'NUMBER' },
    { key: 'summaryTitle', displayName: 'Summary title', type: 'TEXT' },
    { key: 'summary', displayName: 'Summary', type: 'TEXT' },
    { key: 'text', displayName: 'Transcript', type: 'TEXT' },
    { key: 'transcriptHtml', displayName: 'Transcript (formatted)', type: 'RICH_TEXT' },
    { key: 'speakers', displayName: 'Speakers', type: 'ARRAY_STRING' },
    { key: 'tags', displayName: 'Tags', type: 'ARRAY_STRING' },
    { key: 'syncedAt', displayName: 'Synced', type: 'DATETIME' },
  ],
  dataPermissions: {
    itemRead: 'ANYONE',
    itemInsert: 'PRIVILEGED',
    itemUpdate: 'PRIVILEGED',
    itemRemove: 'PRIVILEGED',
  },
  indexes: [{ fields: [{ path: 'transcriptionId', order: 'ASC' }], unique: false }],
  initialData: [],
} satisfies DataCollection;
