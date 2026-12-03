// Tool registry shared by the stdio and Cloudflare Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getAirQualityIndex,
  getHistoricalWeather,
  getSolarIrradianceForecast,
  getWeatherForecast,
  getWindEnergyForecast,
  InputError,
  REPO,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.0';

export const META = {
  alias: 'open-meteo-climate-solar-energy',
  metaDescription:
    'Live Open-Meteo solar irradiance (GHI/DNI), weather forecasts, air quality index, ERA5 historical climate, and hub-height wind energy over MCP.',
  intro:
    'Live Open-Meteo solar irradiance (GHI/DNI), global weather forecasts, US/EU air quality index, ERA5 historical climate records, and hub-height wind energy forecasts.',
};

export const TOOL_INFO = [
  {
    name: 'get_solar_irradiance_forecast',
    blurb: 'Fetch hourly GHI, direct, diffuse, and DNI solar irradiance plus daily sunshine duration and cumulative kWh/m2.',
  },
  {
    name: 'get_weather_forecast',
    blurb: 'Retrieve current conditions and multi-day temperature, precipitation, and wind forecasts for any global coordinate.',
  },
  {
    name: 'get_air_quality_index',
    blurb: 'Pull live US AQI, European AQI, PM2.5, PM10, ozone, NO2, SO2, CO, and UV index forecasts.',
  },
  {
    name: 'get_historical_weather',
    blurb: 'Query ERA5 historical daily temperature, precipitation, solar radiation, and wind records with period summary stats.',
  },
  {
    name: 'get_wind_energy_forecast',
    blurb: 'Fetch hub-height wind speed (10m, 80m, 120m, 180m), direction, gusts, and computed 80m wind power density (W/m2).',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream Open-Meteo API error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'get_solar_irradiance_forecast',
    {
      title: 'Get solar irradiance forecast (GHI/DNI)',
      description:
        'Fetch hourly global horizontal irradiance (GHI), direct radiation, diffuse radiation, direct normal irradiance (DNI), and daily sunshine duration for solar PV forecasting.',
      inputSchema: {
        latitude: z.number().min(-90).max(90).describe('Latitude in decimal degrees (e.g. 33.4484 for Phoenix).'),
        longitude: z.number().min(-180).max(180).describe('Longitude in decimal degrees (e.g. -112.0740).'),
        forecast_days: z.number().int().min(1).max(16).optional().describe('Number of forecast days (1-16, default 3).'),
        timezone: z.string().optional().describe('IANA timezone name or "auto" (default "auto").'),
      },
      annotations: { title: 'Get solar irradiance forecast (GHI/DNI)', ...RO },
    },
    wrap((a: any) => getSolarIrradianceForecast(fetchText, a))
  );

  server.registerTool(
    'get_weather_forecast',
    {
      title: 'Get global weather forecast',
      description:
        'Retrieve current weather conditions and daily temperature, precipitation, and wind forecasts for any global coordinate.',
      inputSchema: {
        latitude: z.number().min(-90).max(90).describe('Latitude in decimal degrees.'),
        longitude: z.number().min(-180).max(180).describe('Longitude in decimal degrees.'),
        forecast_days: z.number().int().min(1).max(16).optional().describe('Number of forecast days (1-16, default 7).'),
        timezone: z.string().optional().describe('IANA timezone name or "auto" (default "auto").'),
      },
      annotations: { title: 'Get global weather forecast', ...RO },
    },
    wrap((a: any) => getWeatherForecast(fetchText, a))
  );

  server.registerTool(
    'get_air_quality_index',
    {
      title: 'Get air quality index and pollutants',
      description:
        'Fetch current and 24-hour forecast US AQI, European AQI, PM2.5, PM10, ozone, NO2, SO2, CO, and UV index from Open-Meteo Air Quality API.',
      inputSchema: {
        latitude: z.number().min(-90).max(90).describe('Latitude in decimal degrees.'),
        longitude: z.number().min(-180).max(180).describe('Longitude in decimal degrees.'),
        forecast_days: z.number().int().min(1).max(5).optional().describe('Forecast horizon in days (1-5, default 2).'),
        timezone: z.string().optional().describe('IANA timezone name or "auto" (default "auto").'),
      },
      annotations: { title: 'Get air quality index and pollutants', ...RO },
    },
    wrap((a: any) => getAirQualityIndex(fetchText, a))
  );

  server.registerTool(
    'get_historical_weather',
    {
      title: 'Get ERA5 historical weather archive',
      description:
        'Retrieve historical daily weather (temperature max/min/mean, precipitation, solar radiation, wind max) from the Open-Meteo ERA5 archive.',
      inputSchema: {
        latitude: z.number().min(-90).max(90).describe('Latitude in decimal degrees.'),
        longitude: z.number().min(-180).max(180).describe('Longitude in decimal degrees.'),
        start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('Start date in YYYY-MM-DD format.'),
        end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('End date in YYYY-MM-DD format.'),
        timezone: z.string().optional().describe('IANA timezone name or "auto" (default "auto").'),
      },
      annotations: { title: 'Get ERA5 historical weather archive', ...RO },
    },
    wrap((a: any) => getHistoricalWeather(fetchText, a))
  );

  server.registerTool(
    'get_wind_energy_forecast',
    {
      title: 'Get hub-height wind energy forecast',
      description:
        'Fetch hourly wind speeds at 10m, 80m, 120m, and 180m turbine hub heights in m/s, wind directions, gusts, and computed 80m wind power density (W/m2).',
      inputSchema: {
        latitude: z.number().min(-90).max(90).describe('Latitude in decimal degrees.'),
        longitude: z.number().min(-180).max(180).describe('Longitude in decimal degrees.'),
        forecast_days: z.number().int().min(1).max(16).optional().describe('Number of forecast days (1-16, default 3).'),
        timezone: z.string().optional().describe('IANA timezone name or "auto" (default "auto").'),
      },
      annotations: { title: 'Get hub-height wind energy forecast', ...RO },
    },
    wrap((a: any) => getWindEnergyForecast(fetchText, a))
  );

  return server;
}
