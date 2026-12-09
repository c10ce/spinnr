// Text formats for bulk-editing and importing entries.
// One entry per line; an optional weight suffix: "Bob *3" or "Bob ×3".

export interface ParsedEntry {
  label: string;
  weight: number;
}

const WEIGHT_SUFFIX = /^(.*?)\s*[*×]\s*(\d+(?:\.\d+)?)\s*$/;

export function parseLines(text: string): ParsedEntry[] {
  const out: ParsedEntry[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = WEIGHT_SUFFIX.exec(line);
    if (m && m[1].trim()) out.push({ label: m[1].trim(), weight: Number(m[2]) });
    else out.push({ label: line, weight: 1 });
  }
  return out;
}

export function formatLines(entries: readonly ParsedEntry[]): string {
  return entries.map((e) => (e.weight === 1 ? e.label : `${e.label} *${e.weight}`)).join("\n");
}

/** CSV with label in column 1 and optional weight in column 2. A header row is skipped. */
export function parseCsv(text: string): ParsedEntry[] {
  const rows = text.split(/\r?\n/).filter((r) => r.trim());
  const out: ParsedEntry[] = [];
  rows.forEach((row, i) => {
    const cells = splitCsvRow(row);
    const label = (cells[0] ?? "").trim();
    const w = Number((cells[1] ?? "").trim());
    if (i === 0 && /^(label|name|entry)$/i.test(label)) return;
    if (label) out.push({ label, weight: Number.isFinite(w) && w > 0 ? w : 1 });
  });
  return out;
}

function splitCsvRow(row: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < row.length; i++) {
    const c = row[i];
    if (quoted) {
      if (c === '"' && row[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { cells.push(cur); cur = ""; }
    else cur += c;
  }
  cells.push(cur);
  return cells;
}

export function csvEscape(v: string): string {
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}
