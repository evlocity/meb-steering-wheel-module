import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, Checkbox, Flex, Input, Switch } from '@chakra-ui/react';
import { Copy, Download, Eraser, Pause, Play, Send } from 'lucide-react';
import { clock, copyText, exportText } from '../console/export';
import { describeFrame } from '../console/lin';
import type { LogEntry } from '../console/store';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';
import { t } from '../i18n';

const VIEW_MAX = 1500;

interface ViewOpts {
  eventsOnly: boolean;
  filter: string;
  follow: boolean;
  paused: boolean;
}

const descriptions = new WeakMap<LogEntry, string | null>();

function describe(e: LogEntry) {
  if (e.desc) return e.desc;
  let d = descriptions.get(e);
  if (d === undefined) descriptions.set(e, (d = e.kind === 'tx' ? null : describeFrame(e.text)));
  return d;
}

const atBottom = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight < 40;

// Descriptions start in this column: the longest frame line (a rewritten 0x0D, 41 characters) plus a gap.
const DESC_COLUMN = 48;
const DESC_GAP = 6;

function visible(e: LogEntry, o: ViewOpts) {
  if (o.eventsOnly && e.routine) return false;
  const f = o.filter.trim().toUpperCase();
  return !f || e.text.toUpperCase().includes(f) || !!describe(e)?.toUpperCase().includes(f);
}

function node(e: LogEntry) {
  const div = document.createElement('div');
  const t = document.createElement('span');
  t.className = 't';
  t.textContent = clock(e.t) + '  ';
  const s = document.createElement('span');
  if (e.kind) s.className = e.kind;
  s.textContent = e.text;
  div.append(t, s);
  const desc = describe(e);
  if (desc) {
    const gap = document.createElement('span');
    gap.textContent = ' '.repeat(Math.max(DESC_GAP, DESC_COLUMN - e.text.length));
    const d = document.createElement('span');
    d.className = 'desc';
    d.textContent = `(${desc})`;
    div.append(gap, d);
  }
  return div;
}

function CommandLine() {
  const s = useConsole();
  const [value, setValue] = useState('');
  const history = useRef<string[]>([]);
  const pos = useRef(0);
  return (
    <Flex
      as="form"
      gap="2"
      mt="2"
      onSubmit={(e) => {
        e.preventDefault();
        const cmd = value.trim();
        if (!cmd) return;
        void s.send(cmd);
        if (history.current.at(-1) !== cmd) history.current.push(cmd);
        pos.current = history.current.length;
        setValue('');
      }}
    >
      <Input
        size="sm"
        fontFamily="mono"
        placeholder={t.log.commandPlaceholder}
        aria-label={t.log.command}
        value={value}
        disabled={!s.link}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          const h = history.current;
          pos.current = Math.max(0, Math.min(h.length, pos.current + (e.key === 'ArrowUp' ? -1 : 1)));
          setValue(h[pos.current] ?? '');
        }}
      />
      <Button size="sm" type="submit" disabled={!s.link}>
        <Send /> {t.log.send}
      </Button>
    </Flex>
  );
}

