import { extensions } from '@wix/custom-extensions'
import config from './vocal-stack-confirm.config.ts';

export default extensions.dashboardModal({
  id: '5351baca-c8eb-4728-b68a-f89b253a637f',
  title: config.title,
  width: config.width,
  height: config.height,
  component: './extensions/dashboard/modals/vocal-stack-confirm/vocal-stack-confirm.tsx',
});
