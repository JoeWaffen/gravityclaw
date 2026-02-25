import { registerTool } from "./index.js";
import fs from "fs/promises";
import path from "path";

registerTool({
    name: "read_file",
    description:
        "Read the contents of a local file. Returns the file content as text. Limited to 1MB files.",
    input_schema: {
        type: "object" as const,
        properties: {
            path: {
                type: "string",
                description: "Absolute or relative path to the file to read.",
            },
        },
        required: ["path"],
    },
    execute: async (input) => {
        const filePath = path.resolve(input.path as string);

        try {
            const stats = await fs.stat(filePath);

            if (stats.isDirectory()) {
                // List directory contents instead
                const entries = await fs.readdir(filePath, { withFileTypes: true });
                const listing = entries.map((e) =>
                    `${e.isDirectory() ? "📁" : "📄"} ${e.name}`
                ).join("\n");
                return JSON.stringify({
                    type: "directory",
                    path: filePath,
                    entries: listing,
                });
            }

            if (stats.size > 1024 * 1024) {
                return JSON.stringify({
                    error: `File too large (${(stats.size / 1024 / 1024).toFixed(1)}MB). Limit is 1MB.`,
                });
            }

            const content = await fs.readFile(filePath, "utf-8");
            return JSON.stringify({
                path: filePath,
                size: stats.size,
                content,
            });
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            return JSON.stringify({ error: message });
        }
    },
});
