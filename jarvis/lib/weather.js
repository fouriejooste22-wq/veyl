import { UserError, TZ, call } from './util.js';

const WMO = [
  [[0], 'Clear', 'clear'], [[1], 'Mostly Clear', 'clear'], [[2], 'Partly Cloudy', 'partly'], [[3], 'Overcast', 'cloud'],
  [[45, 48], 'Fog', 'fog'], [[51, 53, 55, 56, 57], 'Drizzle', 'rain'], [[61, 63, 65, 66, 67], 'Rain', 'rain'],
  [[71, 73, 75, 77, 85, 86], 'Snow', 'snow'], [[80, 81, 82], 'Showers', 'rain'], [[95, 96, 99], 'Thunderstorm', 'storm'],
];
export const describe = code => { const r = WMO.find(r => r[0].includes(code)); return r ? { text: r[1], icon: r[2] } : { text: 'Unknown', icon: 'cloud' }; };
export const compass = deg => ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8];

export class Weather {
  constructor(env) {
    this.lat = env.WEATHER_LAT || '-33.92'; this.lon = env.WEATHER_LON || '18.42';
    this.base = env.WEATHER_BASE_URL || 'https://api.open-meteo.com';
    this.cache = null;
  }
  async get() {
    if (this.cache && Date.now() - this.cache.at < 10 * 60e3) return this.cache.value;
    const q = new URLSearchParams({
      latitude: this.lat, longitude: this.lon, timezone: TZ, forecast_days: '5', wind_speed_unit: 'kmh',
      current: 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    });
    const r = await call('the weather service', `${this.base}/v1/forecast?${q}`, {}, 10000);
    if (!r.ok) throw new UserError(`The weather service returned an error (${r.status}).`, 502);
    const j = await r.json(), c = j.current, d = j.daily;
    const value = {
      temp: Math.round(c.temperature_2m), ...describe(c.weather_code), day: !!c.is_day,
      wind: `${Math.round(c.wind_speed_10m)} km/h ${compass(c.wind_direction_10m)}`,
      humidity: c.relative_humidity_2m, rain: d.precipitation_probability_max[0] ?? 0,
      days: d.time.map((t, i) => ({
        date: t, name: new Date(t + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }),
        ...describe(d.weather_code[i]), max: Math.round(d.temperature_2m_max[i]), min: Math.round(d.temperature_2m_min[i]),
        rain: d.precipitation_probability_max[i] ?? 0,
      })),
    };
    this.cache = { at: Date.now(), value };
    return value;
  }
}
