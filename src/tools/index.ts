import type { Tool } from "@anthropic-ai/sdk/resources/messages.js";

export interface ToolDefinition {
    name: string;
    description: string;
    input_schema: Tool["input_schema"];
    execute: (input: Record<string, unknown>) => Promise<string>;
}

const registry: Map<string, ToolDefinition> = new Map();

/**
 * Register a tool in the global registry.
 */
export function registerTool(tool: ToolDefinition): void {
    if (registry.has(tool.name)) {
        throw new Error(`Tool "${tool.name}" is already registered`);
    }
    registry.set(tool.name, tool);
}

/**
 * Convert all registered tools into Anthropic API tool definitions.
 */
export function getToolDefinitions(): Tool[] {
    return Array.from(registry.values()).map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.input_schema,
    }));
}

/**
 * Execute a registered tool by name.
 */
export async function executeTool(
    name: string,
    input: Record<string, unknown>
): Promise<string> {
    const tool = registry.get(name);
    if (!tool) {
        return `Error: Unknown tool "${name}"`;
    }

    try {
        return await tool.execute(input);
    } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return `Error executing tool "${name}": ${message}`;
    }
}
