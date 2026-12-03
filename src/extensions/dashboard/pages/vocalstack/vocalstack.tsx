import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { dashboard } from '@wix/dashboard';
import { Box, CounterBadge, Tabs } from '@wix/design-system';
import { BusinessManagerTheme } from '../../BusinessManagerTheme';
import { api, ApiError } from '../../../../shared/api';
import { errorMessage, toast, type Status } from './lib/client';
import { NavContext, type Nav } from './nav';
import { ErrorBox, Screen, ShellContext, Spinner, type Shell } from './ui';
import BroadcastDetail from './views/BroadcastDetail';
import Broadcasts, { NewBroadcast } from './views/Broadcasts';
import Connect from './views/Connect';
import Detail from './views/Detail';
import Live from './views/Live';
import Media from './views/Media';
import NewTranscription from './views/NewTranscription';
import Settings from './views/Settings';
import Support, { SupportTicket } from './views/Support';
import { listTickets } from './lib/support';
import Transcriptions from './views/Transcriptions';
import WidgetEditor from './views/WidgetEditor';
import Widgets from './views/Widgets';
import { widgetSpec } from '../../../../shared/widgets';

const ROOTS = ['media', 'transcriptions', 'broadcasts', 'live', 'widgets', 'settings', 'support', 'connected'];
const TABS = [
  { id: 'media', title: 'Media' },
  { id: 'transcriptions', title: 'Transcriptions' },
  { id: 'broadcasts', title: 'Broadcasts' },
  { id: 'widgets', title: 'Widgets' },
  { id: 'settings', title: 'Settings' },
  { id: 'support', title: 'Support' },
];

function routeOf(pathname: string): string[] {
  const parts = pathname.split('/').filter(Boolean).map(decodeURIComponent);
  const at = parts.findIndex((p) => ROOTS.includes(p));
  return at < 0 ? [] : parts.slice(at);
}

function splitUrl(relativeUrl: string): { path: string; search: string } {
  const i = relativeUrl.indexOf('?');
  return i < 0 ? { path: relativeUrl, search: '' } : { path: relativeUrl.slice(0, i), search: relativeUrl.slice(i) };
}

