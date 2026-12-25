import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ProposalCard, VideoList } from '../../src/components/coach';
import { TechniqueSheet } from '../../src/components/TechniqueSheet';
import { Chip, H1, Input, P, Row, tap } from '../../src/components/ui';
import { ChatMessage } from '../../src/domain/coach';
import { EXERCISES } from '../../src/domain/exercises';
import { sendChat } from '../../src/lib/ai';
import { confirmAction } from '../../src/lib/dialog';
import { cloudEnabled } from '../../src/lib/supabase';
import { uid } from '../../src/lib/utils';
import { useAppStore } from '../../src/store/useAppStore';
import { colors, radius } from '../../src/theme';

/** Готовые вопросы: можно ничего не печатать. */
const QUICK: { label: string; text?: string; pick?: 'chat' | 'technique' }[] = [
  { label: '🎥 Как делать упражнение?', pick: 'chat' },
  { label: '🪑 Упражнение даётся тяжело', pick: 'technique' },
  { label: '😮‍💨 Тяжело — облегчи план', text: 'Последние тренировки даются очень тяжело. Облегчи, пожалуйста, ближайшие тренировки.' },
  { label: '💪 Хочу нагрузку побольше', text: 'Мне стало легко. Хочу нагрузку побольше — что предложишь?' },
  { label: '⏱ Мало времени', text: 'На этой неделе у меня мало времени. Можно сделать тренировки короче, но эффективнее?' },
  { label: '🤕 Что-то болит', text: 'После тренировок что-то побаливает. Что делать и стоит ли менять план?' },
  { label: '❓ Почему такой план?', text: 'Объясни, почему мой план на неделю именно такой?' },
  { label: '🍗 Питание', text: 'Как мне питаться, чтобы тренировки давали результат?' },
  { label: '😴 Восстановление', text: 'Как лучше восстанавливаться между тренировками?' },
];

