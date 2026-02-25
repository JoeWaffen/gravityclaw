import { registerTool } from "./index.js";
import { saveMemory } from "../memory.js";

registerTool({
    name: "save_memory",
    description:
        "Save an important piece of information to long-term memory. Use this proactively whenever the user shares a preference, fact, name, or anything worth remembering. Categories: 'preference', 'fact', 'task', 'general'.",
    input_schema: {
        type: "object" as const,
        properties: {
            content: {
                type: "string",
                description:
                    "The information to remember. Write in third person (e.g. 'User prefers dark mode' not 'You prefer dark mode').",
            },
            category: {
                type: "string",
                enum: ["preference", "fact", "task", "general"],
                description: "Category for the memory. Defaults to 'general'.",
            },
        },
        required: ["content"],
    },
    execute: async (input) => {
        const content = input.content as string;
        const category = (input.category as string) || "general";
        const memory = saveMemory(content, category);
        return JSON.stringify({
            saved: true,
            id: memory.id,
            content: memory.content,
            category: memory.category,
        });
    },
});
