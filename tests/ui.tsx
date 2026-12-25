import '@testing-library/jest-dom/vitest';
import { cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, vi } from 'vitest';
import { Providers, routes } from '../src/app/App';
import { usePreferences } from '../src/app/preferences';
import { handleRequest } from '../src/calc/handle';
import type { Request, Response } from '../src/calc/protocol';
import { db } from '../src/data/db';
import { setLanguage } from '../src/i18n';
import { projectStore } from '../src/state/projectStore';
import { useResults } from '../src/state/results';
import { useToasts } from '../src/ui/toasts';

/** Runs the real calculation in the same thread. */
class InlineWorker {
  onmessage: ((e: { data: Response }) => void) | null = null;
  onerror = null;
  terminate() {
    this.onmessage = null;
  }
  postMessage(m: Request) {
    setTimeout(() => handleRequest(structuredClone(m), (data) => this.onmessage?.({ data })), 0);
  }
}
export const saved: { name: string; blob: Blob }[] = [];

export function setupUi() {
  vi.stubGlobal('Worker', InlineWorker);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  })) as unknown as typeof window.matchMedia;
  Element.prototype.scrollIntoView = () => {};
  let last: Blob | null = null;
  URL.createObjectURL = (b) => {
    last = b as Blob;
    return 'blob:test';
  };
  URL.revokeObjectURL = () => {};
  HTMLAnchorElement.prototype.click = function click() {
    if (this.download && last) saved.push({ name: this.download, blob: last });
  };
  beforeEach(async () => {
    saved.length = 0;
    localStorage.clear();
    await Promise.all(db.tables.map((t) => t.clear()));
    usePreferences.getState().set({ language: 'en', map: 'vector' });
    useToasts.setState({ toasts: [] });
    useResults.setState({ projectId: null, entries: {}, running: null });
    projectStore.getState().close();
    await setLanguage('en');
  });
  afterEach(cleanup);
}

export function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  return {
    router,
    user: userEvent.setup(),
    ...render(
      <Providers>
        <RouterProvider router={router} />
      </Providers>,
    ),
  };
}