export default function CoachScreen() {
  const profile = useAppStore((s) => s.profile);
  const chat = useAppStore((s) => s.chat);
  const proposals = useAppStore((s) => s.proposals);
  const addChat = useAppStore((s) => s.addChat);
  const addProposal = useAppStore((s) => s.addProposal);
  const clearChat = useAppStore((s) => s.clearChat);

  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState<false | 'chat' | 'technique'>(false);
  const [techFor, setTechFor] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const pickList = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/ё/g, 'е');
    return EXERCISES.filter((e) => !q || e.name.toLowerCase().replace(/ё/g, 'е').includes(q));
  }, [search]);

  if (!profile) return null;

  const send = async (raw: string, focusExerciseId?: string) => {
    const t = raw.trim();
    if (!t || busy) return;
    const history = useAppStore.getState().chat;
    const userMsg: ChatMessage = { id: uid(), role: 'user', text: t, at: new Date().toISOString() };
    addChat(userMsg);
    setText('');
    setPicking(false);
    setBusy(true);
    const { logs, plan } = useAppStore.getState();
    const res = await sendChat(history, t, profile, logs, plan, focusExerciseId);
    if (res.proposal) addProposal(res.proposal);
    addChat({ id: uid(), role: 'coach', text: res.text, at: new Date().toISOString(), videos: res.videos, proposalId: res.proposal?.id });
    setBusy(false);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Row style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <H1 style={{ fontSize: 26 }}>ИИ-тренер</H1>
            <Row gap={6}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: cloudEnabled ? colors.success : colors.muted }} />
              <P muted style={{ fontSize: 13 }}>
                {cloudEnabled ? 'на связи' : 'не подключён: только справочник техники'}
              </P>
            </Row>
          </View>
          {chat.length ? (
            <Pressable
              onPress={() => confirmAction('Очистить переписку?', 'Сообщения будут удалены с этого устройства.', 'Очистить', clearChat)}
              hitSlop={10}
            >
              <Ionicons name="trash-outline" size={22} color={colors.muted} />
            </Pressable>
          ) : null}
        </Row>

        {picking ? (
          <View style={{ flex: 1, paddingHorizontal: 20 }}>
            <Row style={{ marginBottom: 10 }}>
              <Pressable onPress={() => setPicking(false)} hitSlop={10}>
                <Ionicons name="arrow-back" size={24} color={colors.text} />
              </Pressable>
              <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700' }}>
                {picking === 'technique' ? 'Какое упражнение даётся тяжело?' : 'Выбери упражнение'}
              </Text>
            </Row>
            <Input value={search} onChangeText={setSearch} placeholder="Поиск: подтягивания, гиря…" />
            <ScrollView style={{ marginTop: 10 }} keyboardShouldPersistTaps="handled">
              {pickList.map((e) => (
                <Pressable
                  key={e.id}
                  onPress={() => {
                    tap();
                    if (picking === 'technique') {
                      setPicking(false);
                      setTechFor(e.id);
                    } else send(`Как правильно делать «${e.name}»? Покажи технику и видео.`, e.id);
                  }}
                  style={({ pressed }) => ({
                    paddingVertical: 14,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <Text style={{ color: colors.text, fontSize: 16 }}>{e.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : (
          <>
            <ScrollView
              ref={scrollRef}
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: 20, paddingBottom: 12 }}
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
              keyboardShouldPersistTaps="handled"
            >
              <Bubble role="coach">
                <P>
                  Привет, {profile.name}! Я твой тренер. Спроси что угодно о тренировках, технике, восстановлении или питании. Можно просто
                  нажать кнопку внизу. Если нужно, я предложу изменить план, а ты решишь, применять или нет.
                </P>
              </Bubble>
              {chat.map((m) => {
                const proposal = m.proposalId ? proposals.find((p) => p.id === m.proposalId) : undefined;
                return (
                  <Bubble key={m.id} role={m.role}>
                    <P style={m.role === 'user' ? { color: colors.primaryText } : undefined}>{m.text}</P>
                    {m.videos?.length ? <VideoList videos={m.videos} /> : null}
                    {proposal ? <ProposalCard proposal={proposal} compact /> : null}
                  </Bubble>
                );
              })}
              {busy ? (
                <Bubble role="coach">
                  <Row>
                    <ActivityIndicator color={colors.primary} />
                    <P muted>Тренер печатает…</P>
                  </Row>
                </Bubble>
              ) : null}
            </ScrollView>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ gap: 8, paddingHorizontal: 20, paddingVertical: 8 }}
              keyboardShouldPersistTaps="handled"
            >
              {QUICK.map((q) => (
                <Chip
                  key={q.label}
                  label={q.label}
                  onPress={() => {
                    if (busy) return;
                    if (q.pick) {
                      setSearch('');
                      setPicking(q.pick);
                    } else if (q.text) send(q.text);
                  }}
                />
              ))}
            </ScrollView>

            <Row style={{ paddingHorizontal: 16, paddingBottom: 12, paddingTop: 4 }}>
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder="Или напиши свой вопрос…"
                placeholderTextColor={colors.muted}
                multiline
                maxLength={1000}
                onSubmitEditing={() => send(text)}
                style={{
                  flex: 1,
                  maxHeight: 110,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: radius.md,
                  color: colors.text,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  fontSize: 16,
                }}
              />
              <Pressable
                disabled={busy || !text.trim()}
                onPress={() => {
                  tap();
                  send(text);
                }}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: colors.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: busy || !text.trim() ? 0.4 : 1,
                }}
              >
                <Ionicons name="send" size={20} color={colors.primaryText} />
              </Pressable>
            </Row>
          </>
        )}
      </KeyboardAvoidingView>
      {techFor ? (
        <TechniqueSheet
          exerciseId={techFor}
          visible
          onClose={() => setTechFor(null)}
          onResult={(v) => {
            // Подобранный вариант остаётся и в переписке
            const name = EXERCISES.find((e) => e.id === v.exerciseId)?.name ?? '';
            addChat(
              { id: uid(), role: 'user', text: `«${name}» даётся тяжело. Подстрой под меня.`, at: new Date().toISOString() },
              {
                id: uid(),
                role: 'coach',
                text: `Твой вариант: ${v.variantName}.\n${v.why}\n\n${v.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}\n\n${v.safety}`,
                at: new Date().toISOString(),
                videos: v.videos,
              },
            );
          }}
        />
      ) : null}
    </SafeAreaView>
  );
}

function Bubble({ role, children }: { role: 'user' | 'coach'; children: React.ReactNode }) {
  const mine = role === 'user';
  return (
    <View
      style={{
        alignSelf: mine ? 'flex-end' : 'flex-start',
        maxWidth: mine ? '85%' : '100%',
        backgroundColor: mine ? colors.primary : colors.card,
        borderWidth: mine ? 0 : 1,
        borderColor: colors.border,
        borderRadius: 18,
        borderBottomRightRadius: mine ? 4 : 18,
        borderBottomLeftRadius: mine ? 18 : 4,
        padding: 12,
        marginBottom: 10,
      }}
    >
      {children}
    </View>
  );
}
