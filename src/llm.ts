import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";
import type { Tool, ToolResultBlockParam } from "@anthropic-ai/sdk/resources/messages.js";

const client = new Anthropic({ apiKey: config.anthropicApiKey });

export type MessageParam = Anthropic.MessageParam;
export type ContentBlock = Anthropic.ContentBlock;
export type ToolUseBlock = Anthropic.ToolUseBlock;

export interface ChatOptions {
    messages: MessageParam[];
    tools?: Tool[];
    systemPrompt?: string;
}

export async function chat(options: ChatOptions): Promise<Anthropic.Message> {
    const { messages, tools, systemPrompt } = options;

    return client.messages.create({
        model: config.anthropicModel,
        max_tokens: 4096,
        system: systemPrompt ?? "",
        messages,
        tools: tools && tools.length > 0 ? tools : undefined,
    });
}

/**
 * Build a tool_result message block for feeding back into the conversation.
 */
export function toolResultBlock(
    toolUseId: string,
    content: string,
    isError = false
): ToolResultBlockParam {
    return {
        type: "tool_result",
        tool_use_id: toolUseId,
        content,
        is_error: isError,
    };
}
