import { extensions } from '@wix/custom-extensions'

import sitesCollection from './sites';

import transcriptsCollection from './transcripts';

import jobsCollection from './jobs';

export default extensions.dataCollections({
  id: '3a5093a5-2ad6-484c-ac3a-5b47f4d406d7',
  name: 'Data Collections',
  collections: [sitesCollection, transcriptsCollection, jobsCollection],
});
