/**
 * PURE: engine sputter on the last few litres. Returns a gain multiplier for the engine
 * voice at time t (seconds): 1 above 5 % fuel, otherwise a rhythmic cough that cuts the
 * engine out for longer the emptier the tank gets.
 */
export const SPUTTER_BELOW = 0.05;
const PERIOD = 0.9;

export function sputterGain(fuelFrac: number, t: number): number {
  if (fuelFrac >= SPUTTER_BELOW) return 1;
  const cut = 0.12 + (SPUTTER_BELOW - Math.max(0, fuelFrac)) * 4;   // 0.12 s → 0.32 s
  const phase = ((t % PERIOD) + PERIOD) % PERIOD;
  return phase < cut ? 0.15 : 1;
}
