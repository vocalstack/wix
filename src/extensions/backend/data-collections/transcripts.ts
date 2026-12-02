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
    { key: 'recordedAt', displayName: 'Recorded', type: 'TEXT' },
    { key: 'location', displayName: 'Location', type: 'TEXT' },
    { key: 'event', displayName: 'Event', type: 'TEXT' },
    { key: 'description', displayName: 'Description', type: 'TEXT' },
    { key: 'externalId', displayName: 'External id', type: 'TEXT' },
    { key: 'externalUrl', displayName: 'External link', type: 'URL' },
    { key: 'episode', displayName: 'Episode', type: 'NUMBER' },
    { key: 'license', displayName: 'License', type: 'TEXT' },
    { key: 'metadata', displayName: 'More fields', type: 'OBJECT' },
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
