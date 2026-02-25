import { spawn, ChildProcess } from "child_process";
import { registerTool } from "./tools/index.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import readline from "readline";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MCP_CONFIG_PATH = path.join(__dirname, "..", "mcp.json");

interface McpServerConfig {
    command: string;
    args?: string[];
    env?: Record<string, string>;
}

interface McpConfig {
    servers: Record<string, McpServerConfig>;
}

interface McpToolDef {
    name: string;
    description?: string;
    inputSchema?: Record<string, unknown>;
}

interface JsonRpcResponse {
    id: number;
    result?: {
        tools?: McpToolDef[];
        content?: Array<{ type: string; text?: string }>;
    };
    error?: { code: number; message: string };
}

// ── Active MCP server processes ────────────────────────────────────
const activeProcesses: Map<string, ChildProcess> = new Map();
const responseHandlers: Map<number, (response: JsonRpcResponse) => void> = new Map();
let nextRequestId = 1;

/**
 * Send a JSON-RPC message to an MCP server and wait for the response.
 */
function sendRpc(
    proc: ChildProcess,
    method: string,
    params: Record<string, unknown> = {}
): Promise<JsonRpcResponse> {
    return new Promise((resolve, reject) => {
        const id = nextRequestId++;
        const message = JSON.stringify({
            jsonrpc: "2.0",
            id,
            method,
            params,
        });

        responseHandlers.set(id, resolve);

        const timeout = setTimeout(() => {
            responseHandlers.delete(id);
            reject(new Error(`MCP request timed out: ${method}`));
        }, 10_000);

        responseHandlers.set(id, (response) => {
            clearTimeout(timeout);
            responseHandlers.delete(id);
            resolve(response);
        });

        proc.stdin?.write(message + "\n");
    });
}

/**
 * Initialize an MCP server: spawn process, handshake, discover tools.
 */
async function initServer(
    name: string,
    config: McpServerConfig
): Promise<McpToolDef[]> {
    const env = { ...process.env, ...config.env };
    const proc = spawn(config.command, config.args || [], {
        stdio: ["pipe", "pipe", "pipe"],
        env,
        shell: true,
    });

    activeProcesses.set(name, proc);

    // Set up stdout line reader for JSON-RPC responses
    const rl = readline.createInterface({ input: proc.stdout! });
    rl.on("line", (line) => {
        try {
            const parsed = JSON.parse(line) as JsonRpcResponse;
            if (parsed.id && responseHandlers.has(parsed.id)) {
                responseHandlers.get(parsed.id)!(parsed);
            }
        } catch {
            // Not JSON — ignore (could be log output)
        }
    });

    proc.stderr?.on("data", (data: Buffer) => {
        console.log(`  [MCP:${name}] ${data.toString().trim()}`);
    });

    proc.on("exit", (code) => {
        console.log(`  [MCP:${name}] Process exited with code ${code}`);
        activeProcesses.delete(name);
    });

    // Wait a moment for the process to start
    await new Promise((r) => setTimeout(r, 1000));

    // Initialize handshake
    const initResponse = await sendRpc(proc, "initialize", {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "gravityclaw", version: "1.0.0" },
    });

    if (initResponse.error) {
        throw new Error(`MCP init failed for ${name}: ${initResponse.error.message}`);
    }

    // Send initialized notification
    proc.stdin?.write(
        JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n"
    );

    // List tools
    const toolsResponse = await sendRpc(proc, "tools/list", {});
    return toolsResponse.result?.tools || [];
}

/**
 * Call a tool on a specific MCP server.
 */
async function callMcpTool(
    serverName: string,
    toolName: string,
    args: Record<string, unknown>
): Promise<string> {
    const proc = activeProcesses.get(serverName);
    if (!proc) {
        return JSON.stringify({ error: `MCP server "${serverName}" is not running` });
    }

    const response = await sendRpc(proc, "tools/call", {
        name: toolName,
        arguments: args,
    });

    if (response.error) {
        return JSON.stringify({ error: response.error.message });
    }

    const texts = response.result?.content
        ?.filter((c) => c.type === "text" && c.text)
        .map((c) => c.text!) || [];

    return texts.join("\n") || JSON.stringify({ result: "OK" });
}

/**
 * Initialize all MCP servers from mcp.json and register their tools.
 * Returns the count of servers initialized.
 */
export async function initMcpBridge(): Promise<number> {
    if (!fs.existsSync(MCP_CONFIG_PATH)) {
        console.log("📡 No mcp.json found — MCP bridge skipped");
        return 0;
    }

    let config: McpConfig;
    try {
        const raw = fs.readFileSync(MCP_CONFIG_PATH, "utf-8");
        config = JSON.parse(raw) as McpConfig;
    } catch (err) {
        console.error("❌ Failed to parse mcp.json:", err);
        return 0;
    }

    const serverNames = Object.keys(config.servers);
    if (serverNames.length === 0) {
        console.log("📡 mcp.json has no servers configured");
        return 0;
    }

    let initialized = 0;

    for (const name of serverNames) {
        try {
            console.log(`📡 Connecting to MCP server: ${name}...`);
            const tools = await initServer(name, config.servers[name]);

            // Register each discovered tool in the global registry
            for (const tool of tools) {
                const mcpToolName = `mcp_${name}_${tool.name}`;
                registerTool({
                    name: mcpToolName,
                    description: `[MCP:${name}] ${tool.description || tool.name}`,
                    input_schema: (tool.inputSchema as any) || {
                        type: "object" as const,
                        properties: {},
                    },
                    execute: async (input) => callMcpTool(name, tool.name, input),
                });
                console.log(`  🔧 Registered MCP tool: ${mcpToolName}`);
            }

            console.log(`✅ MCP:${name} — ${tools.length} tools registered`);
            initialized++;
        } catch (err) {
            console.error(`❌ Failed to init MCP server "${name}":`, err);
        }
    }

    return initialized;
}

/**
 * Shut down all MCP server processes.
 */
export function closeMcpServers(): void {
    for (const [name, proc] of activeProcesses) {
        console.log(`📡 Stopping MCP server: ${name}`);
        proc.kill();
    }
    activeProcesses.clear();
}
