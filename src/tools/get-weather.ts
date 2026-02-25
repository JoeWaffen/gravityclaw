import { registerTool } from "./index.js";
import { config } from "../config.js";

const WEATHER_CODES: Record<number, string> = {
    0: "Unknown", 1000: "☀️ Clear", 1100: "🌤️ Mostly Clear",
    1101: "⛅ Partly Cloudy", 1102: "🌥️ Mostly Cloudy", 1001: "☁️ Cloudy",
    2000: "🌫️ Fog", 2100: "🌫️ Light Fog",
    4000: "🌦️ Drizzle", 4001: "🌧️ Rain", 4200: "🌦️ Light Rain", 4201: "🌧️ Heavy Rain",
    5000: "🌨️ Snow", 5001: "🌨️ Flurries", 5100: "🌨️ Light Snow", 5101: "🌨️ Heavy Snow",
    6000: "🧊 Freezing Drizzle", 6001: "🧊 Freezing Rain", 6200: "🧊 Light Freezing Rain", 6201: "🧊 Heavy Freezing Rain",
    7000: "🧊 Ice Pellets", 7101: "🧊 Heavy Ice Pellets", 7102: "🧊 Light Ice Pellets",
    8000: "⛈️ Thunderstorm",
};

registerTool({
    name: "get_weather",
    description:
        "Get current weather conditions for a location using Tomorrow.io API. Supports city names, zip codes, and coordinates.",
    input_schema: {
        type: "object" as const,
        properties: {
            location: {
                type: "string",
                description:
                    "Location to get weather for. Can be a city name (e.g. 'Port Saint Lucie, FL'), zip code (e.g. '34952'), or coordinates (e.g. '27.2939,-80.3503').",
            },
        },
        required: ["location"],
    },
    execute: async (input) => {
        if (!config.tomorrowApiKey) {
            return JSON.stringify({
                error: "TOMORROW_API_KEY is not set. Add it to your .env file.",
                hint: "Get a free API key at https://app.tomorrow.io/",
            });
        }

        const location = input.location as string;

        try {
            const url = new URL("https://api.tomorrow.io/v4/weather/realtime");
            url.searchParams.set("location", location);
            url.searchParams.set("apikey", config.tomorrowApiKey);
            url.searchParams.set("units", "imperial");

            const response = await fetch(url.toString(), {
                signal: AbortSignal.timeout(10_000),
            });

            if (!response.ok) {
                const errText = await response.text();
                return JSON.stringify({
                    error: `Tomorrow.io API error (${response.status})`,
                    detail: errText.substring(0, 500),
                });
            }

            const data = await response.json() as {
                data: { values: Record<string, number> };
                location: { name?: string };
            };

            const v = data.data.values;
            const weatherCode = v.weatherCode ?? 0;
            const condition = WEATHER_CODES[weatherCode] || `Code ${weatherCode}`;

            return JSON.stringify({
                location: data.location?.name || location,
                condition,
                temperature: `${Math.round(v.temperature)}°F`,
                feelsLike: `${Math.round(v.temperatureApparent)}°F`,
                humidity: `${Math.round(v.humidity)}%`,
                wind: `${Math.round(v.windSpeed)} mph`,
                windGust: v.windGust ? `${Math.round(v.windGust)} mph` : undefined,
                uvIndex: v.uvIndex,
                visibility: v.visibility ? `${Math.round(v.visibility)} mi` : undefined,
                precipProbability: v.precipitationProbability ? `${v.precipitationProbability}%` : undefined,
            });
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            return JSON.stringify({ error: message });
        }
    },
});
