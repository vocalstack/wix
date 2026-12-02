import { extensions } from '@wix/custom-extensions'

export default extensions.customElement({
  id: 'b38e3dbd-52a3-47d7-a70a-0e78e1637efd',
  name: "VocalStack Transcript Download",
  width: {
    defaultWidth: 420,
    allowStretch: true
  },
  height: {
    defaultHeight: 160
  },
  installation: {
    autoAdd: false
  },
  presets: [
    {
      id: 'b13723a1-196b-4596-aa16-e40b355289c8',
      name: 'Transcript Download',
      thumbnailUrl: '{{BASE_URL}}/vocal-stack-download-thumbnail.png',
    },
  ],
  tagName: 'vocal-stack-download',
  element: './extensions/site/widgets/vocal-stack-download/vocal-stack-download.tsx',
  settings: './extensions/site/widgets/vocal-stack-download/vocal-stack-download.panel.tsx',
});
