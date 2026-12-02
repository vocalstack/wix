import { useState, type ReactNode } from 'react';
import { Badge, Box, Button, FormField, Input, Loader, SectionHelper, Text, Tooltip } from '@wix/design-system';
import type { StatusChip } from './lib/format';

export function ErrorBox({ error, onClose }: { error?: string | null; onClose?: () => void }) {
  if (!error) return null;
  return (
    <SectionHelper appearance="danger" showCloseButton={Boolean(onClose)} onClose={onClose} fullWidth>
      {error}
    </SectionHelper>
  );
}

export function Note({ children, appearance = 'standard', title }: { children: ReactNode; appearance?: 'standard' | 'warning' | 'success' | 'preview' | 'danger'; title?: string }) {
  return (
    <SectionHelper appearance={appearance} title={title} fullWidth>
      {children}
    </SectionHelper>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return (
    <Text size="small" secondary>
      {children}
    </Text>
  );
}

export function Spinner() {
  return (
    <Box align="center" padding="SP4">
      <Loader size="small" />
    </Box>
  );
}

export function StatusBadge({ chip }: { chip: StatusChip }) {
  if (!chip) return null;
  return (
    <Badge size="small" skin={chip.skin} uppercase={false}>
      {chip.label}
    </Badge>
  );
}

export function CopyField({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const t = document.createElement('textarea');
      t.value = value;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <FormField label={label} infoContent={hint}>
      <Box gap="SP2" verticalAlign="middle">
        <Box flexGrow={1}>
          <Input value={value} readOnly onFocus={(e) => e.currentTarget.select()} />
        </Box>
        <Button priority="secondary" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </Box>
    </FormField>
  );
}

export function Hint({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <Tooltip content={content} inline>
      <span>{children}</span>
    </Tooltip>
  );
}

export function Row({ children, gap = 'SP2' }: { children: ReactNode; gap?: string }) {
  return (
    <Box gap={gap} verticalAlign="middle" align="left" style={{ flexWrap: 'wrap' }}>
      {children}
    </Box>
  );
}

export function Stack({ children, gap = 'SP4' }: { children: ReactNode; gap?: string }) {
  return (
    <Box direction="vertical" gap={gap}>
      {children}
    </Box>
  );
}
