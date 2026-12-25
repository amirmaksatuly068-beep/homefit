import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { describeChange, PlanProposal, VideoLink } from '../domain/coach';
import { formatDay } from '../lib/utils';
import { useAppStore } from '../store/useAppStore';
import { t as tr, useT } from '../i18n';
import { colors, radius } from '../theme';
import { Button, Card, P, Row, tap } from './ui';

/** Список видео: одно нажатие открывает YouTube. */
export function VideoList({ videos }: { videos: VideoLink[] }) {
  return (
    <View style={{ gap: 8, marginTop: 10 }}>
      {videos.map((v, i) => (
        <Pressable
          key={`${v.url}-${i}`}
          accessibilityRole="link"
          accessibilityLabel={v.isSearch ? v.title : tr('video.open', { title: v.title })}
          onPress={() => {
            tap();
            Linking.openURL(v.url).catch(() => {});
          }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            padding: 10,
            borderRadius: radius.md,
            backgroundColor: colors.bg,
            borderWidth: 1,
            borderColor: colors.border,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Ionicons name={v.isSearch ? 'search' : 'logo-youtube'} size={24} color={v.isSearch ? colors.muted : '#FF3B30'} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={2}>
              {v.title}
            </Text>
            {v.channel ? <Text style={{ color: colors.muted, fontSize: 12 }}>{v.channel}</Text> : null}
          </View>
          <Ionicons name="open-outline" size={18} color={colors.muted} />
        </Pressable>
      ))}
    </View>
  );
}

/** Карточка «Тренер предлагает изменения»: было → стало и две кнопки. */
export function ProposalCard({ proposal, compact }: { proposal: PlanProposal; compact?: boolean }) {
  const applyProposal = useAppStore((s) => s.applyProposal);
  const dismissProposal = useAppStore((s) => s.dismissProposal);
  const pending = proposal.status === 'pending';
  const { t } = useT();

  return (
    <Card style={{ marginTop: compact ? 10 : 16, borderColor: pending ? colors.primary : colors.border, backgroundColor: colors.cardAlt }}>
      <Row style={{ marginBottom: 6 }}>
        <Ionicons name="swap-vertical" size={18} color={colors.primary} />
        <Text style={{ color: colors.primary, fontWeight: '700', flex: 1 }}>{t('proposal.title')}</Text>
      </Row>
      <P>{proposal.summary}</P>
      {proposal.changes.map((c) => (
        <View key={c.workoutId} style={{ marginTop: 10 }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>
            {formatDay(c.date)} · {c.title}
          </Text>
          {c.reason ? (
            <P muted style={{ fontSize: 13 }}>
              {c.reason}
            </P>
          ) : null}
          {describeChange(c.before, c.after).map((line, i) => (
            <Text key={i} style={{ color: colors.text, fontSize: 13, marginTop: 2 }}>
              {line}
            </Text>
          ))}
        </View>
      ))}
      {pending ? (
        <Row gap={10} style={{ marginTop: 14 }}>
          <Button title={t('proposal.apply')} icon="checkmark" style={{ flex: 1, height: 46 }} onPress={() => applyProposal(proposal.id)} />
          <Button
            title={t('proposal.dismiss')}
            variant="ghost"
            style={{ flex: 1, height: 46 }}
            onPress={() => dismissProposal(proposal.id)}
          />
        </Row>
      ) : (
        <Row style={{ marginTop: 10 }}>
          <Ionicons
            name={proposal.status === 'applied' ? 'checkmark-circle' : 'close-circle'}
            size={18}
            color={proposal.status === 'applied' ? colors.success : colors.muted}
          />
          <P muted>
            {proposal.status === 'applied'
              ? t('proposal.applied')
              : proposal.status === 'stale'
                ? t('proposal.stale')
                : t('proposal.dismissed')}
          </P>
        </Row>
      )}
    </Card>
  );
}
