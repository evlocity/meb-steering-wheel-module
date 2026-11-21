import { useState } from 'react';
import { Box, Button, CloseButton, Dialog, Flex, NativeSelect, Portal, Text } from '@chakra-ui/react';
import { Save } from 'lucide-react';
import { CPU_SPEEDS } from '../console/lin';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';
import { t } from '../i18n';

const DEFAULT_CPU = 48; // what the firmware runs at without a saved speed

export function SettingsCard() {
  const s = useConsole();
  // The speed you picked, until the board reports one again; the select shows the board's otherwise.
  const [picked, setPicked] = useState<{ mhz: number; board: number | null } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const pick = picked && picked.board === s.cpu ? picked.mhz : null;
  const cpu = pick ?? s.cpu ?? DEFAULT_CPU;
  const speeds = s.cpu != null && !CPU_SPEEDS.includes(s.cpu) ? [...CPU_SPEEDS, s.cpu] : CPU_SPEEDS;
  const canSave = !!s.link && !!s.mode && !s.restarting && s.cpu != null;
  const toCpu = s.restarting && 'cpu' in s.restarting ? s.restarting.cpu : null;
  // The status block ends with the settings line: no cpu line by then means older firmware.
  const noCpu = !!s.link && s.settingsSaved !== null && s.cpu == null;
  const changed = s.cpu != null && cpu !== s.cpu;

  const save = () => void s.send('cpu ' + cpu);

  return (
    <Panel title={t.settings.title}>
      <Flex align="center" gap="3" wrap="wrap">
        <Box flex="1" minW="48">
          <Text fontWeight="semibold">{t.cpu.title}</Text>
          <Text color="gray.500" textStyle="xs" mt="0.5">
            {noCpu ? t.cpu.notSupported : t.cpu.hint}
          </Text>
        </Box>
        <Flex gap="2" align="center">
          <NativeSelect.Root size="sm" width="32" disabled={!canSave}>
            <NativeSelect.Field
              aria-label={t.cpu.title}
              value={cpu}
              onChange={(e) => setPicked({ mhz: Number(e.currentTarget.value), board: s.cpu })}
            >
              {speeds.map((mhz) => (
                <option key={mhz} value={mhz}>
                  {t.cpu.option(mhz)}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          <Button
            size="sm"
            colorPalette={changed && canSave ? 'orange' : 'gray'}
            variant={changed && canSave ? 'solid' : 'outline'}
            disabled={!canSave || !changed}
            loading={toCpu != null}
            loadingText={t.settings.restarting}
            onClick={() => (cpu === DEFAULT_CPU ? save() : setConfirmOpen(true))}
          >
            <Save /> {t.cpu.save}
          </Button>
        </Flex>
      </Flex>

      <Dialog.Root
        role="alertdialog"
        open={confirmOpen}
        onOpenChange={(e) => setConfirmOpen(e.open)}
        lazyMount
        unmountOnExit
        placement="center"
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content>
              <Dialog.Header>
                <Dialog.Title>{t.cpu.confirmTitle(cpu)}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Text>{t.cpu.descriptions[cpu] ?? ''}</Text>
                <Text mt="3" color="fg.muted" textStyle="sm" fontStyle="italic">
                  {t.cpu.confirmNote}
                </Text>
              </Dialog.Body>
              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline">{t.modeCard.cancel}</Button>
                </Dialog.ActionTrigger>
                <Button
                  colorPalette="blue"
                  onClick={() => {
                    save();
                    setConfirmOpen(false);
                  }}
                >
                  {t.cpu.save}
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
