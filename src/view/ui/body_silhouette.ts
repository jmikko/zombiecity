import { BodyRegionId, type Wound } from '../../core/types';
import type { Human } from '../../sim/game_state';
import { type BodyHealth, region, effectiveBleed } from '../../sim/entities/body_health';
import { regionCoverage, type Coverage } from '../../sim/entities/item_info';
import { t } from '../../i18n';

/**
 * Tactical anatomical paperdoll / mannequin for the medical inspection screen.
 * Provides interactive SVG geometry for the 12 anatomical body zones.
 */

export interface RegionMetadata {
  id: BodyRegionId;
  name: string;
  subtitle: string;
  clinicalRole: string;
  path: string;
  cx: number;
  cy: number;
}

export const REGION_METADATA: Record<BodyRegionId, RegionMetadata> = {
  [BodyRegionId.Head]: {
    id: BodyRegionId.Head,
    name: 'Head',
    subtitle: 'Cranium & Sensory',
    clinicalRole: 'Head trauma impairs vision and causes severe concussion.',
    path: 'M 120 12 C 100 12 90 26 90 44 C 90 60 102 70 120 70 C 138 70 150 60 150 44 C 150 26 140 12 120 12 Z',
    cx: 120, cy: 42,
  },
  [BodyRegionId.Neck]: {
    id: BodyRegionId.Neck,
    name: 'Neck',
    subtitle: 'Cervical & Carotid',
    clinicalRole: 'Carotid artery. Lacerations cause fatal hemorrhage in seconds!',
    path: 'M 106 69 L 134 69 L 138 88 L 102 88 Z',
    cx: 120, cy: 78,
  },
  [BodyRegionId.TorsoUpper]: {
    id: BodyRegionId.TorsoUpper,
    name: 'Upper Torso',
    subtitle: 'Thorax & Ribcage',
    clinicalRole: 'Protects lungs and heart. Key to overall endurance and stamina.',
    path: 'M 102 88 L 138 88 L 174 96 L 164 154 L 76 154 L 66 96 Z',
    cx: 120, cy: 120,
  },
  [BodyRegionId.TorsoLower]: {
    id: BodyRegionId.TorsoLower,
    name: 'Lower Torso',
    subtitle: 'Abdomen & Pelvis',
    clinicalRole: 'Abdominal viscera & spine. Deep trauma triggers severe shock.',
    path: 'M 76 154 L 164 154 L 160 186 L 142 206 L 120 196 L 98 206 L 80 186 Z',
    cx: 120, cy: 180,
  },
  [BodyRegionId.ArmRight]: {
    id: BodyRegionId.ArmRight,
    name: 'Right Arm',
    subtitle: 'Bicep & Forearm (R)',
    clinicalRole: 'Primary arm. Injuries slow melee swings (-35%) and widen firearm scatter.',
    path: 'M 65 96 L 75 106 L 58 148 L 47 188 L 33 186 L 44 140 C 47 116 54 100 65 96 Z',
    cx: 52, cy: 142,
  },
  [BodyRegionId.ArmLeft]: {
    id: BodyRegionId.ArmLeft,
    name: 'Left Arm',
    subtitle: 'Bicep & Forearm (L)',
    clinicalRole: 'Support arm. Injuries slow melee swings (-35%) and widen firearm scatter.',
    path: 'M 175 96 C 186 100 193 116 196 140 L 207 186 L 193 188 L 182 148 L 165 106 Z',
    cx: 188, cy: 142,
  },
  [BodyRegionId.HandRight]: {
    id: BodyRegionId.HandRight,
    name: 'Right Hand',
    subtitle: 'Wrist & Fingers (R)',
    clinicalRole: 'Weapon trigger grip. Severe cuts degrade combat speed.',
    path: 'M 33 188 L 47 190 L 45 220 L 37 228 L 26 216 L 31 192 Z',
    cx: 36, cy: 206,
  },
  [BodyRegionId.HandLeft]: {
    id: BodyRegionId.HandLeft,
    name: 'Left Hand',
    subtitle: 'Wrist & Fingers (L)',
    clinicalRole: 'Off-hand grip stability. Severe cuts reduce combat speed.',
    path: 'M 207 188 L 193 190 L 195 220 L 203 228 L 214 216 L 209 192 Z',
    cx: 204, cy: 206,
  },
  [BodyRegionId.LegRight]: {
    id: BodyRegionId.LegRight,
    name: 'Right Leg',
    subtitle: 'Thigh & Calf (R)',
    clinicalRole: 'Locomotion. Leg fractures prevent sprinting and drastically cut speed.',
    path: 'M 80 186 L 98 206 L 112 216 L 105 264 L 100 312 L 80 312 L 78 264 L 74 240 Z',
    cx: 90, cy: 256,
  },
  [BodyRegionId.LegLeft]: {
    id: BodyRegionId.LegLeft,
    name: 'Left Leg',
    subtitle: 'Thigh & Calf (L)',
    clinicalRole: 'Locomotion. Leg fractures prevent sprinting and drastically cut speed.',
    path: 'M 160 186 L 166 240 L 162 264 L 160 312 L 140 312 L 135 264 L 128 216 L 142 206 Z',
    cx: 150, cy: 256,
  },
  [BodyRegionId.FootRight]: {
    id: BodyRegionId.FootRight,
    name: 'Right Foot',
    subtitle: 'Ankle & Sole (R)',
    clinicalRole: 'Footing & balance. Wounds slow walking pace.',
    path: 'M 80 312 L 100 312 L 102 334 C 102 342 98 344 94 344 L 66 344 C 61 344 59 338 65 334 L 75 320 Z',
    cx: 82, cy: 330,
  },
  [BodyRegionId.FootLeft]: {
    id: BodyRegionId.FootLeft,
    name: 'Left Foot',
    subtitle: 'Ankle & Sole (L)',
    clinicalRole: 'Footing & balance. Wounds slow walking pace.',
    path: 'M 160 312 L 140 312 L 138 334 C 138 342 142 344 146 344 L 174 344 C 179 344 181 338 175 334 L 165 320 Z',
    cx: 158, cy: 330,
  },
};

