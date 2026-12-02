import { extensions } from '@wix/custom-extensions'

export default extensions.customElement({
  id: 'ee208651-583f-4c0d-8d2e-b39478143fd4',
  name: "VocalStack Player",
  width: {
    defaultWidth: 560,
    allowStretch: true
  },
  height: {
    defaultHeight: 520
  },
  installation: {
    autoAdd: false
  },
  presets: [
    {
      id: '24027375-72b6-455b-84bd-66f7fea0dc9b',
      name: 'Player',
      thumbnailUrl: '{{BASE_URL}}/vocal-stack-player-thumbnail.png',
    },
  ],
  tagName: 'vocal-stack-player',
  element: './extensions/site/widgets/vocal-stack-player/vocal-stack-player.tsx',
  settings: './extensions/site/widgets/vocal-stack-player/vocal-stack-player.panel.tsx',
});