export function LogCard() {
  const s = useConsole();
  const box = useRef<HTMLDivElement>(null);
  const [opts, setOpts] = useState<ViewOpts>({ eventsOnly: false, filter: '', follow: true, paused: false });
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const rebuild = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const o = optsRef.current;
    const shown: LogEntry[] = [];
    for (let i = s.log.length - 1; i >= 0 && shown.length < VIEW_MAX; i--) {
      if (visible(s.log[i], o)) shown.push(s.log[i]);
    }
    el.replaceChildren(...shown.reverse().map(node));
    el.scrollTop = el.scrollHeight;
  }, [s]);

  useEffect(
    () =>
      s.onLogEntries((batch) => {
        const el = box.current;
        const o = optsRef.current;
        if (!el || o.paused) return;
        const nodes = batch.filter((e) => visible(e, o)).map(node);
        if (!nodes.length) return;
        el.append(...nodes);
        while (el.childElementCount > VIEW_MAX) el.firstElementChild?.remove();
        if (o.follow) el.scrollTop = el.scrollHeight;
      }),
    [s],
  );

  // Ticking Follow jumps to the newest line; scrolling up by hand unticks it.
  useEffect(() => {
    const el = box.current;
    if (opts.follow && el) el.scrollTop = el.scrollHeight;
  }, [opts.follow]);

  useEffect(() => {
    if (!opts.paused) rebuild();
  }, [opts.eventsOnly, opts.filter, opts.paused, rebuild]);

  // After a clear the view redraws from the store, which may already hold newer lines.
  useEffect(() => {
    if (s.logEpoch) rebuild();
  }, [s.logEpoch, rebuild]);

  const set = (patch: Partial<ViewOpts>) => setOpts((o) => ({ ...o, ...patch }));
  const empty = s.log.length === 0;

  return (
    <Panel title={t.log.title}>
      <Flex gap="3" align="center" wrap="wrap" mb="2">
        <Checkbox.Root size="sm" checked={opts.eventsOnly} onCheckedChange={(e) => set({ eventsOnly: !!e.checked })}>
          <Checkbox.HiddenInput />
          <Checkbox.Control />
          <Checkbox.Label>{t.log.eventsOnly}</Checkbox.Label>
        </Checkbox.Root>
        <Checkbox.Root size="sm" checked={opts.follow} onCheckedChange={(e) => set({ follow: !!e.checked })}>
          <Checkbox.HiddenInput />
          <Checkbox.Control />
          <Checkbox.Label>{t.log.follow}</Checkbox.Label>
        </Checkbox.Root>
        <Switch.Root
          size="sm"
          checked={s.clearOnReconnect}
          onCheckedChange={(e) => s.setClearOnReconnect(e.checked)}
        >
          <Switch.HiddenInput />
          <Switch.Control />
          <Switch.Label>{t.log.clearOnReconnect}</Switch.Label>
        </Switch.Root>
        <Input
          size="sm"
          flex="1"
          minW="160px"
          placeholder={t.log.filter}
          aria-label={t.log.filterLabel}
          value={opts.filter}
          onChange={(e) => set({ filter: e.target.value })}
        />
        <Button size="sm" variant="outline" onClick={() => set({ paused: !opts.paused })}>
          {opts.paused ? <Play /> : <Pause />} {opts.paused ? t.log.resume : t.log.pause}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => s.clearLog()}
        >
          <Eraser /> {t.log.clear}
        </Button>
        <Button size="sm" variant="outline" disabled={empty} onClick={() => void copyText()} title={t.log.copyHint}>
          <Copy /> {t.log.copy}
        </Button>
        <Button size="sm" colorPalette="blue" disabled={empty} onClick={exportText} title={t.log.exportHint}>
          <Download /> {t.log.export}
        </Button>
      </Flex>
      <Box
        ref={box}
        h="360px"
        overflowY="auto"
        bg="gray.100"
        borderWidth="1px"
        borderRadius="md"
        px="3"
        py="2"
        fontFamily="mono"
        fontSize="12.5px"
        lineHeight="1.55"
        whiteSpace="pre-wrap"
        wordBreak="break-all"
        aria-live="off"
        onScroll={(e) => {
          if (optsRef.current.follow && !atBottom(e.currentTarget)) set({ follow: false });
        }}
        css={{
          '& .t': { color: 'gray.600', userSelect: 'none' },
          '& .tx': { color: 'blue.600' },
          '& .event': { color: 'blue.700', fontWeight: 'semibold' },
          '& .key': { color: 'purple.600', fontWeight: 'semibold' },
          '& .light': { color: 'green.700' },
          '& .warn': { color: 'orange.600' },
          '& .bad': { color: 'red.600', fontWeight: 'semibold' },
          '& .desc': { color: 'gray.600', fontStyle: 'italic', fontWeight: 'normal' },
        }}
      />
      <CommandLine />
    </Panel>
  );
}
