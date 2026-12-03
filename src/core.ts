// Pure domain logic for Open-Meteo Forecast, Air Quality, and ERA5 Historical Archive APIs.
import type { FetchText } from './types.js';

export const REPO = 'open-meteo-climate-solar-energy-mcp';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=gh.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

export const FORECAST_BASE = 'https://api.open-meteo.com/v1/forecast';
export const AIR_QUALITY_BASE = 'https://air-quality-api.open-meteo.com/v1/air-quality';
export const ARCHIVE_BASE = 'https://archive-api.open-meteo.com/v1/archive';

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

function checkCoords(lat: number, lon: number) {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new InputError('latitude must be between -90 and 90.');
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new InputError('longitude must be between -180 and 180.');
  }
}

function checkDate(val: string, label: string): string {
  const s = val.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw new InputError(`${label} must be in YYYY-MM-DD format.`);
  }
  return s;
}

export async function getSolarIrradianceForecast(
  fetchText: FetchText,
  args: { latitude: number; longitude: number; forecast_days?: number; timezone?: string }
) {
  checkCoords(args.latitude, args.longitude);
  const days = Math.min(Math.max(Math.trunc(args.forecast_days ?? 3), 1), 16);
  const params = new URLSearchParams({
    latitude: String(args.latitude),
    longitude: String(args.longitude),
    hourly: 'shortwave_radiation,direct_radiation,diffuse_radiation,direct_normal_irradiance',
    daily: 'shortwave_radiation_sum,sunshine_duration',
    forecast_days: String(days),
    timezone: args.timezone?.trim() || 'auto',
  });
  const url = `${FORECAST_BASE}?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url, { cacheTtl: 900 }));

  const hTimes: string[] = raw.hourly?.time ?? [];
  const ghi: number[] = raw.hourly?.shortwave_radiation ?? [];
  const direct: number[] = raw.hourly?.direct_radiation ?? [];
  const diffuse: number[] = raw.hourly?.diffuse_radiation ?? [];
  const dni: number[] = raw.hourly?.direct_normal_irradiance ?? [];

  const hourly = hTimes.map((t, i) => ({
    time: t,
    ghi_wm2: ghi[i] ?? null,
    direct_wm2: direct[i] ?? null,
    diffuse_wm2: diffuse[i] ?? null,
    dni_wm2: dni[i] ?? null,
  }));

  const validGhi = ghi.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const peakGhi = validGhi.length > 0 ? Math.max(...validGhi) : 0;
  const totalKwhM2 = Number((validGhi.reduce((a, b) => a + b, 0) / 1000).toFixed(2));

  const dTimes: string[] = raw.daily?.time ?? [];
  const daily = dTimes.map((d, i) => ({
    date: d,
    shortwave_radiation_sum_mjm2: raw.daily?.shortwave_radiation_sum?.[i] ?? null,
    sunshine_duration_hours:
      typeof raw.daily?.sunshine_duration?.[i] === 'number'
        ? Number((raw.daily.sunshine_duration[i] / 3600).toFixed(2))
        : null,
  }));

  const summary = `Solar irradiance forecast (${days}d) for ${args.latitude},${args.longitude}: peak GHI ${peakGhi} W/m2, cumulative ${totalKwhM2} kWh/m2 across ${hourly.length} hours.`;

  return {
    summary,
    latitude: raw.latitude ?? args.latitude,
    longitude: raw.longitude ?? args.longitude,
    elevation_m: raw.elevation ?? null,
    timezone: raw.timezone ?? null,
    peak_ghi_wm2: peakGhi,
    total_ghi_kwh_m2: totalKwhM2,
    daily,
    hourly_count: hourly.length,
    hourly: hourly.slice(0, 48),
    source_url: url,
  };
}

export async function getWeatherForecast(
  fetchText: FetchText,
  args: { latitude: number; longitude: number; forecast_days?: number; timezone?: string }
) {
  checkCoords(args.latitude, args.longitude);
  const days = Math.min(Math.max(Math.trunc(args.forecast_days ?? 7), 1), 16);
  const params = new URLSearchParams({
    latitude: String(args.latitude),
    longitude: String(args.longitude),
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
    forecast_days: String(days),
    timezone: args.timezone?.trim() || 'auto',
  });
  const url = `${FORECAST_BASE}?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url, { cacheTtl: 600 }));

  const dTimes: string[] = raw.daily?.time ?? [];
  const daily = dTimes.map((d, i) => ({
    date: d,
    weather_code: raw.daily?.weather_code?.[i] ?? null,
    temp_max_c: raw.daily?.temperature_2m_max?.[i] ?? null,
    temp_min_c: raw.daily?.temperature_2m_min?.[i] ?? null,
    precipitation_sum_mm: raw.daily?.precipitation_sum?.[i] ?? null,
    precip_prob_max_pct: raw.daily?.precipitation_probability_max?.[i] ?? null,
    wind_speed_max_kmh: raw.daily?.wind_speed_10m_max?.[i] ?? null,
  }));

  const cur = raw.current ?? {};
  const summary = `Weather forecast (${days}d) for ${args.latitude},${args.longitude}: currently ${cur.temperature_2m ?? 'N/A'} C, humidity ${cur.relative_humidity_2m ?? 'N/A'}%, wind ${cur.wind_speed_10m ?? 'N/A'} km/h.`;

  return {
    summary,
    latitude: raw.latitude ?? args.latitude,
    longitude: raw.longitude ?? args.longitude,
    elevation_m: raw.elevation ?? null,
    timezone: raw.timezone ?? null,
    current: cur,
    daily,
    source_url: url,
  };
}

