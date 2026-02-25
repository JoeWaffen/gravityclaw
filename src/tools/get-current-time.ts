import { registerTool } from "./index.js";

registerTool({
    name: "get_current_time",
    description:
        "Get the current date and time. Optionally specify a timezone (IANA format, e.g. 'America/New_York').",
    input_schema: {
        type: "object" as const,
        properties: {
            timezone: {
                type: "string",
                description:
                    "IANA timezone string (e.g. 'America/New_York', 'Europe/London'). Defaults to the system timezone.",
            },
        },
        required: [],
    },
    execute: async (input) => {
        const tz = (input.timezone as string) || undefined;
        const now = new Date();

        try {
            const formatted = now.toLocaleString("en-US", {
                timeZone: tz,
                dateStyle: "full",
                timeStyle: "long",
            });
            const iso = now.toISOString();
            return JSON.stringify({ formatted, iso, timezone: tz ?? "system" });
        } catch {
            return JSON.stringify({
                error: `Invalid timezone: ${tz}`,
                hint: "Use IANA format like 'America/New_York'",
            });
        }
    },
});
