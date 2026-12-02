import type { DataCollection } from '@wix/custom-extensions';

export const collectionIdSuffix = 'usage';

export default {
  idSuffix: collectionIdSuffix,
  displayName: 'VocalStack widget spend',
  displayField: 'kind',
  fields: [
    { key: 'day', displayName: 'Day', type: 'TEXT' },
    { key: 'kind', displayName: 'Kind', type: 'TEXT' },
    { key: 'seconds', displayName: 'Seconds', type: 'NUMBER' },
    { key: 'state', displayName: 'State', type: 'TEXT' },
    { key: 'who', displayName: 'Visitor', type: 'TEXT' },
    { key: 'key', displayName: 'Upload', type: 'TEXT' },
    { key: 'fileId', displayName: 'Media file', type: 'TEXT' },
    { key: 'transcriptionId', displayName: 'VocalStack transcription', type: 'TEXT' },
    { key: 'session', displayName: 'Session', type: 'OBJECT', objectOptions: { fields: [] } },
    { key: 'request', displayName: 'Request', type: 'OBJECT', objectOptions: { fields: [] } },
    { key: 'at', displayName: 'Created', type: 'NUMBER' },
  ],
  dataPermissions: {
    itemRead: 'PRIVILEGED',
    itemInsert: 'PRIVILEGED',
    itemUpdate: 'PRIVILEGED',
    itemRemove: 'PRIVILEGED',
  },
  indexes: [{ fields: [{ path: 'day', order: 'ASC' }, { path: 'kind', order: 'ASC' }], unique: false }],
  initialData: [],
} satisfies DataCollection;
