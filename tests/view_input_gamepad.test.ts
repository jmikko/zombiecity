import { describe, it, expect } from 'vitest';
import { applyGamepad, GAMEPAD_BUTTONS, type GamepadSnapshot } from '../src/view/input_gamepad';
import { emptyIntent } from '../src/sim/intent';

describe('Game Feel & UX: Gamepad Input Mapping', () => {
  it('translates left stick axes to world movement', () => {
    const intent = emptyIntent();
    const pad: GamepadSnapshot = {
      axes: [0, -1, 0, 0], // stick pushed up screen (-y)
      buttons: [],
    };

    applyGamepad(intent, pad);
    // Screen up (-y) maps to world (-1, -1)
    expect(intent.moveX).toBe(-1);
    expect(intent.moveY).toBe(-1);
  });

  it('right stick deflection activates aiming', () => {
    const intent = emptyIntent();
    const pad: GamepadSnapshot = {
      axes: [0, 0, 0.5, 0.5], // right stick deflected
      buttons: [],
    };

    applyGamepad(intent, pad);
    expect(intent.aim).toBe(true);
  });

  it('maps buttons to actions: RT attack, LT aim, A interact, B shove, X reload', () => {
    const intent = emptyIntent();
    const buttons: boolean[] = [];
    buttons[GAMEPAD_BUTTONS.RT] = true;
    buttons[GAMEPAD_BUTTONS.LT] = true;
    buttons[GAMEPAD_BUTTONS.A] = true;
    buttons[GAMEPAD_BUTTONS.B] = true;
    buttons[GAMEPAD_BUTTONS.X] = true;
    buttons[GAMEPAD_BUTTONS.LSTICK] = true;
    buttons[GAMEPAD_BUTTONS.RSTICK] = true;

    const pad: GamepadSnapshot = {
      axes: [0, 0, 0, 0],
      buttons,
    };

    applyGamepad(intent, pad);
    expect(intent.attack).toBe(true);
    expect(intent.aim).toBe(true);
    expect(intent.interact).toBe(true);
    expect(intent.shove).toBe(true);
    expect(intent.reload).toBe(true);
    expect(intent.sprint).toBe(true);
    expect(intent.sneak).toBe(true);
  });
});
