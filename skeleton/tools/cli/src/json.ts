/** JSON files the `hk` command writes, formatted as the repository's Prettier settings ask. */
import { writeFileSync } from 'node:fs';
import { format, resolveConfig } from 'prettier';

/** Writes JSON formatted as the repository's Prettier settings ask (CI checks formatting). */
export async function writeJson(path: string, value: unknown): Promise<void> {
  const options = (await resolveConfig(path)) ?? {};
  writeFileSync(path, await format(JSON.stringify(value, null, 2), { ...options, filepath: path }));
}
