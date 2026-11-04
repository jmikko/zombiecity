import type { PlayerIntent, UiCommand } from '../sim/intent';
import { emptyIntent } from '../sim/intent';
import type { Vec2 } from '../core/types';
import { DEFAULT_BINDINGS, type ActionId } from './prefs';
import { unrotateVector, type ViewAngle } from './view_rotation';

/**
 * Keyboard + mouse -> PlayerIntent. Movement keys map to world axes so that
 * W moves north-west in world space, i.e. straight up the screen.
 * Edge-triggered actions are latched until the next sim tick consumes them.
 */
export type HotkeyHandler = (code: string) => boolean;

const GAME_KEYS = new Set(['Space', 'F2', 'F4', 'F5', 'F9', 'Tab', 'Slash', 'Escape', 'KeyQ', 'KeyE']);

export class InputController {
  private down = new Set<string>();
  private latched = new Set<string>();
  private mouse: Vec2 = { x: 0, y: 0 };
  private rmb = false;
  private lmbPressed = false;
  private lmbHeld = false;
  private lmbWhileAiming = false;
  private rmbDown: { t: number; x: number; y: number } | null = null;
  /** A short right click (press + release < 180 ms, no travel): the context menu, not aiming. */
  onRightClick: () => void = () => undefined;
  private pending: UiCommand[] = [];
  sneakToggle = false;
  viewAngle: ViewAngle = 0;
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
    window.addEventListener('blur', () => { this.down.clear(); this.rmb = false; this.lmbHeld = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointermove', (e) => this.trackMouse(e));
    // mousedown (not pointerdown): chorded buttons, e.g. LMB while RMB is held to aim,
    // only produce pointermove events in the Pointer Events model.
    canvas.addEventListener('mousedown', (e) => {
      this.trackMouse(e);
      if (this.placing) {
        // Placement mode: left click places, right click cancels; neither attacks nor aims.
        if (e.button === 0) this.placeClick = true;
        if (e.button === 2) this.placeCancel = true;
        return;
      }
      if (e.button === 2) { this.rmb = true; this.rmbDown = { t: performance.now(), x: e.clientX, y: e.clientY }; }
      if (e.button === 0) {
        this.rmbDown = null;
        this.lmbPressed = true;
        this.lmbHeld = true;
        this.lmbWhileAiming = this.rmb;
      }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) {
        const d = this.rmbDown;
        this.rmb = false;
        this.rmbDown = null;
        if (d && performance.now() - d.t < 180 && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) this.onRightClick();
      }
      if (e.button === 0) this.lmbHeld = false;
    });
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
    this.lmbHeld = false;
  }

  /** Queue a UI command for the next tick. */
  command(cmd: UiCommand): void {
    this.pending.push(cmd);
  }

  /** Press a bound action key for the next tick (context-menu choices). */
  press(a: ActionId): void {
    this.latched.add(this.bindings[a]);
  }

  private held(a: ActionId): boolean {
    return this.down.has(this.bindings[a]);
  }

  private take(a: ActionId): boolean {
    return this.latched.has(this.bindings[a]);
  }

  /** Placement mode is active (set by PlacementMode). */
  placing = false;
  private placeClick = false;
  private placeCancel = false;

  takePlaceClick(): boolean { const c = this.placeClick; this.placeClick = false; return c; }
  takePlaceCancel(): boolean { const c = this.placeCancel; this.placeCancel = false; return c; }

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
    // Screen up (-y) = camera (-1,-1); screen right (+x) = camera (+1,-1).
    const cu = sx + sy;
    const cv = sy - sx;
    const wm = unrotateVector(cu, cv, this.viewAngle);
    it.moveX = wm.x;
    it.moveY = wm.y;
    it.sprint = this.held('sprint') || (this.bindings.sprint === 'ShiftLeft' && this.down.has('ShiftRight'));
    if (it.sprint) this.sneakToggle = false;
    it.sneak = this.sneakToggle && !it.sprint;
    it.aim = this.rmb || (this.lmbPressed && this.lmbWhileAiming);
    it.attack = this.lmbPressed;
    it.attackHeld = this.lmbHeld;
    this.lmbPressed = false;
    it.shove = this.take('shove');
    it.interact = this.take('interact');
    it.barricade = this.take('barricade');
    it.reload = this.take('reload');
    it.toggleLight = this.take('flashlight');
    it.grab = this.take('grab');
    it.lock = this.take('lock');
    it.vehicle = this.take('vehicle');
    it.siren = this.take('siren');
    it.whistle = this.take('whistle');
    let throttle = 0;
    let steer = 0;
    if (this.held('up') || this.down.has('ArrowUp')) throttle += 1;
    if (this.held('down') || this.down.has('ArrowDown')) throttle -= 1;
    if (this.held('left') || this.down.has('ArrowLeft')) steer -= 1;
    if (this.held('right') || this.down.has('ArrowRight')) steer += 1;
    it.driveThrottle = throttle;
    it.driveSteer = steer;
    it.aimAt = aimAt;
    this.latched.clear();
    return it;
  }
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
}
