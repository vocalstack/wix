import React, { useEffect, useState, type ReactNode } from 'react';
import { inputs, widget } from '@wix/editor';
import { Box, Dropdown, FillPreview, FormField, Input, SectionHelper, SidePanel, Text, ToggleSwitch, WixDesignSystemProvider } from '@wix/design-system';
import '@wix/design-system/styles.global.css';
import { api } from './core';
import { widgetSpec, type WidgetId } from '../shared/widgets';

const reloads = new Set<() => void>();

export function useProp(name: string, fallback = ''): [string, (v: string) => void] {
  const [value, setValue] = useState(fallback);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const again = () => setRound((r) => r + 1);
    reloads.add(again);
    return () => {
      reloads.delete(again);
    };
  }, []);
  useEffect(() => {
    widget
      .getProp(name)
      .then((v) => setValue(v ?? fallback))
      .catch(() => undefined);
  }, [name, round]);
  const set = (v: string) => {
    setValue(v);
    widget.setProp(name, v).catch(() => undefined);
  };
  return [value, set];
}

type SavedSetup = { id: string; name: string; props: Record<string, string> };

function SetupPicker({ kind }: { kind: WidgetId }) {
  const [setups, setSetups] = useState<SavedSetup[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ setups: SavedSetup[] }>('public/setups', { query: { widget: kind } })
      .then((r) => setSetups(r.setups ?? []))
      .catch(() => {
        setSetups([]);
        setFailed(true);
      });
  }, [kind]);
  const apply = async (id: string) => {
    const chosen = setups?.find((x) => x.id === id);
    const spec = widgetSpec(kind);
    if (!chosen || !spec) return;
    setBusy(true);
    try {
      await Promise.all(spec.fields.map((f) => widget.setProp(f.name, chosen.props[f.name] ?? '')));
      setNote(`Applied “${chosen.name}”. Change any option below; the setup itself stays as saved.`);
    } catch {
      setNote('The setup could not be applied. Try again.');
    } finally {
      setBusy(false);
      for (const again of reloads) again();
    }
  };
  const options = (setups ?? []).map((x) => ({ id: x.id, value: x.name }));
  return (
    <SidePanel.Field>
      <FormField label="Saved setup" infoContent="Setups are made with a live preview on the VocalStack dashboard page, under Widgets. Choosing one copies its options onto this widget.">
        <Dropdown
          placeholder={setups === null ? 'Loading…' : failed ? 'Could not load the setups' : options.length ? 'Apply a saved setup' : 'No saved setups yet'}
          options={options}
          selectedId={undefined}
          disabled={busy || !options.length}
          onSelect={(o: { id: string | number }) => void apply(String(o.id))}
          aria-label="Saved setup"
        />
      </FormField>
      <Box paddingTop="SP1">
        <Text size="tiny" secondary>
          {note || 'Make one with a live preview on the VocalStack dashboard page → Widgets.'}
        </Text>
      </Box>
    </SidePanel.Field>
  );
}

export function Shell({ children, help, widget: kind }: { children: ReactNode; help?: ReactNode; widget?: WidgetId }) {
  return (
    <WixDesignSystemProvider>
      <SidePanel width="300" height="100vh">
        <SidePanel.Content noPadding stretchVertically>
          {kind ? <SetupPicker kind={kind} /> : null}
          {kind ? <SidePanel.Divider /> : null}
          {children}
        </SidePanel.Content>
        {help && (
          <SidePanel.Footer noPadding>
            <SectionHelper fullWidth appearance="standard" border="topBottom">
              {help}
            </SectionHelper>
          </SidePanel.Footer>
        )}
      </SidePanel>
    </WixDesignSystemProvider>
  );
}

export function TextProp({ name, label, placeholder, info, fallback = '' }: { name: string; label: string; placeholder?: string; info?: string; fallback?: string }) {
  const [value, set] = useProp(name, fallback);
  return (
    <SidePanel.Field>
      <FormField label={label} infoContent={info}>
        <Input value={value} placeholder={placeholder} onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value)} aria-label={label} />
      </FormField>
    </SidePanel.Field>
  );
}

export function ToggleProp({ name, label, fallback = true }: { name: string; label: string; fallback?: boolean }) {
  const [value, set] = useProp(name, fallback ? 'true' : 'false');
  const on = value === '' ? fallback : value !== 'false';
  return (
    <SidePanel.Field>
      <FormField label={label} labelPlacement="left" stretchContent={false}>
        <ToggleSwitch checked={on} onChange={() => set(on ? 'false' : 'true')} aria-label={label} />
      </FormField>
    </SidePanel.Field>
  );
}

