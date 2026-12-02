import { useEffect, useState } from 'react';
import { Box, Checkbox, Dropdown, FormField, Input, InputArea, Text, TextButton, Button } from '@wix/design-system';
import { errorMessage, seg, vs } from '../../lib/client';
import type { Tx } from '../../lib/format';
import { metadataLines, type FieldDef, type Metadata, type MetadataPatch, type MetaValue } from '../../../../../../shared/metadata';
import { Muted, Stack } from '../../ui';

let fieldsCache: Promise<FieldDef[]> | null = null;

function loadFields(fresh = false): Promise<FieldDef[]> {
  if (fresh || !fieldsCache) {
    fieldsCache = vs<{ fields: FieldDef[] }>('metadata-fields')
      .then((r) => r.fields ?? [])
      .catch((e) => {
        fieldsCache = null;
        throw e;
      });
  }
  return fieldsCache;
}

function rawOf(md: Metadata, f: FieldDef): MetaValue | null | undefined {
  if (f.system) return (md as Record<string, MetaValue | null | undefined>)[f.key];
  const custom = md.custom ?? {};
  return custom[f.key] ?? Object.entries(custom).find(([k]) => k.toLowerCase() === f.key.toLowerCase())?.[1];
}

function draftOf(md: Metadata, f: FieldDef): string {
  const v = rawOf(md, f);
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

function valueOf(text: string, f: FieldDef): MetaValue | null {
  const t = text.trim();
  if (!t) return null;
  if (f.type === 'number') return Number(t);
  if (f.type === 'boolean') return t === 'true';
  if (f.type === 'multi_choice') return t.split(',').map((x) => x.trim()).filter(Boolean);
  return t;
}

export function MetadataFact({ t, onChange, resync }: { t: Tx & { metadata?: Metadata }; onChange: () => Promise<void> | void; resync: boolean }) {
  const [fields, setFields] = useState<FieldDef[]>([]);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const md: Metadata = t.metadata ?? {};

  useEffect(() => {
    let on = true;
    loadFields()
      .then((f) => on && setFields(f))
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [t.id]);

  const lines = metadataLines(md, fields, false);
  const sorted = [...fields].sort((a, b) => a.position - b.position);

  const start = () => {
    setDraft(Object.fromEntries(sorted.map((f) => [f.key, draftOf(md, f)])));
    setError('');
    setEditing(true);
  };

  const save = async () => {
    const patch: MetadataPatch = {};
    const custom: Record<string, MetaValue | null> = {};
    for (const f of sorted) {
      const before = draftOf(md, f);
      const now = draft[f.key] ?? '';
      if (now.trim() === before.trim()) continue;
      const v = valueOf(now, f);
      if (f.type === 'number' && typeof v === 'number' && !Number.isFinite(v)) {
        setError(`${f.label} takes a number.`);
        return;
      }
      if (f.system) (patch as Record<string, unknown>)[f.key] = Array.isArray(v) ? v.join(', ') : v;
      else custom[f.key] = v;
    }
    if (Object.keys(custom).length) patch.custom = custom;
    if (!Object.keys(patch).length) {
      setEditing(false);
      return;
    }
    setBusy(true);
    setError('');
    try {
      await vs(`transcriptions/${seg(t.id)}`, { method: 'PATCH', body: { metadata: patch }, resync: resync ? t.id : undefined });
      setEditing(false);
      await onChange();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const input = (f: FieldDef) => {
    const v = draft[f.key] ?? '';
    const set = (x: string) => setDraft((d) => ({ ...d, [f.key]: x }));
    if (f.type === 'boolean')
      return (
        <Checkbox checked={v === 'true'} onChange={(e) => set(e.target.checked ? 'true' : '')}>
          {f.label}
        </Checkbox>
      );
    if (f.type === 'choice' && f.options?.length)
      return <Dropdown size="small" options={[{ id: '', value: 'Not set' }, ...f.options.map((o) => ({ id: o, value: o }))]} selectedId={v} onSelect={(o) => set(String(o.id))} popoverProps={{ appendTo: 'window' }} />;
    if (f.type === 'long_text') return <InputArea size="small" rows={3} value={v} onChange={(e) => set(e.target.value)} />;
    const placeholder = f.type === 'date' ? 'YYYY-MM-DD' : f.type === 'datetime' ? 'YYYY-MM-DD or 2026-03-01T10:00:00Z' : f.type === 'multi_choice' ? 'Separated by commas' : f.type === 'link' ? 'https://' : '';
    return <Input size="small" value={v} placeholder={placeholder} onChange={(e) => set(e.target.value)} />;
  };

  if (editing)
    return (
      <Stack gap="SP2">
        {sorted.map((f) => (
          <FormField key={f.key} label={f.type === 'boolean' ? undefined : f.label}>
            {input(f)}
          </FormField>
        ))}
        {error && <Text size="small" skin="error">{error}</Text>}
        <Box gap="SP2">
          <Button size="small" onClick={save} disabled={busy}>
            {busy ? 'Saving…' : 'Save details'}
          </Button>
          <Button size="small" priority="secondary" onClick={() => setEditing(false)} disabled={busy}>
            Cancel
          </Button>
        </Box>
      </Stack>
    );

  return (
    <Stack gap="SP1">
      {lines.length === 0 ? (
        <Muted>None yet.</Muted>
      ) : (
        lines.map((l) => (
          <Text key={l.key} size="small">
            <Text size="small" secondary>
              {l.label}:
            </Text>{' '}
            {l.value}
          </Text>
        ))
      )}
      {fields.length > 0 && (
        <Box>
          <TextButton size="tiny" onClick={start}>
            Edit details
          </TextButton>
        </Box>
      )}
    </Stack>
  );
}
