import { createContext, useContext, useState, type ReactElement, type ReactNode } from 'react';
import { Badge, Box, Breadcrumbs, Button, Card, FormField, Input, Loader, Page, SectionHelper, Text, Tooltip } from '@wix/design-system';
import type { StatusChip } from './lib/format';
import { useNav } from './nav';

export const APP_SUBTITLE = 'Transcribe your site’s audio and video, and broadcast live transcripts in any language.';

export type Shell = { sections: ReactElement | null; notice: ReactNode };

export const ShellContext = createContext<Shell>({ sections: null, notice: null });

export type Crumb = { label: string; to?: string };

export function Screen({ title = 'VocalStack', subtitle, crumbs, back, actions, tabs, children }: { title?: ReactNode; subtitle?: ReactNode; crumbs?: Crumb[]; back?: string; actions?: ReactNode; tabs?: ReactElement | null; children: ReactNode }) {
  const { go } = useNav();
  const shell = useContext(ShellContext);
  const tail = tabs ?? (crumbs || back ? null : shell.sections);
  return (
    <Page height="100vh">
      <Page.Header
        title={title}
        subtitle={subtitle ?? (crumbs || back ? undefined : APP_SUBTITLE)}
        breadcrumbs={
          crumbs ? (
            <Breadcrumbs
              items={crumbs.map((c, i) => ({ id: String(i), value: c.label }))}
              activeId={String(crumbs.length - 1)}
              onClick={(item) => {
                const to = crumbs[Number(item.id)]?.to;
                if (to) go(to);
              }}
            />
          ) : undefined
        }
        showBackButton={Boolean(back)}
        onBackClicked={back ? () => go(back) : undefined}
        actionsBar={
          actions ? (
            <Box gap="SP2" verticalAlign="middle">
              {actions}
            </Box>
          ) : undefined
        }
      />
      {tail ? <Page.Tail>{tail}</Page.Tail> : null}
      <Page.Content>
        <Box direction="vertical" gap="SP6">
          {shell.notice}
          {children}
        </Box>
      </Page.Content>
    </Page>
  );
}

export function Section({ title, subtitle, suffix, children, flush = false }: { title: ReactNode; subtitle?: ReactNode; suffix?: ReactNode; children?: ReactNode; flush?: boolean }) {
  return (
    <Card>
      <Card.Header title={title} subtitle={subtitle} suffix={suffix} />
      {children ? <Card.Divider /> : null}
      {children ? flush ? children : <Card.Content>{children}</Card.Content> : null}
    </Card>
  );
}

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Box direction="vertical" gap="SP1" minWidth={0}>
      <Text size="small" secondary>
        {label}
      </Text>
      <Box minWidth={0}>{typeof children === 'string' ? <Text size="small">{children}</Text> : children}</Box>
    </Box>
  );
}

export function Actions({ children }: { children: ReactNode }) {
  return (
    <Box gap="SP2" verticalAlign="middle" align="right" paddingTop="SP2">
      {children}
    </Box>
  );
}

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
    <Box align="center" padding="SP6">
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
        <Box flexGrow={1} minWidth={0}>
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

export function host(url: string | null | undefined): string {
  if (!url) return '';
  try {
    return new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
