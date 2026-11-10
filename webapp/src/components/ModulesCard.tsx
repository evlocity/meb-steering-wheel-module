import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  CloseButton,
  Dialog,
  Flex,
  Group,
  IconButton,
  Input,
  Portal,
  Slider,
  Spacer,
  Stack,
  Switch,
  Text,
} from '@chakra-ui/react';
import { RefreshCw, RotateCcw, Save, Undo2 } from 'lucide-react';
import { moduleLabel } from '../console/lin';
import type { ModuleInfo, SettingHelp } from '../console/store';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';
import { t } from '../i18n';

// The firmware's help gives each setting a spec like "follow|fixed", "0-100" or "steps|0-100";
// the controls are built from that, so new modules need no changes here.
function parseSpec(spec: string) {
  const parts = spec.split('|');
  const range = parts.map((p) => p.match(/^(\d+)-(\d+)$/)).find(Boolean);
  return {
    options: parts.filter((p) => !/^\d+-\d+$/.test(p)),
    range: range ? ([Number(range[1]), Number(range[2])] as const) : null,
  };
}

function RangeControl({
  value,
  min,
  max,
  disabled,
  onCommit,
}: {
  value: number | null;
  min: number;
  max: number;
  disabled: boolean;
  onCommit: (v: number) => void;
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const hold = useRef<number | undefined>(undefined);
  const v = drag ?? value ?? max;
  const inactive = value == null && drag == null; // the setting holds an option (e.g. "steps") right now
  return (
    <Flex gap="3" align="center" flex="1" minW="160px" opacity={inactive ? 0.5 : 1}>
      <Slider.Root
        flex="1"
        min={min}
        max={max}
        size="sm"
        colorPalette="blue"
        disabled={disabled}
        value={[v]}
        onValueChange={(d) => {
          window.clearTimeout(hold.current);
          setDrag(d.value[0]);
        }}
        onValueChangeEnd={(d) => {
          onCommit(d.value[0]);
          // keep showing the new value until the board has echoed it
          hold.current = window.setTimeout(() => setDrag(null), 600);
        }}
      >
        <Slider.Control>
          <Slider.Track>
            <Slider.Range />
          </Slider.Track>
          <Slider.Thumbs />
        </Slider.Control>
      </Slider.Root>
      <Text fontFamily="mono" w="8" textAlign="right" textStyle="sm">
        {inactive ? '–' : v}
      </Text>
    </Flex>
  );
}

function TextControl({ value, disabled, onCommit }: { value: string; disabled: boolean; onCommit: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <Input
      size="sm"
      fontFamily="mono"
      maxW="220px"
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && text.trim()) onCommit(text.trim());
      }}
    />
  );
}

const isCarsimSetting = (help?: SettingHelp) => !!help?.desc.startsWith('carsim:');

const modeOptions = (m: ModuleInfo) => m.help.get('mode')?.spec.split('|') ?? [];

/**
 * A description starting with "<x>:" (or older firmware's "... in <x> mode"), where <x> is one of
 * the module's own `mode` options, only matters while that mode is <x>, so it is locked otherwise.
 */
function appliesInCurrentMode(m: ModuleInfo, help?: SettingHelp) {
  const when = help?.desc.match(/^(\w+):/)?.[1] ?? help?.desc.match(/\bin (\w+) mode\b/)?.[1];
  const current = m.settings.find(([k]) => k === 'mode')?.[1];
  return !when || !current || !modeOptions(m).includes(when) || current === when;
}

/** The description without its "carsim:" or "<mode option>:" prefix. */
function shownDesc(m: ModuleInfo, desc: string) {
  const prefix = desc.match(/^(\w+):\s*/);
  return prefix && (prefix[1] === 'carsim' || modeOptions(m).includes(prefix[1])) ? desc.slice(prefix[0].length) : desc;
}

