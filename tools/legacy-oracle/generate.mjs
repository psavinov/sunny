/**
 * Compiles the original Delphi routines with Free Pascal in a container without network access and stores their results.
 * Usage: npm run oracle -- <folder with Calc.pas and Stypes.pas>
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beam, cases } from './cases.mjs';

const here = import.meta.dirname;
const sources = process.argv[2];
if (!sources) throw new Error('Give the folder with Calc.pas and Stypes.pas');
const read = (name) => new TextDecoder('windows-1251').decode(readFileSync(join(sources, name)));
const between = (text, from, to) => {
  const a = text.indexOf(from);
  const b = text.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`Not found: ${from}`);
  return text.slice(a, b);
};
const calc = read('Calc.pas');
const types = read('Stypes.pas');

const work = mkdtempSync(join(tmpdir(), 'oracle-'));
mkdirSync(join(work, 'ant'));
const last = types.lastIndexOf('procedure LoadAntData');
writeFileSync(join(work, 'load.inc'), types.slice(last, types.lastIndexOf('end.')));
const start = calc.toLowerCase().lastIndexOf('procedure calculation(');
const end = calc.toLowerCase().indexOf('procedure clearantenna', start);
writeFileSync(join(work, 'calculation.inc'), calc.slice(start, end));
const records = between(types, 'type\r\n TChannel', ' procedure LoadAntData').replace(
  /type tfcr[^;]*;/,
  '',
);
writeFileSync(
  join(work, 'oracle.pas'),
  readFileSync(join(here, 'oracle.template.pas'), 'utf8').replace('{TYPES}', () => records),
);

const input = [];
const comma = (v) => String(v).replace('.', ',');
let n = 0;
for (const c of cases) {
  input.push(
    'sets',
    `${c.sets.DHA} ${c.sets.CHU} ${c.sets.DVA} ${c.sets.CVU}`,
    'rows',
    c.antennas.length,
  );
  c.antennas.forEach((a, k) => {
    const name = `A${++n}`;
    const row = {
      2: name,
      3: 'F',
      4: a.feederLoss,
      5: a.feederLength,
      6: 'T',
      7: 0,
      8: a.channels.length,
      9: a.distance,
      10: a.height,
      11: a.antAngle,
      12: a.radAngle,
      13: a.placeAngle,
      14: 1,
      15: a.combinerLoss,
      16: a.jumperCount,
      17: a.jumperLoss,
      18: a.additionalLoss,
    };
    a.channels.forEach((ch, j) => {
      row[19 + 4 * j] = ch.state ? 1 : 0;
      row[20 + 4 * j] = ch.frequency;
      row[21 + 4 * j] = ch.power;
      row[22 + 4 * j] = ch.modulation;
    });
    for (const [col, v] of Object.entries(row)) input.push('cell', `${col} ${k + 1}`, v);
    const [q, g] = [beam(...a.horizontal), beam(...a.vertical)];
    writeFileSync(
      join(work, 'ant', `${name}.ant`),
      [
        '[General]',
        `Gain=${comma(a.gainDbi)}`,
        `KSV=${comma(a.vswr)}`,
        'Length=1',
        '[HDD]',
        ...q.map((v, i) => `${i}=${comma(v)}`),
        '[VDD]',
        ...g.map((v, i) => `${i}=${comma(v)}`),
      ].join('\n'),
    );
  });
  input.push('load');
  for (const p of c.points) input.push('point', ...p);
}
writeFileSync(join(work, 'input.txt'), `${input.join('\n')}\n`);

const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', maxBuffer: 1e8 });
docker('build', '-q', '-t', 'legacy-oracle', here);
const out = docker(
  'run',
  '--rm',
  '--network',
  'none',
  '-v',
  `${work}:/work`,
  'legacy-oracle',
  'sh',
  '-c',
  // The Delphi code builds Windows paths; on Linux a link with a backslash in its name is enough.
  String.raw`cd /work && for f in ant/*.ant; do ln -sf "/work/$f" "/work/\\ant\\$(basename $f)"; done && fpc -v0 -O1 oracle.pas >compile.log 2>&1 || { cat compile.log; exit 1; }; ./oracle`,
);
const rows = out
  .trim()
  .split('\n')
  .map((l) => l.trim().split(/\s+/).map(Number));
let at = 0;
const results = cases.map((c) => ({
  ...c,
  results: c.points.map(() => {
    const r = rows[at++];
    return { epo: r.slice(0, 5), epp: r.slice(5) };
  }),
}));
if (at !== rows.length) throw new Error(`${rows.length} results for ${at} points`);
mkdirSync(join(here, '../../tests/fixtures'), { recursive: true });
writeFileSync(
  join(here, '../../tests/fixtures/legacy-results.json'),
  `${JSON.stringify(results)}\n`,
);
cpSync(join(work, 'compile.log'), join(tmpdir(), 'oracle-compile.log'));
console.log(`${cases.length} cases, ${at} points`);
