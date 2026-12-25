import { Alert, Button, Stack, Text } from '@mantine/core';
import { Component, type ReactNode } from 'react';
import { useT } from '../i18n';

function Failure({ detail }: { detail: string }) {
  const { t } = useT();
  return (
    <Alert color="red" title={t('err.title')} m="md">
      <Stack align="start">
        <Text>{t('err.crash')}</Text>
        <Text size="sm" c="dimmed">
          {detail}
        </Text>
        <Button onClick={() => window.location.reload()}>{t('common.reload')}</Button>
      </Stack>
    </Alert>
  );
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }
  override render() {
    return this.state.error ? <Failure detail={this.state.error.message} /> : this.props.children;
  }
}
