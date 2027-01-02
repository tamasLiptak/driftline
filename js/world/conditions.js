// Time of day and weather of a run. Pure data: the lists, their names, the defaults per track, the road state of
// each weather and the repair of saved or received values. The time picks the light (moods.js); only the
// weather changes the road, and with it the grip (track.setRoad, SURFACES in js/physics/specs.js).

export const TIMES = Object.freeze(['morning', 'noon', 'afternoon', 'dusk', 'night']);
export const WEATHERS = Object.freeze(['clear', 'cloudy', 'drizzle', 'rain', 'storm']);
export const ROADS = Object.freeze(['dry', 'damp', 'wet']);

export const TIME_NAMES = Object.freeze({ morning: 'Morning', noon: 'Noon', afternoon: 'Afternoon', dusk: 'Dusk', night: 'Night' });
export const WEATHER_NAMES = Object.freeze({ clear: 'Clear', cloudy: 'Cloudy', drizzle: 'Drizzle', rain: 'Heavy rain', storm: 'Storm' });

/** How much traffic an expressway has (js/game/traffic.js). none: an empty road, also without road events. */
export const TRAFFICS = Object.freeze(['none', 'low', 'medium', 'high']);
/** A safe traffic mode; yes and no are from before there were four. */
export const cleanTraffic = (v) => (TRAFFICS.includes(v) ? v : v === false ? 'none' : 'medium');

const ROAD = { clear: 'dry', cloudy: 'dry', drizzle: 'damp', rain: 'wet', storm: 'wet' };

/** @returns {'dry'|'damp'|'wet'} the road state of a weather; unknown weather is dry */
export const roadOf = (weather) => ROAD[weather] ?? 'dry';

/** Heavy rain and storm leave puddles at the track's fixed spots. */
export const hasPuddles = (weather) => weather === 'rain' || weather === 'storm';

/** Mood table key of a time (moods.js calls noon 'day'). */
export const moodOfTime = (time) => (time === 'noon' ? 'day' : time);

const timeOfMood = (mood) => (mood === 'day' || !TIMES.includes(mood) ? 'noon' : mood);

/** The track's look today: its own mood, clear weather. @param {{mood?: string}} [trackDef] */
export function defaultConditions(trackDef) {
  return { time: timeOfMood(trackDef?.mood), weather: 'clear' };
}

/** A safe copy of raw conditions; each invalid field falls back to the track default. Never throws. */
export function cleanConditions(raw, trackDef) {
  const d = defaultConditions(trackDef);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
  return {
    time: TIMES.includes(raw.time) ? raw.time : d.time,
    weather: WEATHERS.includes(raw.weather) ? raw.weather : d.weather,
  };
}
