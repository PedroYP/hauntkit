/**
 * Optional viewer modules (surfaces, tracking, depth, marks, crowds, ...).
 * Each declares its dependencies; the registry orders them so a module is
 * always set up after the modules it requires.
 */

export interface ModuleDescriptor {
  readonly id: string;
  readonly requires?: readonly string[];
}

export class ModuleGraphError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ModuleGraphError';
  }
}

/** Topological order, stable with respect to the input order. */
export function orderModules<M extends ModuleDescriptor>(modules: readonly M[]): M[] {
  const byId = new Map<string, M>();
  for (const m of modules) {
    if (byId.has(m.id)) throw new ModuleGraphError(`Module "${m.id}" is registered twice.`);
    byId.set(m.id, m);
  }
  for (const m of modules) {
    for (const dep of m.requires ?? []) {
      if (!byId.has(dep))
        throw new ModuleGraphError(`Module "${m.id}" requires "${dep}", which is not registered.`);
    }
  }

  const ordered: M[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (m: M, path: string[]): void => {
    const s = state.get(m.id);
    if (s === 'done') return;
    if (s === 'visiting') {
      const cycle = [...path.slice(path.indexOf(m.id)), m.id].join(' -> ');
      throw new ModuleGraphError(`Circular module dependency: ${cycle}.`);
    }
    state.set(m.id, 'visiting');
    for (const dep of m.requires ?? []) {
      const d = byId.get(dep);
      if (d) visit(d, [...path, m.id]);
    }
    state.set(m.id, 'done');
    ordered.push(m);
  };
  for (const m of modules) visit(m, []);
  return ordered;
}
