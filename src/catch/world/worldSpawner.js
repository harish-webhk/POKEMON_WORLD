/**
 * Places world encounters (already chosen by the habitat engine / server) around the player on the AR radar.
 * Keeps the existing 20–150 m radius, compass-bearing and `recalcSpawnsFromPosition` behaviour.
 */
import {
  AR_SPAWN_MAX_RADIUS_M,
  AR_SPAWN_MIN_RADIUS_M,
  formatCompassCardinal,
  normalizeHeading,
  offsetCoordinates,
} from '../arRadarSpawner.js';

export function placeEncountersOnRadar(encounters, lat, lng, { currentHeadingDeg = 0, rng = Math.random } = {}) {
  const n = Math.max(1, encounters.length);
  return encounters.map((enc, i) => {
    const sectorBase = (360 / n) * i;
    const bearingDeg =
      i === 0
        ? normalizeHeading(currentHeadingDeg + (rng() - 0.5) * 28)
        : normalizeHeading(currentHeadingDeg + sectorBase + (rng() - 0.5) * 34);
    const distanceMeters = Math.round(AR_SPAWN_MIN_RADIUS_M + rng() * (AR_SPAWN_MAX_RADIUS_M - AR_SPAWN_MIN_RADIUS_M));
    const coords = offsetCoordinates(lat, lng, distanceMeters, bearingDeg);
    return {
      ...enc,
      lat: coords.lat,
      lng: coords.lng,
      bearingDeg: Math.round(bearingDeg),
      cardinal: formatCompassCardinal(bearingDeg),
      distanceMeters,
      distance: Number((distanceMeters / 10).toFixed(1)),
    };
  });
}
