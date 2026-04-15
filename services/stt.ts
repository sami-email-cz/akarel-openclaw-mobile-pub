import { logEvent } from './logger';
import { getSettings } from './settings';

export async function transcribeAudio(uri: string): Promise<string> {
    const settings = await getSettings();

    if (!settings.apiKey) {
        throw new Error('Chybí API klíč v nastavení.');
    }

    const formData = new FormData();
    // @ts-ignore
    formData.append('file', {
        uri,
        name: 'audio.m4a',
        type: 'audio/m4a',
    });

    let url = 'https://api.openai.com/v1/audio/transcriptions';
    let headers: any = {
        'Authorization': `Bearer ${settings.apiKey}`,
    };

    if (settings.sttProvider === 'azure-whisper') {
        if (settings.azureSTTUrl) {
            url = settings.azureSTTUrl;
        } else {
            const baseUrl = settings.apiUrl.replace(/\/+$/, '').replace(/\/openai\/chat\/completions$/, '');
            const deployment = settings.azureSTTDeployment;
            url = `${baseUrl}/openai/deployments/${deployment}/audio/transcriptions?api-version=${settings.azureApiVersion}`;
        }
        headers = {
            'api-key': settings.apiKey
        };
    } else if (settings.sttProvider === 'azure-speech') {
        let baseUrl = settings.azureSTTUrl || '';
        if (!baseUrl) throw new Error('Chybí Azure STT URL v nastavení.');

        // Pokud uživatel zadal jen doménu, doplníme standardní cestu
        if (!baseUrl.includes('/speech/recognition/')) {
            baseUrl = baseUrl.replace(/\/+$/, '');
            baseUrl = `${baseUrl}/speech/recognition/conversation/cognitiveservices/v1?language=cs-CZ`;
        }
        url = baseUrl;

        headers = {
            'Ocp-Apim-Subscription-Key': settings.azureSpeechKey || settings.apiKey,
            'Content-type': 'audio/wav; samplerate=16000',
            'Accept': 'application/json',
        };
        // Poznámka: Pokud Azure Speech odmítne m4a, budeme muset v voice-engine.ts změnit formát nahrávání na WAV.
    } else {
        formData.append('model', 'whisper-1');
        formData.append('language', 'cs');
    }

    const fetchOptions: any = {
        method: 'POST',
        headers,
    };

    if (settings.sttProvider === 'azure-speech') {
        // Special handle for binary upload
        const responseData = await fetch(uri);
        const blob = await responseData.blob();
        fetchOptions.body = blob;
    } else {
        fetchOptions.body = formData;
    }

    console.log(`[STT] Odesílám audio na ${url} (Provider: ${settings.sttProvider})`);
    const response = await fetch(url, fetchOptions);

    if (!response.ok) {
        const error = await response.text();
        console.error('[STT] Chyba API:', error);
        await logEvent('error', 'stt_api_failed', { status: response.status, error, provider: settings.sttProvider, url });
        throw new Error(`Chyba STT service: ${response.status} - ${error}`);
    }

    const data = await response.json();
    console.log('[STT] Odpověď přijata:', JSON.stringify(data));

    // OpenAI/Whisper vrací .text, Azure Speech REST vrací .DisplayText
    const transcript = data.text || data.DisplayText || '';
    return transcript;
}
