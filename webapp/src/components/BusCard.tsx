import { Badge, SimpleGrid, Stat } from '@chakra-ui/react';
import { ago, useConsole } from '../useConsole';
import { Panel } from './Panel';
import { t } from '../i18n';

function Tile({ label, value, bad }: { label: string; value: number; bad?: boolean }) {
  return (
    <Stat.Root bg="gray.100" borderRadius="md" px="3" py="2">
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
    if (s.asleep) state = <Badge colorPalette="orange">{t.bus.asleep(s.asleep)}</Badge>;
    else if (s.lastFrameAt && now - s.lastFrameAt < 500) state = <Badge colorPalette="green">{t.bus.active}</Badge>;
    else
      state = (
        <Badge colorPalette="orange">
          {t.bus.quiet}
          {s.lastFrameAt ? t.bus.lastFrame(ago(now - s.lastFrameAt)) : ''}
        </Badge>
      );
  }
  return (
    <Panel title={t.bus.title} right={state}>
      <SimpleGrid columns={{ base: 2, md: 4 }} gap="2">
        <Tile label={t.bus.framesPerSecond} value={s.framesPerSecond(now)} />
        <Tile label={t.bus.framesTotal} value={s.total} />
        <Tile label={t.bus.badChecksums} value={s.badFrames} bad={s.badFrames > 0} />
        <Tile label={t.bus.droppedInLog} value={s.dropped} bad={s.dropped > 0} />
      </SimpleGrid>
    </Panel>
  );
}
