import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button, Card, H1, P, Row, Screen } from '../src/components/ui';
import { useT } from '../src/i18n';
import { averageRating, fetchReviews, Review } from '../src/lib/reviews';
import { colors } from '../src/theme';

function Stars({ n, size = 16 }: { n: number; size?: number }) {
  return (
    <View style={{ flexDirection: 'row' }} accessible accessibilityLabel={`${n}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons key={i} name={i <= n ? 'star' : 'star-outline'} size={size} color={i <= n ? colors.warning : colors.muted} />
      ))}
    </View>
  );
}

/** Everyone's reviews: only those whose authors agreed to show them, without names. */
export default function Reviews() {
  const { t } = useT();
  const [list, setList] = useState<Review[] | null | undefined>(undefined);

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    void fetchReviews().then((r) => {
      if (alive) setList(r);
    });
    return () => {
      alive = false;
    };
  }, [attempt]);
  const load = useCallback(() => {
    setList(undefined);
    setAttempt((n) => n + 1);
  }, []);

  return (
    <Screen>
      <H1>{t('rv.title')}</H1>
      <P muted style={{ marginTop: 6 }}>
        {t('rv.intro')}
      </P>

      {list === undefined ? <ActivityIndicator style={{ marginTop: 32 }} color={colors.primary} /> : null}

      {list === null ? (
        <Card style={{ marginTop: 16 }}>
          <P>{t('rv.failed')}</P>
          <Button title={t('rv.retry')} variant="secondary" icon="refresh" style={{ marginTop: 10 }} onPress={load} />
        </Card>
      ) : null}

      {list && list.length > 0 ? (
        <Row style={{ marginTop: 16, alignItems: 'center' }}>
          <Text style={{ color: colors.text, fontSize: 32, fontWeight: '800' }}>{averageRating(list).toString()}</Text>
          <View style={{ gap: 2 }}>
            <Stars n={Math.round(averageRating(list))} size={18} />
            <Text style={{ color: colors.muted, fontSize: 12 }}>{t('rv.count', { n: list.length })}</Text>
          </View>
        </Row>
      ) : null}

      {list && list.length === 0 ? (
        <Card style={{ marginTop: 16 }}>
          <P>{t('rv.empty')}</P>
        </Card>
      ) : null}

      {list?.map((r) => (
        <Card key={r.id} style={{ marginTop: 12 }}>
          <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <Stars n={r.rating} />
            <Text style={{ color: colors.muted, fontSize: 12 }}>{r.createdAt ? r.createdAt.slice(0, 10) : ''}</Text>
          </Row>
          <Text selectable style={{ color: colors.text, marginTop: 8, lineHeight: 21 }}>
            {r.message}
          </Text>
        </Card>
      ))}

      <Button
        title={t('fb.open')}
        icon="chatbubble-ellipses-outline"
        style={{ marginTop: 20, marginBottom: 16 }}
        onPress={() => router.push('/send-feedback')}
      />
    </Screen>
  );
}
