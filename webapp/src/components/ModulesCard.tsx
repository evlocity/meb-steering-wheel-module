import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  CloseButton,
  Dialog,
  Flex,
  Grid,
  Group,
  IconButton,
  Input,
  NativeSelect,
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

// The firmware's help gives each setting a spec like "follow|fixed", "0-100", "auto|0-100" or
// "<hex>" (free text); the controls are built from that, so new modules need no changes here.
function parseSpec(spec: string) {
  if (/^<.*>$/.test(spec)) return null;
  const parts = spec.split('|');
  const range = parts.map((p) => p.match(/^(\d+)-(\d+)$/)).find(Boolean);
  return {
    options: parts.filter((p) => !/^\d+-\d+$/.test(p)),
    range: range ? ([Number(range[1]), Number(range[2])] as const) : null,
  };
}

const DRAG_SEND_MS = 100;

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
  const throttle = useRef<number | undefined>(undefined);
  const latest = useRef<number | null>(null);
  const sent = useRef<number | null>(null);
  const v = drag ?? value ?? max;
  const inactive = value == null && drag == null; // the setting holds one of its options right now, not a number

  const flush = () => {
    if (latest.current != null && latest.current !== sent.current) {
      sent.current = latest.current;
      onCommit(latest.current);
    }
  };
  // While dragging, at most one command per DRAG_SEND_MS, so the board follows the thumb.
  const tick = () => {
    flush();
    throttle.current = window.setTimeout(() => {
      throttle.current = undefined;
      if (latest.current !== sent.current) tick();
    }, DRAG_SEND_MS);
  };
  useEffect(() => () => window.clearTimeout(throttle.current), []);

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
          latest.current = d.value[0];
          if (throttle.current === undefined) tick();
        }}
        onValueChangeEnd={(d) => {
          window.clearTimeout(throttle.current);
          throttle.current = undefined;
          latest.current = d.value[0];
          flush();
          sent.current = null;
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

/**
 * The setting that decides whether this one matters: the module's `mode`, or for a car sim
 * setting its `carmode`. `desc` is the description without its "carsim:" prefix.
 */
function gate(m: ModuleInfo, help?: SettingHelp) {
  const key = isCarsimSetting(help) ? 'carmode' : 'mode';
  return {
    desc: (help?.desc ?? '').replace(/^carsim:\s*/, ''),
    options: m.help.get(key)?.spec.split('|') ?? [],
    current: m.settings.find(([k]) => k === key)?.[1],
  };
}

/**
 * A description starting with "<x>:" (or older firmware's "... in <x> mode"), where <x> is one of
 * the gate setting's options, only matters while the gate is <x>, so it is locked otherwise.
 */
function appliesInCurrentMode(m: ModuleInfo, help?: SettingHelp) {
  const g = gate(m, help);
  const when = g.desc.match(/^(\w+):/)?.[1] ?? g.desc.match(/\bin (\w+) mode\b/)?.[1];
  return !when || !g.current || !g.options.includes(when) || g.current === when;
}

/** The description without its "carsim:" and "<gate option>:" prefixes. */
function shownDesc(m: ModuleInfo, help?: SettingHelp) {
  const g = gate(m, help);
  const prefix = g.desc.match(/^(\w+):\s*/);
  return prefix && g.options.includes(prefix[1]) ? g.desc.slice(prefix[0].length) : g.desc;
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

/**
 * A module whose help is one "*" line with "*" among the options (the buttons module's
 * "none|*"): every setting picks another of the module's settings. The plain option, if there
 * is one, means no choice and is shown as an empty select box.
 */
function mapSpec(m: ModuleInfo) {
  const options = m.help.get('*')?.spec.split('|');
  if (!options?.includes('*')) return null;
  return { none: options.find((o) => o !== '*') ?? null };
}

const settingName = (module: string, key: string) =>
  t.modules.settingNames[module]?.[key] ?? key.charAt(0).toUpperCase() + key.slice(1).replace(/-/g, ' ');

function MapSelect({
  label,
  value,
  options,
  none,
  disabled,
  onPick,
}: {
  label: string;
  value: string;
  options: [value: string, name: string][];
  none: string | null;
  disabled: boolean;
  onPick: (v: string) => void;
}) {
  // Shows the pick at once; the board's answer (or no answer within a moment) takes over again.
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [value]);
  useEffect(() => {
    if (picked == null) return;
    const timer = window.setTimeout(() => setPicked(null), 1500);
    return () => window.clearTimeout(timer);
  }, [picked]);
  const shown = picked ?? value;
  const mapped = shown !== none;

  return (
    <Flex gap="2" align="center" minW="0">
      <Text textStyle="sm" w="28" flexShrink="0" truncate fontWeight={mapped ? 'semibold' : undefined} title={label}>
        {label}
      </Text>
      <NativeSelect.Root size="xs" flex="1" minW="0" disabled={disabled}>
        <NativeSelect.Field
          aria-label={t.modules.mapSelectLabel(label)}
          value={mapped ? shown : ''}
          borderColor={mapped ? 'blue.500' : undefined}
          bg={mapped ? 'blue.50' : undefined}
          onChange={(e) => {
            const v = e.currentTarget.value || none;
            if (v == null) return;
            setPicked(v);
            onPick(v);
          }}
        >
          {none != null && <option value="" />}
          {options.map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    </Flex>
  );
}

function MapSettings({ m, none, disabled }: { m: ModuleInfo; none: string | null; disabled: boolean }) {
  const s = useConsole();
  const names = m.settings.map(([k]) => [k, settingName(m.name, k)] as [string, string]);
  return (
    <>
      <Text textStyle="xs" color="fg.muted">
        {t.modules.mapHints[m.name] ?? m.help.get('*')?.desc ?? ''}
      </Text>
      {/* Two columns on a wide card, filled top to bottom so the firmware's order reads down. */}
      <Grid
        templateColumns={{ base: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }}
        templateRows={{ md: `repeat(${Math.ceil(m.settings.length / 2)}, auto)` }}
        autoFlow={{ base: 'row', md: 'column' }}
        columnGap="6"
        rowGap="2"
        mt="3"
      >
        {m.settings.map(([k, v], i) => (
          <MapSelect
            key={k}
            label={names[i][1]}
            value={v}
            options={names.filter(([o]) => o !== k)}
            none={none}
            disabled={disabled}
            onPick={(to) => void s.send(`${m.name} ${k} ${to}`)}
          />
        ))}
      </Grid>
    </>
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
  const editable = live && m.on;
  const map = mapSpec(m);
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
        desc={shownDesc(m, m.help.get(k))}
        disabled={!editable || !applies}
        dimmed={editable && !applies}
      />
    );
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
        {map ? <MapSettings m={m} none={map.none} disabled={!editable} /> : <Stack gap="3">{main.map(row)}</Stack>}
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
