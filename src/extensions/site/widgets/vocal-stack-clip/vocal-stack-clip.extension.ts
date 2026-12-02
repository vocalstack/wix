import { extensions } from '@wix/custom-extensions'

export default extensions.customElement({
  id: 'efe21e40-f990-46c9-a320-f3fbe527015b',
  name: "VocalStack Clip",
  width: {
    defaultWidth: 480,
    allowStretch: true
  },
  height: {
    defaultHeight: 200
  },
  installation: {
    autoAdd: false
  },
  presets: [
    {
      id: 'c6b23e9a-eb6b-4c5a-9438-3b188dbab30a',
      name: 'Clip',
      thumbnailUrl: '{{BASE_URL}}/vocal-stack-clip-thumbnail.png',
    },
  ],
  tagName: 'vocal-stack-clip',
  element: './extensions/site/widgets/vocal-stack-clip/vocal-stack-clip.tsx',
  settings: './extensions/site/widgets/vocal-stack-clip/vocal-stack-clip.panel.tsx',
});
