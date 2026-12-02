import { extensions } from '@wix/custom-extensions'

export default extensions.dashboardPage({
  id: '2a69ec9f-fb92-4b01-bb60-162e70d1d211',
  title: "VocalStack",
  routePath: 'vocalstack',
  component: './extensions/dashboard/pages/vocalstack/vocalstack.tsx',
  fullPage: false,
  metaData: {
    searchable: true,
    description: "Transcribe the site's media, manage transcriptions and live broadcasts.",
  },
});
