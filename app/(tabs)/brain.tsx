import { ThemedText } from '@/components/themed-text';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { loadChatHistory, saveChatHistory } from '@/services/chat-history';
import { getLastAIRequest } from '@/services/debug';
import { memoryService } from '@/services/memory';
import { cancelScheduledNotificationsByIds } from '@/services/notifications';
import { addSessionFromMessages, deleteSession, getSessions, type ChatSession } from '@/services/session-history';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Alert, FlatList, RefreshControl, ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';

const HISTORY_REFRESH_KEY = 'OPENCLAW_CHAT_HISTORY_REFRESH';

export default function BrainScreen() {
  const colorScheme = useColorScheme();
  const theme = Colors[colorScheme ?? 'light'];
  const cardColor = colorScheme === 'dark' ? '#1C1C1E' : '#F2F2F7';
  const borderColor = colorScheme === 'dark' ? '#2C2C2E' : '#E5E5EA';

  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [memories, setMemories] = useState(memoryService.getMemories());
  const [scheduledNotifs, setScheduledNotifs] = useState<Notifications.NotificationRequest[]>([]);
  const [recentMemories, setRecentMemories] = useState<string[]>([]);
  const [lastAIRequest, setLastAIRequest] = useState<string>('');
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setRefreshing(true);
    const [sess, notifs, lastReq] = await Promise.all([
      getSessions(),
      Notifications.getAllScheduledNotificationsAsync(),
      getLastAIRequest().catch(() => null),
    ]);
    setSessions(sess);
    setMemories(memoryService.getMemories());
    const mems = memoryService.getMemories().slice(-5).reverse();
    setRecentMemories(mems.map(m => `${new Date(m.timestamp).toLocaleString()}: ${m.content}`));
    if (lastReq) {
      const summary = lastReq.messages.map((m) => `${m.role}: ${typeof m.content === 'string' ? m.content.slice(0, 120) : '[json]'}`).join('\n');
      setLastAIRequest(`${new Date(lastReq.timestamp).toLocaleString()}\n${summary}`);
    } else {
      setLastAIRequest('');
    }
    setScheduledNotifs(notifs);
    setRefreshing(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
      return () => {};
    }, [loadData])
  );

  const handleSaveCurrent = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      const history = await loadChatHistory();
      if (!history || history.length === 0) {
        Alert.alert('Nic k uložení', 'Nejdřív vytvoř konverzaci.');
        return;
      }
      const session = await addSessionFromMessages(history);
      if (session) {
        setSessions(prev => [session, ...prev].slice(0, 20));
        Alert.alert('Uloženo', 'Aktuální konverzace byla přidána do Mozku.');
      }
    } catch (_e) {
      Alert.alert('Chyba', 'Konverzaci se nepodařilo uložit.');
    } finally {
      setSaving(false);
    }
  }, [saving]);

  const handleLoadSession = useCallback(async (session: ChatSession) => {
    try {
      await saveChatHistory(session.messages);
      await AsyncStorage.setItem(HISTORY_REFRESH_KEY, '1');
      router.push('/(tabs)');
      Alert.alert('Načteno', 'Konverzace byla načtena. Vrať se na Asistenta a pokračuj.');
    } catch (_e) {
      Alert.alert('Chyba', 'Konverzaci se nepodařilo načíst.');
    }
  }, []);

  const handleDeleteSession = useCallback(async (id: string) => {
    await deleteSession(id);
    setSessions(prev => prev.filter(s => s.id !== id));
  }, []);

  const handleCancelNotif = useCallback(async (id: string) => {
    try {
      await cancelScheduledNotificationsByIds([id]);
      setScheduledNotifs(prev => prev.filter(n => n.identifier !== id));
    } catch (_e) {
      Alert.alert('Chyba', 'Notifikaci se nepodařilo zrušit.');
    }
  }, []);

  const renderSession = ({ item }: { item: ChatSession }) => (
    <View style={[styles.card, { backgroundColor: cardColor }]}> 
      <View style={styles.cardHeader}>
        <ThemedText type="defaultSemiBold" style={styles.cardTitle}>{item.title || 'Konverzace'}</ThemedText>
        <ThemedText style={styles.cardSubtitle}>{new Date(item.timestamp).toLocaleString('cs-CZ')}</ThemedText>
      </View>
      <View style={styles.cardActions}>
        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: theme.tint }]} onPress={() => handleLoadSession(item)}>
          <IconSymbol name="arrow.down.circle.fill" size={20} color="#fff" />
          <ThemedText style={styles.actionText}>Načíst</ThemedText>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#FF3B30' }]} onPress={() => handleDeleteSession(item.id)}>
          <IconSymbol name="trash.fill" size={20} color="#fff" />
          <ThemedText style={styles.actionText}>Smazat</ThemedText>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderMemory = ({ item }: { item: any }) => (
    <View style={[styles.memoryItem, { borderColor: borderColor }]}> 
      <ThemedText style={{ color: theme.text }}>{item.content}</ThemedText>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}> 
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} showsVerticalScrollIndicator>
      <View style={styles.header}>
        <ThemedText type="title">Mozek</ThemedText>
        <ThemedText style={{ color: theme.text, opacity: 0.7 }}>Paměť a uložené konverzace</ThemedText>
      </View>

      <View style={[styles.card, { backgroundColor: cardColor }]}> 
        <View style={styles.cardHeader}>
          <ThemedText type="defaultSemiBold" style={styles.cardTitle}>Uložené konverzace</ThemedText>
          <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: theme.tint }]} onPress={handleSaveCurrent} disabled={saving}>
            <IconSymbol name="tray.and.arrow.down.fill" size={18} color="#fff" />
            <ThemedText style={styles.primaryBtnText}>{saving ? 'Ukládám…' : 'Uložit aktuální'}</ThemedText>
          </TouchableOpacity>
        </View>
        {sessions.length === 0 ? (
          <ThemedText style={{ color: theme.text, opacity: 0.7 }}>Zatím nic uloženého. Ulož aktuální chat a bude zde.</ThemedText>
        ) : (
          <FlatList
            data={sessions.slice(0, 20)}
            keyExtractor={(item) => item.id}
            renderItem={renderSession}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadData} />}
            scrollEnabled={false}
          />
        )}
      </View>

      <View style={[styles.card, { backgroundColor: cardColor }]}> 
        <ThemedText type="defaultSemiBold" style={styles.cardTitle}>Paměť (poslední fakta)</ThemedText>
        <FlatList
          data={memories.slice(-10).reverse()}
          keyExtractor={(_, idx) => `mem-${idx}`}
          renderItem={renderMemory}
          ListEmptyComponent={<ThemedText style={{ color: theme.text, opacity: 0.7 }}>Zatím žádná uložená fakta.</ThemedText>}
          scrollEnabled={false}
        />
      </View>

      <View style={[styles.card, { backgroundColor: cardColor }]}> 
        <View style={styles.cardHeader}>
          <ThemedText type="defaultSemiBold" style={styles.cardTitle}>Naplánované notifikace</ThemedText>
          <TouchableOpacity onPress={loadData}>
            <ThemedText style={{ color: theme.tint, fontWeight: '600' }}>Obnovit</ThemedText>
          </TouchableOpacity>
        </View>
        {scheduledNotifs.length === 0 ? (
          <ThemedText style={{ color: theme.text, opacity: 0.7 }}>Žádné naplánované notifikace.</ThemedText>
        ) : (
          <FlatList
            data={scheduledNotifs}
            keyExtractor={(item) => item.identifier}
            renderItem={({ item }) => {
              const trigger: any = item.trigger;
              const time = trigger?.hour !== undefined
                ? `${String(trigger.hour).padStart(2, '0')}:${String(trigger.minute || 0).padStart(2, '0')}${trigger.repeats ? ' • denně' : ''}`
                : 'Jednorázově';
              const type = item.content?.data?.type || 'general';
              return (
                <View style={[styles.memoryItem, { borderColor: borderColor }]}> 
                  <ThemedText style={{ color: theme.text, fontWeight: '600' }}>{item.content?.title || 'Notifikace'}</ThemedText>
                  <ThemedText style={{ color: theme.text }}>{item.content?.body || ''}</ThemedText>
                  <ThemedText style={{ color: theme.text, opacity: 0.6, marginTop: 4 }}>Typ: {String(type)} • {time}</ThemedText>
                  <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#FF3B30', alignSelf: 'flex-start', marginTop: 8 }]} onPress={() => handleCancelNotif(item.identifier)}>
                    <IconSymbol name="trash.fill" size={16} color="#fff" />
                    <ThemedText style={styles.actionText}>Zrušit</ThemedText>
                  </TouchableOpacity>
                </View>
              );
            }}
            scrollEnabled={false}
          />
        )}
      </View>

      <View style={[styles.card, { backgroundColor: cardColor }]}> 
        <ThemedText type="defaultSemiBold" style={styles.cardTitle}>Poslední paměti & AI požadavek</ThemedText>
        <ThemedText style={{ color: theme.text, opacity: 0.7, marginBottom: 8 }}>Debug box přesunutý ze Nastavení.</ThemedText>
        <ThemedText style={{ color: theme.text, fontWeight: '600', marginBottom: 4 }}>Poslední paměti (max 5):</ThemedText>
        {recentMemories.length === 0 ? (
          <ThemedText style={{ color: theme.text, opacity: 0.7 }}>Žádné uložené paměti.</ThemedText>
        ) : (
          recentMemories.map((m, idx) => (
            <ThemedText key={idx} style={{ color: theme.text, fontSize: 12, lineHeight: 18 }}>{m}</ThemedText>
          ))
        )}

        <ThemedText style={{ color: theme.text, fontWeight: '600', marginTop: 12, marginBottom: 4 }}>Poslední požadavek na AI:</ThemedText>
        {lastAIRequest ? (
          <ThemedText style={{ color: theme.text, fontSize: 12, lineHeight: 18 }}>{lastAIRequest}</ThemedText>
        ) : (
          <ThemedText style={{ color: theme.text, opacity: 0.7 }}>Zatím žádný požadavek.</ThemedText>
        )}
      </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  header: { marginBottom: 12 },
  card: { borderRadius: 16, padding: 12, marginBottom: 16 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  cardTitle: { fontSize: 16 },
  cardSubtitle: { fontSize: 12, opacity: 0.6 },
  cardActions: { flexDirection: 'row', gap: 12 },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  actionText: { color: '#fff', fontWeight: '600' },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  primaryBtnText: { color: '#fff', fontWeight: '600' },
  memoryItem: { padding: 10, borderRadius: 12, borderWidth: 1, marginTop: 8 },
});
