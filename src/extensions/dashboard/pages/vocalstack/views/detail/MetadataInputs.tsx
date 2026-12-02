import { useCallback, useEffect, useState } from 'react';
import { Badge, Box, DatePicker, Dropdown, FormField, Input, InputArea, MultiSelect, NumberInput, Text, TextButton, TimeInput, ToggleSwitch } from '@wix/design-system';
import { errorMessage } from '../../lib/client';
import { loadFields, localDate, parseLocal, type Draft, type MetadataField, type MetaValue } from '../../lib/metadata';
import { Stack } from '../../ui';

export function useFields(): { fields: MetadataField[] | null; error: string; reload: () => void } {
  const [fields, setFields] = useState<MetadataField[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback((fresh = false) => {
    setError('');
    loadFields(fresh).then(setFields, (e) => {
      setError(errorMessage(e));
      setFields([]);
    });
  }, []);
  useEffect(() => load(), [load]);
  return { fields, error, reload: () => load(true) };
}

function DateTimeInput({ value, onChange, withTime }: { value: string | null; onChange: (v: string | null) => void; withTime: boolean }) {
  const d = parseLocal(value);
  const dateOnly = Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
  const setDate = (day: Date) => {
    if (!withTime || !d || dateOnly) return onChange(localDate(day));
    const n = new Date(day);
    n.setHours(d.getHours(), d.getMinutes(), 0, 0);
    onChange(n.toISOString());
  };
  const setTime = (t: Date | null) => {
    const base = d ?? new Date();
    if (!t) return onChange(localDate(base));
    const n = new Date(base);
    n.setHours(t.getHours(), t.getMinutes(), 0, 0);
    onChange(n.toISOString());
  };
  return (
    <Box gap="SP2" verticalAlign="middle">
      <Box flexGrow={1} minWidth={0}>
        <DatePicker size="small" width="100%" value={d} onChange={(x: Date) => setDate(x)} clearButton onClear={() => onChange(null)} placeholderText="Pick a date" popoverProps={{ appendTo: 'window' }} />
      </Box>
      {withTime && (
        <Box width="110px" flexShrink={0}>
          <TimeInput size="small" value={d && !dateOnly ? d : null} onChange={({ date }) => setTime(date)} placeholder="Time" disabled={!d} popoverProps={{ appendTo: 'window' }} />
        </Box>
      )}
    </Box>
  );
}

export function MetaInput({ field, value, onChange, error }: { field: MetadataField; value: MetaValue | null; onChange: (v: MetaValue | null) => void; error?: string }) {
  const status = error ? ('error' as const) : undefined;
  const str = typeof value === 'string' ? value : value === null ? '' : String(value);
  switch (field.type) {
    case 'long_text':
      return <InputArea size="small" rows={3} autoGrow maxHeight="240px" value={str} maxLength={10000} onChange={(e) => onChange(e.target.value)} status={status} statusMessage={error} />;
    case 'number':
      return <NumberInput size="small" value={typeof value === 'number' ? value : ''} onChange={(v) => onChange(v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v))} status={status} statusMessage={error} />;
    case 'boolean':
      return (
        <Box gap="SP2" verticalAlign="middle">
          <ToggleSwitch size="small" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
          <Text size="small" secondary>
            {value === null ? 'Not set' : value ? 'Yes' : 'No'}
          </Text>
          {value !== null && (
            <TextButton size="tiny" skin="dark" onClick={() => onChange(null)}>
              Clear
            </TextButton>
          )}
        </Box>
      );
    case 'date':
    case 'datetime':
      return (
        <Box direction="vertical" gap="SP1">
          <DateTimeInput value={typeof value === 'string' ? value : null} onChange={onChange} withTime={field.type === 'datetime'} />
          {error && (
            <Text size="tiny" skin="error">
              {error}
            </Text>
          )}
        </Box>
      );
    case 'choice':
      return (
        <Dropdown
          size="small"
          placeholder="Not set"
          options={[{ id: '', value: 'Not set' }, ...(field.options ?? []).map((o) => ({ id: o, value: o }))]}
          selectedId={str}
          onSelect={(o) => onChange(String(o.id) || null)}
          status={status}
          statusMessage={error}
          popoverProps={{ appendTo: 'window' }}
        />
      );
    case 'multi_choice': {
      const picked = Array.isArray(value) ? value : [];
      return (
        <MultiSelect
          size="small"
          mode="select"
          placeholder={picked.length ? '' : 'Pick choices'}
          tags={picked.map((p) => ({ id: p, label: p }))}
          options={(field.options ?? []).filter((o) => !picked.includes(o)).map((o) => ({ id: o, value: o }))}
          onSelect={(o) => onChange([...picked, String(o.id)])}
          onRemoveTag={(id) => onChange(picked.filter((p) => p !== String(id)))}
          status={status}
          statusMessage={error}
          popoverProps={{ appendTo: 'window' }}
        />
      );
    }
    case 'link':
      return <Input size="small" type="url" value={str} placeholder="https://" maxLength={2000} onChange={(e) => onChange(e.target.value)} status={status} statusMessage={error} />;
    default:
      return <Input size="small" value={str} maxLength={500} onChange={(e) => onChange(e.target.value)} status={status} statusMessage={error} />;
  }
}

export function MetadataForm({ fields, draft, onChange, errors }: { fields: MetadataField[]; draft: Draft; onChange: (d: Draft) => void; errors: Record<string, string> }) {
  return (
    <Stack gap="SP3">
      {fields.map((f) => (
        <FormField
          key={f.key}
          label={f.label}
          suffix={
            f.public ? (
              <Badge size="tiny" skin="neutral" uppercase={false}>
                Public
              </Badge>
            ) : undefined
          }
        >
          <MetaInput field={f} value={draft[f.key] ?? null} error={errors[f.key]} onChange={(v) => onChange({ ...draft, [f.key]: v })} />
        </FormField>
      ))}
    </Stack>
  );
}
