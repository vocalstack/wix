import { extensions } from '@wix/custom-extensions'

export default extensions.customElement({
  id: '0a9a587d-d763-4daf-80da-61d4339ac0b4',
  name: "VocalStack Upload Button",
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
      id: '4ac9a79f-51c2-46a6-9a38-e5efa87c86b6',
      name: 'Upload Button',
      thumbnailUrl: '{{BASE_URL}}/vocal-stack-upload-thumbnail.png',
    },
  ],
  tagName: 'vocal-stack-upload',
  element: './extensions/site/widgets/vocal-stack-upload/vocal-stack-upload.tsx',
  settings: './extensions/site/widgets/vocal-stack-upload/vocal-stack-upload.panel.tsx',
});
