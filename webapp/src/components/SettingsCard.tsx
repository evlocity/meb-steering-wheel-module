import { useState } from 'react';
import { Alert, Box, Button, CloseButton, Dialog, Flex, NativeSelect, Portal, Text } from '@chakra-ui/react';
import { RotateCcw, Save } from 'lucide-react';
import { CPU_SPEEDS } from '../console/lin';
import { useConsole } from '../useConsole';
import { ModeSetting } from './ModeSetting';
import { Panel } from './Panel';
import { t } from '../i18n';

const DEFAULT_CPU = 48; // what the firmware runs at without a saved speed
const LIN_WIRINGS = ['normal', 'swapped'];
export function SettingsCard() {
  return (
    <Panel title={t.settings.title}>
      <ModeSetting />
      <Box borderTopWidth="1px" mt="4" pt="4">
        <CpuSetting />
      </Box>
      <Box borderTopWidth="1px" mt="4" pt="4">
        <LinSetting />
      </Box>
      <Box borderTopWidth="1px" mt="4" pt="4">
        <RestartSetting />
      </Box>
    </Panel>
  );
}

function CpuSetting() {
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
    <>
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
    </>
  );
}

// Works like the processor speed: saved on its own, then a restart. Always shown; hardware B
// can't swap, so there it is disabled.
function LinSetting() {
  const s = useConsole();
  const [picked, setPicked] = useState<{ lin: string; board: string | null } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const pick = picked && picked.board === s.lin ? picked.lin : null;
  const lin = pick ?? s.lin ?? 'normal';
  const hardwareB = s.hardware === 'B';
  const canSave = !!s.link && !!s.mode && !s.restarting && s.lin != null && !hardwareB;
  const toLin = s.restarting && 'lin' in s.restarting ? s.restarting.lin : null;
  // The status block ends with the settings line: no lin line by then means older firmware.
  const noLin = !!s.link && s.settingsSaved !== null && s.lin == null;
  const changed = s.lin != null && lin !== s.lin;

  return (
    <>
      <Flex align="center" gap="3" wrap="wrap">
        <Box flex="1" minW="48">
          <Text fontWeight="semibold">{t.lin.title}</Text>
          <Text color="gray.500" textStyle="xs" mt="0.5">
            {hardwareB ? t.lin.hardwareB : noLin ? t.lin.notSupported : t.lin.hint}
          </Text>
        </Box>
        <Flex gap="2" align="center">
          <NativeSelect.Root size="sm" width="32" disabled={!canSave}>
            <NativeSelect.Field
              aria-label={t.lin.title}
              value={hardwareB ? 'normal' : lin}
              onChange={(e) => setPicked({ lin: e.currentTarget.value, board: s.lin })}
            >
              {LIN_WIRINGS.map((w) => (
                <option key={w} value={w}>
                  {t.lin.option[w]}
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
            loading={toLin != null}
            loadingText={t.settings.restarting}
            onClick={() => setConfirmOpen(true)}
          >
            <Save /> {t.lin.save}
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
                <Dialog.Title>{t.lin.confirmTitle(lin)}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Text>{t.lin.descriptions[lin] ?? ''}</Text>
                <Alert.Root status="warning" mt="3" size="sm">
                  <Alert.Indicator />
                  <Alert.Description>{t.lin.confirmNote}</Alert.Description>
                </Alert.Root>
              </Dialog.Body>
              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline">{t.modeCard.cancel}</Button>
                </Dialog.ActionTrigger>
                <Button
                  colorPalette="blue"
                  onClick={() => {
                    void s.send('lin ' + lin);
                    setConfirmOpen(false);
                  }}
                >
                  {t.lin.save}
                </Button>
              </Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </>
  );
}

function RestartSetting() {
  const s = useConsole();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const canRestart = !!s.link && !!s.mode && !s.restarting;
  const resetting = !!s.restarting && 'reset' in s.restarting;

  return (
    <>
      <Flex align="center" gap="3" wrap="wrap">
        <Box flex="1" minW="48">
          <Text fontWeight="semibold">{t.restart.title}</Text>
          <Text color="gray.500" textStyle="xs" mt="0.5">
            {t.restart.hint}
          </Text>
        </Box>
        <Button
          size="sm"
          variant="outline"
          disabled={!canRestart}
          loading={resetting}
          loadingText={t.settings.restarting}
          onClick={() => setConfirmOpen(true)}
        >
          <RotateCcw /> {t.restart.button}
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
                <Dialog.Title>{t.restart.confirmTitle}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Text>{t.restart.confirmText}</Text>
                {(s.settingsSaved === false || s.mode === 'carsim') && (
                  <Alert.Root status="warning" mt="3" size="sm">
                    <Alert.Indicator />
                    <Alert.Description>
                      {s.settingsSaved === false && <Text>{t.restart.unsavedNote}</Text>}
                      {s.mode === 'carsim' && <Text>{t.restart.carsimNote}</Text>}
                    </Alert.Description>
                  </Alert.Root>
                )}
              </Dialog.Body>
              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline">{t.modeCard.cancel}</Button>
                </Dialog.ActionTrigger>
                <Button
                  colorPalette="blue"
                  onClick={() => {
                    void s.send('restart');
                    setConfirmOpen(false);
                  }}
                >
                  {t.restart.button}
                </Button>
              </Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </>
  );
}
