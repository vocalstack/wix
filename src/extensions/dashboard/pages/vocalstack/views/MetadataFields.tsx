import { useState } from 'react';
import { Badge, Box, Button, Card, Cell, Dropdown, FormField, IconButton, Input, InputArea, Layout, Table, Text, TextButton, ToggleSwitch } from '@wix/design-system';
import { Add, Delete, Edit } from '@wix/wix-ui-icons-common/lazy';
import { confirm, errorMessage, toast } from '../lib/client';
import { createField, deleteField, isChoice, keyFromLabel, typeLabel, TYPE_OPTIONS, updateField, validKey, type FieldType, type MetadataField } from '../lib/metadata';
import { ErrorBox, Muted, Section, Spinner, Stack } from '../ui';
import { useFields } from './detail/MetadataInputs';

type Form = { id: string; system: boolean; label: string; key: string; keyTouched: boolean; type: FieldType; options: string; public: boolean };

const BLANK: Form = { id: '', system: false, label: '', key: '', keyTouched: false, type: 'text', options: '', public: false };

function optionsOf(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split('\n')) {
    const o = line.trim().slice(0, 100);
    if (o && !out.some((x) => x.toLowerCase() === o.toLowerCase())) out.push(o);
  }
  return out;
}

function FieldForm({ form, setForm, onSave, onCancel, busy, error, original }: { form: Form; setForm: (f: Form) => void; onSave: () => void; onCancel: () => void; busy: boolean; error: string; original: MetadataField | null }) {
  const adding = !form.id;
  const keyBad = adding && form.key !== '' && !validKey(form.key);
  const dropped = original && isChoice(original.type) ? (original.options ?? []).filter((o) => !optionsOf(form.options).includes(o)) : [];
  return (
    <Stack gap="SP4">
      <Text weight="bold">{adding ? 'New field' : form.system ? `${form.label} (built in)` : `Edit ${original?.label ?? 'field'}`}</Text>
      {!form.system && (
        <Layout gap="16px">
          <Cell span={adding ? 4 : 6}>
            <FormField label="Label" required>
              <Input value={form.label} maxLength={60} autoFocus onChange={(e) => setForm({ ...form, label: e.target.value, key: adding && !form.keyTouched ? keyFromLabel(e.target.value) : form.key })} placeholder="Such as Preacher" />
            </FormField>
          </Cell>
          {adding && (
            <Cell span={4}>
              <FormField label="Key" infoContent="The name used in the API, filters and the CMS. Letters, digits and _, starting with a letter. It cannot be changed later.">
                <Input value={form.key} maxLength={40} status={keyBad ? 'error' : undefined} statusMessage={keyBad ? 'Letters, digits and _, starting with a letter.' : undefined} onChange={(e) => setForm({ ...form, key: e.target.value, keyTouched: true })} />
              </FormField>
            </Cell>
          )}
          <Cell span={adding ? 4 : 6}>
            <FormField label="Type">
              <Dropdown options={TYPE_OPTIONS} selectedId={form.type} onSelect={(o) => setForm({ ...form, type: o.id as FieldType })} popoverProps={{ appendTo: 'window' }} />
            </FormField>
          </Cell>
        </Layout>
      )}
      {!form.system && isChoice(form.type) && (
        <FormField label="Choices" statusMessage="One per line.">
          <InputArea rows={4} value={form.options} onChange={(e) => setForm({ ...form, options: e.target.value })} />
        </FormField>
      )}
      {dropped.length > 0 && <Muted>Taken off every transcription that has it: {dropped.join(', ')}</Muted>}
      <Box gap="SP3" verticalAlign="middle">
        <ToggleSwitch checked={form.public} onChange={(e) => setForm({ ...form, public: e.target.checked })} />
        <Box direction="vertical">
          <Text>Public</Text>
          <Muted>Shown to listeners, copied to the CMS and shown by widgets. Off keeps it private to you.</Muted>
        </Box>
      </Box>
      {!adding && original && original.type !== form.type && <Muted>Changing the type keeps the values only where they fit the new type; VocalStack refuses a change that would lose them.</Muted>}
      <ErrorBox error={error} />
      <Box gap="SP2" align="right" verticalAlign="middle">
        <TextButton skin="dark" onClick={onCancel} disabled={busy}>
          Cancel
        </TextButton>
        <Button size="small" onClick={onSave} disabled={busy || (!form.system && !form.label.trim()) || keyBad || (isChoice(form.type) && !optionsOf(form.options).length)}>
          {busy ? 'Saving…' : adding ? 'Add field' : 'Save field'}
        </Button>
      </Box>
    </Stack>
  );
}

