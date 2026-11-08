import { useState } from 'react';
import { Alert, Badge, Box, Button, Container, Flex, Grid, GridItem, Heading, Spacer, Stack, Text } from '@chakra-ui/react';
import { CirclePlay, Cpu, Unplug, Usb } from 'lucide-react';
import { demo } from './console/demo';
import { isBench } from './console/lin';
import { connectBoard, serialSupported } from './console/serial';
import { useConsole } from './useConsole';
import { BacklightCard } from './components/BacklightCard';
import { BusCard } from './components/BusCard';
import { ButtonsCard } from './components/ButtonsCard';
import { FirmwareDialog } from './components/FirmwareDialog';
import { FramesCard } from './components/FramesCard';
import { LogCard } from './components/LogCard';
import { ModeCard } from './components/ModeCard';

function Status() {
  const s = useConsole();
  let palette = 'gray';
  let text = 'Not connected';
  if (s.link) {
    palette = 'green';
    text = (s.link.kind === 'demo' ? 'Demo' : 'Connected') + (s.mode ? ` · ${s.mode}` : '');
  } else if (s.updating) {
    palette = 'blue';
    text = 'Update mode';
  } else if (s.want) {
    palette = 'orange';
    text = s.restarting ? 'Restarting…' : 'Waiting for the board…';
  }
  return (
    <Badge colorPalette={palette} variant="subtle" size="lg" role="status" aria-live="polite">
      <Box w="2" h="2" borderRadius="full" bg="currentColor" />
      {text}
    </Badge>
  );
}

function Notices() {
  const s = useConsole();
  const bench = isBench(s.mode);
  const stopped = bench && !!s.benchState?.startsWith('stopped');
  return (
    <Stack gap="3" mb={!serialSupported || bench || s.notice ? 4 : 0}>
      {!serialSupported && (
        <Alert.Root status="error">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>This browser can't talk to USB serial devices</Alert.Title>
            <Alert.Description>Open this page in Chrome or Edge on a computer. The demo still works.</Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      {bench && !stopped && (
        <Alert.Root status="warning">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Bench mode</Alert.Title>
            <Alert.Description>
              The board is the LIN master itself. Switch to Bridge or Sniff before installing it in the car.
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      {stopped && (
        <Alert.Root status="error">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>Bench master stopped</Alert.Title>
            <Alert.Description>
              It saw another LIN master on the bus, so it only listens now. That happens when a board in bench mode
              is connected to the car.
            </Alert.Description>
          </Alert.Content>
        </Alert.Root>
      )}
      {s.notice && (
        <Alert.Root status={s.notice.status}>
          <Alert.Indicator />
          <Alert.Description>{s.notice.text}</Alert.Description>
        </Alert.Root>
      )}
    </Stack>
  );
}

export function App() {
  const s = useConsole();
  const [firmwareOpen, setFirmwareOpen] = useState(false);
  const connected = !!s.link;

  return (
    <Box minH="100vh" bg="gray.50">
      <Box as="header" position="sticky" top="0" zIndex="sticky" bg="white" borderBottomWidth="1px">
        <Container maxW="7xl" py="3">
          <Flex align="center" gap="3" wrap="wrap">
            <Heading size="md" whiteSpace="nowrap">
              LIN Light Console
            </Heading>
            <Status />
            <Spacer />
            <Flex gap="2" wrap="wrap">
              <Button size="sm" variant="outline" onClick={() => setFirmwareOpen(true)}>
                <Cpu /> Firmware update
              </Button>
              <Button size="sm" variant="outline" disabled={connected} onClick={() => demo.open()}>
                <CirclePlay /> Demo
              </Button>
              {connected ? (
                <Button size="sm" variant="outline" onClick={() => void s.disconnect()}>
                  <Unplug /> Disconnect
                </Button>
              ) : (
                <>
                  {s.want && !s.updating && (
                    <Button size="sm" variant="ghost" onClick={() => void s.disconnect()}>
                      Stop waiting
                    </Button>
                  )}
                  <Button size="sm" colorPalette="blue" disabled={!serialSupported} onClick={() => void connectBoard()}>
                    <Usb /> {s.want ? 'Reconnect' : 'Connect board'}
                  </Button>
                </>
              )}
            </Flex>
          </Flex>
        </Container>
      </Box>

      <Container maxW="7xl" py="4">
        <Notices />
        <Grid templateColumns={{ base: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' }} gap="4">
          <Stack gap="4" minW="0">
            <ModeCard />
            <BacklightCard />
            <ButtonsCard />
          </Stack>
          <Stack gap="4" minW="0">
            <BusCard />
            <FramesCard />
          </Stack>
          <GridItem colSpan={{ base: 1, lg: 2 }} minW="0">
            <LogCard />
          </GridItem>
        </Grid>
        <Text textStyle="xs" color="fg.muted" mt="4">
          Talks to the adapter firmware over USB serial (Web Serial, Chrome or Edge). Times are taken in the browser
          when a line arrives. Button names come from waldo22's capture; unknown codes are shown in hex.
        </Text>
      </Container>

      <FirmwareDialog open={firmwareOpen} onOpenChange={setFirmwareOpen} />
    </Box>
  );
}
