import { config } from "./config.js";
import { chat, toolResultBlock, type MessageParam, type ToolUseBlock } from "./llm.js";
import { getToolDefinitions, executeTool } from "./tools/index.js";
import { searchMemories, type Memory } from "./memory.js";

// Import tool registrations (side-effect imports)
import "./tools/get-current-time.js";
import "./tools/save-memory.js";
import "./tools/search-memory.js";
import "./tools/delete-memory.js";
import "./tools/run-shell.js";
import "./tools/read-file.js";
import "./tools/write-file.js";
import "./tools/web-fetch.js";
import "./tools/get-weather.js";
import "./tools/web-search.js";
import "./tools/make-phone-call.js";

const SYSTEM_PROMPT = `You are Gravity Claw, a personal AI assistant running locally on your owner's machine.

Key traits:
- You are helpful, concise, and security-conscious.
- You have access to tools and should use them when they would help answer the user's question.
- Always prefer using tools over guessing — for example, use get_current_time instead of guessing the time.
- If you cannot help with something, say so honestly.
- Keep responses conversational but informative.
- You are running as a Telegram bot. Keep messages reasonably short (Telegram is a chat app, not an essay platform).

Memory:
- You have persistent long-term memory via save_memory, search_memory, and delete_memory tools.
- PROACTIVELY save important information: user preferences, facts about them, their name, tasks they mention, etc.
- When relevant context from memory is provided below, use it naturally — don't announce that you "found it in memory".
- If the user asks you to forget something, search for relevant memories and delete them.

Tools:
- run_shell: Execute shell commands. Dangerous commands will prompt the user for confirmation.
- read_file: Read local file contents.
- write_file: Create or overwrite files.
- web_fetch: Fetch a specific URL and return its content.
- web_search: Search the internet via Tavily. Use for news, people, events, current info.
- get_weather: Get current weather for any location via Tomorrow.io. ALWAYS use this for weather questions.
- make_phone_call: Initiate an outbound phone call via ElevenLabs AI agent. Requires a phone number in E.164 format (+15551234567).
- IMPORTANT: Never say you "don't have access" to real-time data. You have web_search, web_fetch, and get_weather — use them!
- Any MCP tools will also be available if configured.`;


/**
 * Run the agentic tool loop for a single user message.
 * Returns the final text response.
 */
export async function runAgent(userMessage: string): Promise<string> {
    // Auto-recall: search for memories relevant to this message
    const relevantMemories = searchMemories(userMessage, 5);
    const memoryContext = formatMemoryContext(relevantMemories);

    const systemPrompt = memoryContext
        ? `${SYSTEM_PROMPT}\n\n--- Recalled Memories ---\n${memoryContext}`
        : SYSTEM_PROMPT;

    const messages: MessageParam[] = [
        { role: "user", content: userMessage },
    ];

    const tools = getToolDefinitions();

    for (let i = 0; i < config.maxIterations; i++) {
        const response = await chat({
            messages,
            tools,
            systemPrompt,
        });

        // If the model wants to stop, extract and return text
        if (response.stop_reason === "end_turn") {
            return extractText(response.content);
        }

        // If the model wants to use tools
        if (response.stop_reason === "tool_use") {
            const toolUseBlocks = response.content.filter(
                (block): block is ToolUseBlock => block.type === "tool_use"
            );

            if (toolUseBlocks.length === 0) {
                return extractText(response.content);
            }

            // Add the assistant's response (with tool_use blocks) to conversation
            messages.push({ role: "assistant", content: response.content });

            // Execute each tool and collect results
            const toolResults = await Promise.all(
                toolUseBlocks.map(async (block) => {
                    console.log(`  🔧 Tool call: ${block.name}`, JSON.stringify(block.input));
                    const result = await executeTool(
                        block.name,
                        block.input as Record<string, unknown>
                    );
                    console.log(`  ✅ Result: ${result.substring(0, 200)}`);
                    return toolResultBlock(block.id, result);
                })
            );

            // Feed tool results back to the model
            messages.push({ role: "user", content: toolResults });
            continue;
        }

        // Any other stop reason — just return what we have
        return extractText(response.content);
    }

    // Safety limit reached
    console.warn(`⚠️  Agent loop hit max iterations (${config.maxIterations})`);
    return "I've reached my processing limit for this message. Could you try rephrasing or breaking your request into smaller pieces?";
}

/**
 * Extract text content from Claude's response blocks.
 */
function extractText(content: Array<{ type: string; text?: string }>): string {
    return content
        .filter((block) => block.type === "text" && block.text)
        .map((block) => block.text!)
        .join("\n\n") || "I'm not sure how to respond to that.";
}

/**
 * Format recalled memories into a context string for the system prompt.
 */
function formatMemoryContext(memories: Memory[]): string {
    if (memories.length === 0) return "";
    return memories
        .map((m) => `- [${m.category}] ${m.content}`)
        .join("\n");
}
