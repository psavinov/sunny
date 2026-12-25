/** Section and key names are case-insensitive, as in Windows. */
export type Ini = Map<string, Map<string, string>>;

export function parseIni(text: string): Ini {
  const ini: Ini = new Map();
  let section: Map<string, string> | undefined;
  for (const raw of text.split(/\r\n|\r|\n/)) {
    const line = raw.trim();
    const head = /^\[(.+)\]$/.exec(line);
    if (head) {
      const name = head[1]!.trim().toLowerCase();
      section = ini.get(name) ?? new Map<string, string>();
      ini.set(name, section);
      continue;
    }
    const eq = line.indexOf('=');
    if (section && eq > 0 && !line.startsWith(';'))
      section.set(line.slice(0, eq).trim().toLowerCase(), line.slice(eq + 1).trim());
  }
  return ini;
}

export const decodeCp1251 = (bytes: ArrayBuffer | Uint8Array): string =>
  new TextDecoder('windows-1251').decode(bytes);

/** Accepts "," and "." as the decimal separator. */
export function parseLegacyNumber(text: string | undefined): number | null {
  if (text === undefined || text.trim() === '') return null;
  const t = text.trim().replace(',', '.');
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? Number(t) : null;
}