const VocalStackPage: FC = () => {
  const [loc, setLoc] = useState<{ path: string; search: string; pageId: string }>({ path: '/', search: '', pageId: '' });
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState('');
  const finishing = useRef(false);
  const [unread, setUnread] = useState(0);
  const checkSupport = useCallback(() => {
    listTickets().then((l) => setUnread(l.filter((t) => t.unread).length), () => setUnread(0));
  }, []);

  useEffect(() => {
    const { disconnect } = dashboard.observeState<{ location?: { pageId?: string; pathname?: string; search?: string } }>((p) => {
      const l = p?.location;
      if (l) setLoc({ path: l.pathname ?? '/', search: l.search ?? '', pageId: l.pageId ?? '' });
    });
    if (typeof window !== 'undefined' && window.location) {
      const route = routeOf(window.location.pathname);
      if (route.length) setLoc((cur) => (cur.path === '/' ? { ...cur, path: `/${route.join('/')}`, search: window.location.search } : cur));
    }
    return () => disconnect();
  }, []);

  const go = useCallback(
    (relativeUrl: string, replace = false) => {
      const { path, search } = splitUrl(relativeUrl);
      setLoc((cur) => ({ ...cur, path, search }));
      try {
        if (loc.pageId) dashboard.navigate({ pageId: loc.pageId, relativeUrl }, { history: replace ? 'replace' : 'push' });
      } catch {
        return;
      }
    },
    [loc.pageId]
  );

  const load = useCallback(async () => {
    try {
      setStatus(await api<Status>('status'));
      setError('');
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
    const layer = dashboard.onLayerStateChange((s) => s === 'foreground' && void load());
    const focus = () => void load();
    window.addEventListener('focus', focus);
    return () => {
      layer?.remove?.();
      window.removeEventListener('focus', focus);
    };
  }, [load]);

  const route = routeOf(loc.path);

  useEffect(() => {
    if (route[0] !== 'connected' || finishing.current) return;
    const q = new URLSearchParams(loc.search || (typeof window !== 'undefined' ? window.location.search : ''));
    if (!q.get('state') && !q.get('code') && !q.get('error')) {
      go('/settings', true);
      return;
    }
    finishing.current = true;
    api<{ workspace?: { name?: string } }>('connect/finish', {
      body: { code: q.get('code') ?? '', state: q.get('state') ?? '', error: q.get('error') ?? '', errorDescription: q.get('error_description') ?? '' },
    })
      .then(
        (r) => toast(r?.workspace?.name ? `Connected to ${r.workspace.name}.` : 'VocalStack is connected.'),
        (e) => setError(e instanceof ApiError ? e.message : errorMessage(e))
      )
      .finally(() => {
        finishing.current = false;
        void load();
        go('/settings', true);
      });
  }, [route[0], loc.search]);

  const nav: Nav = useMemo(() => ({ path: loc.path, search: loc.search, go, pageId: loc.pageId }), [loc, go]);
  const tab = route[0] === 'live' ? 'broadcasts' : TABS.some((t) => t.id === route[0]) ? route[0] : 'media';

  useEffect(() => {
    if (status?.connected) checkSupport();
  }, [status?.connected, checkSupport]);

  const tabs = useMemo(
    () =>
      TABS.map((t) =>
        t.id === 'support' && unread > 0
          ? {
              ...t,
              title: (
                <Box gap="SP1" verticalAlign="middle">
                  <span>Support</span>
                  <CounterBadge size="small" skin="danger">
                    {unread}
                  </CounterBadge>
                </Box>
              ),
            }
          : t
      ),
    [unread]
  );

  const sections = status?.connected && route[0] !== 'connected' ? <Tabs items={tabs} activeId={tab} onClick={(t) => go(`/${t.id}`)} size="small" showDivider={false} /> : null;
  const shell: Shell = useMemo(() => ({ sections, notice: status && error && route[0] !== 'connected' ? <ErrorBox error={error} onClose={() => setError('')} /> : null }), [status?.connected, route[0], tab, go, error, Boolean(status), tabs]);

  let body: React.ReactNode;
  if (!status || route[0] === 'connected') body = <Screen>{error ? <ErrorBox error={error} /> : <Spinner />}</Screen>;
  else if (!status.connected) body = <Connect onConnected={load} keyLost={Boolean(status.keyLost)} />;
  else {
    const [root, a] = route;
    const s = status.settings;
    if (root === 'transcriptions' && a === 'new') body = <NewTranscription defaults={s} />;
    else if (root === 'transcriptions' && a) body = <Detail id={a} status={status} />;
    else if (root === 'transcriptions') body = <Transcriptions />;
    else if (root === 'broadcasts' && a === 'new') body = <NewBroadcast defaults={s} />;
    else if (root === 'broadcasts' && a) body = <BroadcastDetail id={a} />;
    else if (root === 'broadcasts') body = <Broadcasts />;
    else if (root === 'live' && a) body = <Live broadcastId={a} defaults={s} />;
    else if (root === 'widgets' && a && widgetSpec(a)) body = <WidgetEditor key={a} spec={widgetSpec(a)!} setupId={new URLSearchParams(loc.search).get('setup') ?? ''} transcriptionId={new URLSearchParams(loc.search).get('transcription') ?? ''} status={status} onStatus={load} />;
    else if (root === 'widgets') body = <Widgets status={status} />;
    else if (root === 'support' && a) body = <SupportTicket id={a} onSeen={checkSupport} />;
    else if (root === 'support') body = <Support onSeen={checkSupport} />;
    else if (root === 'settings') body = <Settings status={status} onChange={load} />;
    else body = <Media />;
  }

  return (
    <BusinessManagerTheme>
      <NavContext.Provider value={nav}>
        <ShellContext.Provider value={shell}>{body}</ShellContext.Provider>
      </NavContext.Provider>
    </BusinessManagerTheme>
  );
};

export default VocalStackPage;
