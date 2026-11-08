import { useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Circle,
  CloseButton,
  Code,
  Dialog,
  Flex,
  List,
  Portal,
  Spinner,
  Stack,
  Text,
} from '@chakra-ui/react';
import { CircleCheck, Cpu, FileUp, HardDrive, TriangleAlert } from 'lucide-react';
import { demo } from '../console/demo';
import { restartIntoBootloader } from '../console/serial';
import { parseUf2, type Uf2Info } from '../console/uf2';
import { useConsole } from '../useConsole';

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <Flex gap="3" align="flex-start">
      <Circle size="7" flexShrink="0" bg={done ? 'green.500' : 'gray.100'} color={done ? 'white' : 'gray.700'} fontWeight="semibold" textStyle="sm">
        {done ? <CircleCheck size={16} /> : n}
      </Circle>
      <Box flex="1" minW="0">
        <Text fontWeight="semibold" mb="1.5">
          {title}
        </Text>
        {children}
      </Box>
    </Flex>
  );
}

function FileSummary({ f }: { f: Uf2Info }) {
  const kb = (f.bytes.length / 1024).toFixed(0);
  return (
    <Box mt="2" p="3" bg="gray.50" borderRadius="md" borderWidth="1px" textStyle="sm">
      <Text fontWeight="medium" wordBreak="break-all">
        {f.fileName}
      </Text>
      <Text color="fg.muted" textStyle="xs">
        {kb} KB · {f.blocks} blocks
        {f.blocks ? ` · flash 0x${f.start.toString(16)}–0x${f.end.toString(16)}` : ''}
      </Text>
      {f.errors.length > 0 ? (
        <Alert.Root status="error" mt="2" size="sm">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>This file can't be used</Alert.Title>
            <Alert.Description>
              <List.Root ps="4">
                {f.errors.map((e) => (
                  <List.Item key={e}>{e}</List.Item>
                ))}
              </List.Root>
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
      ) : (
        <Stack gap="1" mt="2">
          <Flex gap="2" align="center" color="green.700">
            <CircleCheck size={14} /> RP2040 firmware
          </Flex>
          {f.isThisProject ? (
            <Flex gap="2" align="center" color="green.700">
              <CircleCheck size={14} /> This project's firmware (lin_light_bridge)
            </Flex>
          ) : (
            <Flex gap="2" align="center" color="orange.600">
              <TriangleAlert size={14} /> Not this project's firmware: it doesn't contain the name lin_light_bridge.
            </Flex>
          )}
          {f.touchesModeSector && (
            <Flex gap="2" align="center" color="orange.600">
              <TriangleAlert size={14} /> It overwrites the last flash sector, so the stored mode is lost (the board
              starts in bridge).
            </Flex>
          )}
        </Stack>
      )}
    </Box>
  );
}

type Phase = 'idle' | 'writing' | 'written' | 'error';

