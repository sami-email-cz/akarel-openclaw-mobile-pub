import { logEvent } from '@/services/logger';
import { memoryService } from '@/services/memory';
import { voiceEngine, VoiceState } from '@/services/voice-engine';
import { BlurView } from 'expo-blur';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Modal, StyleSheet, TouchableOpacity, Vibration, View } from 'react-native';
import { ThemedText } from './themed-text';
import { IconSymbol } from './ui/icon-symbol';

type CallState = 'incoming' | 'active';

interface AgentCallOverlayProps {
    isVisible: boolean;
    onAccept: () => void;
    onDecline: () => void;
    onEnd: () => void;
    agentName?: string;
}

export function AgentCallOverlay({
    isVisible,
    onAccept,
    onDecline,
    onEnd,
    agentName = "OpenClaw Agent"
}: AgentCallOverlayProps) {
    const [callState, setCallState] = useState<CallState>('incoming');
    const [voiceState, setVoiceState] = useState<VoiceState>('idle');
    const [duration, setDuration] = useState(0);
    const [lastUserText, setLastUserText] = useState('');
    const [lastAgentReply, setLastAgentReply] = useState('');
    const pulseAnim = useRef(new Animated.Value(1)).current;

    useEffect(() => {
        if (isVisible && callState === 'incoming') {
            const ringInterval = setInterval(() => {
                Vibration.vibrate([0, 500, 1000], true);
            }, 3000);

            Animated.loop(
                Animated.sequence([
                    Animated.timing(pulseAnim, { toValue: 1.1, duration: 1000, useNativeDriver: true }),
                    Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
                ])
            ).start();

            return () => {
                clearInterval(ringInterval);
                Vibration.cancel();
            };
        }
    }, [isVisible, callState, pulseAnim]);

    useEffect(() => {
        if (isVisible && callState === 'active') {
            voiceEngine.setHandlers({
                onStateChange: (s) => setVoiceState(s),
                onTranscript: (t) => {
                    setLastUserText(t);
                    console.log('[UI] Transcript:', t);
                },
                onResponse: (r) => setLastAgentReply(r),
            });

            const timer = setTimeout(() => {
                voiceEngine.startListening();
            }, 500);

            return () => {
                voiceEngine.stopAll();
                clearTimeout(timer);
            };
        }
    }, [isVisible, callState]);

    useEffect(() => {
        let timer: any;
        if (callState === 'active') {
            timer = setInterval(() => {
                setDuration(prev => prev + 1);
            }, 1000);
        }
        return () => clearInterval(timer);
    }, [callState]);

    const formatDuration = (s: number) => {
        const mins = Math.floor(s / 60);
        const secs = s % 60;
        return `${mins}:${secs.toString().padStart(2, '0')}`;
    };

    const handleAccept = () => {
        setCallState('active');
        Vibration.cancel();
        voiceEngine.resetTranscript();
        logEvent('info', 'Call accepted');
        onAccept();
    };

    const handleDecline = () => {
        setCallState('incoming');
        setDuration(0);
        setLastUserText('');
        setLastAgentReply('');
        const transcript = voiceEngine.getConversationTranscript();
        if (transcript) memoryService.extractMemoriesFromText(transcript);
        voiceEngine.stopAll();
        logEvent('info', 'Call declined', { transcript: Boolean(transcript) });
        onDecline();
    };

    const handleEnd = () => {
        setCallState('incoming');
        setDuration(0);
        setLastUserText('');
        setLastAgentReply('');
        const transcript = voiceEngine.getConversationTranscript();
        if (transcript) memoryService.extractMemoriesFromText(transcript);
        voiceEngine.stopAll();
        logEvent('info', 'Call ended', { transcript: Boolean(transcript) });
        onEnd();
    };

    const handleToggleListening = () => {
        if (voiceState === 'listening') {
            voiceEngine.stopListeningAndProcess();
        } else if (voiceState === 'speaking') {
            voiceEngine.interrupt();
        } else {
            voiceEngine.startListening();
        }
    };

    if (!isVisible) return null;

    return (
        <Modal visible={isVisible} animationType="slide" transparent>
            <BlurView intensity={80} style={StyleSheet.absoluteFill} tint="dark">
                <View style={styles.container}>
                    <View style={styles.header}>
                        <Animated.View style={[styles.avatar, { transform: [{ scale: pulseAnim }] }]}>
                            <IconSymbol name="sparkles" size={60} color="#FFF" />
                        </Animated.View>
                        <ThemedText type="title" style={styles.name}>{agentName}</ThemedText>
                        <ThemedText style={styles.status}>
                            {callState === 'incoming' ? 'Incoming Call...' :
                                voiceState === 'listening' ? 'Listening...' :
                                    voiceState === 'thinking' ? 'Thinking...' :
                                        voiceState === 'speaking' ? 'Speaking...' : `Active Call - ${formatDuration(duration)}`}
                        </ThemedText>

                        {(lastUserText || lastAgentReply) && (
                            <View style={styles.bubbles}>
                                {lastUserText ? (
                                    <ThemedText style={styles.bubbleText}>Ty: {lastUserText}</ThemedText>
                                ) : null}
                                {lastAgentReply ? (
                                    <ThemedText style={styles.bubbleText}>Agent: {lastAgentReply}</ThemedText>
                                ) : null}
                            </View>
                        )}
                    </View>

                    {callState === 'incoming' ? (
                        <View style={styles.actionsOutgoing}>
                            <TouchableOpacity style={[styles.button, styles.declineButton]} onPress={handleDecline}>
                                <IconSymbol name="phone.down.fill" size={32} color="#FFF" />
                                <ThemedText style={styles.buttonLabel}>Decline</ThemedText>
                            </TouchableOpacity>

                            <TouchableOpacity style={[styles.button, styles.acceptButton]} onPress={handleAccept}>
                                <IconSymbol name="phone.fill" size={32} color="#FFF" />
                                <ThemedText style={styles.buttonLabel}>Accept</ThemedText>
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <View style={styles.activeActions}>
                            <View style={styles.grid}>
                                <View style={styles.gridItem}>
                                    <TouchableOpacity
                                        style={[styles.gridButton, voiceState === 'listening' && styles.activeGridButton]}
                                        onPress={handleToggleListening}
                                    >
                                        <IconSymbol
                                            name={voiceState === 'listening' ? 'mic.fill' : 'mic.slash.fill'}
                                            size={28}
                                            color={voiceState === 'listening' ? '#34C759' : '#FFF'}
                                        />
                                    </TouchableOpacity>
                                    <ThemedText style={styles.gridLabel}>
                                        {voiceState === 'listening' ? 'stop' : 'speak'}
                                    </ThemedText>
                                </View>
                                {[
                                    { icon: 'keypad.fill', label: 'keypad' },
                                    { icon: 'speaker.wave.3.fill', label: 'speaker' },
                                    { icon: 'plus', label: 'add call' },
                                    { icon: 'video.fill', label: 'FaceTime' },
                                    { icon: 'person.crop.circle', label: 'contacts' },
                                ].map((item, i) => (
                                    <View key={i} style={styles.gridItem}>
                                        <TouchableOpacity style={styles.gridButton}>
                                            <IconSymbol name={item.icon as any} size={28} color="#FFF" />
                                        </TouchableOpacity>
                                        <ThemedText style={styles.gridLabel}>{item.label}</ThemedText>
                                    </View>
                                ))}
                            </View>

                            <TouchableOpacity style={[styles.button, styles.endButton]} onPress={handleEnd}>
                                <IconSymbol name="phone.down.fill" size={32} color="#FFF" />
                            </TouchableOpacity>
                        </View>
                    )}
                </View>
            </BlurView>
        </Modal>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, justifyContent: 'space-between', paddingVertical: 100, alignItems: 'center' },
    header: { alignItems: 'center' },
    avatar: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#5856D6', justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
    name: { color: '#FFF', fontSize: 32, fontWeight: '600' },
    status: { color: '#CCC', fontSize: 18, marginTop: 8 },
    bubbles: { marginTop: 12, alignItems: 'center', gap: 6, paddingHorizontal: 12 },
    bubbleText: { color: '#FFF', fontSize: 14, textAlign: 'center' },
    actionsOutgoing: { flexDirection: 'row', width: '100%', justifyContent: 'space-around', paddingHorizontal: 40 },
    button: { width: 80, height: 80, borderRadius: 40, justifyContent: 'center', alignItems: 'center' },
    declineButton: { backgroundColor: '#FF3B30' },
    acceptButton: { backgroundColor: '#34C759' },
    buttonLabel: { color: '#FFF', marginTop: 8, fontSize: 14 },
    activeActions: { width: '100%', alignItems: 'center' },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginBottom: 60, gap: 40 },
    gridItem: { alignItems: 'center', width: 80 },
    gridButton: { width: 70, height: 70, borderRadius: 35, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center' },
    gridLabel: { color: '#FFF', marginTop: 8, fontSize: 12, textTransform: 'capitalize' },
    activeGridButton: { backgroundColor: 'rgba(52, 199, 89, 0.2)', borderColor: '#34C759', borderWidth: 1 },
    endButton: { backgroundColor: '#FF3B30', marginTop: 20 },
});
