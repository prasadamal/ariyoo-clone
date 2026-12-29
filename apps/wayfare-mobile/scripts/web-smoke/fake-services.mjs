// Stand-ins for the free services Wayfare asks (rates, weather, map), so a test needs no network and always gets the same.
const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
const days = n => Array.from({ length: n }, (_, i) => new Date(Date.now() + i * 86400000).toISOString().slice(0, 10));

export async function attachServices(context) {
  const json = body => route => route.fulfill({ status: 200, headers: cors, body: JSON.stringify(body) });
  const rates = { USD: 1, INR: 84, EUR: 0.92, GBP: 0.79, NPR: 134, THB: 34, LKR: 295, AED: 3.67, IDR: 15800 };
  await context.route('https://open.er-api.com/**', json({ result: 'success', base_code: 'USD', time_last_update_unix: Math.floor(Date.now() / 1000), rates }));
  await context.route('https://api.frankfurter.dev/**', json({ base: 'USD', date: days(1)[0], rates }));
  await context.route('https://*.open-meteo.com/**', route => {
    const n = 16;
    const same = value => Array(n).fill(value);
    return json({ latitude: 32, longitude: 77, utc_offset_seconds: 19800, current: { temperature_2m: 4, weather_code: 3 }, daily: { time: days(n), weather_code: same(3), temperature_2m_max: same(9), temperature_2m_min: same(-3), precipitation_probability_max: same(20), precipitation_sum: same(0) } })(route);
  });
  await context.route('https://tiles.openfreemap.org/**', route =>
    route.request().url().includes('/styles/') ? json({ version: 8, sources: {}, layers: [{ id: 'land', type: 'background', paint: { 'background-color': '#dfe8d8' } }] })(route) : route.fulfill({ status: 404, headers: cors, body: '{}' })
  );
}

/**
 * In the page, in place of the browser's own location: a phone that stands in Manali until `walkTo` moves it. The time of
 * each position is the test's to say, so a walk of an hour takes a moment.
 */
export function walk() {
  let at = { latitude: 32.2432, longitude: 77.1892, altitude: 2050, accuracy: 8, altitudeAccuracy: 5, heading: null, speed: null };
  let time = Date.now();
  let number = 0;
  const watchers = new Map();
  const position = () => ({ coords: at, timestamp: time });
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: ok => setTimeout(() => ok({ ...position(), timestamp: Date.now() }), 20),
      watchPosition: ok => {
        watchers.set(++number, ok);
        setTimeout(() => ok(position()), 20);
        return number;
      },
      clearWatch: id => watchers.delete(id),
    },
  });
  window.walkTo = (latitude, longitude, altitude, seconds) => {
    at = { ...at, latitude, longitude, altitude };
    time += seconds * 1000;
    for (const ok of watchers.values()) ok(position());
    return watchers.size;
  };
}
