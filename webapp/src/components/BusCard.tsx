import { Badge, SimpleGrid, Stat } from '@chakra-ui/react';
import { ago, useConsole } from '../useConsole';
import { Panel } from './Panel';

function Tile({ label, value, bad }: { label: string; value: number; bad?: boolean }) {
  return (
    <Stat.Root bg="gray.50" borderRadius="md" px="3" py="2">
      <Stat.ValueText fontFamily="mono" textStyle="xl" color={bad ? 'red.600' : undefined}>
        {value}
      </Stat.ValueText>
      <Stat.Label textStyle="xs">{label}</Stat.Label>
    </Stat.Root>
  );
}

export function BusCard() {
  const s = useConsole();
  const now = performance.now();
  let state = null;
  if (s.link) {
    if (s.asleep) state = <Badge colorPalette="orange">asleep: {s.asleep}</Badge>;
    else if (s.lastFrameAt && now - s.lastFrameAt < 500) state = <Badge colorPalette="green">active</Badge>;
    else
      state = (
        <Badge colorPalette="orange">quiet{s.lastFrameAt ? ` · last frame ${ago(now - s.lastFrameAt)}` : ''}</Badge>
      );
  }
  return (
    <Panel title="Bus" right={state}>
      <SimpleGrid columns={{ base: 2, md: 4 }} gap="2">
        <Tile label="frames / s" value={s.framesPerSecond(now)} />
        <Tile label="frames total" value={s.total} />
        <Tile label="bad checksums" value={s.badFrames} bad={s.badFrames > 0} />
        <Tile label="dropped in log" value={s.dropped} bad={s.dropped > 0} />
      </SimpleGrid>
    </Panel>
  );
}
