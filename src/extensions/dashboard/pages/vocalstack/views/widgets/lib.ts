import { useCallback, useEffect, useState } from 'react';
import { dashboard } from '@wix/dashboard';
import { api, errorMessage } from '../../lib/client';
import type { Setup } from '../../../../../../shared/widgets';

export function useSetups(): { setups: Setup[] | null; error: string; reload: () => Promise<void> } {
  const [setups, setSetups] = useState<Setup[] | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      setSetups((await api<{ setups: Setup[] }>('owner/setups')).setups ?? []);
      setError('');
    } catch (e) {
      setError(errorMessage(e));
      setSetups((x) => x ?? []);
    }
  }, []);
  useEffect(() => {
    void reload();
  }, [reload]);
  return { setups, error, reload };
}

export function editorUrl(): string {
  try {
    return dashboard.getSiteInfo()?.editorUrl ?? '';
  } catch {
    return '';
  }
}

export function openEditor(): boolean {
  const url = editorUrl();
  if (!url) return false;
  window.open(url, '_blank', 'noopener');
  return true;
}

export function thumbnail(widget: string): string {
  try {
    return new URL(`../vocal-stack-${widget}-thumbnail.png`, String(import.meta.url)).href;
  } catch {
    return '';
  }
}
