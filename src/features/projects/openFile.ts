import { isBundle, parseBundle, type Bundle } from '../../data/bundle';
import { BUILT_IN_ANTENNAS } from '../../data/catalogue';
import { db } from '../../data/db';
import type { ImportIssue } from '../../data/importTypes';
import { decodeCp1251 } from '../../data/ini';
import { importKmp } from '../../data/legacyImport';
import { assertSize, deserializeProject } from '../../data/projectFile';
import type { LegacyAngleConvention } from '../../domain/angles';
import { newId } from '../../domain/factory';
import type { Project } from '../../domain/schema';

export const isDelphiProject = (name: string) => /\.kmp$/i.test(name);

/** Stores an opened project. An existing project with the same id is kept; the new one gets its own id. */
export async function storeOpened(project: Project): Promise<Project> {
  const exists = (await db.projects.get(project.id)) !== undefined;
  const p = exists ? { ...project, id: newId() } : project;
  await db.projects.put(p);
  return p;
}

/** One project is stored at once. A bundle is only read, because the user has to choose what to keep. */
export async function openAnyFile(file: File): Promise<{ project: Project } | { bundle: Bundle }> {
  assertSize(file.size);
  const text = await file.text();
  return isBundle(text)
    ? { bundle: parseBundle(text) }
    : { project: await storeOpened(deserializeProject(text)) };
}

export async function openDelphiProject(
  file: File,
  angles: LegacyAngleConvention,
): Promise<{ project: Project; issues: ImportIssue[] }> {
  assertSize(file.size);
  const own = await db.antennas.toArray();
  const all = [...own, ...BUILT_IN_ANTENNAS];
  const { project, issues } = importKmp(decodeCp1251(await file.arrayBuffer()), angles, (name) =>
    all.find((a) => a.name === name),
  );
  return { project: await storeOpened(project), issues };
}
