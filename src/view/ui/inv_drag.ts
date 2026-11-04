import type { DragPayload, DragZone, DropTarget } from './inv_sort';
import { t } from '../../i18n';

/**
 * HTML5 drag-and-drop for the inventory panel. Rows carry
 * `draggable data-drag=<zone> data-item data-count [data-slot]`; drop zones carry
 * `data-drop=<zone> [data-slot]`. Shift-drag asks how many to move, Ctrl-drag moves one.
 */

const MIME = 'application/x-zombiecity-item';

export interface DragHooks {
  /** Rendering must pause while a drag is in flight (re-rendering kills the drag source). */
  setDragging(on: boolean): void;
  drop(payload: DragPayload, target: DropTarget): void;
  /** Double-click on a row. */
  activate(row: DragPayload): void;
}

function payloadOf(e: HTMLElement): DragPayload {
  const d = e.dataset;
  return { from: d.drag as DragZone, itemId: d.item ?? '', count: Math.max(1, Number(d.count ?? 1)), ...(d.slot !== undefined ? { slot: d.slot } : {}) };
}

function zoneAt(t: EventTarget | null): HTMLElement | null {
  return (t as HTMLElement | null)?.closest?.('[data-drop]') as HTMLElement | null;
}

/** Ask for a part of a stack; null = cancelled. */
function askCount(max: number): number | null {
  const raw = window.prompt(t('inv.howMany', { max }), String(Math.max(1, Math.floor(max / 2))));
  if (raw === null) return null;
  const n = Math.floor(Number(raw));
  return Number.isFinite(n) && n >= 1 ? Math.min(max, n) : null;
}

export function attachInventoryDrag(root: HTMLElement, hooks: DragHooks): void {
  let current: DragPayload | null = null;
  let partial: 'ask' | 'one' | null = null;
  let over: HTMLElement | null = null;
  const clearOver = (): void => { over?.classList.remove('drag-over'); over = null; };
  const finish = (): void => { current = null; clearOver(); hooks.setDragging(false); };

  root.addEventListener('dragstart', (e) => {
    const src = (e.target as HTMLElement).closest?.('[data-drag]') as HTMLElement | null;
    if (!src || !e.dataTransfer) return;
    current = payloadOf(src);
    partial = e.shiftKey ? 'ask' : e.ctrlKey ? 'one' : null;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(MIME, current.itemId);
    e.dataTransfer.setData('text/plain', current.itemId);
    hooks.setDragging(true);
  });
  root.addEventListener('dragover', (e) => {
    const z = current ? zoneAt(e.target) : null;
    if (!z) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    if (over !== z) { clearOver(); over = z; z.classList.add('drag-over'); }
  });
  root.addEventListener('dragleave', (e) => {
    if (over && !over.contains(e.relatedTarget as Node | null)) clearOver();
  });
  root.addEventListener('drop', (e) => {
    const z = zoneAt(e.target);
    const p = current;
    if (!z || !p) { finish(); return; }
    e.preventDefault();
    const mode = partial ?? (e.shiftKey ? 'ask' : e.ctrlKey ? 'one' : null);
    let count = p.count;
    if (mode === 'one') count = 1;
    else if (mode === 'ask' && p.count > 1) {
      const n = askCount(p.count);
      if (n === null) { finish(); return; }
      count = n;
    }
    const target: DropTarget = { zone: z.dataset.drop as DragZone, ...(z.dataset.slot !== undefined ? { slot: z.dataset.slot } : {}) };
    finish();
    hooks.drop({ ...p, count }, target);
  });
  root.addEventListener('dragend', finish);
  root.addEventListener('dblclick', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('button, input, select, [data-action]')) return;
    const row = t.closest('[data-drag]') as HTMLElement | null;
    if (!row) return;
    e.preventDefault();
    hooks.activate(payloadOf(row));
  });
}
