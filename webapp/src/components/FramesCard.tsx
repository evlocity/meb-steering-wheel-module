import { Table, Text } from '@chakra-ui/react';
import { hex, hexs } from '../console/lin';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';
import { t } from '../i18n';

export function FramesCard() {
  const s = useConsole();
  const now = performance.now();
  const rows = [...s.frames.values()].sort((a, b) => a.id - b.id);
  return (
    <Panel title={t.frames.title}>
      {rows.length === 0 ? (
        <Text color="fg.muted" textStyle="sm">
          {t.frames.none}
        </Text>
      ) : (
        <Table.ScrollArea>
          <Table.Root size="sm">
            <Table.Header>
              <Table.Row>
                <Table.ColumnHeader>{t.frames.id}</Table.ColumnHeader>
                <Table.ColumnHeader />
                <Table.ColumnHeader textAlign="end">{t.frames.count}</Table.ColumnHeader>
                <Table.ColumnHeader textAlign="end">{t.frames.frequency}</Table.ColumnHeader>
                <Table.ColumnHeader>{t.frames.lastData}</Table.ColumnHeader>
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
                    {f.period ? t.frames.ms(Math.round(f.period)) : '–'}
                  </Table.Cell>
                  <Table.Cell fontFamily="mono" minW="190px">
                    {f.check === 'no response' ? <Text color="fg.muted">{t.frames.headerOnly}</Text> : hexs(f.data)}
                    {f.wheel && <Text color="fg.muted">→ W {hexs(f.wheel)}</Text>}
                    {f.fromWheel && <Text color="fg.muted">← W {hexs(f.fromWheel)}</Text>}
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