function Setting({
  module,
  name,
  value,
  help,
  desc,
  disabled,
  dimmed,
}: {
  module: string;
  name: string;
  value: string;
  help?: SettingHelp;
  desc: string;
  disabled: boolean;
  dimmed: boolean;
}) {
  const s = useConsole();
  const set = (v: string | number) => void s.send(`${module} ${name} ${v}`);
  const spec = help ? parseSpec(help.spec) : null;
  const numeric = /^\d+$/.test(value) ? Number(value) : null;

  return (
    <Box opacity={dimmed ? 0.5 : 1}>
      <Flex gap="3" align="center" wrap="wrap">
        <Text fontFamily="mono" textStyle="sm" w="90px" flexShrink="0">
          {name}
        </Text>
        {!spec ? (
          <TextControl value={value} disabled={disabled} onCommit={set} />
        ) : (
          <Flex gap="3" align="center" flex="1" wrap="wrap">
            {spec.options.length > 0 && (
              <Group attached>
                {spec.options.map((o) => (
                  <Button
                    key={o}
                    size="xs"
                    variant={value === o ? 'solid' : 'outline'}
                    colorPalette={value === o ? 'blue' : 'gray'}
                    disabled={disabled}
                    onClick={() => value !== o && set(o)}
                  >
                    {o}
                  </Button>
                ))}
              </Group>
            )}
            {spec.range && (
              <RangeControl value={numeric} min={spec.range[0]} max={spec.range[1]} disabled={disabled} onCommit={set} />
            )}
          </Flex>
        )}
      </Flex>
      {desc && (
        <Text textStyle="xs" color="fg.muted" mt="0.5" ms={{ base: 0, sm: '102px' }}>
          {desc}
        </Text>
      )}
    </Box>
  );
}

function ModuleSwitch({ m, live }: { m: ModuleInfo; live: boolean }) {
  const s = useConsole();
  const c = m.on ? 'green' : 'red';
  return (
    <Switch.Root
      size="sm"
      colorPalette={c}
      checked={m.on}
      disabled={!live}
      onCheckedChange={(e) => void s.send(`${m.name} ${e.checked ? 'on' : 'off'}`)}
      title={m.on ? t.modules.switchOff : t.modules.switchOn}
      gap="2"
      me="3"
      cursor={live ? 'pointer' : 'not-allowed'}
    >
      <Switch.HiddenInput />
      <Switch.Control bg={m.on ? undefined : 'red.500'}>
        <Switch.Thumb />
      </Switch.Control>
      <Switch.Label textStyle="xs" fontWeight="semibold" color={`${c}.700`} minW="12">
        {m.on ? t.modules.active : t.modules.inactive}
      </Switch.Label>
    </Switch.Root>
  );
}

function ModuleCard({ m, live }: { m: ModuleInfo; live: boolean }) {
  const s = useConsole();
  const [confirmReset, setConfirmReset] = useState(false);
  const resetTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  const editable = live && m.on;
  const main = m.settings.filter(([k]) => !isCarsimSetting(m.help.get(k)));
  const carsim = m.settings.filter(([k]) => isCarsimSetting(m.help.get(k)));
  const row = ([k, v]: [string, string]) => {
    const applies = appliesInCurrentMode(m, m.help.get(k));
    return (
      <Setting
        key={k}
        module={m.name}
        name={k}
        value={v}
        help={m.help.get(k)}
        desc={shownDesc(m, m.help.get(k)?.desc ?? '')}
        disabled={!editable || !applies}
        dimmed={editable && !applies}
      />
    );
  };
  const reset = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      resetTimer.current = window.setTimeout(() => setConfirmReset(false), 4000);
      return;
    }
    window.clearTimeout(resetTimer.current);
    setConfirmReset(false);
    void s.send(`${m.name} defaults`);
  };

  return (
    <Box
      borderWidth="1px"
      borderRadius="lg"
      borderColor={m.on && live ? 'green.400' : 'border'}
      bg={m.on && live ? 'white' : 'gray.100'}
      p="3"
    >
      <Flex align="center" gap="2" wrap="wrap">
        <Text fontFamily="mono" fontWeight="semibold" textStyle="md">
          {moduleLabel(m.name)}
        </Text>
        <Spacer />
        <Flex gap="1.5" align="center">
          <ModuleSwitch m={m} live={live} />
          <Button
            size="xs"
            variant={confirmReset ? 'solid' : 'outline'}
            colorPalette={confirmReset ? 'orange' : 'gray'}
            disabled={!live}
            onClick={reset}
            title={t.modules.resetHint}
          >
            <RotateCcw /> {confirmReset ? t.modules.resetConfirm : t.modules.resetSettings}
          </Button>
          <IconButton
            size="xs"
            variant="ghost"
            aria-label={t.modules.reloadLabel(moduleLabel(m.name))}
            title={t.modules.reloadHint}
            disabled={!live}
            onClick={() => void s.send(m.name)}
          >
            <RefreshCw />
          </IconButton>
        </Flex>
      </Flex>
      <Box mt="3" opacity={editable ? 1 : 0.5} aria-disabled={!editable}>
        <Stack gap="3">
          {main.map(row)}
        </Stack>
        {carsim.length > 0 && s.mode === 'carsim' && (
          <Box mt="4" p="3" borderWidth="1px" borderColor="orange.200" bg="orange.50" borderRadius="md">
            <Text textStyle="xs" fontWeight="semibold" textTransform="uppercase" letterSpacing="wider" color="orange.700" mb="2">
              {t.modules.carsimBox}
            </Text>
            <Stack gap="3">{carsim.map(row)}</Stack>
          </Box>
        )}
      </Box>
    </Box>
  );
}

function AllDefaultsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const s = useConsole();
  return (
    <Dialog.Root role="alertdialog" open={open} onOpenChange={(e) => !e.open && onClose()} placement="center">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content>
            <Dialog.Header>
              <Dialog.Title>{t.modules.allDefaultsTitle}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <Text>{t.modules.allDefaultsText}</Text>
            </Dialog.Body>
            <Dialog.Footer>
              <Button variant="outline" onClick={onClose}>
                {t.modules.cancel}
              </Button>
              <Button
                colorPalette="orange"
                onClick={() => {
                  void s.send('defaults');
                  onClose();
                }}
              >
                <RotateCcw /> {t.modules.allDefaultsConfirm}
              </Button>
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

export function ModulesCard() {
  const s = useConsole();
  const [confirmDefaults, setConfirmDefaults] = useState(false);
  const live = !!s.link && !s.restarting && s.modules.size > 0;
  const mods = s.modules.size > 0 ? [...s.modules.values()] : s.cachedModules;
  const unsaved = live && s.settingsSaved === false;
  return (
    <Panel
      title={t.modules.title}
      right={
        mods.length > 0 ? (
          <Button size="xs" variant="outline" disabled={!live} onClick={() => setConfirmDefaults(true)}>
            <RotateCcw /> {t.modules.allDefaults}
          </Button>
        ) : null
      }
    >
      {mods.length === 0 ? (
        <Text color="fg.muted" textStyle="sm">
          {s.link ? t.modules.waitingForList : t.modules.connectToSee}
        </Text>
      ) : (
        <>
          {!live && s.link && (
            <Text textStyle="xs" color="fg.muted" mb="2">
              {t.modules.waitingForBoard}
            </Text>
          )}
          <Stack gap="3">
            {mods.map((m) => (
              <ModuleCard key={m.name} m={m} live={live} />
            ))}
          </Stack>
          <Flex
            mt="4"
            gap="2"
            align="center"
            wrap="wrap"
            {...(unsaved
              ? { p: '3', bg: 'orange.100', borderWidth: '1px', borderColor: 'orange.300', borderRadius: 'md' }
              : { pt: '3', borderTopWidth: '1px' })}
          >
            <Text
              textStyle="xs"
              color={unsaved ? 'orange.800' : 'fg.muted'}
              fontWeight={unsaved ? 'medium' : undefined}
              flex="1"
              minW="200px"
            >
              {unsaved ? t.modules.footer : ''}
            </Text>
            <Button
              size="sm"
              variant="outline"
              colorPalette="gray"
              bg={unsaved ? 'white' : undefined}
              disabled={!unsaved}
              onClick={() => void s.send('revert')}
              title={t.modules.revertHint}
            >
              <Undo2 /> {t.modules.revert}
            </Button>
            <Button
              size="sm"
              colorPalette={unsaved ? 'orange' : 'blue'}
              disabled={!unsaved}
              onClick={() => void s.send('save')}
            >
              <Save /> {t.modules.saveSettings}
            </Button>
          </Flex>
          <AllDefaultsDialog open={confirmDefaults} onClose={() => setConfirmDefaults(false)} />
        </>
      )}
    </Panel>
  );
}
