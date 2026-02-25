import { Bot, InputFile } from "grammy";
import { config } from "./config.js";
import { runAgent } from "./agent.js";
import { transcribeAudio, synthesizeSpeech, isVoiceInputEnabled } from "./voice.js";
import { handleConfirmation, setConfirmationSender } from "./tools/run-shell.js";
import { listSchedules, toggleSchedule } from "./heartbeat.js";

const bot = new Bot(config.telegramBotToken);

/**
 * Try to send a reply with Markdown, fall back to plain text if Telegram rejects.
 * Claude often produces text with unescaped Markdown chars that Telegram can't parse.
 */
async function safeReply(ctx: { reply: Function }, text: string): Promise<void> {
    try {
        await ctx.reply(text, { parse_mode: "Markdown" });
    } catch {
        // Markdown parse failed — send as plain text
        await ctx.reply(text);
    }
}

// ── Security middleware: user ID whitelist ──────────────────────────
bot.use(async (ctx, next) => {
    const userId = ctx.from?.id;

    if (!userId || !config.allowedUserIds.has(userId)) {
        // Silently ignore unauthorized users — no response, no logs
        return;
    }

    await next();
});
// ── Shell confirmation commands ────────────────────────────────────
let lastChatId: number | null = null;

// Track the last chat ID so run-shell can send confirmation prompts
bot.use(async (ctx, next) => {
    if (ctx.chat) lastChatId = ctx.chat.id;
    await next();
});

// Wire up the confirmation sender for run-shell
setConfirmationSender(async (message: string) => {
    if (lastChatId) {
        await bot.api.sendMessage(lastChatId, message, { parse_mode: "Markdown" });
    }
});

bot.command("confirm", async (ctx) => {
    const result = handleConfirmation(true);
    await ctx.reply(result, { parse_mode: "Markdown" });
});

bot.command("cancel", async (ctx) => {
    const result = handleConfirmation(false);
    await ctx.reply(result, { parse_mode: "Markdown" });
});

// ── Heartbeat commands ──────────────────────────────────────────
bot.command("heartbeat", async (ctx) => {
    const args = ctx.match?.trim().split(/\s+/) || [];

    // /heartbeat on <name> or /heartbeat off <name>
    if (args.length >= 2 && (args[0] === "on" || args[0] === "off")) {
        const result = toggleSchedule(args[1], args[0] === "on");
        await ctx.reply(result, { parse_mode: "Markdown" });
        return;
    }

    // /heartbeat — list all schedules
    const schedules = listSchedules();
    if (schedules.length === 0) {
        await ctx.reply("💓 No heartbeat schedules configured.");
        return;
    }

    const lines = schedules.map((s) =>
        `${s.enabled ? "✅" : "⏸️"} **${s.name}** \u2014 \`${s.cron}\`\n   _${s.prompt.substring(0, 60)}..._`
    );

    await ctx.reply(
        `💓 *Heartbeat Schedules*\n\n${lines.join("\n\n")}\n\nUse \`/heartbeat on <name>\` or \`/heartbeat off <name>\` to toggle.`,
        { parse_mode: "Markdown" }
    );
});

// ── Handle text messages ───────────────────────────────────────────
bot.on("message:text", async (ctx) => {
    const userMessage = ctx.message.text;
    const userName = ctx.from.first_name;

    console.log(`📩 ${userName}: ${userMessage}`);

    try {
        await ctx.replyWithChatAction("typing");
        const response = await runAgent(userMessage);

        console.log(`🤖 Reply: ${response.substring(0, 100)}...`);
        await safeReply(ctx, response);
    } catch (err) {
        console.error("❌ Agent error:", err);
        await ctx.reply("Something went wrong processing your message. Check the logs for details.");
    }
});

// ── Handle voice messages ──────────────────────────────────────────
bot.on("message:voice", async (ctx) => {
    const userName = ctx.from.first_name;

    if (!isVoiceInputEnabled()) {
        await ctx.reply("🎤 Voice messages require an OpenAI API key for Whisper transcription. Add OPENAI_API_KEY to your .env file.");
        return;
    }

    console.log(`🎤 ${userName}: [voice message, ${ctx.message.voice.duration}s]`);

    try {
        // Step 1: Show typing while we work
        await ctx.replyWithChatAction("typing");

        // Step 2: Download the voice file from Telegram
        const file = await ctx.getFile();
        const fileUrl = `https://api.telegram.org/file/bot${config.telegramBotToken}/${file.file_path}`;
        const audioResponse = await fetch(fileUrl);
        const audioBuffer = Buffer.from(await audioResponse.arrayBuffer());

        console.log(`  📥 Downloaded ${audioBuffer.length} bytes`);

        // Step 3: Transcribe with Whisper
        const transcript = await transcribeAudio(audioBuffer);
        console.log(`  📝 Transcript: ${transcript}`);

        // Show the transcript to the user so they can verify
        await ctx.reply(`🎤 _"${transcript}"_`, { parse_mode: "Markdown" });

        // Step 4: Process through the agent loop (same as text)
        await ctx.replyWithChatAction("typing");
        const response = await runAgent(transcript);

        console.log(`🤖 Reply: ${response.substring(0, 100)}...`);
        await safeReply(ctx, response);

        // Step 5: Generate voice reply (if ElevenLabs is configured)
        try {
            const audioReply = await synthesizeSpeech(response);
            if (audioReply) {
                await ctx.replyWithVoice(new InputFile(audioReply, "reply.mp3"));
                console.log(`  🔊 Voice reply sent (${audioReply.length} bytes)`);
            }
        } catch (ttsErr) {
            console.error("  ⚠️ TTS error (text reply was still sent):", ttsErr);
            // Don't fail the whole response — text was already sent
        }
    } catch (err) {
        console.error("❌ Voice processing error:", err);
        await ctx.reply("Something went wrong processing your voice message. Check the logs for details.");
    }
});

// ── Handle other message types ─────────────────────────────────────
bot.on("message", async (ctx) => {
    await ctx.reply("I can handle text and voice messages. Other media types aren't supported yet! 🚧");
});

// ── Error handler ──────────────────────────────────────────────────
bot.catch((err) => {
    console.error("❌ Bot error:", err);
});

export { bot };
