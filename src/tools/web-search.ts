import { registerTool } from "./index.js";
import { config } from "../config.js";

interface TavilyResult {
    title: string;
    url: string;
    content: string;
    score: number;
}

interface TavilyResponse {
    answer?: string;
    results: TavilyResult[];
}

registerTool({
    name: "web_search",
    description:
        "Search the internet for current information using Tavily. Use this for questions about news, people, events, products, or anything requiring up-to-date web knowledge.",
    input_schema: {
        type: "object" as const,
        properties: {
            query: {
                type: "string",
                description: "The search query.",
            },
            max_results: {
                type: "number",
                description: "Max number of results to return (1-10). Defaults to 5.",
            },
        },
        required: ["query"],
    },
    execute: async (input) => {
        if (!config.tavilyApiKey) {
            return JSON.stringify({
                error: "TAVILY_API_KEY is not set. Add it to your .env file.",
                hint: "Get a free API key at https://tavily.com/",
            });
        }

        const query = input.query as string;
        const maxResults = Math.min((input.max_results as number) || 5, 10);

        try {
            const response = await fetch("https://api.tavily.com/search", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    api_key: config.tavilyApiKey,
                    query,
                    max_results: maxResults,
                    include_answer: true,
                    search_depth: "basic",
                }),
                signal: AbortSignal.timeout(15_000),
            });

            if (!response.ok) {
                const errText = await response.text();
                return JSON.stringify({
                    error: `Tavily API error (${response.status})`,
                    detail: errText.substring(0, 500),
                });
            }

            const data = (await response.json()) as TavilyResponse;

            return JSON.stringify({
                answer: data.answer || undefined,
                results: data.results.map((r) => ({
                    title: r.title,
                    url: r.url,
                    snippet: r.content.substring(0, 300),
                })),
            });
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            return JSON.stringify({ error: message });
        }
    },
});
