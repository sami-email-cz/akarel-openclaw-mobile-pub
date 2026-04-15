import { saveLastAIRequest } from './debug';
import { callLLMAPI } from './llm-base';
import { generateLocalResponse, prepareLocalLLM } from './local-llm';
import { memoryService } from './memory';
import { getSettings } from './settings';
import { TOOL_DEFINITIONS, executeTool } from './tools';

export { getSettings, saveSettings, type Provider, type Settings, type VoiceEngineType } from './settings';
export { callLLMAPI };

export async function generateLLMResponse(messages: { role: string; content: string | any[] }[]): Promise<string> {
    const settings = await getSettings();

    const wantLocal = settings.modelSource === 'local' || (settings.modelSource === 'auto' && settings.localLLMEnabled);

    if (wantLocal) {
        const localStatus = await prepareLocalLLM(settings.localModelId || 'llama-3.2-1b-instruct-q4f16');
        if (localStatus.ready) {
            try {
                return await generateLocalResponse(messages);
            } catch (e) {
                console.warn('[LLM] Lokální LLM selhalo, přepínám na cloud:', e);
            }
        } else {
            console.warn('[LLM] Lokální LLM není připraveno:', localStatus.reason);
            if (settings.modelSource === 'local') {
                throw new Error(localStatus.reason || 'Lokální LLM není připraveno.');
            }
        }
    }

    // RAG: Fetch relevant memories
    const lastUserMessage = [...messages].reverse().find(m => m.role === 'user')?.content;
    const textToSearch = typeof lastUserMessage === 'string' ? lastUserMessage :
        (Array.isArray(lastUserMessage) ? lastUserMessage.find(c => c.type === 'text')?.text : '');

    let contextMemories = '';
    if (textToSearch) {
        try {
            const relevant = await memoryService.findRelevantMemories(textToSearch);
            if (relevant.length > 0) {
                contextMemories = `\nZde jsou relevantní vzpomínky na uživatele:\n- ${relevant.join('\n- ')}\n`;
                console.log('[LLM] 🧠 Načteny vzpomínky:', relevant);
            }
        } catch (e) {
            console.warn('[LLM] Memory recall failed', e);
        }
    }

    const currentMessages: any[] = [...messages];
    if (contextMemories) {
        if (currentMessages[0].role === 'system') {
            currentMessages[0] = { ...currentMessages[0], content: currentMessages[0].content + contextMemories };
        } else {
            currentMessages.unshift({ role: 'system', content: `Jsi inteligentní asistent OpenClaw. Tvým úkolem je pomáhat uživateli. Máš přístup k nástrojům pro získání dat o zdraví, kalendáři a počasí.${contextMemories}` });
        }
    }

    // Tool calling loop
    let callCount = 0;
    const maxCalls = 5;

    while (callCount < maxCalls) {
        await saveLastAIRequest(currentMessages);

        const message = await callLLMAPI(currentMessages, TOOL_DEFINITIONS);

        if (!message) throw new Error('Prázdná odpověď z LLM.');

        currentMessages.push(message);

        if (message.tool_calls && message.tool_calls.length > 0) {
            callCount++;
            for (const toolCall of message.tool_calls) {
                const name = toolCall.function.name;
                const args = JSON.parse(toolCall.function.arguments);

                try {
                    const result = await executeTool(name, args);
                    currentMessages.push({
                        role: 'tool',
                        tool_call_id: toolCall.id,
                        name: name,
                        content: result,
                    });
                } catch (e) {
                    currentMessages.push({
                        role: 'tool',
                        tool_call_id: toolCall.id,
                        name: name,
                        content: `Chyba: ${e instanceof Error ? e.message : e}`,
                    });
                }
            }
            continue;
        }

        return message.content || "";
    }

    throw new Error('Příliš mnoho volání nástrojů.');
}
