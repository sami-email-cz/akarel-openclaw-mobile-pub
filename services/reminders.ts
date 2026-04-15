import * as Calendar from 'expo-calendar';
import { Platform } from 'react-native';

/**
 * Získá připomínky z iOS Reminders.
 */
export async function getReminders(): Promise<Calendar.Reminder[]> {
    if (Platform.OS !== 'ios') return [];

    try {
        const { status } = await Calendar.requestRemindersPermissionsAsync();
        if (status !== 'granted') {
            console.warn('[REMINDERS] ⚠️ Oprávnění k připomínkám nebylo uděleno.');
            return [];
        }

        const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.REMINDER);
        const inbox = calendars.find(c => c.name === 'Reminders' || c.isPrimary);

        if (!inbox) return [];

        // Získáme nehotové připomínky
        const reminders = await Calendar.getRemindersAsync([inbox.id], null, null, null);
        return reminders.filter(r => !r.completed);
    } catch (e: any) {
        console.error('[REMINDERS] ❌ Chyba při načítání:', e.message);
        return [];
    }
}

/**
 * Vytvoří novou připomínku.
 */
export async function createReminder(title: string, notes?: string, dueDate?: Date): Promise<boolean> {
    if (Platform.OS !== 'ios') return false;

    try {
        const { status } = await Calendar.requestRemindersPermissionsAsync();
        if (status !== 'granted') return false;

        const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.REMINDER);
        const inbox = calendars.find(c => c.name === 'Reminders' || c.isPrimary) || calendars[0];

        if (!inbox) throw new Error('Nebyl nalezen žádný seznam připomínek.');

        await Calendar.createReminderAsync(inbox.id, {
            title,
            notes,
            dueDate: dueDate?.toISOString(),
            alarms: dueDate ? [{ relativeOffset: 0 }] : [],
        });

        console.log('[REMINDERS] ✅ Připomínka vytvořena:', title);
        return true;
    } catch (e: any) {
        console.error('[REMINDERS] ❌ Chyba při vytváření:', e.message);
        return false;
    }
}

/**
 * Zformátuje připomínky pro AI.
 */
export function formatRemindersForAI(reminders: Calendar.Reminder[]): string {
    if (reminders.length === 0) {
        return 'Žádné aktivní připomínky.';
    }

    return 'Aktivní připomínky:\n' + reminders.map(r =>
        `- ${r.title}${r.dueDate ? ` (Termín: ${new Date(r.dueDate).toLocaleString('cs-CZ')})` : ''}`
    ).join('\n');
}
