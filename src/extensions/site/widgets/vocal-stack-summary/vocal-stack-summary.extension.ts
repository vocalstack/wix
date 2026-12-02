import { extensions } from '@wix/custom-extensions'

export default extensions.customElement({
  id: 'a7866c2d-aa95-4066-8f28-567ce3ccb6d5',
  name: "VocalStack Summary",
  width: {
    defaultWidth: 560,
    allowStretch: true
  },
  height: {
    defaultHeight: 300
  },
  installation: {
    autoAdd: false
  },
  presets: [
    {
      id: '9fb09c8f-5663-491f-9a66-48563505318f',
      name: 'Summary',
      thumbnailUrl: '{{BASE_URL}}/vocal-stack-summary-thumbnail.png',
    },
  ],
  tagName: 'vocal-stack-summary',
  element: './extensions/site/widgets/vocal-stack-summary/vocal-stack-summary.tsx',
  settings: './extensions/site/widgets/vocal-stack-summary/vocal-stack-summary.panel.tsx',
});
