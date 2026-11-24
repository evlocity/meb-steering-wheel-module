import { useState } from 'react';
import {
  Alert,
  Badge,
  Box,
  Button,
  Checkbox,
  CloseButton,
  Dialog,
  Flex,
  List,
  Portal,
  SimpleGrid,
  Spacer,
  Text,
} from '@chakra-ui/react';
import { OctagonAlert } from 'lucide-react';
import { MODES, type Mode } from '../console/lin';
import { ago, useConsole } from '../useConsole';
import { t } from '../i18n';
import { Rich } from '../i18n/Rich';

/** Shown whenever the user picks car sim: the board must not be in the car. */
function CarsimDangerDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog.Root
      role="alertdialog"
      open={open}
      onOpenChange={(e) => !e.open && onClose()}
      lazyMount
      unmountOnExit
      placement="center"
      size="md"
    >
      <Portal>
        <Dialog.Backdrop bg="blackAlpha.700" />
        <Dialog.Positioner>
          <Dialog.Content borderTopWidth="6px" borderTopColor="red.600">
            <CarsimDangerContent close={onClose} />
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

function CarsimDangerContent({ close }: { close: () => void }) {
  const s = useConsole();
  const [benchOnly, setBenchOnly] = useState(false);
  const [notInCar, setNotInCar] = useState(false);
  const now = performance.now();
  // Outside car sim, any frame means some other LIN master (the car, a tester, a second board) is
  // talking on this bus, and a second master would collide with it.
  const busActive = s.mode !== 'carsim' && s.lastFrameAt > 0 && now - s.lastFrameAt < 3000;

  return (
    <>
      <Dialog.Header>
        <Dialog.Title>
          <Flex gap="2" align="center" color="red.700">
            <OctagonAlert size={22} style={{ flexShrink: 0 }} /> {t.carsimDanger.title}
          </Flex>
        </Dialog.Title>
      </Dialog.Header>
      <Dialog.Body>
        <Text fontWeight="semibold">{t.carsimDanger.lead}</Text>
        <List.Root ps="5" mt="3" gap="1.5" textStyle="sm">
          {t.carsimDanger.points.map((p) => (
            <List.Item key={p}>
              <Rich text={p} />
            </List.Item>
          ))}
        </List.Root>
        {busActive && (
          <Alert.Root status="error" mt="4">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Title>{t.carsimDanger.blockedTitle}</Alert.Title>
              <Alert.Description>{t.carsimDanger.blockedText(ago(now - s.lastFrameAt))}</Alert.Description>
            </Alert.Content>
          </Alert.Root>
        )}
        <Box mt="4" p="3" bg="red.50" borderRadius="md" borderWidth="1px" borderColor="red.200">
          <Checkbox.Root
            colorPalette="red"
            checked={notInCar}
            onCheckedChange={(e) => setNotInCar(!!e.checked)}
            alignItems="flex-start"
          >
            <Checkbox.HiddenInput />
            <Checkbox.Control mt="0.5" />
            <Checkbox.Label>{t.carsimDanger.notInCar}</Checkbox.Label>
          </Checkbox.Root>
          <Checkbox.Root
            colorPalette="red"
            checked={benchOnly}
            onCheckedChange={(e) => setBenchOnly(!!e.checked)}
            alignItems="flex-start"
            mt="2"
          >
            <Checkbox.HiddenInput />
            <Checkbox.Control mt="0.5" />
            <Checkbox.Label>{t.carsimDanger.willSwitchBack}</Checkbox.Label>
          </Checkbox.Root>
        </Box>
      </Dialog.Body>
      <Dialog.Footer>
        <Button variant="outline" onClick={close}>
          {t.carsimDanger.cancel}
        </Button>
        <Button
          colorPalette="red"
          disabled={!notInCar || !benchOnly || busActive}
          onClick={() => {
            void s.send('mode carsim');
            close();
          }}
        >
          {t.carsimDanger.confirm}
        </Button>
      </Dialog.Footer>
      <Dialog.CloseTrigger asChild>
        <CloseButton size="sm" />
      </Dialog.CloseTrigger>
    </>
  );
}

/** The operation mode section of the Adapter settings card. */
export function ModeSetting() {
  const s = useConsole();
  // Not cleared on close, so the text doesn't change while the dialog fades out.
  const [confirm, setConfirm] = useState<Mode | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [danger, setDanger] = useState(false);
  const canSwitch = !!s.link && !!s.mode && !s.restarting;
  const toMode = s.restarting && 'mode' in s.restarting ? s.restarting.mode : null;

  const pick = (m: Mode) => {
    if (m === s.mode) return;
    if (m === 'carsim') setDanger(true);
    else {
      setConfirm(m);
      setConfirmOpen(true);
    }
  };

  const stopped = s.carsimState?.startsWith('stopped');
  const target = MODES.find((m) => m.id === confirm);
  return (
    <>
      <Flex align="center" gap="2" wrap="wrap">
        <Text fontWeight="semibold">{t.modeCard.title}</Text>
        <Spacer />
        {s.mode === 'carsim' && s.carsimState && (
          <Badge colorPalette={stopped ? 'red' : 'orange'} variant="subtle">
            {t.modeCard.carsimState(s.carsimState)}
          </Badge>
        )}
      </Flex>
      <SimpleGrid columns={{ base: 1, sm: 3 }} gap="2" mt="3">
        {MODES.map((m) => {
          const active = m.id === s.mode;
          return (
            <Button
              key={m.id}
              variant={active ? 'solid' : 'outline'}
              colorPalette={active ? 'blue' : 'gray'}
              fontWeight="semibold"
              aria-pressed={active}
              disabled={!canSwitch}
              loading={m.id === toMode}
              loadingText={m.title}
              title={m.id === toMode ? t.modeCard.switching(m.title) : undefined}
              onClick={() => pick(m.id)}
            >
              {m.title}
            </Button>
          );
        })}
      </SimpleGrid>

      <Dialog.Root
        role="alertdialog"
        open={confirmOpen}
        onOpenChange={(e) => setConfirmOpen(e.open)}
        lazyMount
        unmountOnExit
        placement="center"
      >
        <Portal>
          <Dialog.Backdrop />
          <Dialog.Positioner>
            <Dialog.Content>
              <Dialog.Header>
                <Dialog.Title>{t.modeCard.confirmTitle(target?.title ?? '')}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>
                <Text>{target?.description}</Text>
                <Alert.Root status="warning" mt="3" size="sm">
                  <Alert.Indicator />
                  <Alert.Description>{t.modeCard.confirmNote}</Alert.Description>
                </Alert.Root>
              </Dialog.Body>
              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>
                  <Button variant="outline">{t.modeCard.cancel}</Button>
                </Dialog.ActionTrigger>
                <Button
                  colorPalette="blue"
                  onClick={() => {
                    if (target) void s.send('mode ' + target.id);
                    setConfirmOpen(false);
                  }}
                >
                  {t.modeCard.confirmButton(target?.title ?? '')}
                </Button>
              </Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
      <CarsimDangerDialog open={danger} onClose={() => setDanger(false)} />
    </>
  );
}
