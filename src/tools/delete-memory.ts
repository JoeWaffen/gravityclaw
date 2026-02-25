import { registerTool } from "./index.js";
import { deleteMemory } from "../memory.js";

registerTool({
    name: "delete_memory",
    description:
        "Delete a specific memory by its ID. Use when the user asks you to forget something. You may need to search_memory first to find the ID.",
    input_schema: {
        type: "object" as const,
        properties: {
            id: {
                type: "number",
                description: "The ID of the memory to delete.",
            },
        },
        required: ["id"],
    },
    execute: async (input) => {
        const id = input.id as number;
        const deleted = deleteMemory(id);

        if (deleted) {
            return JSON.stringify({ deleted: true, id });
        } else {
            return JSON.stringify({
                deleted: false,
                error: `No memory found with ID ${id}`,
            });
        }
    },
});
