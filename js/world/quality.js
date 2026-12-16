// Scenery quality per track kind. The graphics tier only changes the density of a pass;
// circuits keep their scenery and shadow values ('medium') on every tier.

/**
 * @param {'pass'|'circuit'} kind
 * @param {'low'|'medium'|'high'} tier
 * @returns {'low'|'medium'|'high'}
 */
export function sceneryQuality(kind, tier) {
  if (kind !== 'pass') return 'medium';
  return tier === 'low' || tier === 'high' ? tier : 'medium';
}
