import { dashboard } from '@wix/dashboard';
import { api } from './client';

export async function startConnect(pageId: string): Promise<'popup' | 'here'> {
  const pop = window.open('', '_blank');
  try {
    const returnUrl = await dashboard.getPageUrl({ pageId, relativeUrl: '/connected' });
    const info = dashboard.getSiteInfo();
    let siteName = 'Wix site';
    if (info?.siteUrl) {
      try {
        const u = new URL(info.siteUrl);
        siteName = `${u.hostname}${u.pathname.replace(/\/$/, '')}`;
      } catch {
        siteName = info.siteUrl;
      }
    }
    const { url } = await api<{ url: string }>('connect/start', { body: { returnUrl: returnUrl.split('#')[0], siteName } });
    if (pop && !pop.closed) {
      pop.location.href = url;
      return 'popup';
    }
    try {
      if (window.top) window.top.location.href = url;
      else window.location.href = url;
    } catch {
      window.location.href = url;
    }
    return 'here';
  } catch (e) {
    pop?.close();
    throw e;
  }
}
