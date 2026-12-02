import type { DataCollection } from '@wix/custom-extensions';

export const collectionIdSuffix = 'setups';

export default {
  idSuffix: collectionIdSuffix,
  displayName: 'VocalStack widget setups',
  displayField: 'name',
  fields: [
    { key: 'name', displayName: 'Name', type: 'TEXT' },
    { key: 'widget', displayName: 'Widget', type: 'TEXT' },
    { key: 'props', displayName: 'Options', type: 'OBJECT', objectOptions: { fields: [] } },
  ],
  dataPermissions: {
    itemRead: 'PRIVILEGED',
    itemInsert: 'PRIVILEGED',
    itemUpdate: 'PRIVILEGED',
    itemRemove: 'PRIVILEGED',
  },
  indexes: [{ fields: [{ path: 'widget', order: 'ASC' }], unique: false }],
  initialData: [],
} satisfies DataCollection;
