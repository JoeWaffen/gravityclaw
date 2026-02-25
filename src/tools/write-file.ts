import { registerTool } from "./index.js";
import fs from "fs/promises";
import path from "path";

registerTool({
    name: "write_file",
    description:
        "Create or overwrite a file with the given content. Parent directories are created automatically.",
    input_schema: {
        type: "object" as const,
        properties: {
            path: {
                type: "string",
                description: "Absolute or relative path to the file to write.",
            },
            content: {
                type: "string",
                description: "The content to write to the file.",
            },
        },
        required: ["path", "content"],
    },
    execute: async (input) => {
        const filePath = path.resolve(input.path as string);
        const content = input.content as string;

        try {
            // Create parent directories if needed
            await fs.mkdir(path.dirname(filePath), { recursive: true });
            await fs.writeFile(filePath, content, "utf-8");

            return JSON.stringify({
                success: true,
                path: filePath,
                size: Buffer.byteLength(content, "utf-8"),
            });
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            return JSON.stringify({ error: message });
        }
    },
});
