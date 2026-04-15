import * as Calendar from 'expo-calendar';
import { Platform } from 'react-native';

export type CalendarEvent = {
    title: string;
    startDate: string;
    endDate: string;
    location?: string;
};

export async function getUpcomingEvents(): Promise<CalendarEvent[]> {
    try {
        console.log('[CALENDAR] Žádám o oprávnění ke kalendáři...');
        const { status } = await Calendar.requestCalendarPermissionsAsync();
        console.log('[CALENDAR] Status oprávnění:', status);
        if (status !== 'granted') {
            throw new Error('Přístup ke kalendáři nebyl povolen.');
        }

        const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
        console.log('[CALENDAR] Nalezeno kalendářů:', calendars.length);

        const now = new Date();
        const endDate = new Date();
        endDate.setDate(now.getDate() + 7);

        const events = await Calendar.getEventsAsync(
            calendars.map(c => c.id),
            now,
            endDate,
        );

        console.log('[CALENDAR] Nalezeno událostí (příštích 7 dní):', events.length);

        return events.slice(0, 10).map(e => ({
            title: e.title,
            startDate: new Date(e.startDate).toLocaleString('cs-CZ'),
            endDate: new Date(e.endDate).toLocaleString('cs-CZ'),
            location: e.location || undefined,
        }));
    } catch (error: any) {
        console.error('[CALENDAR] ❌ Chyba čtení:', error.message);
        return [];
    }
}

export async function createEvent(title: string, startDate: Date, endDate: Date): Promise<boolean> {
    try {
        console.log('[CALENDAR] 📝 Vytvářím událost:', title);
        console.log('[CALENDAR]   Od:', startDate.toISOString());
        console.log('[CALENDAR]   Do:', endDate.toISOString());

        const { status } = await Calendar.requestCalendarPermissionsAsync();
        console.log('[CALENDAR] Status oprávnění pro zápis:', status);
        if (status !== 'granted') {
            throw new Error('Přístup ke kalendáři nebyl povolen.');
        }

        const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
        console.log('[CALENDAR] Dostupné kalendáře:');
        calendars.forEach(c => {
            console.log(`[CALENDAR]   - "${c.title}" (id: ${c.id}, allowsModifications: ${c.allowsModifications})`);
        });

        const defaultCalendar = calendars.find(c => c.allowsModifications) || calendars[0];

        if (!defaultCalendar) {
            throw new Error('Nebyl nalezen žádný kalendář pro zápis.');
        }

        console.log('[CALENDAR] Zapisuji do kalendáře:', defaultCalendar.title, '(id:', defaultCalendar.id + ')');

        const eventId = await Calendar.createEventAsync(defaultCalendar.id, {
            title,
            startDate,
            endDate,
            timeZone: 'Europe/Prague',
        });

        console.log('[CALENDAR] ✅ Událost vytvořena, ID:', eventId);
        return true;
    } catch (error: any) {
        console.error('[CALENDAR] ❌ Chyba vytváření události:', error.message, error);
        return false;
    }
}

export function formatCalendarForAI(events: CalendarEvent[]): string {
    if (events.length === 0) {
        return 'Uživatel nemá v kalendáři žádné nadcházející události v příštích 7 dnech.';
    }
    const list = events.map(e => `- "${e.title}" dne ${e.startDate}${e.location ? ` (${e.location})` : ''}`).join('\n');
    return `Nadcházející události v kalendáři uživatele (příštích 7 dní):\n${list}`;
}
