import type { PlayerIntent } from '../sim/intent';
import { unrotateVector, type ViewAngle } from './view_rotation';

export interface GamepadSnapshot {
  axes: number[];
  buttons: boolean[];
}

export const GAMEPAD_BUTTONS = {
  A: 0,
  B: 1,
  X: 2,
  Y: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  BACK: 8,
  START: 9,
  LSTICK: 10,
  RSTICK: 11,
  DPAD_UP: 12,
  DPAD_DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
} as const;

export function applyGamepad(
  intent: PlayerIntent,
  pad: GamepadSnapshot,
  deadzone = 0.15,
  angle: ViewAngle = 0,
): void {
  // Left stick -> Movement
  const lx = Math.abs(pad.axes[0] ?? 0) > deadzone ? pad.axes[0]! : 0;
  const ly = Math.abs(pad.axes[1] ?? 0) > deadzone ? pad.axes[1]! : 0;

  if (lx !== 0 || ly !== 0) {
    const cu = lx + ly;
    const cv = ly - lx;
    const wm = unrotateVector(cu, cv, angle);
    intent.moveX = wm.x;
    intent.moveY = wm.y;
  }

  // Right stick -> Aiming
  const rx = Math.abs(pad.axes[2] ?? 0) > deadzone ? pad.axes[2]! : 0;
  const ry = Math.abs(pad.axes[3] ?? 0) > deadzone ? pad.axes[3]! : 0;
  const rDeflection = Math.sqrt(rx * rx + ry * ry);

  // LT or right stick deflection triggers aiming
  const ltHeld = pad.buttons[GAMEPAD_BUTTONS.LT] ?? false;
  if (ltHeld || rDeflection > 0.3) {
    intent.aim = true;
  }

  // RT -> Attack
  if (pad.buttons[GAMEPAD_BUTTONS.RT]) {
    intent.attack = true;
    intent.attackHeld = true;
  }

  // A -> Interact
  if (pad.buttons[GAMEPAD_BUTTONS.A]) {
    intent.interact = true;
  }

  // Y -> Board / exit vehicle
  if (pad.buttons[GAMEPAD_BUTTONS.Y]) {
    intent.vehicle = true;
  }

  // DPAD_UP or LSTICK -> Siren / Horn / Whistle
  if (pad.buttons[GAMEPAD_BUTTONS.DPAD_UP] || pad.buttons[GAMEPAD_BUTTONS.LSTICK]) {
    intent.siren = true;
    intent.whistle = true;
  }

  // B -> Shove
  if (pad.buttons[GAMEPAD_BUTTONS.B]) {
    intent.shove = true;
  }

  // X -> Reload
  if (pad.buttons[GAMEPAD_BUTTONS.X]) {
    intent.reload = true;
  }

  // LStick click -> Sprint toggle/hold
  if (pad.buttons[GAMEPAD_BUTTONS.LSTICK]) {
    intent.sprint = true;
  }

  // RStick click -> Sneak toggle
  if (pad.buttons[GAMEPAD_BUTTONS.RSTICK]) {
    intent.sneak = true;
  }
}
