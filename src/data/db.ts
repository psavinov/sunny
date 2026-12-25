import Dexie, { type EntityTable } from 'dexie';
import type { AntennaModel, Project } from '../domain/schema';
import { parseStored } from './projectFile';

export interface StoredDocument {
  id: string;
  projectId: string;
  fileName: string;
  createdAt: string;
  language: 'ru' | 'en';
  format: 'docx' | 'pdf';
  normProfile: string;
  engineVersion: string;
  inputChecksum: string;
  data: ArrayBuffer;
}
export interface ReferenceItem {
  id: string;
  kind: 'owner' | 'ownership' | 'feeder' | 'transmitter';
  name: string;
  address?: string;
}

export class SunnyDb extends Dexie {
  projects!: EntityTable<Project, 'id'>;
  antennas!: EntityTable<AntennaModel, 'id'>;
  documents!: EntityTable<StoredDocument, 'id'>;
  references!: EntityTable<ReferenceItem, 'id'>;
  constructor(name = 'sunny') {
    super(name);
    this.version(1).stores({
      projects: 'id, updatedAt',
      antennas: 'id, name',
      documents: 'id, projectId, createdAt',
      references: 'id, kind, name',
    });
  }
}

export const db = new SunnyDb();

export async function loadProject(id: string, from = db): Promise<Project | null> {
  const raw = await from.projects.get(id);
  return raw ? parseStored(raw) : null;
}

export class StaleProjectError extends Error {
  override readonly name = 'StaleProjectError';
}

/** Refuses to overwrite changes made in another tab. `basedOn` is the updatedAt that was loaded. */
export async function saveProject(
  project: Project,
  basedOn: string | null,
  to = db,
  now = new Date(),
): Promise<Project> {
  return to.transaction('rw', to.projects, async () => {
    const current = await to.projects.get(project.id);
    if (current && basedOn !== null && current.updatedAt !== basedOn) throw new StaleProjectError();
    const previous = current ? Date.parse(current.updatedAt) : 0;
    const saved = {
      ...project,
      updatedAt: new Date(Math.max(now.getTime(), previous + 1)).toISOString(),
    };
    await to.projects.put(saved);
    return saved;
  });
}

export async function checksum(project: Project): Promise<string> {
  const { updatedAt: _u, createdAt: _c, ...input } = project;
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(input)),
  );
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}
