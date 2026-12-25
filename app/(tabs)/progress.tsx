import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { BarChart } from '../../src/components/BarChart';
import { Card, Chip, H1, P, Row, Screen, Section } from '../../src/components/ui';
import { personalRecords, weeklySeries, weekStreak } from '../../src/domain/stats';
import { DIFFICULTY_LABEL, Key, useT } from '../../src/i18n';
import { formatDay } from '../../src/lib/utils';
import { useAppStore } from '../../src/store/useAppStore';
import { colors } from '../../src/theme';

type Metric = 'count' | 'minutes' | 'volume';
const METRIC_LABEL: Record<Metric, Key> = {
  count: 'progress.metric.count',
  minutes: 'progress.metric.minutes',
  volume: 'progress.metric.volume',
};

export default function Progress() {
  const { t } = useT();
  const logs = useAppStore((s) => s.logs);
  const [metric, setMetric] = useState<Metric>('count');

  const totalMin = logs.reduce((s, l) => s + l.durationMin, 0);
  const totalVol = logs.reduce((s, l) => s + l.volumeKg, 0);
  const records = personalRecords(logs);
  const rpeSeries = logs.slice(-10).map((l, i) => ({ label: `${i + 1}`, value: l.rpe }));

  return (
    <Screen>
      <H1>{t('progress.title')}</H1>

      <Row gap={10} style={{ marginTop: 16 }}>
        <StatCard icon="barbell" value={`${logs.length}`} label={t('progress.workouts')} />
        <StatCard icon="flame" value={`${weekStreak(logs)}`} label={t('progress.streak')} color={colors.accent} />
      </Row>
      <Row gap={10} style={{ marginTop: 10 }}>
        <StatCard icon="time" value={`${Math.round(totalMin / 60)}`} label={t('progress.hours')} color={colors.info} />
        <StatCard
          icon="trending-up"
          value={totalVol >= 1000 ? t('progress.tons', { n: (totalVol / 1000).toFixed(1) }) : `${totalVol}`}
          label={t('progress.lifted')}
          color={colors.warning}
        />
      </Row>

      {logs.length === 0 ? (
        <Card style={{ marginTop: 20, alignItems: 'center', paddingVertical: 28 }}>
          <Ionicons name="stats-chart-outline" size={40} color={colors.muted} />
          <P muted style={{ textAlign: 'center', marginTop: 10 }}>
            {t('progress.empty')}
          </P>
        </Card>
      ) : (
        <>
          <Section title={t('progress.byWeek')}>
            <Row gap={8} style={{ marginBottom: 14 }}>
              {(Object.keys(METRIC_LABEL) as Metric[]).map((m) => (
                <Chip key={m} label={t(METRIC_LABEL[m])} selected={metric === m} onPress={() => setMetric(m)} />
              ))}
            </Row>
            <Card>
              <BarChart data={weeklySeries(logs, 8, metric)} />
            </Card>
          </Section>

          <Section title={t('progress.rpeTitle')}>
            <Card>
              <BarChart data={rpeSeries} color={colors.accent} height={90} />
              <P muted style={{ fontSize: 12, marginTop: 6 }}>
                {t('progress.rpeHint')}
              </P>
            </Card>
          </Section>

          {records.length ? (
            <Section title={t('progress.records')}>
              {records.slice(0, 12).map((r) => (
                <Row key={r.exerciseId} style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                  <Ionicons name="trophy" size={18} color={colors.warning} />
                  <Text style={{ color: colors.text, flex: 1, fontWeight: '600' }}>{r.name}</Text>
                  <Text style={{ color: colors.warning, fontWeight: '800' }}>{r.text}</Text>
                </Row>
              ))}
            </Section>
          ) : null}

          <Section title={t('progress.history')}>
            {logs
              .slice()
              .reverse()
              .slice(0, 30)
              .map((l) => (
                <Card key={l.id} style={{ marginBottom: 8 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>{l.title}</Text>
                    <Text style={{ color: colors.muted }}>{formatDay(l.date)}</Text>
                  </Row>
                  <P muted style={{ marginTop: 4, fontSize: 13 }}>
                    {t('progress.logMeta', { min: l.durationMin, rpe: l.rpe, difficulty: DIFFICULTY_LABEL[l.difficulty] })}
                    {l.volumeKg ? ` · ${l.volumeKg} ${t('common.kg')}` : ''}
                  </P>
                  {l.comment ? <P style={{ marginTop: 4, fontSize: 13 }}>«{l.comment}»</P> : null}
                </Card>
              ))}
          </Section>
        </>
      )}
    </Screen>
  );
}

function StatCard({
  icon,
  value,
  label,
  color = colors.primary,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  value: string;
  label: string;
  color?: string;
}) {
  return (
    <Card style={{ flex: 1 }} accessible accessibilityLabel={`${value} ${label}`}>
      <Ionicons name={icon} size={20} color={color} />
      <Text style={{ color: colors.text, fontSize: 26, fontWeight: '800', marginTop: 6 }}>{value}</Text>
      <View>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
      </View>
    </Card>
  );
}
