import { Button, Group, Modal, Text } from '@mantine/core';
import { useState } from 'react';
import { useT } from '../i18n';

/** Asks before deleting something that cannot be restored. */
export function useConfirmDelete() {
  const { t } = useT();
  const [pending, setPending] = useState<{ name: string; action: () => void } | null>(null);
  const close = () => setPending(null);
  const dialog = (
    <Modal
      opened={pending !== null}
      onClose={close}
      title={t('common.delete')}
      closeButtonProps={{ 'aria-label': t('common.close') }}
    >
      <Text>{t('common.confirmDelete', { name: pending?.name ?? '' })}</Text>
      <Group mt="md" justify="flex-end">
        <Button variant="default" onClick={close}>
          {t('common.cancel')}
        </Button>
        <Button
          color="red"
          onClick={() => {
            pending?.action();
            close();
          }}
        >
          {t('common.delete')}
        </Button>
      </Group>
    </Modal>
  );
  return { ask: (name: string, action: () => void) => setPending({ name, action }), dialog };
}
