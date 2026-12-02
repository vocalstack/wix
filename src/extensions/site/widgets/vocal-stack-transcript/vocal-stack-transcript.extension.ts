import { extensions } from '@wix/custom-extensions'

export default extensions.customElement({
  id: 'f194d1d8-da71-4071-aa30-531303e30ca9',
  name: "VocalStack Transcript",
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
      id: '2cc1a230-c196-4d46-9708-70faed952b1c',
      name: 'Transcript',
      thumbnailUrl: '{{BASE_URL}}/vocal-stack-transcript-thumbnail.png',
    },
  ],
  tagName: 'vocal-stack-transcript',
  element: './extensions/site/widgets/vocal-stack-transcript/vocal-stack-transcript.tsx',
  settings: './extensions/site/widgets/vocal-stack-transcript/vocal-stack-transcript.panel.tsx',
});
