import { useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  Box,
  Button,
  Circle,
  CloseButton,
  Dialog,
  Flex,
  List,
  Portal,
  Spinner,
  Stack,
  Text,
} from '@chakra-ui/react';
import { CircleCheck, Cpu, FileUp, HardDrive, TriangleAlert } from 'lucide-react';
import { restartIntoBootloader } from '../console/serial';
import { parseUf2, type Uf2Info } from '../console/uf2';
import { useConsole } from '../useConsole';
import { t } from '../i18n';
import { Rich } from '../i18n/Rich';

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <Flex gap="3" align="flex-start">
      <Circle size="7" flexShrink="0" bg={done ? 'green.500' : 'gray.200'} color={done ? 'white' : 'gray.700'} fontWeight="semibold" textStyle="sm">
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
    <Box mt="2" p="3" bg="gray.100" borderRadius="md" borderWidth="1px" textStyle="sm">
      <Text fontWeight="medium" wordBreak="break-all">
        {f.fileName}
      </Text>
      <Text color="fg.muted" textStyle="xs">
        {t.firmware.fileSize(kb, f.blocks)}
        {f.blocks ? t.firmware.flashRange(f.start.toString(16), f.end.toString(16)) : ''}
      </Text>
      {f.errors.length > 0 ? (
        <Alert.Root status="error" mt="2" size="sm">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t.firmware.cantUse}</Alert.Title>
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
            <CircleCheck size={14} /> {t.firmware.isRp2040}
          </Flex>
          {f.isThisProject ? (
            <Flex gap="2" align="center" color="green.700">
              <CircleCheck size={14} /> {t.firmware.isThisProject}
            </Flex>
          ) : (
            <Flex gap="2" align="center" color="orange.600">
              <TriangleAlert size={14} /> {t.firmware.notThisProject}
            </Flex>
          )}
          {f.touchesModeSector && (
            <Flex gap="2" align="center" color="orange.600">
              <TriangleAlert size={14} /> {t.firmware.overwritesSettings}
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
    await restartIntoBootloader();
  }

  async function copy() {
    if (!file) return;
    setError(null);
    let handle: FileSystemFileHandle;
    try {
      handle = await window.showSaveFilePicker({
        suggestedName: 'lin_light_bridge.uf2',
        types: [{ description: t.firmware.pickerDescription, accept: { 'application/octet-stream': ['.uf2'] } }],
      });
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') {
        setError(t.firmware.cantSaveThere((e as Error).message));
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
      setError(t.firmware.writeFailed((e as Error).message));
      setPhase('error');
    }
  }

  const connected = s.link?.kind === 'serial';
  const isDemo = s.link?.kind === 'demo';
  const inUpdate = s.updating;

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => {
        if (!e.open && back) {
          setPhase('idle');
          setWrittenAt(0);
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
                  <Cpu size={20} /> {t.firmware.title}
                </Flex>
              </Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <List.Root ps="5" gap="1" color="fg.muted" textStyle="sm" mb="5">
                {t.firmware.intro.map((line) => (
                  <List.Item key={line}>{line}</List.Item>
                ))}
              </List.Root>
              <Stack gap="5">
                <Step n={1} title={t.firmware.step1} done={fileOk}>
                  <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
                    <FileUp /> {t.firmware.chooseFile}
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
                    <Rich text={t.firmware.buildPath} />
                  </Text>
                  {file && <FileSummary f={file} />}
                </Step>

                <Step n={2} title={t.firmware.step2} done={inUpdate || back}>
                  {isDemo ? (
                    <Text textStyle="sm">{t.firmware.demoCantUpdate}</Text>
                  ) : connected ? (
                    <>
                      <Button size="sm" variant="outline" onClick={() => void restart()}>
                        {t.firmware.restartButton}
                      </Button>
                      <Text textStyle="xs" color="fg.muted" mt="1.5">
                        <Rich text={t.firmware.restartHint} />
                      </Text>
                    </>
                  ) : inUpdate ? (
                    <Text textStyle="sm">{t.firmware.inUpdate}</Text>
                  ) : (
                    <Text textStyle="sm">
                      <Rich text={t.firmware.howToUpdateMode} />
                    </Text>
                  )}
                </Step>

                <Step n={3} title={t.firmware.step3} done={phase === 'written'}>
                  {canSave && (
                    <Button
                      size="sm"
                      colorPalette="blue"
                      disabled={!fileOk || isDemo}
                      loading={phase === 'writing'}
                      loadingText={t.firmware.writing}
                      onClick={() => void copy()}
                    >
                      <HardDrive /> {t.firmware.saveButton}
                    </Button>
                  )}
                  <Text textStyle="xs" color="fg.muted" mt="1.5">
                    {canSave ? t.firmware.saveHint : t.firmware.dragHint}
                  </Text>
                  {error && (
                    <Alert.Root status="error" mt="2" size="sm">
                      <Alert.Indicator />
                      <Alert.Description>{error}</Alert.Description>
                    </Alert.Root>
                  )}
                </Step>

                <Step n={4} title={t.firmware.step4} done={back}>
                  {back ? (
                    <Text textStyle="sm" color="green.700">
                      {t.firmware.back(s.mode ?? '')}
                    </Text>
                  ) : phase === 'written' ? (
                    <Flex gap="2" align="center" textStyle="sm">
                      <Spinner size="sm" /> {t.firmware.waitingForBoard}
                    </Flex>
                  ) : (
                    <Text textStyle="sm" color="fg.muted">
                      {t.firmware.restartsByItself}
                    </Text>
                  )}
                </Step>
              </Stack>
            </Dialog.Body>
            <Dialog.Footer>
              <Dialog.ActionTrigger asChild>
                <Button variant="outline">{back ? t.firmware.done : t.firmware.close}</Button>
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
