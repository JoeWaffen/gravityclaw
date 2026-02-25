import { registerTool } from "./index.js";
import { searchMemories } from "../memory.js";

registerTool({
    name: "search_memory",
    description:
        "Search long-term memory for relevant information. Use this when the user asks about something you might have saved before, or when you need context about the user.",
    input_schema: {
        type: "object" as const,
        properties: {
            query: {
                type: "string",
                description: "Search query — keywords or phrases to look for in memory.",
            },
            limit: {
                type: "number",
                description: "Maximum number of results to return. Defaults to 5.",
            },
        },
        required: ["query"],
    },
    execute: async (input) => {
        const query = input.query as string;
        const limit = (input.limit as number) || 5;
        const results = searchMemories(query, limit);

        if (results.length === 0) {
            return JSON.stringify({ found: 0, message: "No matching memories found." });
        }

        return JSON.stringify({
            found: results.length,
            memories: results.map((m) => ({
                id: m.id,
                content: m.content,
                category: m.category,
                saved_at: m.created_at,
            })),
        });
    },
});
