import { createTheme, Loader, MantineProvider } from '@mantine/core';
import { lazy, Suspense, useEffect } from 'react';
import { createHashRouter, Link, RouterProvider, type RouteObject } from 'react-router';
import { CataloguePage } from '../features/catalogue/CataloguePage';
import { ComponentsPage } from '../features/help/ComponentsPage';
import { HelpPage } from '../features/help/HelpPage';
import { ProjectList } from '../features/projects/ProjectList';
import { ReferencesPage } from '../features/references/ReferencesPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { setLanguage, useT } from '../i18n';
import { ErrorBoundary } from './ErrorBoundary';
import { usePreferences } from './preferences';
import { Shell } from './Shell';

const ProjectPage = lazy(() => import('../features/projects/ProjectPage'));

function NotFound() {
  const { t } = useT();
  return (
    <p>
      {t('common.notFound')}. <Link to="/">{t('nav.projects')}</Link>
    </p>
  );
}

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Shell />,
    children: [
      { index: true, element: <ProjectList /> },
      {
        path: 'project/:id/:tab?/:mode?',
        element: (
          <Suspense fallback={<Loader />}>
            <ProjectPage />
          </Suspense>
        ),
      },
      { path: 'catalogue', element: <CataloguePage /> },
      { path: 'references', element: <ReferencesPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'help/:topic?', element: <HelpPage /> },
      { path: 'components', element: <ComponentsPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
];

/** Shade 8 gives white text on buttons enough contrast. */
const theme = createTheme({ primaryShade: 8 });

export function Providers({ children }: { children: React.ReactNode }) {
  const language = usePreferences((s) => s.language);
  useEffect(() => {
    void setLanguage(language);
  }, [language]);
  return (
    <MantineProvider
      theme={theme}
      defaultColorScheme="auto"
      env={import.meta.env.MODE === 'test' ? 'test' : 'default'}
    >
      <ErrorBoundary>{children}</ErrorBoundary>
    </MantineProvider>
  );
}

/** Hash routes work on any static host without server rules. */
export function App() {
  return (
    <Providers>
      <RouterProvider router={createHashRouter(routes)} />
    </Providers>
  );
}
