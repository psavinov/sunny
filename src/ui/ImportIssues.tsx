import { Button, List, Modal } from '@mantine/core';
import type { ImportIssue } from '../data/importTypes';
import { codeKey, useT } from '../i18n';

export function ImportIssues({
  issues,
  onClose,
}: {
  issues: ImportIssue[] | null;
  onClose: () => void;
}) {
  const { t } = useT();
  return (
    <Modal
      opened={issues !== null}
      onClose={onClose}
      title={t('imp.title')}
      size="lg"
      closeButtonProps={{ 'aria-label': t('common.close') }}
    >
      {issues?.length === 0 ? (
        <p>{t('imp.ok')}</p>
      ) : (
        <List>
          {issues?.map((i) => (
            <List.Item key={JSON.stringify(i)}>{t(codeKey('imp', i.code), i.params)}</List.Item>
          ))}
        </List>
      )}
      <Button mt="md" onClick={onClose}>
        {t('common.close')}
      </Button>
    </Modal>
  );
}
