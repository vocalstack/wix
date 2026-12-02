import { useCallback, useEffect, useState } from 'react';
import { Box, Button, SectionHelper } from '@wix/design-system';
import { api, errorMessage, toast, type Status } from '../../lib/client';
import { useNav } from '../../nav';
import type { WidgetSpec } from '../../../../../../shared/widgets';

type TagInfo = { id: string; name: string };
type TxVis = { visible: boolean; found: boolean; active: boolean; cms: boolean; copyToCms: boolean; tags: TagInfo[]; publicTags: string[] };
type TagVis = { found: boolean; visible: boolean; tag: TagInfo | null };

function Helper({ appearance, title, children, actions }: { appearance: 'success' | 'warning' | 'danger' | 'standard'; title?: string; children: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <SectionHelper appearance={appearance} title={title} fullWidth>
      <Box direction="vertical" gap="SP2">
        <span>{children}</span>
        {actions ? (
          <Box gap="SP2" style={{ flexWrap: 'wrap' }}>
            {actions}
          </Box>
        ) : null}
      </Box>
    </SectionHelper>
  );
}

export default function Visibility({ spec, values, status, onStatus }: { spec: WidgetSpec; values: Record<string, string>; status: Status; onStatus: () => void }) {
  const { go } = useNav();
  const [tx, setTx] = useState<TxVis | null>(null);
  const [tag, setTag] = useState<TagVis | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const broadcast = spec.id === 'player' && values.source === 'broadcast';
  const id = spec.need === 'transcription' && !broadcast ? (values.transcription ?? '').trim() : '';
  const tagName = spec.need === 'tag' ? (values.tag ?? '').trim() : '';

  const check = useCallback(async () => {
    setError('');
    try {
      if (id) setTx((await api<{ transcription: TxVis }>('owner/visibility', { query: { transcription: id } })).transcription);
      else setTx(null);
      if (tagName) setTag((await api<{ tag: TagVis }>('owner/visibility', { query: { tag: tagName } })).tag);
      else setTag(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id, tagName]);

  useEffect(() => {
    setTx(null);
    setTag(null);
    void check();
  }, [check]);

  const run = async (what: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(what);
    setError('');
    try {
      await fn();
      toast(done);
      onStatus();
      await check();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const publish = (name: string) =>
    run(
      `tag:${name}`,
      () => api('settings', { method: 'PUT', body: { ...status.settings, limits: { ...status.settings.limits, publicTags: [...status.settings.limits.publicTags.filter((t) => t.toLowerCase() !== name.toLowerCase()), name] } } }),
      `Transcriptions tagged ${name} can now be shown on the site.`
    );

  const copy = () => run('cms', () => api('owner/sync', { body: { transcriptionId: id } }), 'Copied to the CMS. Visitors can see it now.');

  const err = error ? <Helper appearance="danger">{error}</Helper> : null;

  if (spec.need === 'record' || spec.need === 'upload') {
    const l = spec.need === 'record' ? status.settings.limits.record : status.settings.limits.upload;
    const verb = spec.need === 'record' ? 'record' : 'upload';
    const settings = (
      <Button size="small" priority="secondary" onClick={() => go('/settings')}>
        Open Settings
      </Button>
    );
    if (l.who === 'nobody') return <Helper appearance="warning" title={`Visitors can’t ${verb} yet`} actions={settings}>{`Settings → Widgets → Who can ${verb} is set to Nobody, so this button shows as turned off on your site.`}</Helper>;
    return (
      <Helper appearance="standard" actions={settings}>
        {`${l.who === 'members' ? 'Signed-in site members' : 'Any visitor'} can ${verb}, up to ${l.maxMinutesPerDay} minutes a day for the whole site. The preview shows sample lines; try it on your published site.`}
      </Helper>
    );
  }

  if (broadcast) {
    return <Helper appearance="standard">Visitors see the broadcast through its share link. Only public share links work.</Helper>;
  }

  if (spec.need === 'tag') {
    if (!tagName) return err ?? <Helper appearance="standard">Choose a tag to see what visitors will see.</Helper>;
    if (!tag) return err;
    if (!tag.found) return <>{err}<Helper appearance="danger" title="This tag isn’t in VocalStack">Choose another tag, or add it to transcriptions on the Transcriptions tab.</Helper></>;
    if (tag.visible) return <>{err}<Helper appearance="success">{`Visitors see the finished transcriptions tagged ${tag.tag?.name}.`}</Helper></>;
    return (
      <>
        {err}
        <Helper
          appearance="warning"
          title="Visitors won’t see this yet"
          actions={
            <Button size="small" onClick={() => publish(tag.tag?.name ?? tagName)} disabled={Boolean(busy)}>
              {busy ? 'Publishing…' : `Show ${tag.tag?.name ?? tagName} on the site`}
            </Button>
          }
        >
          {`The preview shows them because you’re the owner, but ${tag.tag?.name ?? tagName} is not one of the tags the site may show.`}
        </Helper>
      </>
    );
  }

  if (!id) return err ?? <Helper appearance="standard">Choose a transcription to preview it with your own data.</Helper>;
  if (!tx) return err;
  if (!tx.found) return <>{err}<Helper appearance="danger" title="This transcription isn’t in the connected workspace">Choose another one.</Helper></>;
  if (!tx.active) return <>{err}<Helper appearance="warning" title="Visitors won’t see this">It is archived. Restore it in VocalStack to show it on the site.</Helper></>;
  if (tx.visible) {
    const why = tx.cms ? 'it is copied to the CMS' : `it is tagged ${tx.tags.find((t) => tx.publicTags.some((p) => p.toLowerCase() === t.name.toLowerCase() || p.toLowerCase() === t.id.toLowerCase()))?.name ?? ''}, a tag the site shows`;
    return <>{err}<Helper appearance="success">{`Visitors see this: ${why}.`}</Helper></>;
  }
  return (
    <>
      {err}
      <Helper
        appearance="warning"
        title="Visitors won’t see this yet"
        actions={
          <>
            {tx.copyToCms ? (
              <Button size="small" onClick={copy} disabled={Boolean(busy)}>
                {busy === 'cms' ? 'Copying…' : 'Copy it to the CMS'}
              </Button>
            ) : null}
            {tx.tags.map((t) => (
              <Button key={t.id} size="small" priority="secondary" onClick={() => publish(t.name)} disabled={Boolean(busy)}>
                {busy === `tag:${t.name}` ? 'Publishing…' : `Show the tag ${t.name} on the site`}
              </Button>
            ))}
            {!tx.copyToCms && !tx.tags.length ? (
              <Button size="small" priority="secondary" onClick={() => go(`/transcriptions/${encodeURIComponent(id)}`)}>
                Open the transcription
              </Button>
            ) : null}
          </>
        }
      >
        {`The preview shows it because you’re the owner. Copy it to the CMS or give it a published tag${!tx.copyToCms ? ' (copying to the CMS is off in Settings; add a tag on the transcription’s page)' : ''}.`}
      </Helper>
    </>
  );
}
