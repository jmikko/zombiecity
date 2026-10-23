import type { PlayerIntent, UiCommand } from '../sim/intent';
import { emptyIntent } from '../sim/intent';
import type { Vec2 } from '../core/types';
import { DEFAULT_BINDINGS, type ActionId } from './prefs';

/**
 * Keyboard + mouse -> PlayerIntent. Movement keys map to world axes so that
 * W moves north-west in world space, i.e. straight up the screen.
 * Edge-triggered actions are latched until the next sim tick consumes them.
 */
export type HotkeyHandler = (code: string) => boolean;

const GAME_KEYS = new Set(['Space', 'F2', 'F4', 'F5', 'F9', 'Tab', 'Slash', 'Escape']);

export class InputController {
  private down = new Set<string>();
  private latched = new Set<string>();
  private mouse: Vec2 = { x: 0, y: 0 };
  private rmb = false;
  private lmbPressed = false;
  private lmbWhileAiming = false;
  private pending: UiCommand[] = [];
  sneakToggle = false;
  /** Called for every keydown; return true to swallow the key. */
  onHotkey: HotkeyHandler = () => false;
  onWheel: (delta: number) => void = () => undefined;
  enabled = true;
  /** Current key bindings (owned by the prefs). */
  bindings: Record<ActionId, string> = { ...DEFAULT_BINDINGS };

  constructor(private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (isTyping(e)) return;
      if (GAME_KEYS.has(e.code) || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat && this.onHotkey(e.code)) return;
      if (!this.down.has(e.code)) this.latched.add(e.code);
      this.down.add(e.code);
      if (e.code === this.bindings.sneak && !e.repeat) this.sneakToggle = !this.sneakToggle;
    });
    window.addEventListener('keyup', (e) => this.down.delete(e.code));
    window.addEventListener('blur', () => { this.down.clear(); this.rmb = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointermove', (e) => this.trackMouse(e));
    // mousedown (not pointerdown): chorded buttons, e.g. LMB while RMB is held to aim,
    // only produce pointermove events in the Pointer Events model.
    canvas.addEventListener('mousedown', (e) => {
      this.trackMouse(e);
      if (e.button === 2) this.rmb = true;
      if (e.button === 0) {
        this.lmbPressed = true;
        this.lmbWhileAiming = this.rmb;   // keep the aim even if RMB is released before the next tick
      }
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 2) this.rmb = false; });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.onWheel(e.deltaY); }, { passive: false });
  }

  private trackMouse(e: MouseEvent): void {
    const r = this.canvas.getBoundingClientRect();
    this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  get mouseScreen(): Vec2 {
    return this.mouse;
  }

  /** Forget keys pressed while the game was not running (menus, pause). */
  clearLatched(): void {
    this.latched.clear();
    this.lmbPressed = false;
  }

  /** Queue a UI command for the next tick. */
  command(cmd: UiCommand): void {
    this.pending.push(cmd);
  }

  private held(a: ActionId): boolean {
    return this.down.has(this.bindings[a]);
  }

  private take(a: ActionId): boolean {
    const code = this.bindings[a];
    const had = this.latched.has(code);
    this.latched.delete(code);
    return had;
  }

  /** Build the intent for one sim tick; `aimAt` is computed by the caller. */
  buildIntent(aimAt: Vec2 | null): PlayerIntent {
    const it = emptyIntent();
    it.commands = this.pending;
    this.pending = [];
    if (!this.enabled) {
      this.latched.clear();
      this.lmbPressed = false;
      return it;
    }
    let sx = 0;
    let sy = 0;
    if (this.held('up') || this.down.has('ArrowUp')) sy -= 1;
    if (this.held('down') || this.down.has('ArrowDown')) sy += 1;
    if (this.held('left') || this.down.has('ArrowLeft')) sx -= 1;
    if (this.held('right') || this.down.has('ArrowRight')) sx += 1;
    // Screen up (-y) = world (-1,-1); screen right (+x) = world (+1,-1).
    it.moveX = sx + sy;
    it.moveY = sy - sx;
    it.sprint = this.held('sprint') || (this.bindings.sprint === 'ShiftLeft' && this.down.has('ShiftRight'));
    it.sneak = this.sneakToggle && !it.sprint;
    it.aim = this.rmb || (this.lmbPressed && this.lmbWhileAiming);
    it.attack = this.lmbPressed;
    this.lmbPressed = false;
    it.shove = this.take('shove');
    it.interact = this.take('interact');
    it.barricade = this.take('barricade');
    it.reload = this.take('reload');
    it.toggleLight = this.take('flashlight');
    it.grab = this.take('grab');
    it.lock = this.take('lock');
    it.aimAt = aimAt;
    this.latched.clear();
    return it;
  }
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
}
