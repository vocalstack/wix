import { app } from '@wix/custom-extensions';

import dataCollections from './extensions/backend/data-collections/data-collections.extension.ts';

import vocalstack from './extensions/dashboard/pages/vocalstack/vocalstack.extension.ts';

import mediaFileReady from './extensions/backend/events/media-file-ready/media-file-ready.extension.ts';

import appInstalled from './extensions/backend/events/app-installed/app-installed.extension.ts';

import appRemoved from './extensions/backend/events/app-removed/app-removed.extension.ts';

import vocalStackPlayer from './extensions/site/widgets/vocal-stack-player/vocal-stack-player.extension.ts';

import vocalStackTranscript from './extensions/site/widgets/vocal-stack-transcript/vocal-stack-transcript.extension.ts';

import vocalStackSearch from './extensions/site/widgets/vocal-stack-search/vocal-stack-search.extension.ts';

import vocalStackPlaylist from './extensions/site/widgets/vocal-stack-playlist/vocal-stack-playlist.extension.ts';

import vocalStackSummary from './extensions/site/widgets/vocal-stack-summary/vocal-stack-summary.extension.ts';

import vocalStackDownload from './extensions/site/widgets/vocal-stack-download/vocal-stack-download.extension.ts';

import vocalStackClip from './extensions/site/widgets/vocal-stack-clip/vocal-stack-clip.extension.ts';

import vocalStackRecord from './extensions/site/widgets/vocal-stack-record/vocal-stack-record.extension.ts';

import vocalStackUpload from './extensions/site/widgets/vocal-stack-upload/vocal-stack-upload.extension.ts';

import vocalStackConfirm from './extensions/dashboard/modals/vocal-stack-confirm/vocal-stack-confirm.extension.ts';

export default app().use(dataCollections).use(vocalstack).use(mediaFileReady).use(appInstalled).use(appRemoved).use(vocalStackPlayer).use(vocalStackTranscript).use(vocalStackSearch).use(vocalStackPlaylist).use(vocalStackSummary).use(vocalStackDownload).use(vocalStackClip).use(vocalStackRecord).use(vocalStackUpload).use(vocalStackConfirm);
