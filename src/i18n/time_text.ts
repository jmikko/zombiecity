import { t } from '../core/i18n';
import { getTimeOfDay, type ClockState } from '../core/clock';

/** The game clock ("Day 3 07:05"); view-only twin of formatTime. */
export function clockText(clock: ClockState): string {
  const d = getTimeOfDay(clock);
  return t('time.clock', { day: d.day, hh: String(d.hour).padStart(2, '0'), mm: String(d.minute).padStart(2, '0') });
}
