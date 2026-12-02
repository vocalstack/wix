import { extensions } from '@wix/custom-extensions';

export default extensions.dashboardPage({
  id: '4da5b643-51ff-4e52-9029-64e0196919ff',
  title: 'My Page',
  routePath: '',
  component: './extensions/dashboard/pages/my-page/my-page.tsx',
  fullPage: false,
  metaData: {
    searchable: true,
    description: 'Manage My Page in your dashboard.',
  },
});
