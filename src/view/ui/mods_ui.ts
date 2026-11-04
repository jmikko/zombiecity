import { esc } from './dom';
import { pickFile } from '../save_files';
import { installedMods, installModText, lastApplyResult, modIdOf, moveMod, removeMod, setModEnabled } from '../mods_store';

/**
 * The title screen's Mods page: import a .json mod, enable / disable / reorder
 * / remove installed mods and read validation errors. Changes are applied at
 * once (no game is running on the title screen) and stick for later sessions.
 */

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const count = (v: unknown): number => (Array.isArray(v) ? v.length : v && typeof v === 'object' ? Object.keys(v).length : 0);

function contents(json: Record<string, unknown>): string {
  const parts: [number, string, string][] = [
    [count(json.items), 'item', 'items'], [count(json.recipes), 'recipe', 'recipes'], [count(json.loot), 'loot entry', 'loot entries'],
    [count(json.zombies), 'zombie override', 'zombie overrides'], [count(json.tweaks), 'balance tweak', 'balance tweaks'],
  ];
  return parts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(' · ') || 'no content';
}

/** Mods page HTML (`note` = result of the last action; `errors` = import errors to list). */
export function renderMods(note = '', errors: string[] = []): string {
  const list = installedMods();
  const result = lastApplyResult();
  const rows = list.map((m, i) => {
    const id = modIdOf(m);
    const rejected = m.enabled ? result.rejected.find((r) => r.id === id) : undefined;
    const state = !m.enabled ? '<span class="badge">off</span>' : rejected ? '<span class="badge warn">error</span>' : '<span class="badge good">active</span>';
    const errs = rejected ? `<ul class="warn small">${rejected.errors.slice(0, 8).map((e) => `<li>${esc(e)}</li>`).join('')}${rejected.errors.length > 8 ? `<li>… ${rejected.errors.length - 8} more</li>` : ''}</ul>` : '';
    return `<div class="item"><span class="iname"><span class="itop"><b>${esc(str(m.json.name) || id)}</b> <span class="dim">${esc(str(m.json.version))}${str(m.json.author) ? ` · ${esc(str(m.json.author))}` : ''}</span> ${state}</span>
      <span class="inote dim">${esc(str(m.json.description))}</span><span class="inote dim small">${esc(id)} · ${esc(contents(m.json))}</span>${errs}</span>
      <span class="ib"><button data-action="mod-toggle" data-mod="${esc(id)}">${m.enabled ? 'Disable' : 'Enable'}</button>
      <button data-action="mod-up" data-mod="${esc(id)}" ${i === 0 ? 'disabled' : ''} title="Load earlier">▲</button><button data-action="mod-down" data-mod="${esc(id)}" ${i === list.length - 1 ? 'disabled' : ''} title="Load later">▼</button>
      <button data-action="mod-remove" data-mod="${esc(id)}">Remove</button></span></div>`;
  }).join('');
  const errList = errors.length ? `<ul class="warn">${errors.slice(0, 20).map((e) => `<li>${esc(e)}</li>`).join('')}${errors.length > 20 ? `<li>… ${errors.length - 20} more</li>` : ''}</ul>` : '';
  return `<h2>Mods</h2>
    <div class="dim small">Mods are JSON files that add or change items, loot, recipes, zombie stats and a few balance numbers. They load in list order and apply to new and loaded games; saves remember which mods they were made with.</div>
    ${note ? `<div class="${errors.length ? 'warn' : 'good'}">${esc(note)}</div>` : ''}${errList}
    ${rows || '<div class="dim">No mods installed.</div>'}
    <div class="buttons"><button class="primary" data-action="mod-import">Import mod (.json)…</button><button data-action="title">Back</button></div>`;
}

/** Run a Mods-page action; resolves to [note, errors] for the re-render (null = nothing happened). */
export async function modAction(action: string, data: DOMStringMap): Promise<[string, string[]] | null> {
  const id = data.mod ?? '';
  switch (action) {
    case 'mod-import': {
      const file = await pickFile('.json,application/json');
      if (!file) return null;
      const r = installModText(await file.text());
      if (r.errors.length) return [`${file.name} was not installed:`, r.errors];
      return [`${r.updated ? 'Updated' : 'Installed'} ${r.id}.`, []];
    }
    case 'mod-toggle': {
      const m = installedMods().find((it) => modIdOf(it) === id);
      if (!m) return null;
      setModEnabled(id, !m.enabled);
      return [`${id} ${m.enabled ? 'disabled' : 'enabled'}.`, []];
    }
    case 'mod-remove': removeMod(id); return [`Removed ${id}.`, []];
    case 'mod-up': moveMod(id, -1); return ['', []];
    case 'mod-down': moveMod(id, 1); return ['', []];
    default: return null;
  }
}
