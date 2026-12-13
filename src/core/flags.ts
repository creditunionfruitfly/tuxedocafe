import catalog from '../../data/flags.json' with { type: 'json' };

export const cafeDefaults = (catalog as { defaults?: readonly string[] }).defaults ?? [];

export function parseFlags(known: readonly string[], query: string, warn = console.warn, defaults: readonly string[] = []): Set<string> {
  const result = new Set(defaults.filter(id => known.includes(id)));
  for (const id of new URLSearchParams(query).get('flags')?.split(',') ?? []) {
    if (!id) continue;
    if (known.includes(id)) result.add(id); else warn(`Unknown feature flag: ${id}`);
  }
  return result;
}
