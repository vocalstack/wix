import { extensions } from '@wix/custom-extensions'

export default extensions.customElement({
  id: 'e7a6b9a7-5b0f-4bb9-827e-c35794daa211',
  name: "VocalStack Search",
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
      id: 'f056b793-59b9-49b5-89cc-4707b36ea647',
      name: 'Search',
      thumbnailUrl: '{{BASE_URL}}/vocal-stack-search-thumbnail.png',
    },
  ],
  tagName: 'vocal-stack-search',
  element: './extensions/site/widgets/vocal-stack-search/vocal-stack-search.tsx',
  settings: './extensions/site/widgets/vocal-stack-search/vocal-stack-search.panel.tsx',
});
