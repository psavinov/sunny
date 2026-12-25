// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { db } from '../src/data/db';
import { deserializeProject, serializeProject } from '../src/data/projectFile';
import { parsePattern } from '../src/features/catalogue/AntennaEditor';
import { parseList } from '../src/features/calculation/CalculationPage';
import { readPreferences, usePreferences } from '../src/app/preferences';
import { projectStore } from '../src/state/projectStore';
import { toCsv } from '../src/ui/files';
import { overpassAnswer, projectWithBuildings } from './buildings';
import { antFile, kmpFile, sampleProject } from './fixtures';
import { open, saved, setupUi } from './ui';

interface MapProps {
  onPick?: (p: { latitude: number; longitude: number }) => void;
  onMovePoint?: (id: string, p: { latitude: number; longitude: number }) => void;
}
vi.mock('../src/map/SiteMap', () => ({
  default: ({ onPick, onMovePoint }: MapProps) => (
    <div>
      <button type="button" onClick={() => onPick?.({ latitude: 55.751, longitude: 37.62 })}>
        map click
      </button>
      <button
        type="button"
        onClick={() => onMovePoint?.('cp1', { latitude: 55.75, longitude: 37.621 })}
      >
        map drag
      </button>
    </div>
  ),
}));
vi.mock('../src/map/mapImage', () => ({
  renderMapImage: async () => {
    throw new Error('offline');
  },
}));
vi.mock('../src/features/document/save', () => ({
  writeDocument: async (_m: unknown, f: string) => new Blob([f]),
}));
setupUi();

const stored = async (patch?: (p: ReturnType<typeof sampleProject>) => void) => {
  const p = sampleProject();
  patch?.(p);
  await db.projects.put(p);
  return p;
};
const state = () => projectStore.getState().project!;
const type = (label: string | RegExp, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};

