import type { DataCollection } from '@wix/custom-extensions';

export const collectionIdSuffix = 'sites';

export default {
  idSuffix: collectionIdSuffix,
  displayName: 'VocalStack connection',
  displayField: 'instanceId',
  fields: [
    { key: 'instanceId', displayName: 'Instance', type: 'TEXT' },
    { key: 'keyCipher', displayName: 'Key (encrypted)', type: 'TEXT' },
    { key: 'keySource', displayName: 'Key source', type: 'TEXT' },
    { key: 'workspace', displayName: 'Workspace', type: 'OBJECT', objectOptions: { fields: [] } },
    { key: 'settings', displayName: 'Settings', type: 'OBJECT', objectOptions: { fields: [] } },
  ],
  dataPermissions: {
    itemRead: 'PRIVILEGED',
    itemInsert: 'PRIVILEGED',
    itemUpdate: 'PRIVILEGED',
    itemRemove: 'PRIVILEGED',
  },
  indexes: [{ fields: [{ path: 'instanceId', order: 'ASC' }], unique: true }],
  initialData: [],
} satisfies DataCollection;
