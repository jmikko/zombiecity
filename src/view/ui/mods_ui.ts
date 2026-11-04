import { esc } from './dom';
import { t } from '../../i18n';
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
  const parts: [number, string][] = [
    [count(json.items), 'items'], [count(json.recipes), 'recipes'], [count(json.loot), 'loot'],
    [count(json.zombies), 'zombies'], [count(json.tweaks), 'tweaks'],
  ];
  return parts.filter(([n]) => n > 0).map(([n, kind]) => t(`mods.count.${kind}`, { n })).join(' · ') || t('mods.noContent');
}

/** Mods page HTML (`note` = result of the last action; `errors` = import errors to list). */
export function renderMods(note = '', errors: string[] = []): string {
  const list = installedMods();
  const result = lastApplyResult();
  const rows = list.map((m, i) => {
    const id = modIdOf(m);
    const rejected = m.enabled ? result.rejected.find((r) => r.id === id) : undefined;
    const state = !m.enabled ? `<span class="badge">${t('mods.off')}</span>` : rejected ? `<span class="badge warn">${t('mods.error')}</span>` : `<span class="badge good">${t('mods.active')}</span>`;
    const errs = rejected ? `<ul class="warn small">${rejected.errors.slice(0, 8).map((e) => `<li>${esc(e)}</li>`).join('')}${rejected.errors.length > 8 ? `<li>${t('mods.more', { n: rejected.errors.length - 8 })}</li>` : ''}</ul>` : '';
    return `<div class="item"><span class="iname"><span class="itop"><b>${esc(str(m.json.name) || id)}</b> <span class="dim">${esc(str(m.json.version))}${str(m.json.author) ? ` · ${esc(str(m.json.author))}` : ''}</span> ${state}</span>
      <span class="inote dim">${esc(str(m.json.description))}</span><span class="inote dim small">${esc(id)} · ${esc(contents(m.json))}</span>${errs}</span>
      <span class="ib"><button data-action="mod-toggle" data-mod="${esc(id)}">${m.enabled ? t('mods.disable') : t('mods.enable')}</button>
      <button data-action="mod-up" data-mod="${esc(id)}" ${i === 0 ? 'disabled' : ''} title="${t('mods.earlier')}">▲</button><button data-action="mod-down" data-mod="${esc(id)}" ${i === list.length - 1 ? 'disabled' : ''} title="${t('mods.later')}">▼</button>
      <button data-action="mod-remove" data-mod="${esc(id)}">${t('mods.remove')}</button></span></div>`;
  }).join('');
  const errList = errors.length ? `<ul class="warn">${errors.slice(0, 20).map((e) => `<li>${esc(e)}</li>`).join('')}${errors.length > 20 ? `<li>${t('mods.more', { n: errors.length - 20 })}</li>` : ''}</ul>` : '';
  return `<h2>${t('menu.mods')}</h2>
    <div class="dim small">${t('mods.intro')}</div>
    ${note ? `<div class="${errors.length ? 'warn' : 'good'}">${esc(note)}</div>` : ''}${errList}
    ${rows || `<div class="dim">${t('mods.none')}</div>`}
    <div class="buttons"><button class="primary" data-action="mod-import">${t('mods.import')}</button><button data-action="title">${t('common.back')}</button></div>`;
}

/** Run a Mods-page action; resolves to [note, errors] for the re-render (null = nothing happened). */
export async function modAction(action: string, data: DOMStringMap): Promise<[string, string[]] | null> {
  const id = data.mod ?? '';
  switch (action) {
    case 'mod-import': {
      const file = await pickFile('.json,application/json');
      if (!file) return null;
      const r = installModText(await file.text());
      if (r.errors.length) return [t('mods.notInstalled', { file: file.name }), r.errors];
      return [t(r.updated ? 'mods.updated' : 'mods.installed', { id: r.id ?? '' }), []];
    }
    case 'mod-toggle': {
      const m = installedMods().find((it) => modIdOf(it) === id);
      if (!m) return null;
      setModEnabled(id, !m.enabled);
      return [t(m.enabled ? 'mods.disabledNote' : 'mods.enabledNote', { id }), []];
    }
    case 'mod-remove': removeMod(id); return [t('mods.removed', { id }), []];
    case 'mod-up': moveMod(id, -1); return ['', []];
    case 'mod-down': moveMod(id, 1); return ['', []];
    default: return null;
  }
}
