import { config } from "./config.js";
import { bot } from "./bot.js";
import { getMemoryCount, closeMemoryDb } from "./memory.js";
import { isVoiceInputEnabled, isVoiceOutputEnabled } from "./voice.js";
import { initMcpBridge, closeMcpServers } from "./mcp.js";
import { initHeartbeat, stopHeartbeat } from "./heartbeat.js";

// ── Startup ────────────────────────────────────────────────────────

async function main() {
    console.log("┌─────────────────────────────────────┐");
    console.log("│         🦀 GRAVITY CLAW 🦀          │");
    console.log("│   Personal AI Agent — Level 5       │");
    console.log("├─────────────────────────────────────┤");
    console.log(`│  Model:    ${config.anthropicModel.padEnd(24)}│`);
    console.log(`│  Users:    ${config.allowedUserIds.size.toString().padEnd(24)}│`);
    console.log(`│  Memories: ${getMemoryCount().toString().padEnd(24)}│`);
    console.log(`│  Voice in: ${(isVoiceInputEnabled() ? "Whisper ✓" : "off").padEnd(24)}│`);
    console.log(`│  Voice out:${(isVoiceOutputEnabled() ? "ElevenLabs ✓" : "off").padEnd(24)}│`);

    // Initialize MCP bridge
    const mcpCount = await initMcpBridge();
    console.log(`│  MCP:      ${(mcpCount > 0 ? `${mcpCount} server(s) ✓` : "none").padEnd(24)}│`);

    // Initialize heartbeat with Telegram sender
    // We need the first allowed user's chat ID to send proactive messages
    const primaryUserId = [...config.allowedUserIds][0];
    const heartbeatCount = initHeartbeat(async (text: string) => {
        await bot.api.sendMessage(primaryUserId, text, { parse_mode: "Markdown" });
    });
    console.log(`│  Heartbeat:${(heartbeatCount > 0 ? `${heartbeatCount} active ✓` : "none").padEnd(24)}│`);
    console.log("└─────────────────────────────────────┘");

    // Start long-polling (NO web server, NO exposed ports)
    bot.start({
        onStart: (botInfo) => {
            console.log(`\n✅ Online as @${botInfo.username}`);
            console.log("📡 Using long-polling (no web server)");
            console.log("🔒 Only responding to whitelisted user IDs\n");
        },
    });
}

main().catch((err) => {
    console.error("❌ Fatal startup error:", err);
    process.exit(1);
});

// Graceful shutdown
const shutdown = () => {
    console.log("\n🛑 Shutting down Gravity Claw...");
    stopHeartbeat();
    bot.stop();
    closeMemoryDb();
    closeMcpServers();
    process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
