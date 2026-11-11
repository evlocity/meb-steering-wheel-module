import { useEffect, useState } from 'react';
import { Box, Button, CloseButton, Dialog, Flex, NativeSelect, Portal, Text } from '@chakra-ui/react';
import { Save } from 'lucide-react';
import { CPU_SPEEDS } from '../console/lin';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';
import { t } from '../i18n';

export function SettingsCard() {
  const s = useConsole();
  const [cpu, setCpu] = useState<number | null>(s.cpu);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const canSave = !!s.link && !!s.mode && !s.restarting && s.cpu != null;
  const toCpu = s.restarting && 'cpu' in s.restarting ? s.restarting.cpu : null;
  // The status block ends with the settings line: no cpu line by then means older firmware.
  const noCpu = !!s.link && s.settingsSaved !== null && s.cpu == null;
  const changed = cpu != null && cpu !== s.cpu;

  useEffect(() => setCpu(s.cpu), [s.cpu]);

  const save = () => {
    if (cpu != null) void s.send('cpu ' + cpu);
  };

  return (
    <Panel title={t.settings.title}>
      <Flex align="center" gap="3" wrap="wrap">
        <Box flex="1" minW="48">
          <Text fontWeight="semibold">{t.cpu.title}</Text>
          <Text color="gray.500" textStyle="xs" mt="0.5">
            {noCpu ? t.cpu.notSupported : t.cpu.hint}
          </Text>
        </Box>
        <NativeSelect.Root size="sm" width="36" disabled={!canSave}>
          <NativeSelect.Field
            aria-label={t.cpu.title}
            value={cpu ?? ''}
            onChange={(e) => setCpu(Number(e.currentTarget.value))}
          >
            {cpu == null && <option value="">–</option>}
            {CPU_SPEEDS.map((mhz) => (
              <option key={mhz} value={mhz}>
                {t.cpu.option(mhz)}
              </option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
      </Flex>
      <Flex justify="flex-end" mt="4">
        <Button
          size="sm"
          colorPalette={changed ? 'orange' : 'gray'}
          variant={changed ? 'solid' : 'outline'}
          disabled={!canSave || !changed}
          loading={toCpu != null}
          loadingText={t.settings.restarting}
          onClick={() => (cpu === 48 ? save() : setConfirmOpen(true))}
        >
          <Save /> {t.settings.save}
        </Button>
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
                <Dialog.Title>{t.cpu.confirmTitle(cpu ?? 0)}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Text>{t.cpu.descriptions[cpu ?? 0] ?? ''}</Text>
                <Text mt="3" color="fg.muted" textStyle="sm" fontStyle="italic">
                  {t.modeCard.confirmNote}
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
                  {t.settings.save}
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
