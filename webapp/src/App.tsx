import { useEffect, useState } from 'react';
import { Badge, Box, Button, Container, Flex, Grid, GridItem, Heading, Spacer, Stack } from '@chakra-ui/react';
import { CirclePlay, Cpu, Unplug, Usb } from 'lucide-react';
import { demo } from './console/demo';
import { connectBoard, serialSupported } from './console/serial';
import { useConsole } from './useConsole';
import { t } from './i18n';
import { BacklightCard } from './components/BacklightCard';
import { BusCard } from './components/BusCard';
import { ButtonsCard } from './components/ButtonsCard';
import { FirmwareDialog } from './components/FirmwareDialog';
import { FramesCard } from './components/FramesCard';
import { LogCard } from './components/LogCard';
import { ModeCard } from './components/ModeCard';
import { SettingsCard } from './components/SettingsCard';
import { ModulesCard } from './components/ModulesCard';
import { Notices } from './components/Notices';

function Status() {
  const s = useConsole();
  let palette = 'gray';
  let text = t.status.notConnected;
  if (s.link) {
    palette = 'green';
    text = (s.link.kind === 'demo' ? t.status.demo : t.status.connected) + (s.mode ? ` · ${s.mode}` : '');
  } else if (s.updating) {
    palette = 'blue';
    text = t.status.updateMode;
  } else if (s.want) {
    palette = 'orange';
    text = s.restarting ? t.status.restarting : t.status.waiting;
  }
  return (
    <Badge colorPalette={palette} variant="subtle" size="lg" role="status" aria-live="polite">
      <Box w="2" h="2" borderRadius="full" bg="currentColor" />
      {text}
    </Badge>
  );
}

export function App() {
  const s = useConsole();
  const [firmwareOpen, setFirmwareOpen] = useState(false);
  const connected = !!s.link;
  const unsaved = connected && s.settingsSaved === false;

  // The browser asks before closing or reloading the page while settings are unsaved.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  return (
    <Box minH="100vh" bg="gray.200">
      <Box as="header" position="sticky" top="0" zIndex="sticky" bg="white" borderBottomWidth="1px" boxShadow="sm">
        <Container maxW="7xl" py="3">
          <Flex align="center" gap="3" wrap="wrap">
            <Heading size="md" whiteSpace="nowrap">
              {t.app.title}
            </Heading>
            <Status />
            {s.link && s.build != null && (
              <Badge variant="outline" size="lg" fontFamily="mono">
                {t.app.version(s.build)}
              </Badge>
            )}
            {s.link && s.hardware != null && (
              <Badge variant="outline" size="lg" fontFamily="mono">
                {t.app.hardware(s.hardware)}
              </Badge>
            )}
            <Spacer />
            <Flex gap="2" wrap="wrap">
              <Button size="sm" variant="outline" onClick={() => setFirmwareOpen(true)}>
                <Cpu /> {t.app.firmwareUpdate}
              </Button>
              <Button size="sm" variant="outline" disabled={connected} onClick={() => demo.open()}>
                <CirclePlay /> {t.app.demo}
              </Button>
              {connected ? (
                <Button size="sm" variant="outline" onClick={() => void s.disconnect()}>
                  <Unplug /> {t.app.disconnect}
                </Button>
              ) : (
                <>
                  {s.want && !s.updating && (
                    <Button size="sm" variant="ghost" onClick={() => void s.disconnect()}>
                      {t.app.stopWaiting}
                    </Button>
                  )}
                  <Button size="sm" colorPalette="blue" disabled={!serialSupported} onClick={() => void connectBoard()}>
                    <Usb /> {s.want ? t.app.reconnect : t.app.connect}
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
            <SettingsCard />
            <ModulesCard />
          </Stack>
          <Stack gap="4" minW="0">
            <BacklightCard />
            <ButtonsCard />
            <BusCard />
            <FramesCard />
          </Stack>
          <GridItem colSpan={{ base: 1, lg: 2 }} minW="0">
            <LogCard />
          </GridItem>
        </Grid>
      </Container>

      <FirmwareDialog open={firmwareOpen} onOpenChange={setFirmwareOpen} />
    </Box>
  );
}