export async function getAirQualityIndex(
  fetchText: FetchText,
  args: { latitude: number; longitude: number; forecast_days?: number; timezone?: string }
) {
  checkCoords(args.latitude, args.longitude);
  const days = Math.min(Math.max(Math.trunc(args.forecast_days ?? 2), 1), 5);
  const params = new URLSearchParams({
    latitude: String(args.latitude),
    longitude: String(args.longitude),
    current: 'us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,sulphur_dioxide,ozone,uv_index',
    hourly: 'us_aqi,european_aqi,pm2_5,pm10,ozone',
    forecast_days: String(days),
    timezone: args.timezone?.trim() || 'auto',
  });
  const url = `${AIR_QUALITY_BASE}?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url, { cacheTtl: 900 }));

  const cur = raw.current ?? {};
  const hTimes: string[] = raw.hourly?.time ?? [];
  const hourly = hTimes.slice(0, 24).map((t, i) => ({
    time: t,
    us_aqi: raw.hourly?.us_aqi?.[i] ?? null,
    european_aqi: raw.hourly?.european_aqi?.[i] ?? null,
    pm2_5_ugm3: raw.hourly?.pm2_5?.[i] ?? null,
    pm10_ugm3: raw.hourly?.pm10?.[i] ?? null,
    ozone_ugm3: raw.hourly?.ozone?.[i] ?? null,
  }));

  const summary = `Air quality for ${args.latitude},${args.longitude}: US AQI ${cur.us_aqi ?? 'N/A'}, European AQI ${cur.european_aqi ?? 'N/A'}, PM2.5 ${cur.pm2_5 ?? 'N/A'} ug/m3, PM10 ${cur.pm10 ?? 'N/A'} ug/m3.`;

  return {
    summary,
    latitude: raw.latitude ?? args.latitude,
    longitude: raw.longitude ?? args.longitude,
    timezone: raw.timezone ?? null,
    current: cur,
    hourly_next_24h: hourly,
    source_url: url,
  };
}

export async function getHistoricalWeather(
  fetchText: FetchText,
  args: { latitude: number; longitude: number; start_date: string; end_date: string; timezone?: string }
) {
  checkCoords(args.latitude, args.longitude);
  const start = checkDate(args.start_date, 'start_date');
  const end = checkDate(args.end_date, 'end_date');
  if (start > end) {
    throw new InputError('start_date must be on or before end_date.');
  }
  const params = new URLSearchParams({
    latitude: String(args.latitude),
    longitude: String(args.longitude),
    start_date: start,
    end_date: end,
    daily: 'temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,shortwave_radiation_sum,wind_speed_10m_max',
    timezone: args.timezone?.trim() || 'auto',
  });
  const url = `${ARCHIVE_BASE}?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url, { cacheTtl: 86400 }));

  const dates: string[] = raw.daily?.time ?? [];
  const daily = dates.map((d, i) => ({
    date: d,
    temp_max_c: raw.daily?.temperature_2m_max?.[i] ?? null,
    temp_min_c: raw.daily?.temperature_2m_min?.[i] ?? null,
    temp_mean_c: raw.daily?.temperature_2m_mean?.[i] ?? null,
    precipitation_sum_mm: raw.daily?.precipitation_sum?.[i] ?? null,
    shortwave_radiation_sum_mjm2: raw.daily?.shortwave_radiation_sum?.[i] ?? null,
    wind_speed_max_kmh: raw.daily?.wind_speed_10m_max?.[i] ?? null,
  }));

  const maxTemps = daily.map((d) => d.temp_max_c).filter((v): v is number => typeof v === 'number');
  const minTemps = daily.map((d) => d.temp_min_c).filter((v): v is number => typeof v === 'number');
  const precipVals = daily.map((d) => d.precipitation_sum_mm).filter((v): v is number => typeof v === 'number');
  const periodMax = maxTemps.length ? Math.max(...maxTemps) : null;
  const periodMin = minTemps.length ? Math.min(...minTemps) : null;
  const totalPrecip = Number(precipVals.reduce((a, b) => a + b, 0).toFixed(1));

  const summary = `ERA5 historical weather (${start} to ${end}, ${daily.length} days) at ${args.latitude},${args.longitude}: temp range ${periodMin ?? 'N/A'} to ${periodMax ?? 'N/A'} C, total precip ${totalPrecip} mm.`;

  return {
    summary,
    latitude: raw.latitude ?? args.latitude,
    longitude: raw.longitude ?? args.longitude,
    elevation_m: raw.elevation ?? null,
    start_date: start,
    end_date: end,
    day_count: daily.length,
    stats: { max_temp_c: periodMax, min_temp_c: periodMin, total_precipitation_mm: totalPrecip },
    daily: daily.slice(0, 90),
    source_url: url,
  };
}

