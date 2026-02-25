import { registerTool } from "./index.js";
import { config } from "../config.js";

registerTool({
    name: "make_phone_call",
    description:
        "Initiate an outbound phone call using ElevenLabs Conversational AI via Twilio. The ElevenLabs agent handles the conversation. You just need to provide the phone number to call.",
    input_schema: {
        type: "object" as const,
        properties: {
            to_number: {
                type: "string",
                description:
                    "Phone number to call in E.164 format (e.g. '+15551234567').",
            },
        },
        required: ["to_number"],
    },
    execute: async (input) => {
        if (!config.elevenlabsApiKey) {
            return JSON.stringify({
                error: "ELEVENLABS_API_KEY is not set.",
            });
        }
        if (!config.elevenlabsAgentId) {
            return JSON.stringify({
                error: "ELEVENLABS_AGENT_ID is not set. Add it to your .env file.",
                hint: "This is the ID of your ElevenLabs Conversational AI agent.",
            });
        }
        if (!config.elevenlabsPhoneNumberId) {
            return JSON.stringify({
                error: "ELEVENLABS_PHONE_NUMBER_ID is not set. Add it to your .env file.",
                hint: "This is the ID of the Twilio phone number linked to your ElevenLabs agent.",
            });
        }

        const toNumber = input.to_number as string;

        // Validate E.164 format
        if (!/^\+\d{10,15}$/.test(toNumber)) {
            return JSON.stringify({
                error: "Invalid phone number format. Use E.164 format: +15551234567",
            });
        }

        console.log(`  📞 Calling ${toNumber} via ElevenLabs...`);
        console.log(`     Agent ID: ${config.elevenlabsAgentId}`);
        console.log(`     Phone Number ID: ${config.elevenlabsPhoneNumberId}`);

        try {
            const body = {
                agent_id: config.elevenlabsAgentId,
                agent_phone_number_id: config.elevenlabsPhoneNumberId,
                to_number: toNumber,
            };
            console.log(`     Request body: ${JSON.stringify(body)}`);

            const response = await fetch(
                "https://api.elevenlabs.io/v1/convai/twilio/outbound-call",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        "xi-api-key": config.elevenlabsApiKey!,
                    },
                    body: JSON.stringify(body),
                    signal: AbortSignal.timeout(15_000),
                }
            );

            console.log(`     Response status: ${response.status}`);

            if (!response.ok) {
                const errText = await response.text();
                console.error(`     ❌ API error: ${errText}`);
                return JSON.stringify({
                    error: `ElevenLabs API error (${response.status})`,
                    detail: errText.substring(0, 500),
                });
            }

            const data = await response.json();
            console.log(`     ✅ Call initiated:`, data);

            return JSON.stringify({
                success: true,
                message: `📞 Call initiated to ${toNumber}`,
                callData: data,
            });
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            console.error(`     ❌ Exception: ${message}`);
            return JSON.stringify({ error: message });
        }
    },
});
