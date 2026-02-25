import OpenAI from "openai";
import { config } from "./config.js";

// ── Whisper Client (OpenAI) ────────────────────────────────────────

let openaiClient: OpenAI | null = null;

function getOpenAI(): OpenAI {
    if (!openaiClient) {
        if (!config.openaiApiKey) {
            throw new Error("OPENAI_API_KEY is required for voice transcription");
        }
        openaiClient = new OpenAI({ apiKey: config.openaiApiKey });
    }
    return openaiClient;
}

/**
 * Transcribe audio using OpenAI Whisper.
 * Accepts a Buffer of audio data (any format Whisper supports: ogg, mp3, wav, etc.)
 */
export async function transcribeAudio(audioBuffer: Buffer, filename = "voice.ogg"): Promise<string> {
    const openai = getOpenAI();

    // Create a File object from the buffer
    const file = new File([audioBuffer], filename, { type: "audio/ogg" });

    const transcription = await openai.audio.transcriptions.create({
        model: "whisper-1",
        file,
        response_format: "text",
    });

    return transcription.trim();
}

// ── ElevenLabs TTS ─────────────────────────────────────────────────

/**
 * Synthesize speech using ElevenLabs API.
 * Returns an audio Buffer (mp3) or null if ElevenLabs is not configured.
 */
export async function synthesizeSpeech(text: string): Promise<Buffer | null> {
    if (!config.elevenlabsApiKey) {
        return null; // ElevenLabs not configured — skip voice reply
    }

    const voiceId = config.elevenlabsVoiceId || "21m00Tcm4TlvDq8ikWAM"; // Default: Rachel

    const response = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "xi-api-key": config.elevenlabsApiKey,
            },
            body: JSON.stringify({
                text,
                model_id: "eleven_monolingual_v1",
                voice_settings: {
                    stability: 0.5,
                    similarity_boost: 0.75,
                },
            }),
        }
    );

    if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`ElevenLabs API error (${response.status}): ${errorText}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    return Buffer.from(arrayBuffer);
}

/**
 * Check if voice input is available (OpenAI key set).
 */
export function isVoiceInputEnabled(): boolean {
    return !!config.openaiApiKey;
}

/**
 * Check if voice output is available (ElevenLabs key set).
 */
export function isVoiceOutputEnabled(): boolean {
    return !!config.elevenlabsApiKey;
}
