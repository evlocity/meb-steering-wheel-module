import { useState } from 'react';
import { Badge, Button, CloseButton, Dialog, Heading, Portal, SimpleGrid, Text } from '@chakra-ui/react';
import { MODES, isBench, type Mode } from '../console/lin';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';

export function ModeCard() {
  const s = useConsole();
  const [confirm, setConfirm] = useState<Mode | null>(null);
  const current = MODES.find((m) => m.id === s.mode);
  const canSwitch = !!s.link && !!s.mode && !s.restarting;

  const pick = (m: Mode) => {
    if (m === s.mode) return;
    if (isBench(m)) setConfirm(m);
    else void s.send('mode ' + m);
  };

  const stopped = s.benchState?.startsWith('stopped');
  return (
    <Panel
      title="Mode"
      right={
        isBench(s.mode) && s.benchState ? (
          <Badge colorPalette={stopped ? 'red' : 'orange'} variant="subtle">
            bench master: {s.benchState}
          </Badge>
        ) : null
      }
    >
      <Heading size="2xl" lineHeight="short">
        {s.restarting ? `Switching to ${s.restarting}…` : (s.mode ?? '–')}
      </Heading>
      <Text textStyle="sm" color="fg.muted" mt="1">
        {current?.description ?? (s.link ? 'Waiting for the board to report its mode…' : 'Connect the board to see its mode.')}
      </Text>
      <SimpleGrid columns={{ base: 2, sm: 4 }} gap="2" mt="4">
        {MODES.map((m) => {
          const active = m.id === s.mode;
          return (
            <Button
              key={m.id}
              variant={active ? 'subtle' : 'outline'}
              colorPalette={active ? 'blue' : 'gray'}
              borderColor={active ? 'blue.400' : undefined}
              h="auto"
              py="2.5"
              px="3"
              flexDirection="column"
              alignItems="flex-start"
              textAlign="left"
              whiteSpace="normal"
              gap="0.5"
              aria-pressed={active}
              disabled={!canSwitch}
              onClick={() => pick(m.id)}
            >
              <Text fontWeight="semibold">{m.title}</Text>
              <Text textStyle="xs" fontWeight="normal" color={active ? 'blue.700' : 'fg.muted'}>
                {m.short}
              </Text>
            </Button>
          );
        })}
      </SimpleGrid>

      <Dialog.Root role="alertdialog" open={!!confirm} onOpenChange={(e) => !e.open && setConfirm(null)} placement="center">
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content>
              <Dialog.Header>
                <Dialog.Title>Switch to {MODES.find((m) => m.id === confirm)?.title}?</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Text>
                  In a bench mode the board is the LIN master itself. Use it on the bench only, and switch back to{' '}
                  <b>Bridge</b> or <b>Sniff</b> before installing the board in the car.
                </Text>
                <Text mt="3" color="fg.muted" textStyle="sm">
                  The board saves the mode and restarts. The setting survives power cycles and firmware updates.
                </Text>
              </Dialog.Body>
              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline">Cancel</Button>
                </Dialog.ActionTrigger>
                <Button
                  colorPalette="orange"
                  onClick={() => {
                    if (confirm) void s.send('mode ' + confirm);
                    setConfirm(null);
                  }}
                >
                  Switch to {MODES.find((m) => m.id === confirm)?.title}
                </Button>
              </Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </Panel>
  );
}
