import { Alert, Anchor, Button, Group, Loader, Stack, Tabs, Text, Title } from '@mantine/core';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useStore } from 'zustand';
import { ErrorBoundary } from '../../app/ErrorBoundary';
import { loadProject, saveProject } from '../../data/db';
import { useT, type Params, type UiKey } from '../../i18n';
import { startAutosave, type SaveStatus } from '../../state/autosave';
import { isDirty, projectStore } from '../../state/projectStore';
import { describeError } from '../../ui/toasts';
import { InstallationsPage } from '../antennas/InstallationsPage';
import { CalculationPage } from '../calculation/CalculationPage';
import { DocumentPage } from '../document/DocumentPage';
import type { HelpTopic } from '../help/content';
import { HelpLink } from '../help/HelpPage';
import { SiteForm } from '../site/SiteForm';
import { exportProject } from './ProjectList';

const TABS = ['site', 'antennas', 'calculation', 'document'] as const;
/** The other two tabs have the link in the section with the notes. */
const HELP_TOPICS: Record<string, HelpTopic> = { site: 'start', document: 'limits' };
const editingText = (e: KeyboardEvent) =>
  e.target instanceof HTMLElement &&
  e.target.matches('input:not([type=checkbox]):not([type=radio]):not([type=color]), textarea');

/** A new key for every project resets the page state. */
export default function ProjectPage() {
  const { id = '', tab = 'site' } = useParams();
  return <OpenProject key={id} id={id} tab={tab} />;
}

function OpenProject({ id, tab }: { id: string; tab: string }) {
  const { t } = useT();
  const navigate = useNavigate();
  const [status, setStatus] = useState<SaveStatus>('saved');
  const [failure, setFailure] = useState<{ key: UiKey; params: Params } | null>(null);
  const project = useStore(projectStore, (s) => s.project);
  const canUndo = useStore(projectStore, (s) => s.past.length > 0);
  const canRedo = useStore(projectStore, (s) => s.future.length > 0);
  const dirty = useStore(projectStore, isDirty);
  const { undo, redo } = projectStore.getState();

  useEffect(() => {
    let active = true;
    const autosave = startAutosave(projectStore, saveProject, setStatus);
    loadProject(id).then(
      (p) => {
        if (!active) return;
        if (p) projectStore.getState().open(p);
        else setFailure({ key: 'projects.notFound', params: {} });
      },
      (e: unknown) => {
        if (active) setFailure(describeError(e));
      },
    );
    const leave = (e: BeforeUnloadEvent) => {
      if (!isDirty(projectStore.getState())) return;
      void autosave.flush();
      e.preventDefault();
    };
    const hide = () => {
      if (document.visibilityState === 'hidden') void autosave.flush();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('beforeunload', leave);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('beforeunload', leave);
      void autosave.flush().finally(() => {
        autosave.stop();
        if (projectStore.getState().project?.id === id) projectStore.getState().close();
      });
    };
  }, [id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const current = projectStore.getState();
      if (e.code === 'KeyS' && current.project) {
        e.preventDefault();
        exportProject(current.project, t('projects.untitled'));
      } else if (e.code === 'KeyZ' && !editingText(e)) {
        e.preventDefault();
        if (e.shiftKey) current.redo();
        else current.undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [t]);

  if (failure)
    return (
      <Alert color="red" title={t('projects.damaged')}>
        <Text>{t(failure.key, failure.params)}</Text>
        <Anchor component={Link} to="/">
          {t('nav.projects')}
        </Anchor>
      </Alert>
    );
  if (!project || project.id !== id) return <Loader />;
  const problem = status === 'conflict' || status === 'quota' || status === 'failed';
  return (
    <Stack>
      <Group justify="space-between">
        <Title order={1} size="h2">
          {project.site.name || t('projects.untitled')}
        </Title>
        <Group gap="xs">
          {problem ? null : (
            <Text size="sm" c="dimmed" aria-live="polite">
              {t(dirty ? 'save.saving' : 'save.saved')}
            </Text>
          )}
          <Button size="compact-md" variant="default" disabled={!canUndo} onClick={undo}>
            {t('common.undo')}
          </Button>
          <Button size="compact-md" variant="default" disabled={!canRedo} onClick={redo}>
            {t('common.redo')}
          </Button>
          <Button
            size="compact-md"
            variant="default"
            onClick={() => exportProject(project, t('projects.untitled'))}
          >
            {t('projects.export')}
          </Button>
        </Group>
      </Group>
      {problem ? <Alert color="red">{t(`save.${status}`)}</Alert> : null}
      <Tabs value={tab} onChange={(v) => void navigate(`/project/${id}/${v}`)} keepMounted={false}>
        <Tabs.List mb="md">
          {TABS.map((x) => (
            <Tabs.Tab key={x} value={x}>
              {t(`tab.${x}`)}
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {HELP_TOPICS[tab] ? <HelpLink topic={HELP_TOPICS[tab]} /> : null}
        <ErrorBoundary key={tab}>
          <Tabs.Panel value="site">
            <SiteForm project={project} />
          </Tabs.Panel>
          <Tabs.Panel value="antennas">
            <InstallationsPage project={project} />
          </Tabs.Panel>
          <Tabs.Panel value="calculation">
            <CalculationPage project={project} />
          </Tabs.Panel>
          <Tabs.Panel value="document">
            <DocumentPage project={project} />
          </Tabs.Panel>
        </ErrorBoundary>
      </Tabs>
    </Stack>
  );
}
