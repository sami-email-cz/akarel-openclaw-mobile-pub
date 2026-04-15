import { getSettings } from './settings';
import { recordUsage } from './usage';

export async function callLLMAPI(
    messages: any[],
    tools?: any[]
): Promise<any> {
    const settings = await getSettings();

    if (!settings.apiKey) {
        throw new Error('Chybí API klíč. Zadejte jej v nastavení.');
    }

    let url: string;
    let headers: Record<string, string>;
    let body: any;

    if (settings.provider === 'azure') {
        if (!settings.azureDeployment) {
            throw new Error('Chybí název Azure deploymentu. Zadejte jej v nastavení.');
        }
        const baseUrl = settings.apiUrl.replace(/\/+$/, '');
        url = `${baseUrl}/openai/deployments/${settings.azureDeployment}/chat/completions?api-version=${settings.azureApiVersion}`;
        headers = {
            'Content-Type': 'application/json',
            'api-key': settings.apiKey,
        };
        body = {
            messages,
            tools: tools && tools.length > 0 ? tools : undefined,
            max_tokens: 500,
        };
    } else {
        url = settings.apiUrl;
        headers = {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${settings.apiKey}`,
        };
        body = {
            model: settings.model,
            messages,
            tools: tools && tools.length > 0 ? tools : undefined,
            max_tokens: 1000,
        };
    }

    const response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
    });

    if (!response.ok) {
        const errText = await response.text();
        throw new Error(`API Error (${response.status}): ${errText.substring(0, 100)}`);
    }

    const data = await response.json();
    if (data.usage) {
        recordUsage(data.usage.prompt_tokens, data.usage.completion_tokens).catch(() => { });
    }
    return data.choices?.[0]?.message;
}
