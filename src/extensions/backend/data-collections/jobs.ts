import type { DataCollection } from '@wix/custom-extensions';

export const collectionIdSuffix = 'jobs';

export default {
  idSuffix: collectionIdSuffix,
  displayName: 'VocalStack media jobs',
  displayField: 'displayName',
  fields: [
    { key: 'fileId', displayName: 'Media file', type: 'TEXT' },
    { key: 'displayName', displayName: 'File name', type: 'TEXT' },
    { key: 'mediaType', displayName: 'Media type', type: 'TEXT' },
    { key: 'mediaUrl', displayName: 'Media URL', type: 'URL' },
    { key: 'transcriptionId', displayName: 'VocalStack transcription', type: 'TEXT' },
    { key: 'workspaceId', displayName: 'Workspace', type: 'TEXT' },
    { key: 'state', displayName: 'State', type: 'TEXT' },
    { key: 'pct', displayName: 'Progress', type: 'NUMBER' },
    { key: 'error', displayName: 'Error', type: 'TEXT' },
    { key: 'synced', displayName: 'Copied to CMS', type: 'BOOLEAN' },
    { key: 'auto', displayName: 'Started on upload', type: 'BOOLEAN' },
    { key: 'checkedAt', displayName: 'Checked', type: 'NUMBER' },
    { key: 'visitor', displayName: 'Sent by a visitor', type: 'BOOLEAN' },
    { key: 'usageId', displayName: 'Spend entry', type: 'TEXT' },
    { key: 'sentMeta', displayName: 'Metadata sent', type: 'TEXT' },
    { key: 'sentTags', displayName: 'Tags sent', type: 'ARRAY_STRING' },
    { key: 'metaStamp', displayName: 'Metadata stamp', type: 'TEXT' },
    { key: 'metaError', displayName: 'Metadata error', type: 'TEXT' },
  ],
  dataPermissions: {
    itemRead: 'PRIVILEGED',
    itemInsert: 'PRIVILEGED',
    itemUpdate: 'PRIVILEGED',
    itemRemove: 'PRIVILEGED',
  },
  indexes: [{ fields: [{ path: 'fileId', order: 'ASC' }], unique: false }],
  initialData: [],
} satisfies DataCollection;
