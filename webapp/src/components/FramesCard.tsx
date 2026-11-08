import { Badge, Table, Text } from '@chakra-ui/react';
import { hex, hexs } from '../console/lin';
import type { FrameStat } from '../console/store';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';

function Check({ f }: { f: FrameStat }) {
  const palette = f.check === 'ok' ? 'green' : f.check === 'no response' ? 'orange' : 'red';
  return (
    <>
      <Badge colorPalette={palette} variant="subtle">
        {f.check}
      </Badge>
      {f.bad > 0 && (
        <Text as="span" textStyle="xs" color="fg.muted" ms="2">
          {f.bad} bad
        </Text>
      )}
    </>
  );
}

export function FramesCard() {
  const s = useConsole();
  const now = performance.now();
  const rows = [...s.frames.values()].sort((a, b) => a.id - b.id);
  return (
    <Panel title="Frames">
      {rows.length === 0 ? (
        <Text color="fg.muted" textStyle="sm">
          No frames yet.
        </Text>
      ) : (
        <Table.ScrollArea>
          <Table.Root size="sm">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>ID</Table.ColumnHeader>
                <Table.ColumnHeader>What</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">Count</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">Every</Table.ColumnHeader>
                <Table.ColumnHeader>Last data</Table.ColumnHeader>
                <Table.ColumnHeader>Check</Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {rows.map((f) => (
                <Table.Row key={f.id} opacity={now - f.at > 2000 ? 0.5 : 1}>
                  <Table.Cell fontFamily="mono" whiteSpace="nowrap">
                    0x{hex(f.id)}{' '}
                    <Text as="span" color="fg.muted">
                      {hex(f.pid)}
                    </Text>
                  </Table.Cell>
                  <Table.Cell minW="120px">{f.name}</Table.Cell>
                  <Table.Cell textAlign="end" fontFamily="mono">
                    {f.count}
                  </Table.Cell>
                  <Table.Cell textAlign="end" fontFamily="mono" whiteSpace="nowrap">
                    {f.period ? `${Math.round(f.period)} ms` : '–'}
                  </Table.Cell>
                  <Table.Cell fontFamily="mono" minW="190px">
                    {f.check === 'no response' ? <Text color="fg.muted">header only</Text> : hexs(f.data)}
                    {f.wheel && <Text color="fg.muted">→ W {hexs(f.wheel)}</Text>}
                  </Table.Cell>
                  <Table.Cell whiteSpace="nowrap">
                    <Check f={f} />
                  </Table.Cell>
                </Table.Row>
              ))}
            </Table.Body>
          </Table.Root>
        </Table.ScrollArea>
      )}
    </Panel>
  );
}
