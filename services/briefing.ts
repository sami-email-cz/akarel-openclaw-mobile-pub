import { formatCalendarForAI, getUpcomingEvents } from './calendar';
import { formatHealthForAI, formatHealthHistoryForAI, getHealthHistory, getHealthSummary } from './health';
import { generateLLMResponse } from './llm';

export async function generateMorningBriefing(): Promise<string> {
    try {
        const [healthHistory, todayHealth, calendarEvents] = await Promise.all([
            getHealthHistory(),
            getHealthSummary(),
            getUpcomingEvents(),
        ]);

        const historyInfo = formatHealthHistoryForAI(healthHistory);
        const todayInfo = formatHealthForAI(todayHealth);
        const calendarInfo = formatCalendarForAI(calendarEvents);

        const prompt = `Jsi OpenClaw osobní asistent. Na základě následujících dat vytvoř KRÁTKÝ a MOTIVUJÍCÍ ranní briefing pro uživatele (max 3-4 věty). 
Oslovuj uživatele přátelsky. Shrň včerejší aktivitu (pokud je v historii), řekni co ho čeká dnes v kalendáři a dej jedno doporučení pro dnešní den.

HISTORIE ZDRAVÍ:
${historyInfo}

DNEŠNÍ AKTUÁLNÍ STAV:
${todayInfo}

KALENDÁŘ (PŘÍŠTÍ DNY):
${calendarInfo}

Odpověď v češtině. Buď energický!`;

        const response = await generateLLMResponse([
            { role: 'system', content: 'Jsi užitečný ranní asistent.' },
            { role: 'user', content: prompt }
        ]);

        return response;
    } catch (error) {
        console.error('[BRIEFING] Error generating briefing:', error);
        return "Dobré ráno! Omlouvám se, ale nepodařilo se mi načíst všechna data. Každopádně ti přeji skvělý den plný energie! 🚀";
    }
}
