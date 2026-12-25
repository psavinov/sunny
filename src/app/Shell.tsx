import {
  AppShell,
  Anchor,
  Container,
  Group,
  SegmentedControl,
  Select,
  Text,
  useMantineColorScheme,
  type MantineColorScheme,
} from '@mantine/core';
import { NavLink, Outlet } from 'react-router';
import { useT, type UiKey } from '../i18n';
import { Toasts } from '../ui/toasts';
import { ErrorBoundary } from './ErrorBoundary';
import { usePreferences } from './preferences';

const LINKS: [string, UiKey][] = [
  ['/', 'nav.projects'],
  ['/catalogue', 'nav.catalogue'],
  ['/references', 'nav.references'],
  ['/settings', 'nav.settings'],
  ['/help', 'nav.help'],
];

export function LanguageSwitcher() {
  const { t } = useT();
  const { language, set } = usePreferences();
  return (
    <SegmentedControl
      size="xs"
      aria-label={t('lang.label')}
      value={language}
      onChange={(v) => set({ language: v === 'ru' ? 'ru' : 'en' })}
      data={[
        { value: 'ru', label: 'Русский' },
        { value: 'en', label: 'English' },
      ]}
    />
  );
}

function ThemeSwitcher() {
  const { t } = useT();
  const { colorScheme, setColorScheme } = useMantineColorScheme();
  return (
    <Select
      size="xs"
      w={130}
      aria-label={t('theme.label')}
      value={colorScheme}
      allowDeselect={false}
      onChange={(v) => setColorScheme(v as MantineColorScheme)}
      data={[
        { value: 'light', label: t('theme.light') },
        { value: 'dark', label: t('theme.dark') },
        { value: 'auto', label: t('theme.auto') },
      ]}
    />
  );
}

export function Shell() {
  const { t } = useT();
  return (
    <AppShell header={{ height: { base: 96, md: 56 } }} padding="md">
      <AppShell.Header>
        <a
          href="#main"
          className="skip-link"
          onClick={(e) => {
            e.preventDefault();
            document.getElementById('main')?.focus();
          }}
        >
          {t('nav.skip')}
        </a>
        <Group h="100%" px="md" justify="space-between" gap="xs">
          <Group gap="md" component="nav" aria-label={t('nav.main')}>
            <Group gap={6} wrap="nowrap">
              <img src="./icon.svg" alt="" width={24} height={24} />
              <Text fw={700}>Sunny</Text>
            </Group>
            {LINKS.map(([to, key]) => (
              <Anchor key={to} component={NavLink} to={to} end={to === '/'} className="nav-link">
                {t(key)}
              </Anchor>
            ))}
          </Group>
          <Group gap="xs">
            <LanguageSwitcher />
            <ThemeSwitcher />
          </Group>
        </Group>
      </AppShell.Header>
      <AppShell.Main id="main" tabIndex={-1}>
        <Container size="xl" px={0}>
          <ErrorBoundary>
            <Outlet />
          </ErrorBoundary>
        </Container>
      </AppShell.Main>
      <Toasts />
    </AppShell>
  );
}
