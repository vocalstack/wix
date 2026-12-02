import { extensions } from '@wix/custom-extensions'

export default extensions.customElement({
  id: 'b178624f-6e50-4670-bda9-f7446659578b',
  name: "VocalStack Record Button",
  width: {
    defaultWidth: 560,
    allowStretch: true
  },
  height: {
    defaultHeight: 420
  },
  installation: {
    autoAdd: false
  },
  presets: [
    {
      id: '162c2448-ac83-4c8e-be10-6a6bb9556720',
      name: 'Record Button',
      thumbnailUrl: '{{BASE_URL}}/vocal-stack-record-thumbnail.png',
    },
  ],
  tagName: 'vocal-stack-record',
  element: './extensions/site/widgets/vocal-stack-record/vocal-stack-record.tsx',
  settings: './extensions/site/widgets/vocal-stack-record/vocal-stack-record.panel.tsx',
});
