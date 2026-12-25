import { expect, it } from 'vitest';
import { createProject } from '../src/domain/factory';
import { runTask } from '../src/engine';
import { inputOf } from '../src/state/results';
import { sampleProject } from './fixtures';

const seconds = (run: () => unknown) => {
  const from = performance.now();
  run();
  return (performance.now() - from) / 1000;
};

/** The target for the sample is 3 s. The limits are wide enough for a slow build server with coverage. */
it('zones of the sample project take less than 3 s', () => {
  const time = seconds(() => runTask(inputOf(sampleProject()), { kind: 'zones' }));
  console.info(`benchmark: sample zones ${time.toFixed(2)} s`);
  expect(time).toBeLessThan(3);
});
it('zones of a site with 50 antennas take less than 30 s', () => {
  const p = createProject();
  const [a] = sampleProject().installations;
  p.installations = Array.from({ length: 50 }, (_, i) => ({
    ...a!,
    id: `i${i}`,
    heightM: 20 + (i % 5) * 4,
    radiationAzimuthDeg: (i * 40) % 360,
    distanceM: i % 7,
    channels: a!.channels.map((c, k) => ({ ...c, id: `c${i}-${k}`, powerW: c.powerW / 10 })),
  }));
  const time = seconds(() => runTask(inputOf(p), { kind: 'zones' }));
  console.info(`benchmark: 50 antennas ${time.toFixed(2)} s`);
  expect(time).toBeLessThan(30);
}, 60_000);
