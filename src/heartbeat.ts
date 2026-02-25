import cron from "node-cron";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { runAgent } from "./agent.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, "..", "heartbeat.json");

// ── Types ──────────────────────────────────────────────────────────

interface HeartbeatSchedule {
    name: string;
    cron: string;
    prompt: string;
    enabled: boolean;
}

interface HeartbeatConfig {
    schedules: HeartbeatSchedule[];
}

// ── State ──────────────────────────────────────────────────────────

const activeTasks: Map<string, cron.ScheduledTask> = new Map();
let config: HeartbeatConfig = { schedules: [] };
let sendMessage: ((text: string) => Promise<void>) | null = null;

// ── Config management ──────────────────────────────────────────────

function loadConfig(): HeartbeatConfig {
    try {
        if (fs.existsSync(CONFIG_PATH)) {
            const raw = fs.readFileSync(CONFIG_PATH, "utf-8");
            return JSON.parse(raw) as HeartbeatConfig;
        }
    } catch (err) {
        console.error("❌ Failed to load heartbeat.json:", err);
    }

    // Create default config if missing
    const defaultConfig: HeartbeatConfig = {
        schedules: [
            {
                name: "morning_briefing",
                cron: "0 8 * * *",
                prompt: "Give me a concise morning briefing. Include: the current time, any memories tagged as 'task' that might be relevant today, and a short motivational note.",
                enabled: true,
            },
            {
                name: "evening_reflection",
                cron: "0 21 * * *",
                prompt: "Give a brief evening check-in. Ask if there's anything I want you to remember from today, and remind me of any pending tasks from memory.",
                enabled: false,
            },
        ],
    };

    saveConfig(defaultConfig);
    return defaultConfig;
}

function saveConfig(cfg: HeartbeatConfig): void {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), "utf-8");
}

// ── Core heartbeat logic ───────────────────────────────────────────

async function fireHeartbeat(schedule: HeartbeatSchedule): Promise<void> {
    console.log(`💓 Heartbeat firing: ${schedule.name}`);

    try {
        const response = await runAgent(`[HEARTBEAT: ${schedule.name}] ${schedule.prompt}`);

        if (sendMessage) {
            await sendMessage(`💓 *${schedule.name.replace(/_/g, " ")}*\n\n${response}`);
            console.log(`💓 Heartbeat sent: ${schedule.name}`);
        } else {
            console.warn("💓 Heartbeat fired but no message sender configured");
        }
    } catch (err) {
        console.error(`❌ Heartbeat error (${schedule.name}):`, err);
    }
}

function registerSchedule(schedule: HeartbeatSchedule): void {
    // Remove existing task if any
    const existing = activeTasks.get(schedule.name);
    if (existing) {
        existing.stop();
        activeTasks.delete(schedule.name);
    }

    if (!schedule.enabled) return;

    if (!cron.validate(schedule.cron)) {
        console.error(`❌ Invalid cron expression for ${schedule.name}: ${schedule.cron}`);
        return;
    }

    const task = cron.schedule(schedule.cron, () => {
        fireHeartbeat(schedule);
    });

    activeTasks.set(schedule.name, task);
    console.log(`  💓 Scheduled: ${schedule.name} (${schedule.cron})`);
}

// ── Public API ─────────────────────────────────────────────────────

/**
 * Initialize the heartbeat system.
 * Must be called with a message sender function (from bot.ts).
 */
export function initHeartbeat(messageSender: (text: string) => Promise<void>): number {
    sendMessage = messageSender;
    config = loadConfig();

    console.log(`💓 Loading ${config.schedules.length} heartbeat schedule(s)...`);

    for (const schedule of config.schedules) {
        registerSchedule(schedule);
    }

    const enabledCount = config.schedules.filter((s) => s.enabled).length;
    return enabledCount;
}

/**
 * Get all schedules and their status.
 */
export function listSchedules(): HeartbeatSchedule[] {
    return config.schedules;
}

/**
 * Enable or disable a schedule by name.
 */
export function toggleSchedule(name: string, enabled: boolean): string {
    const schedule = config.schedules.find((s) => s.name === name);
    if (!schedule) {
        const available = config.schedules.map((s) => s.name).join(", ");
        return `❌ Unknown schedule: "${name}"\nAvailable: ${available}`;
    }

    schedule.enabled = enabled;
    saveConfig(config);
    registerSchedule(schedule);

    return enabled
        ? `✅ Enabled: **${name}** (${schedule.cron})`
        : `⏸️ Disabled: **${name}**`;
}

/**
 * Stop all heartbeat cron tasks.
 */
export function stopHeartbeat(): void {
    for (const [name, task] of activeTasks) {
        task.stop();
        console.log(`  💓 Stopped: ${name}`);
    }
    activeTasks.clear();
}
