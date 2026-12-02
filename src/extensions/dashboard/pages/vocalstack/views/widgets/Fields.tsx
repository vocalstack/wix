import { useEffect, useState } from 'react';
import { Box, Checkbox, ColorInput, Dropdown, FormField, Input, MultiSelectCheckbox, Text, TextButton, ToggleSwitch } from '@wix/design-system';
import { api, languageOptions, useLanguages, useTags, vs } from '../../lib/client';
import { titleOf, type Tx } from '../../lib/format';
import { FORMATS, fieldShown, type Field, type WidgetSpec } from '../../../../../../shared/widgets';

type Values = Record<string, string>;
type Lang = { code: string; name: string; native: string };

let txP: Promise<Tx[]> | null = null;
let listenP: Promise<Lang[]> | null = null;

export function loadTranscriptions(fresh = false): Promise<Tx[]> {
  if (fresh) txP = null;
  txP ??= vs<{ transcriptions: Tx[] }>('transcriptions', { query: { limit: 100, lifecycle: 'active' } })
    .then((r) => (r?.transcriptions ?? []).filter((t) => (t.live ? t.state === 'finalized' : t.job?.state === 'done')))
    .catch(() => {
      txP = null;
      return [];
    });
  return txP;
}

function loadListen(): Promise<Lang[]> {
  listenP ??= api<{ listen: Lang[] }>('public/config')
    .then((r) => r?.listen ?? [])
    .catch(() => {
      listenP = null;
      return [];
    });
  return listenP;
}

function useLoad<T>(load: () => Promise<T>, initial: T): T {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    let on = true;
    load().then((x) => on && setV(x));
    return () => {
      on = false;
    };
  }, [load]);
  return v;
}

export const useTranscriptions = () => useLoad(loadTranscriptions, null as Tx[] | null);

const colorText = (c: unknown): string => {
  if (typeof c === 'string') return c;
  const x = c as { hex?: () => string } | null;
  return typeof x?.hex === 'function' ? x.hex() : '';
};

const list = (v: string) => v.split(',').map((x) => x.trim()).filter(Boolean);

function Control({ field, value, set, publicTags }: { field: Field; value: string; set: (v: string) => void; publicTags: string[] }) {
  const transcriptions = useTranscriptions();
  const tags = useTags();
  const languages = useLanguages();
  const listen = useLoad(loadListen, [] as Lang[]);
  const current = value || field.fallback || '';
  const pop = { appendTo: 'window' as const };

  switch (field.kind) {
    case 'transcription': {
      const options = (transcriptions ?? []).map((t) => ({ id: t.id, value: titleOf(t) }));
      if (value && !options.some((o) => o.id === value)) options.unshift({ id: value, value: `Transcription ${value}` });
      return (
        <Dropdown
          placeholder={transcriptions === null ? 'Loading…' : options.length ? 'Choose a transcription' : 'No finished transcriptions yet'}
          options={options}
          selectedId={value || undefined}
          onSelect={(o) => set(String(o.id))}
          popoverProps={pop}
          maxHeightPixels={320}
        />
      );
    }
    case 'tag': {
      const pub = publicTags.map((t) => t.toLowerCase());
      const options = tags.map((t) => ({ id: t.name, value: pub.includes(t.name.toLowerCase()) || pub.includes(t.id.toLowerCase()) ? `${t.name} · on the site` : t.name }));
      if (value && !options.some((o) => o.id.toLowerCase() === value.toLowerCase())) options.unshift({ id: value, value });
      return <Dropdown placeholder={tags.length ? 'Choose a tag' : 'No tags yet'} options={options} selectedId={options.find((o) => o.id.toLowerCase() === value.toLowerCase())?.id} onSelect={(o) => set(String(o.id))} popoverProps={pop} />;
    }
    case 'toggle': {
      const on = current !== 'false';
      return <ToggleSwitch checked={on} onChange={() => set(on ? 'false' : 'true')} aria-label={field.label} />;
    }
    case 'choice':
      return <Dropdown options={field.options ?? []} selectedId={current} onSelect={(o) => set(String(o.id))} popoverProps={pop} />;
    case 'color':
      return (
        <Box gap="SP2" verticalAlign="middle">
          <Box flexGrow={1}>
            <ColorInput value={value} placeholder="Default (#4f46e5)" popoverAppendTo="window" onConfirm={(c) => set(colorText(c))} onChange={(c) => set(colorText(c))} />
          </Box>
          {value && (
            <TextButton size="small" onClick={() => set('')}>
              Default
            </TextButton>
          )}
        </Box>
      );
    case 'languages': {
      const chosen = list(value);
      const options = listen.map((l) => ({ id: l.code, value: l.native && l.native !== l.name ? `${l.name} (${l.native})` : l.name }));
      return (
        <MultiSelectCheckbox
          placeholder={listen.length ? 'Every language the site offers' : 'Loading…'}
          options={options}
          selectedOptions={chosen}
          onSelect={(id) => set([...chosen, String(id)].join(','))}
          onDeselect={(id) => set(chosen.filter((c) => c !== String(id)).join(','))}
          popoverProps={pop}
        />
      );
    }
    case 'formats': {
      const chosen = list(value).filter((f) => FORMATS.some((x) => x.id === f));
      const all = chosen.length ? chosen : FORMATS.map((f) => f.id);
      const toggle = (id: string, on: boolean) => {
        const next = FORMATS.map((f) => f.id).filter((f) => (f === id ? on : all.includes(f)));
        if (!next.length) return;
        set(next.length === FORMATS.length ? '' : next.join(','));
      };
      return (
        <Box gap="SP4" style={{ flexWrap: 'wrap' }}>
          {FORMATS.map((f) => (
            <Checkbox key={f.id} checked={all.includes(f.id)} onChange={(e) => toggle(f.id, e.target.checked)}>
              {f.value}
            </Checkbox>
          ))}
        </Box>
      );
    }
    case 'language':
      return <Dropdown options={languageOptions(languages)} selectedId={value} onSelect={(o) => set(String(o.id))} popoverProps={pop} maxHeightPixels={320} />;
    default:
      return <Input value={value} placeholder={field.placeholder} onChange={(e) => set(e.target.value)} />;
  }
}

export default function Fields({ spec, values, onChange, publicTags }: { spec: WidgetSpec; values: Values; onChange: (name: string, value: string) => void; publicTags: string[] }) {
  return (
    <Box direction="vertical" gap="SP4">
      {spec.fields
        .filter((f) => fieldShown(f, values))
        .map((f) =>
          f.kind === 'toggle' ? (
            <Box key={f.name} verticalAlign="middle" align="space-between" gap="SP3">
              <Text size="small">{f.label}</Text>
              <Control field={f} value={values[f.name] ?? ''} set={(v) => onChange(f.name, v)} publicTags={publicTags} />
            </Box>
          ) : (
            <FormField key={f.name} label={f.label} infoContent={f.info}>
              <Control field={f} value={values[f.name] ?? ''} set={(v) => onChange(f.name, v)} publicTags={publicTags} />
            </FormField>
          )
        )}
    </Box>
  );
}
