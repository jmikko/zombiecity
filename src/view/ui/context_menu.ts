import './context_menu.css';
import type { Vec2, Vec3 } from '../../core/types';
import type { Simulation } from '../../sim/sim_loop';
import { viewLevel } from '../../sim/entities/actor';
import { contextActions, hotkeyActions, type ContextAction } from '../../sim/entities/context_actions';
import type { InputController } from '../input';
import type { IsoRenderer } from '../iso_renderer';
import { pickEdgeOnScreen, pointOnEdge } from '../edge_pick';
import { keyName, type ActionId } from '../prefs';
import { el, esc, setHtml } from './dom';
import { t, tOr } from '../../i18n';

/** What the right-click menu needs from the app. */
export interface ContextMenuDeps {
  input: InputController;
  renderer: IsoRenderer;
  sim: () => Simulation | null;
  /** Title / pause menu, key capture or placement mode: no menu and no hover hint. */
  blocked: () => boolean;
  bindings: () => Record<ActionId, string>;
  openTrade: (npcId: number) => void;
}

/** Sim-made labels / reasons are English; exact matches translate via `prompt.<English>` (else unchanged). */
const ctxText = (s: string): string => tOr(`prompt.${s}`, s);

/** Ticks the player keeps facing the chosen target, so the pressed key acts on exactly it. */
const FACE_TICKS = 2;
/** How long the "nothing to do" note under the cursor stays (ms). */
const FLASH_MS = 700;

/**
 * Right-click (short click) / Tab context menu at the cursor's world tile, plus the small
 * hover hint ("F: Open door · B: Barricade (0/4)"). Entries come from the headless
 * contextActions(); disabled ones show why. Choosing one turns the player toward the
 * target for a tick and presses its hotkey or sends its command; nothing walks there.
 */
export class ContextMenu {
  private root: HTMLElement;
  private hint: HTMLElement;
  /** Brief "nothing to do" note under the cursor (an empty right-click opens no menu). */
  private flash: HTMLElement;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;
  private at: Vec3 | null = null;
  private items: ContextAction[] = [];
  private sel = 0;
  private screen: Vec2 = { x: 0, y: 0 };
  private face: Vec2 | null = null;
  private faceTicks = 0;
  private overCanvas = false;

  constructor(ui: HTMLElement, private d: ContextMenuDeps) {
    this.root = el('div', 'ctx-menu', ui);
    this.hint = el('div', 'ctx-hint', ui);
    this.flash = el('div', 'ctx-flash', ui);
    d.input.onRightClick = () => this.openAtCursor();
    const canvas = d.renderer.app.canvas;
    canvas.addEventListener('pointerenter', () => { this.overCanvas = true; });
    canvas.addEventListener('pointerleave', () => { this.overCanvas = false; });
    // A click anywhere else closes the menu and is swallowed (no swing, no aim).
    window.addEventListener('mousedown', (e) => {
      if (!this.open || this.root.contains(e.target as Node)) return;
      if (e.target === canvas) { e.stopPropagation(); e.preventDefault(); }
      this.close();
    }, true);
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    this.root.addEventListener('mousemove', (e) => {
      const i = this.rowIndex(e.target);
      if (i !== null && i !== this.sel) { this.sel = i; this.render(); }
    });
    this.root.addEventListener('click', (e) => {
      const i = this.rowIndex(e.target);
      if (i !== null) this.choose(i);
    });
  }

  get open(): boolean { return this.at !== null; }

  private rowIndex(t: EventTarget | null): number | null {
    const row = (t as HTMLElement | null)?.closest?.('[data-i]') as HTMLElement | null;
    return row ? Number(row.dataset.i) : null;
  }

  /**
   * The cursor as a world point on the player's storey. A door, window or fence whose drawn
   * face covers the cursor wins over the floor behind it (the top of a door projects there).
   */
  private cursorAt(sim: Simulation): Vec3 {
    const m = this.d.input.mouseScreen;
    const z = viewLevel(sim.state.player.actor);
    const r = this.d.renderer;
    const hit = pickEdgeOnScreen(sim.state.world, r.cut, r.viewAngle, z, (lift) => r.screenToWorldAt(m.x, m.y + lift * r.zoom, z));
    const w = hit ? pointOnEdge(hit, r.viewAngle) : r.screenToWorldAt(m.x, m.y, z);
    return { x: w.x, y: w.y, z };
  }

  private cursorClient(): Vec2 {
    const r = this.d.renderer.app.canvas.getBoundingClientRect();
    const m = this.d.input.mouseScreen;
    return { x: r.left + m.x, y: r.top + m.y };
  }

  openAtCursor(): void {
    const sim = this.d.sim();
    if (!sim || this.d.blocked() || sim.state.gameOver) return;
    const at = this.cursorAt(sim);
    this.screen = this.cursorClient();
    const items = contextActions(sim.state, at);
    // Nothing here: no menu (it would eat the next click mid-fight), just a short fading note.
    if (!items.length) { this.close(); this.flashNothing(); return; }
    this.at = at;
    this.items = items;
    this.sel = Math.max(0, this.items.findIndex((a) => a.enabled));
    this.hint.style.display = 'none';
    this.render();
  }

