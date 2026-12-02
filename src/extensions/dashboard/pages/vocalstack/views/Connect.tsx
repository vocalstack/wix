import { useState } from 'react';
import { Box, Button, Card, Cell, FormField, Heading, Input, Layout, Text, TextButton } from '@wix/design-system';
import { api, errorMessage, toast } from '../lib/client';
import { startConnect } from '../lib/connect';
import { useNav } from '../nav';
import { ErrorBox, Muted, Note, Screen, Stack } from '../ui';

export default function Connect({ onConnected, keyLost = false }: { onConnected: () => void; keyLost?: boolean }) {
  const { pageId } = useNav();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [key, setKey] = useState('');

  const connect = async () => {
    setBusy('connect');
    setError('');
    try {
      const where = await startConnect(pageId);
      if (where === 'popup') setWaiting(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  const paste = async () => {
    setBusy('paste');
    setError('');
    try {
      await api('key', { body: { apiKey: key.trim() } });
      toast('VocalStack is connected.');
      setKey('');
      onConnected();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy('');
    }
  };

  return (
    <Screen>
      <Layout>
        <Cell span={8}>
          <Card>
            <Card.Content>
              <Box direction="vertical" gap="SP5">
                <Heading size="medium">Connect VocalStack</Heading>
                <Text>
                  VocalStack transcribes the audio and video on this site, tells speakers apart, translates, writes summaries and runs live broadcasts. Sign in to VocalStack and pick the workspace this site should use: everything the site transcribes
                  is saved and billed there.
                </Text>
                {keyLost && (
                  <Note title="Connect again">
                    <Text size="small">This site was connected to VocalStack, but its saved key can no longer be read. Connect again to keep transcribing. The widgets stay off until you do.</Text>
                  </Note>
                )}
                <ErrorBox error={error} onClose={() => setError('')} />
                {waiting && (
                  <Note title="Finish in the new tab">
                    <Stack gap="SP2">
                      <Text size="small">Sign in to VocalStack in the tab that opened and pick a workspace. Then come back here.</Text>
                      <Box>
                        <Button size="small" priority="secondary" onClick={onConnected}>
                          I have connected
                        </Button>
                      </Box>
                    </Stack>
                  </Note>
                )}
                <Box gap="SP3" verticalAlign="middle">
                  <Button onClick={connect} disabled={Boolean(busy)}>
                    {busy === 'connect' ? 'Opening VocalStack…' : 'Connect VocalStack'}
                  </Button>
                  {!pasting && <TextButton onClick={() => setPasting(true)}>Paste an API key instead</TextButton>}
                </Box>
                {pasting && (
                  <Stack gap="SP2">
                    <FormField label="API key" statusMessage="Make one in VocalStack under Developers, API keys.">
                      <Input value={key} onChange={(e) => setKey(e.target.value)} placeholder="vs_key_…" type="password" autocomplete="off" />
                    </FormField>
                    <Box gap="SP2">
                      <Button onClick={paste} disabled={!key.trim() || Boolean(busy)}>
                        {busy === 'paste' ? 'Checking…' : 'Save key'}
                      </Button>
                      <TextButton onClick={() => setPasting(false)}>Cancel</TextButton>
                    </Box>
                  </Stack>
                )}
                <Muted>The key stays on Wix’s servers for this site. Visitors never see it.</Muted>
              </Box>
            </Card.Content>
          </Card>
        </Cell>
      </Layout>
    </Screen>
  );
}
