import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, Checkbox, Flex, Input, Menu, Portal, Text } from '@chakra-ui/react';
import { Download, Eraser, Pause, Play, Send } from 'lucide-react';
import { clock, exportCsv, exportText } from '../console/export';
import type { LogEntry } from '../console/store';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';

const VIEW_MAX = 1500;

interface ViewOpts {
  eventsOnly: boolean;
  filter: string;
  follow: boolean;
  paused: boolean;
}

function visible(e: LogEntry, o: ViewOpts) {
  if (o.eventsOnly && e.routine) return false;
  const f = o.filter.trim().toUpperCase();
  return !f || e.text.toUpperCase().includes(f);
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
        placeholder="Command, e.g. status · mode sniff · light 50"
        aria-label="Command"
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
        <Send /> Send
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
        const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        const nodes = batch.filter((e) => visible(e, o)).map(node);
        if (!nodes.length) return;
        el.append(...nodes);
        while (el.childElementCount > VIEW_MAX) el.firstElementChild?.remove();
        if (o.follow && nearBottom) el.scrollTop = el.scrollHeight;
      }),
    [s],
  );

  useEffect(() => {
    if (!opts.paused) rebuild();
  }, [opts.eventsOnly, opts.filter, opts.paused, rebuild]);

  const set = (patch: Partial<ViewOpts>) => setOpts((o) => ({ ...o, ...patch }));
  const empty = s.log.length === 0;

  return (
    <Panel
      title="Log"
      right={
        <Text textStyle="xs" color="fg.muted">
          {s.log.length.toLocaleString()} lines{opts.paused ? ' · paused' : ''}
          {s.logTrimmed ? ` · ${s.logTrimmed.toLocaleString()} oldest dropped` : ''}
        </Text>
      }
    >
      <Flex gap="3" align="center" wrap="wrap" mb="2">
        <Checkbox.Root size="sm" checked={opts.eventsOnly} onCheckedChange={(e) => set({ eventsOnly: !!e.checked })}>
          <Checkbox.HiddenInput />
          <Checkbox.Control />
          <Checkbox.Label>Events only</Checkbox.Label>
        </Checkbox.Root>
        <Checkbox.Root size="sm" checked={opts.follow} onCheckedChange={(e) => set({ follow: !!e.checked })}>
          <Checkbox.HiddenInput />
          <Checkbox.Control />
          <Checkbox.Label>Follow</Checkbox.Label>
        </Checkbox.Root>
        <Input
          size="sm"
          flex="1"
          minW="160px"
          placeholder="Filter, e.g. 0D or bench"
          aria-label="Filter log lines"
          value={opts.filter}
          onChange={(e) => set({ filter: e.target.value })}
        />
        <Button size="sm" variant="outline" onClick={() => set({ paused: !opts.paused })}>
          {opts.paused ? <Play /> : <Pause />} {opts.paused ? 'Resume' : 'Pause'}
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            s.clearLog();
            box.current?.replaceChildren();
          }}
        >
          <Eraser /> Clear
        </Button>
        <Menu.Root
          positioning={{ placement: 'bottom-end' }}
          onSelect={(d) => (d.value === 'csv' ? exportCsv() : exportText())}
        >
          <Menu.Trigger asChild>
            <Button size="sm" colorPalette="blue" disabled={empty}>
              <Download /> Export log
            </Button>
          </Menu.Trigger>
          <Portal>
            <Menu.Positioner>
              <Menu.Content minW="260px">
                <Menu.Item value="txt" py="2">
                  <Box>
                    <Text>Log as text (.txt)</Text>
                    <Text textStyle="xs" color="fg.muted">
                      Every line with date and time
                    </Text>
                  </Box>
                </Menu.Item>
                <Menu.Item value="csv" py="2">
                  <Box>
                    <Text>Frames as CSV (.csv)</Text>
                    <Text textStyle="xs" color="fg.muted">
                      One row per LIN frame, for a spreadsheet
                    </Text>
                  </Box>
                </Menu.Item>
              </Menu.Content>
            </Menu.Positioner>
          </Portal>
        </Menu.Root>
      </Flex>
      <Box
        ref={box}
        h="360px"
        overflowY="auto"
        bg="gray.50"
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
        css={{
          '& .t': { color: 'gray.500', userSelect: 'none' },
          '& .tx': { color: 'blue.600' },
          '& .event': { color: 'blue.700', fontWeight: 'semibold' },
          '& .key': { color: 'purple.600', fontWeight: 'semibold' },
          '& .light': { color: 'green.700' },
          '& .warn': { color: 'orange.600' },
          '& .bad': { color: 'red.600', fontWeight: 'semibold' },
        }}
      />
      <CommandLine />
    </Panel>
  );
}
