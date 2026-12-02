/**
 * Rules that keep the logbook complete while the project is built.
 * Pure functions over file contents; the CLI wires them to the disk.
 */

export const REQUIRED_FILES = [
  'README.md',
  'journal.md',
  'sources.md',
  'ux-synthesis.md',
  'field-notes.md',
  'milestones.md',
  'kiro-usage.md',
  'pitch-material.md',
] as const;

export const ADR_SECTIONS = [
  'Status',
  'Context',
  'Options',
  'Decision',
  'Consequences',
  'Sources',
] as const;

export interface RoadmapTask {
  id: number;
  title: string;
  done: boolean;
}

export interface JournalEntry {
  date: string;
  /** Task ids this entry covers; empty for cross-cutting entries such as planning. */
  tasks: number[];
  title: string;
  hasEvidence: boolean;
  line: number;
}

/** Top-level tasks of a Kiro tasks.md: `- [x] 3. Title` (sub-tasks are indented and ignored). */
export function parseRoadmap(text: string): RoadmapTask[] {
  const tasks: RoadmapTask[] = [];
  for (const line of text.split(/\r?\n/)) {
    const match = /^- \[( |x|X|-)\] (\d+)\.\s+(.+)$/.exec(line);
    if (!match) continue;
    tasks.push({
      id: Number(match[2]),
      title: (match[3] ?? '').trim(),
      done: match[1]?.toLowerCase() === 'x',
    });
  }
  return tasks;
}

/**
 * Journal entries start with `## YYYY-MM-DD · <tag> · <title>` where the tag is
 * `T01`, `T01+T02` or a word such as `Planning`.
 */
export function parseJournal(text: string): JournalEntry[] {
  const entries: JournalEntry[] = [];
  const lines = text.split(/\r?\n/);
  let current: JournalEntry | undefined;
  lines.forEach((line, index) => {
    const head = /^## (\d{4}-\d{2}-\d{2}) · ([^·]+?) · (.+)$/.exec(line);
    if (head) {
      const tag = head[2] ?? '';
      const tasks = [...tag.matchAll(/T(\d{1,2})/g)].map((m) => Number(m[1]));
      current = {
        date: head[1] ?? '',
        tasks,
        title: (head[3] ?? '').trim(),
        hasEvidence: false,
        line: index + 1,
      };
      entries.push(current);
      return;
    }
    if (current && /^\*\*Evidence:\*\*/.test(line.trim())) current.hasEvidence = true;
  });
  return entries;
}

export interface AdrFile {
  name: string;
  text: string;
}

export function checkAdrs(files: AdrFile[]): string[] {
  const problems: string[] = [];
  const numbers: number[] = [];
  for (const f of files) {
    const nameMatch = /^ADR-(\d{3})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/.exec(f.name);
    if (!nameMatch) {
      problems.push(`decisions/${f.name}: file name must look like ADR-001-short-slug.md`);
      continue;
    }
    const n = Number(nameMatch[1]);
    numbers.push(n);
    if (!new RegExp(`^# ADR-${nameMatch[1]}: .+`, 'm').test(f.text)) {
      problems.push(`decisions/${f.name}: first heading must be "# ADR-${nameMatch[1]}: <title>"`);
    }
    for (const section of ADR_SECTIONS) {
      if (!new RegExp(`^## ${section}\\b`, 'm').test(f.text))
        problems.push(`decisions/${f.name}: missing "## ${section}"`);
    }
  }
  const sorted = [...numbers].sort((a, b) => a - b);
  sorted.forEach((n, i) => {
    if (n !== i + 1)
      problems.push(
        `decisions: ADR numbers must be 1..N without gaps or duplicates (found ${sorted.join(', ')})`,
      );
  });
  return [...new Set(problems)];
}

export function checkJournal(entries: JournalEntry[], roadmap: RoadmapTask[]): string[] {
  const problems: string[] = [];
  for (const e of entries) {
    if (!e.hasEvidence)
      problems.push(`journal.md:${e.line}: entry "${e.title}" has no "**Evidence:**" line`);
  }
  const covered = new Set(entries.flatMap((e) => e.tasks));
  for (const t of roadmap) {
    if (t.done && !covered.has(t.id))
      problems.push(
        `journal.md: task ${t.id} ("${t.title}") is done but has no entry tagged T${String(t.id).padStart(2, '0')}`,
      );
  }
  return problems;
}
