import { Box, Flex, Grid, Progress, Text } from '@chakra-ui/react';
import { hex } from '../console/lin';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';
import { t } from '../i18n';

function Meter({ label, value, detail }: { label: string; value: number | null; detail: string }) {
  return (
    <Box>
      <Grid templateColumns="120px 1fr 64px" alignItems="center" gap="3">
        <Text textStyle="sm">{label}</Text>
        <Progress.Root value={value == null ? 0 : Math.min(100, value)} max={100} size="sm" colorPalette="blue">
          <Progress.Track>
            <Progress.Range transition="width 0.15s linear" />
          </Progress.Track>
        </Progress.Root>
        <Text fontFamily="mono" textAlign="right" textStyle="sm">
          {value == null ? '–' : `${value} %`}
        </Text>
      </Grid>
      <Flex textStyle="xs" color="fg.muted" mt="0.5" minH="4" gap="2">
        {value != null && (
          <>
            <Text fontFamily="mono" w="4ch" flexShrink="0">
              0x{hex(value)}
            </Text>
            <Text minW="0">{detail}</Text>
          </>
        )}
      </Flex>
    </Box>
  );
}

export function BacklightCard() {
  const s = useConsole();
  const L = s.light;
  const light = s.modules.get('backlight') ?? s.modules.get('light'); // 'light' before the rename
  return (
    <Panel title={t.backlight.title}>
      <Meter label={t.backlight.fromCar} value={L.car} detail={L.carFormat} />
      <Box mt="2">
        <Meter
          label={t.backlight.wheelReceives}
          value={L.wheel}
          detail={L.wheelFormat + (L.rewritten ? ` ${t.backlight.rewritten}` : '')}
        />
      </Box>
      {light && !light.on && (
        <Text textStyle="xs" color="orange.600" mt="2">
          {t.backlight.moduleInactive}
        </Text>
      )}
    </Panel>
  );
}
