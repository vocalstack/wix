import type { DataCollection } from '@wix/custom-extensions';

export const collectionIdSuffix = 'connects';

export default {
  idSuffix: collectionIdSuffix,
  displayName: 'VocalStack connect requests',
  displayField: 'state',
  fields: [
    { key: 'state', displayName: 'State', type: 'TEXT' },
    { key: 'verifier', displayName: 'Verifier', type: 'TEXT' },
    { key: 'redirect', displayName: 'Return address', type: 'TEXT' },
    { key: 'at', displayName: 'Started', type: 'NUMBER' },
  ],
  dataPermissions: {
    itemRead: 'PRIVILEGED',
    itemInsert: 'PRIVILEGED',
    itemUpdate: 'PRIVILEGED',
    itemRemove: 'PRIVILEGED',
  },
  indexes: [],
  initialData: [],
} satisfies DataCollection;
