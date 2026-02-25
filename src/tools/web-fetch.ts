import { registerTool } from "./index.js";

registerTool({
    name: "web_fetch",
    description:
        "Fetch a URL and return its text content. Useful for reading web pages, APIs, or documentation. Response is capped at 8000 characters.",
    input_schema: {
        type: "object" as const,
        properties: {
            url: {
                type: "string",
                description: "The URL to fetch.",
            },
        },
        required: ["url"],
    },
    execute: async (input) => {
        const url = input.url as string;

        try {
            const response = await fetch(url, {
                headers: {
                    "User-Agent": "GravityClaw/1.0",
                    Accept: "text/html,application/json,text/plain,*/*",
                },
                signal: AbortSignal.timeout(15_000), // 15s timeout
            });

            if (!response.ok) {
                return JSON.stringify({
                    error: `HTTP ${response.status}: ${response.statusText}`,
                    url,
                });
            }

            const contentType = response.headers.get("content-type") || "";
            const text = await response.text();
            const truncated = text.substring(0, 8000);

            return JSON.stringify({
                url,
                status: response.status,
                contentType,
                content: truncated,
                truncated: text.length > 8000,
            });
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            return JSON.stringify({ error: message, url });
        }
    },
});
