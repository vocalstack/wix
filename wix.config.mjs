// @ts-check
import { defineWixConfig } from '@wix/cli/config';
import customExtensions from '@wix/custom-extensions/flow';
import zeroConfig from '@wix/cli-zero-config-flow';

const appId = '8e000793-7bd4-428f-9db9-f7520f82b745';

export default defineWixConfig({
  flows: [
    customExtensions({
      appId,
      projectId: 'vocal-stack',
    }),
    zeroConfig({ appId }),
  ],
});
