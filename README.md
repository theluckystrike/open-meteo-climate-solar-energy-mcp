# open-meteo-climate-solar-energy-mcp

Live Open-Meteo solar irradiance (GHI and DNI), global weather forecasts, US and European air quality index readings, ERA5 historical climate archives, and turbine hub-height wind energy forecasts over Model Context Protocol (MCP). Renewable energy developers, grid analysts, and climate risk teams can pull atmospheric data globally with zero API keys and zero sign-up. It works out of the box.

## Hosted endpoint

Point any Streamable HTTP MCP client at the free hosted Cloudflare Worker endpoint.

```text
https://open-meteo-climate-solar-energy-mcp.lipmichal.workers.dev/mcp
```

## Available tools

| Tool | Purpose |
| --- | --- |
| `get_solar_irradiance_forecast` | Fetch hourly GHI, direct, diffuse, and DNI solar irradiance with peak W/m2 and cumulative kWh/m2 |
| `get_weather_forecast` | Retrieve current conditions and multi-day temperature, precipitation, and wind forecasts globally |
| `get_air_quality_index` | Pull live US AQI, European AQI, PM2.5, PM10, ozone, NO2, SO2, CO, and UV index forecasts |
| `get_historical_weather` | Query ERA5 historical daily weather records across a date range with computed temperature and rain stats |
| `get_wind_energy_forecast` | Fetch hub-height wind speed at 10m, 80m, 120m, and 180m plus estimated 80m wind power density |

## Client configuration

Add the remote URL to Claude Desktop, Cursor, or VS Code MCP settings.

```json
{
  "mcpServers": {
    "open-meteo-climate-solar-energy": {
      "url": "https://open-meteo-climate-solar-energy-mcp.lipmichal.workers.dev/mcp"
    }
  }
}
```

## Run locally over stdio

You can also run the server locally on Node 20 or newer over stdio.

```bash
npm install
npm run build
npm start
```

## Compliance and reliability

Every upstream request hits `api.open-meteo.com`, `air-quality-api.open-meteo.com`, or `archive-api.open-meteo.com` with an explicit `User-Agent` header and automatic retry on transient network or 5xx errors. Cloudflare edge caching applies only to HTTP 2xx responses, so upstream faults don't stick in cache. All five tools declare read-only, non-destructive, idempotent, open-world annotations, and the Worker negotiates protocol version `2026-07-28` down to the SDK version cleanly.

## More MCP Servers and Readiness Check

This server belongs to the public MCP directory maintained by MCPStamp and Zovo.

- [Free live-data MCP directory](https://www.mcpstamp.com/free-servers/) with hosted keyless endpoints and client setup guides.
- [Free MCP readiness checker](https://www.mcpstamp.com/check/) to score any MCP server for Claude, ChatGPT, and registry submission.
- [MCP Readiness Audit ($490)](https://www.mcpstamp.com/services/#audit) for teams shipping a production server who want a hands-on security, schema, and store review.
- [Zovo Pro MCP Bundle ($39 one-time)](https://mcp.zovo.one/buy/bundle?src=gh.open-meteo-climate-solar-energy-mcp) with hosted commercial servers and priority endpoints.
