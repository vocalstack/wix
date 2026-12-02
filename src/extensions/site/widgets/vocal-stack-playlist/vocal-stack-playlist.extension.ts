import { extensions } from '@wix/custom-extensions'

export default extensions.customElement({
  id: 'bcd44ce9-9eed-4b92-ad2b-a2a3644d79c7',
  name: "VocalStack Playlist",
  width: {
    defaultWidth: 560,
    allowStretch: true
  },
  height: {
    defaultHeight: 560
  },
  installation: {
    autoAdd: false
  },
  presets: [
    {
      id: '1a831af7-047f-4772-beee-b44ce2afcebf',
      name: 'Playlist',
      thumbnailUrl: '{{BASE_URL}}/vocal-stack-playlist-thumbnail.png',
    },
  ],
  tagName: 'vocal-stack-playlist',
  element: './extensions/site/widgets/vocal-stack-playlist/vocal-stack-playlist.tsx',
  settings: './extensions/site/widgets/vocal-stack-playlist/vocal-stack-playlist.panel.tsx',
});