describe('project list', () => {
  it('creates a project, saves changes and finds them again', async () => {
    const { user, router } = open('/');
    expect(await screen.findByText(/No projects yet/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'New project' }));
    await screen.findByLabelText('Facility name');
    type('Facility name', 'Tower 5');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Tower 5');
    await waitFor(async () => expect((await db.projects.toArray())[0]!.site.name).toBe('Tower 5'));
    await act(() => router.navigate('/'));
    expect(await screen.findByRole('link', { name: 'Tower 5' })).toBeVisible();
  });
  it('exports, duplicates and deletes after a question', async () => {
    const p = await stored();
    const { user } = open('/');
    await user.click(await screen.findByRole('button', { name: 'Save to a file' }));
    expect(saved[0]!.name).toBe('Test site.sunny.json');
    expect(deserializeProject(await saved[0]!.blob.text())).toEqual(p);
    await user.click(screen.getByRole('button', { name: 'Duplicate' }));
    await waitFor(() => expect(screen.getAllByRole('link', { name: 'Test site' })).toHaveLength(2));
    await user.click(screen.getAllByRole('button', { name: 'Delete' })[0]!);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(async () => expect(await db.projects.count()).toBe(1));
  });
  it('opens files and explains a damaged one', async () => {
    const { user, container } = open('/');
    await screen.findByText(/No projects yet/);
    const input = container.querySelector<HTMLInputElement>('input[type=file]')!;
    await user.upload(input, new File(['{'], 'bad.sunny.json', { type: 'application/json' }));
    expect(await screen.findByText(/damaged or has another format/)).toBeVisible();
    await user.upload(
      input,
      new File([serializeProject(sampleProject())], 'a.sunny.json', { type: 'application/json' }),
    );
    expect(await screen.findByLabelText('Facility name')).toHaveValue('Test site');
  });
  it('imports a Delphi project with the chosen angles', async () => {
    const { user, container } = open('/');
    await screen.findByText(/No projects yet/);
    fireEvent.change(container.querySelector('input[type=file]')!, {
      target: { files: [new File([kmpFile()], 'old.kmp')] },
    });
    await user.click(await screen.findByRole('button', { name: 'Import' }));
    expect(await screen.findByText(/VSWR 0.9 is impossible/)).toBeVisible();
    await user.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!);
    await screen.findByLabelText('Facility name');
    expect(state().installations[0]!.radiationAzimuthDeg).toBe(180);
  });
  it('saves everything to one file and asks about differences when it is opened', async () => {
    const p = await stored();
    const { user } = open('/');
    await user.click(await screen.findByRole('button', { name: 'Save everything' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0]!.name).toMatch(/\.sunny-bundle\.json$/);
    const text = await saved[0]!.blob.text();
    await db.projects.put({ ...p, site: { ...p.site, name: 'Changed here' } });
    await user.upload(
      screen.getByLabelText('Open a file'),
      new File([text], 'a.sunny-bundle.json', { type: 'application/json' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Open a bundle' });
    expect(within(dialog).getByText('Different')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Store in the browser' }));
    expect(await screen.findByText('The bundle is stored')).toBeVisible();
    expect(await screen.findByText('Test site')).toBeVisible();
    expect(screen.getByText('Changed here')).toBeVisible();
  });
  it('compares two projects', async () => {
    await stored();
    await stored((p) => {
      p.installations = [];
      p.site.name = 'Empty';
    });
    const { user } = open('/');
    await user.click(await screen.findByRole('button', { name: 'Compare' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/up to 63 m at an azimuth of 120°/)).toBeVisible();
    expect(await within(dialog).findAllByText('None')).toHaveLength(3);
  });
});

describe('project page', () => {
  it('explains a missing and a damaged project', async () => {
    const first = open('/project/none');
    expect(await screen.findByText(/not found in this browser/)).toBeVisible();
    first.unmount();
    await db.projects.put({ ...sampleProject(), id: 'bad', schemaVersion: 9 as never });
    open('/project/bad');
    expect(await screen.findByText(/newer version/)).toBeVisible();
  });
  it('undo and redo work by button and keyboard', async () => {
    const p = await stored();
    const { user } = open(`/project/${p.id}/site`);
    await screen.findByLabelText('Facility name');
    type('Facility name', 'B');
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(state().site.name).toBe('Test site');
    fireEvent.keyDown(document.body, { code: 'KeyZ', ctrlKey: true, shiftKey: true });
    expect(state().site.name).toBe('B');
    fireEvent.keyDown(document.body, { code: 'KeyZ', ctrlKey: true });
    await user.click(screen.getByRole('button', { name: 'Redo' }));
    expect(state().site.name).toBe('B');
    fireEvent.keyDown(document.body, { code: 'KeyS', metaKey: true });
    expect(saved.at(-1)!.name).toBe('B.sunny.json');
  });
  it('sets the position by map, number and address', async () => {
    const p = await stored((q) => {
      q.site.position = null;
    });
    const { user } = open(`/project/${p.id}/site`);
    await user.click(await screen.findByRole('button', { name: 'map click' }));
    expect(state().site.position).toEqual({ latitude: 55.751, longitude: 37.62 });
    type('Latitude, °', '95');
    expect(screen.getByText(/between -85 and 85/)).toBeVisible();
    type('Latitude, °', '59,93');
    expect(state().site.position!.latitude).toBe(59.93);
    const answer = vi.fn(
      async () =>
        new Response(
          JSON.stringify([{ display_name: 'Red Square', lat: '55.7539', lon: '37.6208' }]),
        ),
    );
    vi.stubGlobal('fetch', answer);
    await user.type(screen.getByLabelText('Address'), 'Red Square');
    expect(answer).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Find' }));
    await user.click(await screen.findByRole('button', { name: 'Red Square' }));
    expect(state().site.position).toEqual({ latitude: 55.7539, longitude: 37.6208 });
  });
  it('reports a failed address search', async () => {
    const p = await stored();
    const { user } = open(`/project/${p.id}/site`);
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('offline');
    });
    await user.type(await screen.findByLabelText('Address'), 'Nowhere');
    await user.click(screen.getByRole('button', { name: 'Find' }));
    expect(
      await screen.findByText(/map service cannot be reached/, {}, { timeout: 3000 }),
    ).toBeVisible();
  });
});

describe('antennas', () => {
  // The simulated browser draws 100 rows for each letter of the search, which is slow on a busy computer.
  it('adds an antenna from the catalogue and edits everything', async () => {
    const p = await stored((q) => {
      q.installations = [];
    });
    const { user } = open(`/project/${p.id}/antennas`);
    await user.click(await screen.findByRole('button', { name: 'Add an antenna' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Search'), 'kathrein');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(
      await screen.findByText(/Kathrein 742150X8.*not confirmed by a manufacturer/),
    ).toBeVisible();
    type('Distance from the centre, m', '2.5');
    type('Feeder length, m', '40');
    type('Number of jumpers', '1.5');
    expect(screen.getByText('Enter a number')).toBeVisible();
    type('Number of jumpers', '2');
    type('Feeder', 'EC5-50');
    await user.click(screen.getByRole('button', { name: /Use the catalogue value/ }));
    const i = state().installations[0]!;
    expect(i).toMatchObject({
      distanceM: 2.5,
      feederLengthM: 40,
      jumperCount: 2,
      feederName: 'EC5-50',
    });
    expect(i.feederLossDbPerM).toBeCloseTo(0.037, 2);
    await user.click(screen.getByRole('button', { name: 'Add a channel' }));
    type('Frequency, MHz: Channel 2', '1800');
    type('Power, W: Channel 2', '5');
    await user.click(screen.getByLabelText('Enabled: Channel 1'));
    expect(
      state().installations[0]!.channels.map((c) => [c.enabled, c.frequencyMHz, c.powerW]),
    ).toEqual([
      [false, 900, 10],
      [true, 1800, 5],
    ]);
    await user.click(screen.getByRole('button', { name: 'Delete: Channel 1' }));
    expect(state().installations[0]!.channels).toHaveLength(1);
  }, 20_000);
  it('orders, copies, switches off and deletes', async () => {
    const p = await stored();
    const { user } = open(`/project/${p.id}/antennas`);
    await user.click(await screen.findByRole('button', { name: 'Move down: 1. Panel <A> & "B"' }));
    expect(state().installations.map((i) => i.antenna.name)[0]).toBe('Whip');
    await user.click(screen.getByRole('button', { name: 'Duplicate: 1. Whip' }));
    await user.click(screen.getByLabelText('Enabled: 1. Whip'));
    expect(state().installations.map((i) => i.enabled)).toEqual([false, true, true]);
    await user.click(screen.getByRole('button', { name: 'Delete: 1. Whip' }));
    type('Height, m: 1. Whip', '12');
    expect(state().installations.map((i) => i.heightM)).toEqual([12, 30]);
  });
});

describe('calculation', () => {
  it('shows zones, marks them outdated, and adds points from the map', async () => {
    const p = await stored();
    const { user } = open(`/project/${p.id}/calculation`);
    await user.click(await screen.findByRole('button', { name: 'Calculate' }));
    expect(await screen.findByText(/up to 63 m at an azimuth of 120°/)).toBeVisible();
    await user.click(await screen.findByRole('button', { name: 'map drag' }));
    expect(state().controlPoints[0]!.azimuthDeg).toBeCloseTo(90, 0);
    await user.click(screen.getByRole('button', { name: 'map click' }));
    expect(state().controlPoints[1]).toMatchObject({
      azimuthDeg: 0,
      heightM: 2,
      description: 'Point 2',
    });
    expect(state().controlPoints[1]!.distanceM).toBeCloseTo(111.35, 1);
    expect(screen.queryByText(/source data has changed/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Save GeoJSON' }));
    await user.click(screen.getByRole('button', { name: 'Save SVG' }));
    expect(saved.map((s) => s.name)).toEqual(['zones.geojson', 'zones.svg']);
    type('Outline accuracy, m', '2');
    expect(await screen.findByText(/source data has changed/)).toBeVisible();
  });
  it('calculates every other mode', async () => {
    const p = await stored();
    const { user } = open(`/project/${p.id}/calculation`);
    const go = async (mode: string) => {
      await user.click(await screen.findByText(mode, { selector: 'label *' }));
      await user.click(screen.getByRole('button', { name: 'Calculate' }));
    };
    await go('Horizontal section');
    expect(await screen.findByRole('img', { name: 'Horizontal section' })).toBeVisible();
    await go('Vertical section');
    expect(await screen.findByRole('img', { name: 'Vertical section' })).toBeVisible();
    await go('Charts');
    expect(await screen.findAllByRole('img', { name: /^Band/ })).toHaveLength(2);
    await user.click(screen.getByRole('switch', { name: 'Logarithmic scale' }));
    await user.click(screen.getAllByRole('button', { name: 'Save CSV' })[0]!);
    expect(saved.at(-1)!.name).toBe('chart-vhf.csv');
    await go('Table');
    expect((await screen.findAllByTitle('Above the limit')).length).toBeGreaterThan(0);
    type(/^Heights, m/, 'abc');
    expect(screen.getByText(/separated by semicolons$/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save CSV' }));
    await go('Control points');
    expect(await screen.findByText('2. Whip')).toBeVisible();
    expect(screen.getByText('Within the limit')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Add a point' }));
    expect(screen.queryByText('Within the limit')).toBeNull();
    type('Height, m: Point 2', '3');
    await user.click(screen.getByRole('button', { name: 'Delete: Point 1' }));
    expect(state().controlPoints.map((c) => c.heightM)).toEqual([3]);
  });
  it('loads buildings, sorts them by danger and keeps heights entered by hand', async () => {
    const source = projectWithBuildings();
    const p = await stored((q) => {
      q.installations = source.installations;
    });
    const answer = vi.fn(async () => new Response(JSON.stringify(overpassAnswer())));
    vi.stubGlobal('fetch', answer);
    const { user } = open(`/project/${p.id}/calculation/buildings`);
    const load = await screen.findByRole('button', { name: 'Load buildings from OpenStreetMap' });
    expect(answer).not.toHaveBeenCalled();
    await user.click(load);
    const names = () => screen.getAllByRole('row').map((r) => r.children[1]!.textContent);
    await screen.findByRole('table');
    expect(names()).toEqual(['Building', 'Main, 5', 'No address 2', 'Shed']);
    expect(screen.getByText('Height unknown')).toBeVisible();
    expect(screen.getByText('From storeys, 3 m each')).toBeVisible();
    type('Height, m: No address 2', '35');
    expect(await screen.findByText(/source data has changed/)).toBeVisible();
    expect(screen.queryByText('Height unknown')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Load the buildings again' }));
    await waitFor(() => expect(screen.getAllByText('Above the limit')).toHaveLength(2));
    expect(screen.getByText('Entered by hand')).toBeVisible();
    act(() =>
      projectStore.getState().updateSite({ position: { latitude: 55.76, longitude: 37.62 } }),
    );
    await user.click(screen.getByRole('button', { name: 'Calculate' }));
    expect(await screen.findByText(/zone is larger/)).toBeVisible();
    act(() => projectStore.getState().updateSite({ position: null }));
    expect(screen.getByText(/Set the facility centre/)).toBeVisible();
  });
  it('suggests a control point on every building above the limit', async () => {
    const source = projectWithBuildings();
    source.controlPoints = [];
    await db.projects.put(source);
    const { user } = open(`/project/${source.id}/calculation/points`);
    await user.click(await screen.findByRole('button', { name: 'Suggest points' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByLabelText(/Building: Tower/)).toBeChecked();
    expect(within(dialog).queryByLabelText(/Shed|Mystery|Barn/)).toBeNull();
    for (const box of within(dialog).getAllByRole('checkbox'))
      if (!/Tower/.test(box.parentElement!.parentElement!.textContent ?? '')) await user.click(box);
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(state().controlPoints).toHaveLength(1);
    const [point] = state().controlPoints;
    expect(point!.description).toBe('Building: Tower');
    expect(Math.abs(point!.distanceM - 38)).toBeLessThan(5);
    await user.click(screen.getByRole('button', { name: 'Calculate' }));
    expect(await screen.findByText('Above the limit')).toBeVisible();
  });
  it('explains why buildings could not be loaded', async () => {
    const p = await stored();
    vi.stubGlobal('fetch', async () => new Response('', { status: 406 }));
    const { user } = open(`/project/${p.id}/calculation/buildings`);
    const load = await screen.findByRole('button', { name: 'Load buildings from OpenStreetMap' });
    await user.click(load);
    expect(await screen.findByText('The buildings could not be loaded')).toBeVisible();
    expect(state().buildingSearch).toBeNull();
    act(() => {
      for (const i of state().installations)
        projectStore.getState().updateInstallation(i.id, { enabled: false });
    });
    await user.click(load);
    expect(await screen.findByText(/no buildings are needed/)).toBeVisible();
  });
  it('compares the antennas with a remembered variant', async () => {
    const p = await stored();
    const { user } = open(`/project/${p.id}/calculation/comparison`);
    await user.click(await screen.findByRole('button', { name: 'Remember the current antennas' }));
    act(() =>
      projectStore.getState().updateInstallation(p.installations[1]!.id, { enabled: false }),
    );
    type('Name of the variant', 'With the whip');
    await user.click(screen.getByRole('button', { name: 'Calculate' }));
    const report = await screen.findByRole('article');
    expect(report).toHaveTextContent('With the whip');
    expect(within(report).getByRole('row', { name: '2. Whip State on off' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Swap the variants' }));
    expect(state().installations[1]!.enabled).toBe(true);
    expect(state().baseline!.installations[1]!.enabled).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Remove the variant' }));
    expect(state().baseline).toBeNull();
    expect(screen.queryByRole('article')).toBeNull();
  });
  it('keeps instrument, date and uncertainty of a measurement', async () => {
    const p = await stored();
    const { user } = open(`/project/${p.id}/calculation/points`);
    await user.click(await screen.findByRole('button', { name: 'Calculate' }));
    expect(screen.queryByText('Measurements')).toBeNull();
    type('Measured, µW/cm²: Point 1', '0.5');
    type('Instrument: Point 1', 'NBM-550');
    type('Date: Point 1', '2026-03-05');
    type('Uncertainty, %: Point 1', '30');
    expect(state().controlPoints[0]).toMatchObject({
      measuredUwPerCm2: 0.5,
      instrument: 'NBM-550',
      measuredOn: '2026-03-05',
      uncertaintyPercent: 30,
    });
    type('Uncertainty, %: Point 1', '');
    expect(state().controlPoints[0]!.uncertaintyPercent).toBeNull();
  });
  it('explains errors and missing sources', async () => {
    const p = await stored((q) => {
      q.installations[0]!.channels[0]!.frequencyMHz = 1e6;
    });
    const { user } = open(`/project/${p.id}/calculation`);
    await user.click(await screen.findByRole('button', { name: 'Calculate' }));
    expect(await screen.findByText(/1000000 MHz is outside the limits/)).toBeVisible();
    act(() => {
      for (const i of state().installations) projectStore.getState().removeInstallation(i.id);
    });
    expect(screen.getByText(/No antennas with channels/)).toBeVisible();
  });
});

describe('document', () => {
  it('prepares, previews, saves and keeps history', async () => {
    const p = await stored();
    const { user } = open(`/project/${p.id}/document`);
    await user.click(await screen.findByRole('button', { name: 'Prepare the document' }));
    const report = await screen.findByRole('article', {}, { timeout: 8000 });
    expect(report).toHaveTextContent('RF EXPOSURE ASSESSMENT REPORT');
    expect(screen.getByText(/plan will have no background/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save DOCX' }));
    expect(await screen.findByText('Project data has not changed')).toBeVisible();
    expect(saved.at(-1)!.name).toMatch(/^RF Exposure Assessment Report - Test site - .*\.docx$/);
    await user.click(screen.getByRole('button', { name: 'Download' }));
    expect(saved).toHaveLength(2);
    type('Company', 'ACME');
    expect(await screen.findByText('The project has changed since')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Save PDF' })).toBeDisabled();
    await user.click(screen.getByLabelText('Intensity charts'));
    expect(state().report.sections.charts).toBe(false);
  }, 20000);
});

describe('catalogue and lists', () => {
  it('copies, edits and deletes an antenna', async () => {
    const { user } = open('/catalogue');
    await user.click(await screen.findByRole('button', { name: /^Duplicate: 24HP/ }));
    const dialog = await screen.findByRole('dialog');
    type('Name', 'Mine');
    type('Gain, dBi', '40');
    for (const name of [
      'Normalize',
      'Mirror',
      'Rotate by 1°',
      'Make symmetric',
      'Smooth',
      'Build from the beamwidth',
      'Omnidirectional',
    ])
      await user.click(within(dialog).getByRole('button', { name }));
    fireEvent.change(within(dialog).getByLabelText(/^Values per degree/), {
      target: { value: '1 2' },
    });
    expect(within(dialog).getByText(/valid values entered: 1/)).toBeVisible();
    fireEvent.change(within(dialog).getByLabelText(/^Values per degree/), {
      target: { value: Array(360).fill('0,5').join('\n') },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Apply the values' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: 'Edit: Mine' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }),
    );
    expect((await db.antennas.toArray())[0]).toMatchObject({
      gainDbi: 40,
      horizontalPattern: Array(360).fill(0.5),
    });
    await user.click(await screen.findByRole('button', { name: 'Delete: Mine' }));
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }),
    );
    await waitFor(async () => expect(await db.antennas.count()).toBe(0));
  }, 15000);
  it('fills empty address fields from the map and keeps text of the user', async () => {
    let n = 0;
    const get = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async () => Response.json({ display_name: `Street ${++n}, Town` }));
    try {
      const p = await stored((q) => {
        q.site.ownerAddress = '';
        q.site.location = '';
      });
      const { user } = open(`/project/${p.id}/site`);
      const click = async () => user.click(await screen.findByText('map click'));
      await click();
      await waitFor(() => expect(state().site.location).toBe('Street 1, Town'));
      expect(state().site.ownerAddress).toBe('Street 1, Town');
      type('Postal address', 'PO box 5');
      await click();
      await waitFor(() => expect(state().site.location).toBe('Street 2, Town'), { timeout: 3000 });
      expect(state().site.ownerAddress).toBe('PO box 5');
      type('Location', 'By the river');
      await click();
      expect(get).toHaveBeenCalledTimes(2);
      expect(state().site.location).toBe('By the river');
    } finally {
      get.mockRestore();
    }
  });
  it('imports antenna files', async () => {
    const { container } = open('/catalogue');
    const input = container.querySelector('input[type=file]')!;
    fireEvent.change(input, { target: { files: [new File([antFile()], 'a.ant')] } });
    expect(await screen.findByText(/unknown type/, {}, { timeout: 5000 })).toBeVisible();
    fireEvent.change(input, { target: { files: [new File(['x'], 'b.msi')] } });
    expect(await screen.findByText('This is not an MSI/Planet file')).toBeVisible();
  });
  it('edits reference lists', async () => {
    const { user } = open('/references');
    await user.type(await screen.findByLabelText('Name'), 'Owner A{Enter}');
    await screen.findByLabelText('Name: Owner A');
    type('Address: Owner A', 'Street 1');
    await waitFor(async () =>
      expect((await db.references.toArray())[0]).toMatchObject({
        name: 'Owner A',
        address: 'Street 1',
      }),
    );
    await user.click(screen.getByRole('button', { name: 'Delete: Owner A' }));
    expect(await screen.findByText('No entries')).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Feeders' }));
    expect(await screen.findByText('EC7-50')).toBeVisible();
    await user.click(screen.getByRole('tab', { name: 'Transmitters' }));
    expect(await screen.findByText('Altai radiotelephone station')).toBeVisible();
  });
});

describe('language, settings, help', () => {
  it('starts in Russian unless a language was chosen', () => {
    localStorage.clear();
    expect(readPreferences().language).toBe('ru');
    localStorage.setItem('sunny.preferences', '{"language":"en"}');
    expect(readPreferences().language).toBe('en');
  });
  it('switches the whole interface and remembers the choice', async () => {
    const { user } = open('/settings');
    type('Company', 'ACME');
    await user.click(screen.getByLabelText('No map'));
    await user.click(screen.getByText('Русский'));
    expect(await screen.findByRole('heading', { name: 'Настройки' })).toBeVisible();
    expect(document.documentElement.lang).toBe('ru');
    expect(document.title).toBe('Sunny: расчёт ЭМП');
    expect(JSON.parse(localStorage.getItem('sunny.preferences')!)).toMatchObject({
      language: 'ru',
      map: 'none',
      signatories: { company: 'ACME' },
    });
    expect(usePreferences.getState().language).toBe('ru');
  });
  it('has help and a page for wrong addresses', async () => {
    const first = open('/help');
    expect(screen.getByRole('heading', { name: 'Calculation method' })).toBeVisible();
    first.unmount();
    open('/nothing');
    expect(screen.getByText(/Page not found/)).toBeVisible();
  });
});

describe('helpers', () => {
  it('CSV is safe for spreadsheets', () =>
    expect(toCsv([['=1+1', 'a;b', '-5', '-x', 'q"']])).toBe(
      '\ufeff\'=1+1;"a;b";-5;\'-x;"q"""\r\n',
    ));
  it('parses lists', () => {
    expect(parseList('1; 2,5;1')).toEqual([1, 2.5]);
    expect(parseList('1;-2')).toBeNull();
    expect(parseList('')).toBeNull();
  });
  it('parses patterns', () => {
    expect(parsePattern(Array(360).fill('1').join(' ')).ok).toBe(true);
    expect(parsePattern('1 x').ok).toBe(false);
  });
});