export function ChoiceProp({ name, label, options, fallback }: { name: string; label: string; options: { id: string; value: string }[]; fallback: string }) {
  const [value, set] = useProp(name, fallback);
  return (
    <SidePanel.Field>
      <FormField label={label}>
        <Dropdown options={options} selectedId={value || fallback} onSelect={(o: { id: string | number }) => set(String(o.id))} aria-label={label} />
      </FormField>
    </SidePanel.Field>
  );
}

export function ColorProp({ name, label, fallback = '#4f46e5' }: { name: string; label: string; fallback?: string }) {
  const [value, set] = useProp(name, fallback);
  const current = value || fallback;
  return (
    <SidePanel.Field>
      <FormField label={label}>
        <FillPreview
          fill={current}
          onClick={() =>
            inputs.selectColor(current, {
              onChange: (v) => {
                if (v) set(v);
              },
            })
          }
        />
      </FormField>
    </SidePanel.Field>
  );
}

type Catalog = { connected: boolean; publicTags: string[]; transcripts: { transcriptionId: string; title: string; media: boolean; mediaType: string }[] };

let catalogPromise: Promise<Catalog> | null = null;

export function useCatalog(): { catalog: Catalog | null; failed: boolean } {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    catalogPromise ??= api<Catalog>('public/catalog').catch((e) => {
      catalogPromise = null;
      throw e;
    });
    catalogPromise.then(setCatalog).catch(() => setFailed(true));
  }, []);
  return { catalog, failed };
}

export function TranscriptionProp({ name = 'transcription', label = 'Transcript' }: { name?: string; label?: string }) {
  const [value, set] = useProp(name, '');
  const { catalog, failed } = useCatalog();
  const options = (catalog?.transcripts ?? []).map((t) => ({ id: t.transcriptionId, value: `${t.title || 'Untitled'}${t.media ? ` (${t.mediaType.startsWith('video') ? 'video' : 'audio'} file)` : ''}` }));
  const known = options.some((o) => o.id === value);
  return (
    <>
      <SidePanel.Field>
        <FormField label={label} infoContent="The site’s published transcripts: Media files and VocalStack transcriptions you added from the VocalStack dashboard page.">
          <Dropdown
            placeholder={catalog ? (options.length ? 'Choose a transcript' : 'No transcripts published yet') : failed ? 'Could not load the list' : 'Loading…'}
            options={options}
            selectedId={known ? value : undefined}
            onSelect={(o: { id: string | number }) => set(String(o.id))}
            aria-label={label}
          />
        </FormField>
      </SidePanel.Field>
      <SidePanel.Field>
        <FormField label="Or a transcription ID" infoContent="A VocalStack transcription that carries one of the tags this site publishes.">
          <Input value={known ? '' : value} placeholder="Transcription ID" onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value.trim())} aria-label="Transcription ID" />
        </FormField>
      </SidePanel.Field>
    </>
  );
}

export function TagProp({ name = 'tag' }: { name?: string }) {
  const [value, set] = useProp(name, '');
  const { catalog } = useCatalog();
  const tags = catalog?.publicTags ?? [];
  return (
    <SidePanel.Field>
      <FormField label="Tag" infoContent="Only transcriptions with this tag are shown. The tag must be published in the VocalStack dashboard page (Widgets).">
        {tags.length ? (
          <Dropdown options={tags.map((t) => ({ id: t, value: t }))} selectedId={tags.includes(value) ? value : undefined} placeholder="Choose a published tag" onSelect={(o: { id: string | number }) => set(String(o.id))} aria-label="Tag" />
        ) : (
          <Input value={value} placeholder="Tag name" onChange={(e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value)} aria-label="Tag" />
        )}
      </FormField>
    </SidePanel.Field>
  );
}

export function Note({ children }: { children: ReactNode }) {
  return (
    <SidePanel.Field>
      <Box>
        <Text size="small" secondary>
          {children}
        </Text>
      </Box>
    </SidePanel.Field>
  );
}

export const SPEAKER_OPTIONS = [
  { id: 'site', value: 'As set for the site' },
  { id: 'auto', value: 'When needed' },
  { id: 'on', value: 'On' },
  { id: 'off', value: 'Off' },
];
