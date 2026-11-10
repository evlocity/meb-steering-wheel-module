import { useEffect } from 'react';
import { Portal, Stack, Toast, Toaster, createToaster } from '@chakra-ui/react';
import { serialSupported } from '../console/serial';
import { useConsole } from '../useConsole';
import { t } from '../i18n';

const toaster = createToaster({ placement: 'top', overlap: false, max: 4 });

// Same colours as the Alerts these toasts replaced.
const PALETTE: Record<string, string> = {
  info: 'blue',
  warning: 'orange',
  error: 'red',
  success: 'green',
};

// Keeps one toast per id in step with the store; the store decides when a notice goes away.
function show(id: string, on: boolean, opts: { type: string; title: string; description?: string }) {
  if (!on) {
    if (toaster.isVisible(id)) toaster.dismiss(id);
    return;
  }
  const t = { ...opts, id, duration: Infinity, closable: true };
  if (toaster.isVisible(id)) toaster.update(id, t);
  else toaster.create(t);
}

export function Notices() {
  const s = useConsole();
  const stopped = s.mode === 'carsim' && !!s.carsimState?.startsWith('stopped');
  const notice = s.notice;

  useEffect(() => {
    show('browser', !serialSupported, {
      type: 'error',
      title: t.notices.noSerialTitle,
      description: t.notices.noSerialText,
    });
  }, []);

  useEffect(() => {
    show('carsim-stopped', stopped, {
      type: 'error',
      title: t.notices.carsimStoppedTitle,
      description: t.notices.carsimStoppedText,
    });
  }, [stopped]);

  useEffect(
    () =>
      s.onToast((msg) =>
        toaster.create({ type: msg.status, title: msg.text, duration: msg.status === 'error' ? 8000 : 4000, closable: true }),
      ),
    [s],
  );

  useEffect(() => {
    show('notice', !!notice, {
      type: notice?.status ?? 'info',
      title: notice?.text ?? '',
    });
  }, [notice]);

  return (
    <Portal>
      <Toaster toaster={toaster} insetInline={{ mdDown: '4' }}>
        {(toast) => {
          const c = PALETTE[toast.type ?? 'info'] ?? 'blue';
          return (
            <Toast.Root
              width={{ md: 'md' }}
              boxShadow="lg"
              bg={`${c}.100`}
              color={`${c}.800`}
              borderWidth="1px"
              borderColor={`${c}.300`}
            >
              <Toast.Indicator color={`${c}.600`} />
              <Stack gap="1" flex="1" maxW="100%">
                {toast.title && <Toast.Title>{toast.title}</Toast.Title>}
                {toast.description && <Toast.Description>{toast.description}</Toast.Description>}
              </Stack>
              {toast.closable && <Toast.CloseTrigger color="inherit" />}
            </Toast.Root>
          );
        }}
      </Toaster>
    </Portal>
  );
}