export function FirmwareDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const s = useConsole();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<Uf2Info | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [error, setError] = useState<string | null>(null);
  const [writtenAt, setWrittenAt] = useState(0);
  const [demoFlow, setDemoFlow] = useState(false);

  const fileOk = !!file && file.errors.length === 0;
  const canSave = typeof window !== 'undefined' && 'showSaveFilePicker' in window;
  const back = writtenAt > 0 && !!s.link && s.connectedAt >= writtenAt && !!s.mode;

  async function chooseFile(f: File | undefined) {
    if (!f) return;
    setFile(parseUf2(f.name, await f.arrayBuffer()));
    setPhase('idle');
    setError(null);
    setWrittenAt(0);
  }

  async function restart() {
    setError(null);
    if (s.link?.kind === 'demo') {
      setDemoFlow(true);
      demo.enterUpdateMode();
      return;
    }
    setDemoFlow(false);
    await restartIntoBootloader();
  }

  async function copy() {
    if (!file) return;
    setError(null);
    if (demoFlow) {
      setPhase('written');
      setWrittenAt(Date.now());
      demo.finishUpdate();
      return;
    }
    let handle: FileSystemFileHandle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: 'lin_light_bridge.uf2',
        types: [{ description: 'UF2 firmware', accept: { 'application/octet-stream': ['.uf2'] } }],
      });
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') {
        setError(`The browser can't save there: ${(e as Error).message}. Drag the file onto the RPI-RP2 drive instead.`);
        setPhase('error');
      }
      return;
    }
    setPhase('writing');
    try {
      const w = await handle.createWritable();
      await w.write(file.bytes);
      try {
        await w.close();
      } catch {
        // The board restarts as soon as it has the last block, which can make the final rename fail.
      }
      setWrittenAt(Date.now());
      setPhase('written');
    } catch (e) {
      setError(`Writing failed: ${(e as Error).message}. Drag the file onto the RPI-RP2 drive instead.`);
      setPhase('error');
    }
  }

  const connected = !!s.link;
  const inUpdate = s.updating || demoFlow;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => {
        if (!e.open && back) {
          setPhase('idle');
          setWrittenAt(0);
          setDemoFlow(false);
        }
        onOpenChange(e.open);
      }}
      size="lg"
      placement="center"
      scrollBehavior="inside"
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <Dialog.Header>
              <Dialog.Title>
                <Flex gap="2" align="center">
                  <Cpu size={20} /> Firmware update
                </Flex>
              </Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Text color="fg.muted" textStyle="sm" mb="5">
                Copies a new firmware file to the RP2040-Zero over USB. The stored mode is kept. While the board is in
                update mode its bypass is closed, so the buttons keep working (without backlight).
              </Text>
              <Stack gap="5">
                <Step n={1} title="Choose the firmware file" done={fileOk}>
                  <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
                    <FileUp /> Choose .uf2 file
                  </Button>
                  <input
                    ref={input}
                    type="file"
                    accept=".uf2"
                    hidden
                    onChange={(e) => {
                      void chooseFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                  <Text textStyle="xs" color="fg.muted" mt="1.5">
                    The build writes it to <Code size="sm">firmware/build/lin_light_bridge.uf2</Code>.
                  </Text>
                  {file && <FileSummary f={file} />}
                </Step>

                <Step n={2} title="Put the board in update mode" done={inUpdate || back}>
                  {connected ? (
                    <>
                      <Button size="sm" variant="outline" onClick={() => void restart()}>
                        Restart board into update mode
                      </Button>
                      <Text textStyle="xs" color="fg.muted" mt="1.5">
                        The board leaves the serial port and shows up as a USB drive named <b>RPI-RP2</b>.
                      </Text>
                    </>
                  ) : inUpdate ? (
                    <Text textStyle="sm">The board is in update mode: a drive named RPI-RP2 should be visible.</Text>
                  ) : (
                    <Text textStyle="sm">
                      Connect the board first and use the button here, or hold the <b>BOOT</b> button on the
                      RP2040-Zero while plugging in USB. Either way a drive named <b>RPI-RP2</b> appears.
                    </Text>
                  )}
                </Step>

                <Step n={3} title="Copy the firmware to the board" done={phase === 'written'}>
                  {(canSave || demoFlow) && (
                    <Button
                      size="sm"
                      colorPalette="blue"
                      disabled={!fileOk || (demoFlow && !inUpdate)}
                      loading={phase === 'writing'}
                      loadingText="Writing…"
                      onClick={() => void copy()}
                    >
                      <HardDrive /> {demoFlow ? 'Copy (simulated)' : 'Save to the RPI-RP2 drive…'}
                    </Button>
                  )}
                  <Text textStyle="xs" color="fg.muted" mt="1.5">
                    {canSave
                      ? 'In the save dialog, open the RPI-RP2 drive and click Save. If the browser refuses to save there, drag the .uf2 file onto the RPI-RP2 drive in File Explorer instead. That works the same.'
                      : 'Drag the .uf2 file onto the RPI-RP2 drive in File Explorer.'}
                  </Text>
                  {error && (
                    <Alert.Root status="error" mt="2" size="sm">
                      <Alert.Indicator />
                      <Alert.Description>{error}</Alert.Description>
                    </Alert.Root>
                  )}
                </Step>

                <Step n={4} title="The board restarts with the new firmware" done={back}>
                  {back ? (
                    <Text textStyle="sm" color="green.700">
                      The board is back, in {s.mode} mode.
                    </Text>
                  ) : phase === 'written' ? (
                    <Flex gap="2" align="center" textStyle="sm">
                      <Spinner size="sm" /> Waiting for the board to come back…
                    </Flex>
                  ) : (
                    <Text textStyle="sm" color="fg.muted">
                      It restarts by itself once the copy is complete, and this page reconnects.
                    </Text>
                  )}
                </Step>
              </Stack>
            </Dialog.Body>
            <Dialog.Footer>
              <Dialog.ActionTrigger asChild>
                <Button variant="outline">{back ? 'Done' : 'Close'}</Button>
              </Dialog.ActionTrigger>
            </Dialog.Footer>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
