import React, { useEffect, useState, type ReactNode } from 'react';
import { inputs, widget } from '@wix/editor';
import { Box, Dropdown, FillPreview, FormField, Input, SectionHelper, SidePanel, Text, ToggleSwitch, WixDesignSystemProvider } from '@wix/design-system';
import '@wix/design-system/styles.global.css';
import { api } from './core';

export function useProp(name: string, fallback = ''): [string, (v: string) => void] {
  const [value, setValue] = useState(fallback);
  useEffect(() => {
    widget
      .getProp(name)
      .then((v) => setValue(v ?? fallback))
      .catch(() => undefined);
  }, [name]);
  const set = (v: string) => {
    setValue(v);
    widget.setProp(name, v).catch(() => undefined);
  };
  return [value, set];
}

export function Shell({ children, help }: { children: ReactNode; help?: ReactNode }) {
  return (
    <WixDesignSystemProvider>
      <SidePanel width="300" height="100vh">
        <SidePanel.Content noPadding stretchVertically>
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
