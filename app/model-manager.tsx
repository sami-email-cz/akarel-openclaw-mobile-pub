import { ThemedText } from '@/components/themed-text';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { deleteLocalModel, downloadLocalModel, getLocalModelStatus, listBuiltinModels } from '@/services/local-llm';
import { getSettings, saveSettings, type ModelSource, type Provider } from '@/services/settings';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';

export default function ModelManagerScreen() {
  const colorScheme = useColorScheme();
  const themeColors = Colors[colorScheme ?? 'light'];
  const router = useRouter();
  const isIOS = Platform.OS === 'ios';

  const [activeTab, setActiveTab] = useState<'cloud' | 'local'>('cloud');
  const [provider, setProvider] = useState<Provider>('openai');
  const [model, setModel] = useState('');
  const [modelSource, setModelSource] = useState<ModelSource>('auto');
  const [localModelId, setLocalModelId] = useState('llama-3.2-1b-instruct-q4f16');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [statuses, setStatuses] = useState<Record<string, { downloaded: boolean; path?: string }>>({});

  const load = useCallback(async () => {
    const s = await getSettings();
    setProvider(s.provider);
    setModel(s.model);
    setModelSource(s.modelSource);
    setLocalModelId(s.localModelId);
    await refreshStatuses();
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      load();
      return () => {};
    }, [load])
  );

  const refreshStatuses = async () => {
    const specs = listBuiltinModels();
    const entries = await Promise.all(specs.map(async (spec) => ({
      id: spec.id,
      status: await getLocalModelStatus(spec.id),
    })));
    const map: Record<string, { downloaded: boolean; path?: string }> = {};
    entries.forEach(e => { map[e.id] = e.status; });
    setStatuses(map);
  };

  const handleSaveCloud = async () => {
    try {
      await saveSettings({
        ...(await getSettings()),
        provider,
        model,
        modelSource,
      });
      Alert.alert('Uloženo', 'Cloudové nastavení bylo uloženo.');
    } catch (e: any) {
      Alert.alert('Chyba', e?.message || String(e));
    }
  };

  const handleSetLocalDefault = async (id: string) => {
    await saveSettings({
      ...(await getSettings()),
      localModelId: id,
      modelSource: 'local',
      localLLMEnabled: true,
    });
    setLocalModelId(id);
    setModelSource('local');
    Alert.alert('Výchozí model', 'Lokální model nastaven jako výchozí.');
  };

  const handleDownload = async (id: string) => {
    if (!isIOS) {
      Alert.alert('Jen pro iOS', 'Stahování lokálního modelu je dostupné jen na iOS (Metal/MLX).');
      return;
    }
    try {
      setDownloadingId(id);
      setDownloadProgress((prev) => ({ ...prev, [id]: 0 }));
      await downloadLocalModel(id, (pct) => setDownloadProgress(prev => ({ ...prev, [id]: pct })));
      await refreshStatuses();
      Alert.alert('Staženo', 'Model byl úspěšně stažen.');
    } catch (e: any) {
      Alert.alert('Download', e?.message || String(e));
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteLocalModel(id);
    await refreshStatuses();
  };

  const renderCloud = () => (
    <View style={[styles.card, { borderColor: themeColors.tint }]}>
      <ThemedText type="subtitle" style={{ marginBottom: 12 }}>Cloudové modely</ThemedText>
      <View style={styles.toggleRow}>
        <TouchableOpacity
          style={[styles.toggleBtn, provider === 'openai' && styles.toggleActive]}
          onPress={() => setProvider('openai')}
        >
          <Text style={[styles.toggleText, provider === 'openai' && styles.toggleTextActive]}>OpenAI / Jiné</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.toggleBtn, provider === 'azure' && styles.toggleActive]}
          onPress={() => setProvider('azure')}
        >
          <Text style={[styles.toggleText, provider === 'azure' && styles.toggleTextActive]}>Azure</Text>
        </TouchableOpacity>
      </View>
      <ThemedText style={styles.label}>Model ID</ThemedText>
      <TextInput
        style={[styles.input, { borderColor: '#CCC', color: themeColors.text }]}
        value={model}
        onChangeText={setModel}
        placeholder="např. gpt-4o-mini"
        placeholderTextColor="#AAA"
      />
      <ThemedText style={[styles.label, { marginTop: 12 }]}>Preferovaný zdroj</ThemedText>
      <View style={styles.toggleRow}>
        {(['auto', 'cloud', 'local'] as ModelSource[]).map(src => (
          <TouchableOpacity
            key={src}
            style={[styles.toggleBtn, modelSource === src && styles.toggleActive]}
            onPress={() => setModelSource(src)}
          >
            <Text style={[styles.toggleText, modelSource === src && styles.toggleTextActive]}>{src === 'auto' ? 'Auto' : src === 'cloud' ? 'Cloud' : 'Lokální'}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveCloud}>
        <IconSymbol name="checkmark.circle.fill" size={18} color="#FFF" />
        <Text style={styles.primaryBtnText}>Uložit cloud nastavení</Text>
      </TouchableOpacity>
    </View>
  );

  const renderLocal = () => {
    const models = listBuiltinModels();
    return (
      <View style={[styles.card, { borderColor: '#444' }]}> 
        <ThemedText type="subtitle" style={{ marginBottom: 12 }}>Lokální modely (MLX)</ThemedText>
        <ThemedText style={styles.hint}>Vyžaduje iOS zařízení s Metal a nativní modul ErisLLM. Stahování může být velké (~1–3 GB).</ThemedText>
        {!isIOS && (
          <ThemedText style={[styles.hint, { color: '#FF3B30' }]}>Tato část je dostupná jen na iOS. Na jiných platformách modely nelze stáhnout ani spustit.</ThemedText>
        )}
        {models.map((m) => {
          const st = statuses[m.id];
          const isDownloading = downloadingId === m.id;
          return (
            <View key={m.id} style={[styles.modelRow, { borderColor: '#DDD' }]}> 
              <View style={{ flex: 1 }}>
                <Text style={[styles.modelTitle, { color: themeColors.text }]}>{m.label}</Text>
                <Text style={styles.modelMeta}>{(m.sizeMB / 1024).toFixed(1)} GB • {m.id}</Text>
                {st?.downloaded && st.path && (
                  <Text style={styles.modelMeta}>Staženo ✓</Text>
                )}
                {isDownloading && (
                  <Text style={styles.modelMeta}>Stahuji... {(Math.round((downloadProgress[m.id] || 0) * 100))}%</Text>
                )}
              </View>
              <View style={{ gap: 8 }}>
                {!st?.downloaded && !isDownloading && (
                  <TouchableOpacity style={styles.secondaryBtn} onPress={() => handleDownload(m.id)}>
                    <Text style={styles.secondaryBtnText}>Stáhnout</Text>
                  </TouchableOpacity>
                )}
                {isDownloading && <ActivityIndicator color={themeColors.tint} />}
                {st?.downloaded && (
                  <TouchableOpacity style={styles.secondaryBtn} onPress={() => handleSetLocalDefault(m.id)}>
                    <Text style={styles.secondaryBtnText}>{localModelId === m.id ? 'Výchozí ✓' : 'Použít'}</Text>
                  </TouchableOpacity>
                )}
                {st?.downloaded && (
                  <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(m.id)}>
                    <Text style={styles.deleteBtnText}>Smazat</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          );
        })}
      </View>
    );
  };

  return (
    <ScrollView style={[styles.container, { backgroundColor: themeColors.background }]} contentContainerStyle={{ padding: 20 }}>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()}>
          <IconSymbol name="chevron.left" size={22} color={themeColors.text} />
        </TouchableOpacity>
        <ThemedText type="title">Modely</ThemedText>
      </View>

      <View style={[styles.tabRow, { backgroundColor: colorScheme === 'dark' ? '#1C1C1E' : '#F2F2F7' }]}> 
        <TouchableOpacity style={[styles.tabBtn, activeTab === 'cloud' && styles.tabBtnActive]} onPress={() => setActiveTab('cloud')}>
          <Text style={[styles.tabText, activeTab === 'cloud' && styles.tabTextActive]}>Cloud</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.tabBtn, activeTab === 'local' && styles.tabBtnActive]} onPress={() => setActiveTab('local')}>
          <Text style={[styles.tabText, activeTab === 'local' && styles.tabTextActive]}>Lokální</Text>
        </TouchableOpacity>
      </View>

      {activeTab === 'cloud' ? renderCloud() : renderLocal()}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  tabRow: { flexDirection: 'row', padding: 6, borderRadius: 12, marginBottom: 16 },
  tabBtn: { flex: 1, paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  tabBtnActive: { backgroundColor: '#FFF' },
  tabText: { fontWeight: '600', color: '#666' },
  tabTextActive: { color: '#000' },
  card: { borderWidth: 1, borderRadius: 12, padding: 14 },
  toggleRow: { flexDirection: 'row', gap: 10, marginVertical: 12 },
  toggleBtn: { flex: 1, paddingVertical: 10, borderRadius: 10, backgroundColor: '#E5E5EA', alignItems: 'center' },
  toggleActive: { backgroundColor: '#007AFF' },
  toggleText: { fontSize: 14, fontWeight: '600', color: '#333' },
  toggleTextActive: { color: '#FFF' },
  label: { marginBottom: 6, fontWeight: '600' },
  input: { borderWidth: 1, borderRadius: 10, padding: 12, fontSize: 15 },
  primaryBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#007AFF', paddingVertical: 12, borderRadius: 12, justifyContent: 'center', marginTop: 12 },
  primaryBtnText: { color: '#FFF', fontWeight: '700' },
  secondaryBtn: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#E5E5EA', alignItems: 'center' },
  secondaryBtnText: { color: '#111', fontWeight: '600' },
  deleteBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 10, backgroundColor: '#FFE8E6', alignItems: 'center' },
  deleteBtnText: { color: '#FF3B30', fontWeight: '600' },
  modelRow: { flexDirection: 'row', gap: 12, borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 12 },
  modelTitle: { fontWeight: '700', fontSize: 15 },
  modelMeta: { color: '#666', fontSize: 12 },
  hint: { color: '#666', fontSize: 12, marginBottom: 8 },
});
