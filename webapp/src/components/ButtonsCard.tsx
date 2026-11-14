import type { ReactNode } from 'react';
import { Badge, Flex, Heading, Portal, Text, Tooltip, Wrap } from '@chakra-ui/react';
import { clock } from '../console/export';
import type { KeyPress } from '../console/store';
import { useConsole } from '../useConsole';
import { Panel } from './Panel';
import { t } from '../i18n';

function At({ at, children }: { at: number; children: ReactNode }) {
  return (
    <Tooltip.Root openDelay={200} closeDelay={0} positioning={{ placement: 'top' }}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Portal>
        <Tooltip.Positioner>
          <Tooltip.Content>
            <Tooltip.Arrow>
              <Tooltip.ArrowTip />
            </Tooltip.Arrow>
            {clock(at)}
          </Tooltip.Content>
        </Tooltip.Positioner>
      </Portal>
    </Tooltip.Root>
  );
}

const shown = (k: KeyPress) => (k.wheel ? t.buttons.remapped(k.wheel, k.name) : k.name);

export function ButtonsCard() {
  const s = useConsole();
  const k = s.lastKey;
  return (
    <Panel title={t.buttons.title}>
      <Flex align="baseline" gap="3" wrap="wrap">
        {k ? (
          <At at={k.at}>
            <Heading size="2xl" color={s.keyHeld ? 'purple.600' : undefined} cursor="default">
              {shown(k)}
            </Heading>
          </At>
        ) : (
          <Heading size="2xl">–</Heading>
        )}
        {!k && (
          <Text textStyle="sm" color="fg.muted">
            {t.buttons.pressOne}
          </Text>
        )}
      </Flex>
      {s.recentKeys.length > 0 && (
        <Wrap mt="3" gap="2">
          {s.recentKeys.map((r, i) => (
            <At key={r.at + ':' + i} at={r.at}>
              <Badge variant="surface" colorPalette={r.wheel ? 'blue' : 'gray'} size="md" cursor="default">
                {shown(r)}
              </Badge>
            </At>
          ))}
        </Wrap>
      )}
    </Panel>
  );
}