/** Best bite block among the pieces covering a region. */
export function bestBite(cov: Coverage[]): number {
  return cov.reduce((m, c) => Math.max(m, c.bite), 0);
}

/** Determine visual status classes for an anatomical zone. */
function getRegionClasses(wounds: Wound[], cov: Coverage[], isSelected: boolean): string {
  const classes = ['body-region'];
  if (isSelected) classes.push('sel');
  if (cov.length === 0) classes.push('bare');
  else classes.push('armored');

  const hasUntreatedBleed = wounds.some((w) => !w.isBandaged && effectiveBleed(w) > 0);
  const allBandaged = wounds.length > 0 && wounds.every((w) => w.isBandaged);
  const hasDirty = wounds.some((w) => w.bandageDirty);

  if (wounds.length === 0) {
    classes.push('healthy');
  } else if (hasUntreatedBleed) {
    classes.push('bleeding');
  } else if (hasDirty) {
    classes.push('dirty-bandaged');
  } else if (allBandaged) {
    classes.push('bandaged');
  } else if (wounds.some((w) => w.type === 'BITE')) {
    classes.push('bitten');
  } else if (wounds.some((w) => w.type === 'FRACTURE')) {
    classes.push('fractured');
  } else {
    classes.push('injured');
  }
  return classes.join(' ');
}

/** Generate inline SVG indicator icon for the region center. */
function renderRegionBadge(wounds: Wound[], cov: Coverage[], cx: number, cy: number): string {
  const parts: string[] = [];
  const untreatedBleed = wounds.some((w) => !w.isBandaged && effectiveBleed(w) > 0);
  const dirty = wounds.some((w) => w.bandageDirty);
  const bandaged = wounds.length > 0 && wounds.every((w) => w.isBandaged);
  const bite = bestBite(cov);

  if (untreatedBleed) {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="6" class="badge-bleed-pulse" />`);
    parts.push(`<text x="${cx}" y="${cy + 3}" class="badge-icon-text">🩸</text>`);
  } else if (dirty) {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="5" class="badge-dirty-bg" />`);
    parts.push(`<text x="${cx}" y="${cy + 3}" class="badge-icon-text">⚠️</text>`);
  } else if (bandaged) {
    parts.push(`<rect x="${cx - 5}" y="${cy - 5}" width="10" height="10" rx="2" class="badge-bandaged-bg" />`);
    parts.push(`<text x="${cx}" y="${cy + 3}" class="badge-icon-text">🩹</text>`);
  } else if (wounds.length > 0) {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="5" class="badge-wound-bg" />`);
    parts.push(`<text x="${cx}" y="${cy + 3}" class="badge-count-text">${wounds.length}</text>`);
  }

  if (bite > 0) {
    const shieldY = wounds.length > 0 ? cy + 12 : cy;
    parts.push(`<text x="${cx}" y="${shieldY + 2}" class="badge-shield-text">🛡${Math.round(bite * 100)}%</text>`);
  }

  return parts.join('');
}

/** Render full SVG mannequin markup. */
export function renderMannequinSvg(body: BodyHealth, player: Human, selected: BodyRegionId): string {
  const regionsSvg = Object.values(REGION_METADATA).map((meta) => {
    const r = region(body, meta.id);
    const cov = regionCoverage(player, meta.id);
    const isSel = meta.id === selected;
    const cls = getRegionClasses(r.wounds, cov, isSel);
    const badge = renderRegionBadge(r.wounds, cov, meta.cx, meta.cy);

    return `
      <g class="${cls}" data-action="select" data-region="${meta.id}">
        <path d="${meta.path}" class="part-shape" />
        ${badge}
      </g>`;
  }).join('');

  return `
    <svg viewBox="0 0 240 360" class="mannequin-svg" preserveAspectRatio="xMidYMid meet">
      <defs>
        <pattern id="mannequin-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="rgba(255,255,255,0.03)" stroke-width="0.5" />
        </pattern>
        <radialGradient id="mannequin-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="rgba(34, 197, 94, 0.08)" />
          <stop offset="100%" stop-color="rgba(0, 0, 0, 0)" />
        </radialGradient>
      </defs>
      <rect width="240" height="360" fill="url(#mannequin-glow)" />
      <rect width="240" height="360" fill="url(#mannequin-grid)" />
      <!-- Orientation indicators: survivor facing viewer -->
      <text x="12" y="16" class="mannequin-side-label">${t('body.rightSide')}</text>
      <text x="228" y="16" class="mannequin-side-label text-right">${t('body.leftSide')}</text>
      <!-- Center axis crosshair -->
      <line x1="120" y1="6" x2="120" y2="354" stroke="rgba(255,255,255,0.04)" stroke-dasharray="2 4" />
      <g class="mannequin-body">${regionsSvg}</g>
    </svg>`;
}