  private flashNothing(): void {
    const f = this.flash;
    f.textContent = t('ctx.nothing');
    f.style.left = `${this.screen.x}px`;
    f.style.top = `${this.screen.y + 14}px`;
    f.classList.remove('show');
    void f.offsetWidth; // restart the fade on repeated clicks
    f.classList.add('show');
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => f.classList.remove('show'), FLASH_MS);
  }

  close(): void {
    this.at = null;
    this.items = [];
    this.root.style.display = 'none';
  }

  /** Keyboard: the bound key opens / closes; arrows, Enter and Esc drive the open menu. */
  key(code: string): boolean {
    if (this.d.blocked()) { if (this.open) this.close(); return false; }
    const bound = this.d.bindings().context;
    if (!this.open) {
      if (code !== bound) return false;
      this.openAtCursor();
      return true;
    }
    const n = this.items.length;
    if (code === 'Escape' || code === bound) this.close();
    else if (code === 'ArrowDown' && n) this.sel = (this.sel + 1) % n;
    else if (code === 'ArrowUp' && n) this.sel = (this.sel + n - 1) % n;
    else if (code === 'Enter' || code === 'NumpadEnter') this.choose(this.sel);
    else return false;
    if (this.open) this.render();
    return true;
  }

  /** The aim point for one sim tick: the menu target while it is open or just chosen. */
  aim(cursor: Vec2 | null): Vec2 | null {
    if (this.faceTicks > 0) { this.faceTicks--; return this.face; }
    return this.at ? { x: this.at.x, y: this.at.y } : cursor;
  }

  private choose(i: number): void {
    const sim = this.d.sim();
    const picked = this.items[i];
    const at = this.at;
    this.close();
    if (!sim || !picked || !at) return;
    // Re-check against the live state: things move and run out between frames.
    const a = contextActions(sim.state, at).find((it) => it.id === picked.id && it.target === picked.target);
    if (!a || !a.enabled) {
      sim.bus.emit('MESSAGE', { text: `${ctxText(picked.label)}: ${a?.reason ? ctxText(a.reason) : picked.reason ? ctxText(picked.reason) : t('ctx.notPossible')}.`, tone: 'warn' });
      return;
    }
    this.face = a.face;
    this.faceTicks = FACE_TICKS;
    if (a.run.kind === 'KEY') this.d.input.press(a.run.key);
    else if (a.run.kind === 'COMMAND') this.d.input.command(a.run.command);
    else this.d.openTrade(a.run.npcId);
  }

  private keyLabel(a: ContextAction): string {
    return a.key ? keyName(this.d.bindings()[a.key]) : '';
  }

  private render(): void {
    if (!this.at) return;
    let html = '';
    let group = '';
    this.items.forEach((a, i) => {
      if (a.target !== group) { group = a.target; html += `<div class="ctx-head">${esc(ctxText(group))}</div>`; }
      const k = this.keyLabel(a);
      html += `<div class="ctx-row${a.enabled ? '' : ' off'}${i === this.sel ? ' sel' : ''}" data-i="${i}">`
        + `<span>${esc(ctxText(a.label))}</span>${k ? `<kbd>${esc(k)}</kbd>` : ''}`
        + `${a.reason ? `<div class="ctx-why">${esc(ctxText(a.reason))}</div>` : ''}</div>`;
    });
    setHtml(this.root, html);
    const s = this.root.style;
    s.display = 'block';
    const w = this.root.offsetWidth;
    const h = this.root.offsetHeight;
    s.left = `${Math.max(4, Math.min(this.screen.x + 6, window.innerWidth - w - 4))}px`;
    s.top = `${Math.max(4, Math.min(this.screen.y + 6, window.innerHeight - h - 4))}px`;
  }

  /** UI tick: refresh the open menu's reasons, and the hover hint near the cursor. */
  update(sim: Simulation): void {
    if (this.d.blocked() || sim.state.gameOver) { if (this.open) this.close(); this.hint.style.display = 'none'; return; }
    if (this.at) {
      this.items = contextActions(sim.state, this.at);
      this.sel = Math.min(this.sel, Math.max(0, this.items.length - 1));
      this.render();
      return;
    }
    const all = this.overCanvas && !this.d.input.placing ? contextActions(sim.state, this.cursorAt(sim)) : [];
    const hot = hotkeyActions(all);
    // Your dog out of reach still names itself and its order ("Your dog (tracking)").
    const dog = !hot.length ? all.find((a) => a.id.startsWith('dog-')) : undefined;
    if (!hot.length && !dog) { this.hint.style.display = 'none'; return; }
    const more = all.length > hot.length ? ` · <span class="dim">${t('ctx.more')}</span>` : '';
    const head = dog ? esc(ctxText(dog.target)) : hot.map((a) => `<kbd>${esc(this.keyLabel(a))}</kbd> ${esc(ctxText(a.label))}`).join(' · ');
    setHtml(this.hint, head + more);
    const c = this.cursorClient();
    this.hint.style.display = 'block';
    this.hint.style.left = `${c.x + 18}px`;
    this.hint.style.top = `${c.y + 20}px`;
  }
}
