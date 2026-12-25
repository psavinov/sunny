import {
  Button,
  Fieldset,
  Group,
  List,
  Loader,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { lazy, Suspense, useState } from 'react';
import type { Project, Site } from '../../domain/schema';
import { useT } from '../../i18n';
import type { LatLon } from '../../map/geo';
import { addressAt, findAddress, type Place } from '../../map/geocode';
import { projectStore } from '../../state/projectStore';
import { NumericInput, TextField } from '../../ui/fields';
import { useToasts } from '../../ui/toasts';
import { TerrainForm } from './TerrainForm';
import { useNames } from '../antennas/InstallationEditor';

const SiteMap = lazy(() => import('../../map/SiteMap'));

/** In two columns the map takes the rest of the window, so that the page does not scroll. */
const MAP_HEIGHT = { base: 480, lg: 'clamp(240px, calc(100dvh - 590px), 600px)' };

/** Addresses written by the application. They can be replaced, text of the user cannot. */
const written = new Set<string>();
let lookup = 0;

/** Writes the address of a place chosen on the map into the two address fields. */
async function fillAddress(projectId: string, p: LatLon, language: string): Promise<void> {
  const mine = ++lookup;
  const open = () => {
    const { project } = projectStore.getState();
    return mine === lookup && project?.id === projectId ? project : null;
  };
  const free = (text: string) => !text.trim() || written.has(text);
  const before = open()?.site;
  // Nothing to fill, so nothing is sent.
  if (!before || !(free(before.ownerAddress) || free(before.location))) return;
  try {
    const address = await addressAt(p, language);
    const site = open()?.site;
    if (!address || !site) return;
    written.add(address);
    projectStore.getState().updateSite({
      ...(free(site.ownerAddress) ? { ownerAddress: address } : {}),
      ...(free(site.location) ? { location: address } : {}),
    });
  } catch {
    if (open()) useToasts.getState().show('site.noAddress', {}, 'error');
  }
}

function AddressSearch({ onPick }: { onPick: (p: LatLon) => void }) {
  const { t, language } = useT();
  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState(false);
  const search = async () => {
    setBusy(true);
    try {
      setPlaces(await findAddress(query, language));
    } catch {
      useToasts.getState().show('err.network', {}, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void search();
      }}
    >
      <Group align="end">
        <TextInput
          style={{ flex: 1 }}
          label={t('site.address')}
          description={t('site.addressHint')}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
        />
        <Button type="submit" loading={busy} disabled={!query.trim()}>
          {t('site.find')}
        </Button>
      </Group>
      {places?.length === 0 ? (
        <Text size="sm" mt="xs">
          {t('site.notFound')}
        </Text>
      ) : null}
      <List listStyleType="none" mt="xs">
        {places?.map((p) => (
          <List.Item key={`${p.latitude} ${p.longitude}`}>
            <Button
              variant="subtle"
              size="compact-sm"
              onClick={() => {
                onPick(p);
                setPlaces(null);
              }}
            >
              {p.label}
            </Button>
          </List.Item>
        ))}
      </List>
    </form>
  );
}

export function SiteForm({ project }: { project: Project }) {
  const { t, language } = useT();
  const { site } = project;
  const { updateSite } = projectStore.getState();
  const owners = useNames('owner');
  const affiliations = useNames('ownership');
  const field = (
    key: Exclude<keyof Site, 'position'>,
    label: string,
    extra: { multiline?: boolean; suggestions?: string[] } = {},
  ) => (
    <TextField
      label={label}
      value={site[key]}
      {...extra}
      onCommit={(v) => updateSite({ [key]: v })}
    />
  );
  const setPosition = (p: LatLon) =>
    updateSite({
      position: {
        latitude: Math.round(p.latitude * 1e7) / 1e7,
        longitude: Math.round(p.longitude * 1e7) / 1e7,
      },
    });
  const pickOnMap = (p: LatLon) => {
    setPosition(p);
    void fillAddress(project.id, p, language);
  };
  return (
    <SimpleGrid cols={{ base: 1, lg: 2 }}>
      <Fieldset legend={t('site.details')}>
        <Stack>
          {field('name', t('site.name'))}
          {field('owner', t('site.owner'), { suggestions: owners })}
          {field('ownership', t('site.ownership'), { suggestions: affiliations })}
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            {field('ownerAddress', t('site.ownerAddress'), { multiline: true })}
            {field('location', t('site.location'), { multiline: true })}
          </SimpleGrid>
          {field('commissioningYear', t('site.year'))}
          {field('reconstruction', t('site.reconstruction'), { multiline: true })}
          {field('operatingHours', t('site.hours'))}
        </Stack>
      </Fieldset>
      <Fieldset legend={t('site.position')}>
        <Stack>
          <Group grow>
            <NumericInput
              label={t('site.latitude')}
              min={-85}
              max={85}
              digits={7}
              value={site.position?.latitude ?? null}
              onCommit={(latitude) => setPosition({ longitude: 0, ...site.position, latitude })}
            />
            <NumericInput
              label={t('site.longitude')}
              min={-180}
              max={180}
              digits={7}
              value={site.position?.longitude ?? null}
              onCommit={(longitude) => setPosition({ latitude: 0, ...site.position, longitude })}
            />
          </Group>
          <AddressSearch onPick={setPosition} />
          {site.position ? null : (
            <Text size="sm" c="dimmed">
              {t('site.noPosition')}
            </Text>
          )}
          <Suspense fallback={<Loader />}>
            <SiteMap
              key={site.position ? `${site.position.latitude} ${site.position.longitude}` : 'none'}
              position={site.position}
              installations={project.installations}
              onPick={pickOnMap}
              onMoveCentre={pickOnMap}
              hint={t('map.clickMove')}
              height={MAP_HEIGHT}
            />
          </Suspense>
          <TerrainForm project={project} />
        </Stack>
      </Fieldset>
    </SimpleGrid>
  );
}
