import "dotenv/config";

interface Config {
    telegramBotToken: string;
    anthropicApiKey: string;
    allowedUserIds: Set<number>;
    anthropicModel: string;
    maxIterations: number;
    openaiApiKey: string | undefined;
    elevenlabsApiKey: string | undefined;
    elevenlabsVoiceId: string | undefined;
    tomorrowApiKey: string | undefined;
    tavilyApiKey: string | undefined;
    elevenlabsAgentId: string | undefined;
    elevenlabsPhoneNumberId: string | undefined;
}

function requireEnv(name: string): string {
    const value = process.env[name];
    if (!value) {
        console.error(`❌ Missing required env var: ${name}`);
        console.error(`   Copy .env.example to .env and fill in your values.`);
        process.exit(1);
    }
    return value;
}

function parseUserIds(raw: string): Set<number> {
    const ids = raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .map(Number);

    if (ids.some(isNaN)) {
        console.error("❌ ALLOWED_USER_IDS must be comma-separated numbers");
        process.exit(1);
    }

    if (ids.length === 0) {
        console.error("❌ ALLOWED_USER_IDS must contain at least one user ID");
        process.exit(1);
    }

    return new Set(ids);
}

export const config: Config = {
    telegramBotToken: requireEnv("TELEGRAM_BOT_TOKEN"),
    anthropicApiKey: requireEnv("ANTHROPIC_API_KEY"),
    allowedUserIds: parseUserIds(requireEnv("ALLOWED_USER_IDS")),
    anthropicModel: process.env.ANTHROPIC_MODEL ?? "claude-sonnet-4-20250514",
    maxIterations: parseInt(process.env.MAX_ITERATIONS ?? "10", 10),
    openaiApiKey: process.env.OPENAI_API_KEY,
    elevenlabsApiKey: process.env.ELEVENLABS_API_KEY,
    elevenlabsVoiceId: process.env.ELEVENLABS_VOICE_ID,
    tomorrowApiKey: process.env.TOMORROW_API_KEY,
    tavilyApiKey: process.env.TAVILY_API_KEY,
    elevenlabsAgentId: process.env.ELEVENLABS_AGENT_ID,
    elevenlabsPhoneNumberId: process.env.ELEVENLABS_PHONE_NUMBER_ID,
};
