export function saveFile(
  data: Blob | string,
  name: string,
  type = 'application/octet-stream',
): void {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Semicolons and a byte order mark, so that Excel opens the file correctly in both languages. */
export function toCsv(rows: string[][]): string {
  const cell = (c: string) => {
    const safe = /^[=+@\t\r]|^-(?![\d.,])/.test(c) ? `'${c}` : c;
    return /[";\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  };
  return `\ufeff${rows.map((r) => r.map(cell).join(';')).join('\r\n')}\r\n`;
}
