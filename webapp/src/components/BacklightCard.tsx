import { useRef, useState } from 'react';
import { Box, Button, Flex, Grid, Progress, Slider, Text } from '@chakra-ui/react';
import { hex, isBench } from '../console/lin';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';

function Meter({ label, value, detail }: { label: string; value: number | null; detail: string }) {
  return (
    <Box>
      <Grid templateColumns="120px 1fr 64px" alignItems="center" gap="3">
        <Text textStyle="sm">{label}</Text>
        <Progress.Root value={value == null ? 0 : Math.min(100, value)} max={100} size="sm" colorPalette="blue">
          <Progress.Track>
            <Progress.Range />
          </Progress.Track>
        </Progress.Root>
        <Text fontFamily="mono" textAlign="right" textStyle="sm">
          {value == null ? '–' : `${value} %`}
        </Text>
      </Grid>
      <Text textStyle="xs" color="fg.muted" mt="0.5" minH="4">
        {value == null ? '' : `byte 0 = 0x${hex(value)} · ${detail}`}
      </Text>
    </Box>
  );
}

function BenchLight() {
  const s = useConsole();
  const [drag, setDrag] = useState<number | null>(null);
  const hold = useRef<number | undefined>(undefined);
  const auto = s.benchLight === 'auto' || s.benchLight == null;
  const v = drag ?? (auto ? (s.benchLevel ?? 100) : (s.benchLight as number));
  return (
    <Flex gap="3" align="center" mt="3" pt="3" borderTopWidth="1px" borderStyle="dashed" wrap="wrap">
      <Text textStyle="sm" w="120px">
        Bench level
      </Text>
      <Slider.Root
        flex="1"
        minW="140px"
        min={0}
        max={100}
        size="sm"
        colorPalette="blue"
        value={[v]}
        aria-label={['Bench backlight level']}
        onValueChange={(d) => {
          window.clearTimeout(hold.current);
          setDrag(d.value[0]);
        }}
        onValueChangeEnd={(d) => {
          void s.send('light ' + d.value[0]);
          // keep showing the new value until the board has echoed it
          hold.current = window.setTimeout(() => setDrag(null), 500);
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
        {v}
      </Text>
      <Button
        size="xs"
        variant={auto ? 'subtle' : 'outline'}
        colorPalette={auto ? 'blue' : 'gray'}
        onClick={() => void s.send('light auto')}
      >
        Auto steps
      </Button>
    </Flex>
  );
}

export function BacklightCard() {
  const s = useConsole();
  const L = s.light;
  const period = s.frames.get(0x0d)?.period;
  return (
    <Panel
      title="Backlight (frame 0x0D)"
      right={
        period ? (
          <Text textStyle="xs" color="fg.muted">
            every {Math.round(period)} ms
          </Text>
        ) : null
      }
    >
      <Meter label="Car sends" value={L.car} detail={L.carFormat} />
      <Box mt="2">
        <Meter
          label="Wheel side gets"
          value={L.wheel}
          detail={L.wheelFormat + (L.rewritten ? ' · rewritten by the adapter' : '')}
        />
      </Box>
      {isBench(s.mode) && <BenchLight />}
    </Panel>
  );
}
