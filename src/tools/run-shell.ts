import { registerTool } from "./index.js";
import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

// ── Dangerous command patterns ─────────────────────────────────────
const DANGEROUS_PATTERNS = [
    /\brm\s/i, /\brmdir\s/i, /\bdel\s/i, /\brd\s/i,
    /\bformat\s/i, /\bmkfs/i,
    /\bshutdown/i, /\breboot/i, /\brestart/i,
    /\bkill\s/i, /\btaskkill/i,
    /\breg\s+(delete|add)/i,
    /\bdd\s/i,
    />\s*\/dev\/sda/i,
    /\bchmod\s+777/i,
    /\bnpm\s+(publish|unpublish)/i,
    /\bgit\s+push\s+.*--force/i,
    /\bdrop\s+table/i, /\bdelete\s+from/i, /\btruncate\s/i,
];

/**
 * Check if a command matches dangerous patterns.
 */
function isDangerous(command: string): boolean {
    return DANGEROUS_PATTERNS.some((pattern) => pattern.test(command));
}

// ── Confirmation system ────────────────────────────────────────────
interface PendingConfirmation {
    command: string;
    resolve: (confirmed: boolean) => void;
    timeout: ReturnType<typeof setTimeout>;
}

let pendingConfirmation: PendingConfirmation | null = null;

/**
 * Request confirmation for a dangerous command.
 * Returns a promise that resolves to true (confirmed) or false (cancelled/timeout).
 */
export function requestConfirmation(command: string): Promise<boolean> {
    // Cancel any existing pending confirmation
    if (pendingConfirmation) {
        clearTimeout(pendingConfirmation.timeout);
        pendingConfirmation.resolve(false);
    }

    return new Promise((resolve) => {
        const timeout = setTimeout(() => {
            pendingConfirmation = null;
            resolve(false);
        }, 30_000); // 30 second timeout

        pendingConfirmation = { command, resolve, timeout };
    });
}

/**
 * Handle a confirmation response. Called by bot.ts on /confirm or /cancel.
 */
export function handleConfirmation(confirmed: boolean): string {
    if (!pendingConfirmation) {
        return "No pending command to confirm.";
    }

    clearTimeout(pendingConfirmation.timeout);
    const cmd = pendingConfirmation.command;
    pendingConfirmation.resolve(confirmed);
    pendingConfirmation = null;

    return confirmed
        ? `✅ Confirmed: \`${cmd}\``
        : `❌ Cancelled: \`${cmd}\``;
}

/**
 * Check if there's a pending confirmation.
 */
export function hasPendingConfirmation(): boolean {
    return pendingConfirmation !== null;
}

// ── Register tool ──────────────────────────────────────────────────

// We need a reference to the bot's sendMessage function for confirmations.
// This will be set by bot.ts after initialization.
let sendConfirmationPrompt: ((message: string) => Promise<void>) | null = null;

export function setConfirmationSender(fn: (message: string) => Promise<void>): void {
    sendConfirmationPrompt = fn;
}

registerTool({
    name: "run_shell",
    description:
        "Execute a shell command on the local machine. Dangerous commands (delete, format, shutdown, etc.) require user confirmation first. Returns stdout and stderr.",
    input_schema: {
        type: "object" as const,
        properties: {
            command: {
                type: "string",
                description: "The shell command to execute.",
            },
            cwd: {
                type: "string",
                description: "Working directory for the command. Defaults to the project root.",
            },
        },
        required: ["command"],
    },
    execute: async (input) => {
        const command = input.command as string;
        const cwd = (input.cwd as string) || process.cwd();

        // Check for dangerous commands
        if (isDangerous(command)) {
            console.log(`  ⚠️  Dangerous command detected: ${command}`);

            // Send confirmation prompt to user
            if (sendConfirmationPrompt) {
                await sendConfirmationPrompt(
                    `⚠️ *Dangerous command detected:*\n\`\`\`\n${command}\n\`\`\`\nReply /confirm to execute or /cancel to abort. (30s timeout)`
                );
            }

            const confirmed = await requestConfirmation(command);
            if (!confirmed) {
                return JSON.stringify({
                    error: "Command cancelled by user or timed out",
                    command,
                });
            }
        }

        try {
            const { stdout, stderr } = await execAsync(command, {
                cwd,
                timeout: 30_000, // 30 second execution timeout
                maxBuffer: 1024 * 1024, // 1MB
                shell: process.platform === "win32" ? "powershell.exe" : "/bin/bash",
            });

            const output = (stdout || "").substring(0, 4000);
            const errors = (stderr || "").substring(0, 1000);

            return JSON.stringify({
                success: true,
                stdout: output || "(no output)",
                stderr: errors || undefined,
            });
        } catch (err: unknown) {
            const error = err as { message?: string; stderr?: string; code?: number };
            return JSON.stringify({
                success: false,
                error: error.message?.substring(0, 1000) || "Command failed",
                stderr: error.stderr?.substring(0, 1000),
                exitCode: error.code,
            });
        }
    },
});
