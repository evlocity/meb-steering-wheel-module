import type { ReactNode } from 'react';
import { Card, Flex, Spacer, Text } from '@chakra-ui/react';

export function Panel({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <Card.Root variant="outline" bg="white" size="sm" minW="0" boxShadow="sm">
      <Card.Header pb="1">
        <Flex align="center" gap="2" minH="6">
          <Text textStyle="xs" fontWeight="semibold" textTransform="uppercase" letterSpacing="wider" color="fg.muted">
            {title}
          </Text>
          <Spacer />
          {right}
        </Flex>
      </Card.Header>
      <Card.Body>{children}</Card.Body>
    </Card.Root>
  );
}