export async function getWindEnergyForecast(
  fetchText: FetchText,
  args: { latitude: number; longitude: number; forecast_days?: number; timezone?: string }
) {
  checkCoords(args.latitude, args.longitude);
  const days = Math.min(Math.max(Math.trunc(args.forecast_days ?? 3), 1), 16);
  const params = new URLSearchParams({
    latitude: String(args.latitude),
    longitude: String(args.longitude),
    hourly: 'wind_speed_10m,wind_speed_80m,wind_speed_120m,wind_speed_180m,wind_direction_80m,wind_direction_120m,wind_gusts_10m',
    wind_speed_unit: 'ms',
    forecast_days: String(days),
    timezone: args.timezone?.trim() || 'auto',
  });
  const url = `${FORECAST_BASE}?${params.toString()}`;
  const raw = JSON.parse(await fetchText(url, { cacheTtl: 900 }));

  const times: string[] = raw.hourly?.time ?? [];
  const w80: number[] = raw.hourly?.wind_speed_80m ?? [];
  const w120: number[] = raw.hourly?.wind_speed_120m ?? [];

  const hourly = times.map((t, i) => {
    const v80 = typeof w80[i] === 'number' ? w80[i] : null;
    const wpd80 = v80 !== null ? Number((0.5 * 1.225 * v80 * v80 * v80).toFixed(1)) : null;
    return {
      time: t,
      wind_speed_10m_ms: raw.hourly?.wind_speed_10m?.[i] ?? null,
      wind_speed_80m_ms: v80,
      wind_speed_120m_ms: w120[i] ?? null,
      wind_speed_180m_ms: raw.hourly?.wind_speed_180m?.[i] ?? null,
      wind_direction_80m_deg: raw.hourly?.wind_direction_80m?.[i] ?? null,
      wind_direction_120m_deg: raw.hourly?.wind_direction_120m?.[i] ?? null,
      wind_gusts_10m_ms: raw.hourly?.wind_gusts_10m?.[i] ?? null,
      wind_power_density_80m_wm2: wpd80,
    };
  });

  const valid80 = w80.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const avg80 = valid80.length ? Number((valid80.reduce((a, b) => a + b, 0) / valid80.length).toFixed(2)) : null;
  const peak80 = valid80.length ? Number(Math.max(...valid80).toFixed(2)) : null;
  const avgWpd80 =
    valid80.length
      ? Number((valid80.reduce((a, v) => a + 0.5 * 1.225 * v * v * v, 0) / valid80.length).toFixed(1))
      : null;

  const summary = `Hub-height wind energy forecast (${days}d) at ${args.latitude},${args.longitude}: 80m avg ${avg80 ?? 'N/A'} m/s (peak ${peak80 ?? 'N/A'} m/s), mean wind power density ${avgWpd80 ?? 'N/A'} W/m2.`;

  return {
    summary,
    latitude: raw.latitude ?? args.latitude,
    longitude: raw.longitude ?? args.longitude,
    elevation_m: raw.elevation ?? null,
    timezone: raw.timezone ?? null,
    stats_80m: { avg_speed_ms: avg80, peak_speed_ms: peak80, avg_power_density_wm2: avgWpd80 },
    hourly_count: hourly.length,
    hourly: hourly.slice(0, 48),
    source_url: url,
  };
}