export default function MetadataFields() {
  const { fields, error: loadError, reload } = useFields();
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const original = form?.id ? fields?.find((f) => f.id === form.id) ?? null : null;

  const edit = (f: MetadataField) => {
    setError('');
    setForm({ id: f.id, system: f.system, label: f.label, key: f.key, keyTouched: true, type: f.type, options: (f.options ?? []).join('\n'), public: f.public });
  };

  const save = async () => {
    if (!form) return;
    setBusy('form');
    setError('');
    try {
      if (!form.id) {
        await createField({ label: form.label.trim(), ...(form.key.trim() ? { key: form.key.trim() } : {}), type: form.type, ...(isChoice(form.type) ? { options: optionsOf(form.options) } : {}), public: form.public });
        toast('Field added.');
      } else if (form.system) {
        await updateField(form.id, { public: form.public });
        toast('Field saved.');
      } else {
        const body: Parameters<typeof updateField>[1] = { public: form.public };
        if (form.label.trim() !== original?.label) body.label = form.label.trim();
        if (form.type !== original?.type) body.type = form.type;
        if (isChoice(form.type)) body.options = optionsOf(form.options);
        await updateField(form.id, body);
        toast('Field saved.');
      }
      setForm(null);
      reload();
    } catch (e) {
      const code = (e as { code?: string }).code;
      setError(code === 'conflict' ? 'This workspace already has a field with that key. Pick another key.' : code === 'forbidden' ? 'The key this site is connected with cannot change fields. Connect with a key that reaches the whole workspace.' : errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const togglePublic = async (f: MetadataField, on: boolean) => {
    setBusy(f.id);
    setError('');
    try {
      await updateField(f.id, { public: on });
      reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const remove = async (f: MetadataField) => {
    const ok = await confirm(`Delete ${f.label}?`, `The field and its value on every transcription in this VocalStack workspace are deleted. This cannot be undone.`, 'Delete field');
    if (!ok) return;
    setBusy(f.id);
    setError('');
    try {
      await deleteField(f.id);
      toast('Field deleted.');
      if (form?.id === f.id) setForm(null);
      reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const columns = [
    {
      title: 'Field',
      render: (f: MetadataField) => (
        <Box direction="vertical" gap="SP1" minWidth={0}>
          <Box gap="SP2" verticalAlign="middle">
            <Text size="small" weight="normal" ellipsis>
              {f.label}
            </Text>
            {f.system && (
              <Badge size="tiny" skin="neutral" uppercase={false}>
                Built in
              </Badge>
            )}
          </Box>
          <Text size="tiny" secondary ellipsis>
            {f.key}
            {isChoice(f.type) && f.options?.length ? ` · ${f.options.join(', ')}` : ''}
          </Text>
        </Box>
      ),
    },
    { title: 'Type', width: '130px', render: (f: MetadataField) => <Muted>{typeLabel(f.type)}</Muted> },
    {
      title: 'Public',
      width: '80px',
      render: (f: MetadataField) => (
        <div onClick={(e) => e.stopPropagation()}>
          <ToggleSwitch size="small" checked={f.public} disabled={Boolean(busy)} onChange={(e) => void togglePublic(f, e.target.checked)} />
        </div>
      ),
    },
    {
      title: '',
      width: '90px',
      render: (f: MetadataField) => (
        <Box gap="SP1" align="right" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
          <IconButton size="small" priority="tertiary" ariaLabel={`Edit ${f.label}`} onClick={() => edit(f)} disabled={Boolean(busy)}>
            <Edit />
          </IconButton>
          {!f.system && (
            <IconButton size="small" priority="tertiary" skin="destructive" ariaLabel={`Delete ${f.label}`} onClick={() => void remove(f)} disabled={Boolean(busy)}>
              <Delete />
            </IconButton>
          )}
        </Box>
      ),
    },
  ];

  return (
    <div id="metadata-fields">
      <Section
        title="Metadata fields"
        subtitle="The details every transcription in this VocalStack workspace can have. Public fields are shown to listeners, in the CMS and in widgets; the others stay private to you. Changes here are saved at once."
        suffix={
          <Button size="small" priority="secondary" prefixIcon={<Add />} onClick={() => (setError(''), setForm({ ...BLANK }))} disabled={Boolean(form) || fields === null}>
            Add field
          </Button>
        }
        flush
      >
        {form && (
          <>
            <Card.Content>
              <FieldForm form={form} setForm={setForm} onSave={() => void save()} onCancel={() => (setForm(null), setError(''))} busy={busy === 'form'} error={error} original={original} />
            </Card.Content>
            <Card.Divider />
          </>
        )}
        {!form && (error || loadError) && (
          <Card.Content>
            <ErrorBox error={error || loadError} onClose={error ? () => setError('') : undefined} />
          </Card.Content>
        )}
        {fields === null ? (
          <Spinner />
        ) : fields.length ? (
          <Table data={fields} columns={columns} rowVerticalPadding="small" onRowClick={(f: MetadataField) => !busy && !form && edit(f)}>
            <Table.Content />
          </Table>
        ) : null}
      </Section>
    </div>
  );
}
