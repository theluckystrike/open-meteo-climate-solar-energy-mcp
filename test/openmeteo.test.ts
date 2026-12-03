import { describe, expect, it } from 'vitest';
import {
  getAirQualityIndex,
  getHistoricalWeather,
  getSolarIrradianceForecast,
  getWeatherForecast,
  getWindEnergyForecast,
  InputError,
} from '../src/core.js';
import { normalizeProtocolVersion } from '../src/worker.js';
import { TOOL_INFO } from '../src/tools.js';
import type { FetchText } from '../src/types.js';

const SOLAR_JSON = JSON.stringify({
  latitude: 33.45,
  longitude: -112.07,
  elevation: 331,
  timezone: 'America/Phoenix',
  hourly: {
    time: ['2026-12-03T11:00', '2026-12-03T12:00'],
    shortwave_radiation: [600, 750],
    direct_radiation: [520, 660],
    diffuse_radiation: [80, 90],
    direct_normal_irradiance: [820, 900],
  },
  daily: {
    time: ['2026-12-03'],
    shortwave_radiation_sum: [15.4],
    sunshine_duration: [32400],
  },
});

const WEATHER_JSON = JSON.stringify({
  latitude: 52.52,
  longitude: 13.41,
  elevation: 38,
  timezone: 'Europe/Berlin',
  current: { temperature_2m: 6.5, relative_humidity_2m: 78, wind_speed_10m: 14.2 },
  daily: {
    time: ['2026-12-03'],
    weather_code: [3],
    temperature_2m_max: [8.1],
    temperature_2m_min: [2.4],
    precipitation_sum: [1.2],
    precipitation_probability_max: [40],
    wind_speed_10m_max: [22.0],
  },
});

const AQ_JSON = JSON.stringify({
  latitude: 52.52,
  longitude: 13.41,
  timezone: 'Europe/Berlin',
  current: { us_aqi: 42, european_aqi: 30, pm2_5: 9.4, pm10: 15.1 },
  hourly: {
    time: ['2026-12-03T00:00'],
    us_aqi: [42],
    european_aqi: [30],
    pm2_5: [9.4],
    pm10: [15.1],
    ozone: [48],
  },
});

const ARCHIVE_JSON = JSON.stringify({
  latitude: 52.52,
  longitude: 13.41,
  elevation: 38,
  daily: {
    time: ['2024-06-01', '2024-06-02'],
    temperature_2m_max: [24.0, 26.5],
    temperature_2m_min: [13.0, 14.2],
    temperature_2m_mean: [18.5, 20.1],
    precipitation_sum: [0.0, 4.5],
    shortwave_radiation_sum: [22.1, 18.4],
    wind_speed_10m_max: [15.0, 19.5],
  },
});

const WIND_JSON = JSON.stringify({
  latitude: 54.0,
  longitude: 8.0,
  elevation: 0,
  timezone: 'UTC',
  hourly: {
    time: ['2026-12-03T00:00', '2026-12-03T01:00'],
    wind_speed_10m: [8.0, 9.0],
    wind_speed_80m: [10.0, 12.0],
    wind_speed_120m: [11.5, 13.5],
    wind_speed_180m: [12.5, 14.5],
    wind_direction_80m: [250, 255],
    wind_direction_120m: [252, 258],
    wind_gusts_10m: [12.0, 14.0],
  },
});

const mockFetch: FetchText = async (url) => {
  if (url.includes('air-quality-api.open-meteo.com')) return AQ_JSON;
  if (url.includes('archive-api.open-meteo.com')) return ARCHIVE_JSON;
  if (url.includes('shortwave_radiation')) return SOLAR_JSON;
  if (url.includes('wind_speed_80m')) return WIND_JSON;
  if (url.includes('api.open-meteo.com/v1/forecast')) return WEATHER_JSON;
  throw new Error(`Unexpected URL: ${url}`);
};

describe('open-meteo-climate-solar-energy-mcp', () => {
  it('registers all 5 expected tools', () => {
    expect(TOOL_INFO.map((t) => t.name)).toEqual([
      'get_solar_irradiance_forecast',
      'get_weather_forecast',
      'get_air_quality_index',
      'get_historical_weather',
      'get_wind_energy_forecast',
    ]);
  });

  it('getSolarIrradianceForecast computes peak GHI and total kWh/m2', async () => {
    const res = await getSolarIrradianceForecast(mockFetch, { latitude: 33.45, longitude: -112.07, forecast_days: 2 });
    expect(res.peak_ghi_wm2).toBe(750);
    expect(res.total_ghi_kwh_m2).toBe(1.35);
    expect(res.daily[0].sunshine_duration_hours).toBe(9);
  });

  it('getSolarIrradianceForecast rejects invalid latitude', async () => {
    await expect(getSolarIrradianceForecast(mockFetch, { latitude: -95, longitude: 0 })).rejects.toThrow(InputError);
  });

  it('getWeatherForecast returns current and daily forecast', async () => {
    const res = await getWeatherForecast(mockFetch, { latitude: 52.52, longitude: 13.41, forecast_days: 5 });
    expect(res.current.temperature_2m).toBe(6.5);
    expect(res.daily[0].temp_max_c).toBe(8.1);
  });

  it('getAirQualityIndex parses US and European AQI', async () => {
    const res = await getAirQualityIndex(mockFetch, { latitude: 52.52, longitude: 13.41 });
    expect(res.current.us_aqi).toBe(42);
    expect(res.hourly_next_24h[0].pm2_5_ugm3).toBe(9.4);
  });

  it('getHistoricalWeather computes ERA5 period stats', async () => {
    const res = await getHistoricalWeather(mockFetch, {
      latitude: 52.52,
      longitude: 13.41,
      start_date: '2024-06-01',
      end_date: '2024-06-02',
    });
    expect(res.day_count).toBe(2);
    expect(res.stats.max_temp_c).toBe(26.5);
    expect(res.stats.total_precipitation_mm).toBe(4.5);
  });

  it('getHistoricalWeather rejects inverted date range', async () => {
    await expect(
      getHistoricalWeather(mockFetch, { latitude: 52.52, longitude: 13.41, start_date: '2024-06-10', end_date: '2024-06-01' })
    ).rejects.toThrow(InputError);
  });

  it('getHistoricalWeather rejects malformed date', async () => {
    await expect(
      getHistoricalWeather(mockFetch, { latitude: 52.52, longitude: 13.41, start_date: '2024/06/01', end_date: '2024-06-02' })
    ).rejects.toThrow(InputError);
  });

  it('getWindEnergyForecast computes 80m average speed and wind power density', async () => {
    const res = await getWindEnergyForecast(mockFetch, { latitude: 54.0, longitude: 8.0 });
    expect(res.stats_80m.avg_speed_ms).toBe(11);
    expect(res.stats_80m.peak_speed_ms).toBe(12);
    expect(res.hourly[0].wind_power_density_80m_wm2).toBe(612.5);
  });

  it('getWindEnergyForecast rejects invalid longitude', async () => {
    await expect(getWindEnergyForecast(mockFetch, { latitude: 54.0, longitude: 200 })).rejects.toThrow(InputError);
  });

  it('normalizeProtocolVersion clamps 2026-07-28 to SDK version', () => {
    const req = new Request('https://example.com/mcp', {
      method: 'POST',
      headers: { 'mcp-protocol-version': '2026-07-28' },
    });
    const norm = normalizeProtocolVersion(req);
    expect(norm.headers.get('mcp-protocol-version')).not.toBe('2026-07-28');
  });
});
