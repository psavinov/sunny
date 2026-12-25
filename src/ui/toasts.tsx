import { Notification, Stack } from '@mantine/core';
import { create } from 'zustand';
import { ImportError } from '../data/importTypes';
import { CalculationError } from '../calc/client';
import { codeKey, useT, type Params, type UiKey } from '../i18n';

interface Toast {
  id: number;
  key: UiKey;
  params: Params;
  kind: 'error' | 'info';
}
interface State {
  toasts: Toast[];
  show: (key: UiKey, params?: Params, kind?: Toast['kind']) => void;
  hide: (id: number) => void;
}
let next = 1;

export const useToasts = create<State>()((set) => ({
  toasts: [],
  show: (key, params = {}, kind = 'info') =>
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id: next++, key, params, kind }] })),
  hide: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function describeError(e: unknown): { key: UiKey; params: Params } {
  if (e instanceof ImportError || e instanceof CalculationError)
    return { key: codeKey('err', e.code), params: e.params };
  return { key: 'err.unexpected', params: { detail: e instanceof Error ? e.message : String(e) } };
}
export function showError(e: unknown): void {
  const { key, params } = describeError(e);
  useToasts.getState().show(key, params, 'error');
}

export function Toasts() {
  const { t } = useT();
  const { toasts, hide } = useToasts();
  return (
    <Stack
      aria-live="polite"
      style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 1000, maxWidth: 420 }}
    >
      {toasts.map((x) => (
        <Notification
          key={x.id}
          color={x.kind === 'error' ? 'red' : 'blue'}
          title={x.kind === 'error' ? t('err.title') : undefined}
          onClose={() => hide(x.id)}
          closeButtonProps={{ 'aria-label': t('common.close') }}
          withBorder
        >
          {t(x.key, x.params)}
        </Notification>
      ))}
    </Stack>
  );
}
