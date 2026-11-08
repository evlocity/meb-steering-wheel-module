import { Badge, Flex, Heading, Text, Wrap } from '@chakra-ui/react';
import { ago, useConsole } from '../useConsole';
import { Panel } from './Panel';

export function ButtonsCard() {
  const s = useConsole();
  const now = Date.now();
  const k = s.lastKey;
  return (
    <Panel
      title="Buttons"
      right={
        s.taBit == null ? null : (
          <Text textStyle="xs" color="fg.muted">
            TA bit (0x0F byte 3): {s.taBit ? 'on' : 'off'}
          </Text>
        )
      }
    >
      <Flex align="baseline" gap="3" wrap="wrap">
        <Heading size="2xl" color={s.keyHeld ? 'purple.600' : undefined}>
          {k?.name ?? '–'}
        </Heading>
        <Text textStyle="sm" color="fg.muted">
          {k ? (s.keyHeld ? 'pressed' : `released · ${ago(now - k.at)}`) : 'Press a button on the wheel.'}
        </Text>
      </Flex>
      {s.recentKeys.length > 0 && (
        <Wrap mt="3" gap="2">
          {s.recentKeys.map((r, i) => (
            <Badge key={r.at + ':' + i} variant="surface" colorPalette="gray" size="md">
              {r.name}
              <Text as="span" color="fg.muted" fontWeight="normal">
                {ago(now - r.at)}
              </Text>
            </Badge>
          ))}
        </Wrap>
      )}
    </Panel>
  );
}
