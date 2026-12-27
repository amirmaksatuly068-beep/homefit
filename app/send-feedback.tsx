import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Chip, H1, Input, Label, P, Row, Screen, tap } from '../src/components/ui';
import { FEEDBACK_MAX } from '../src/domain/feedback';
import { useT } from '../src/i18n';
import { notify } from '../src/lib/dialog';
import { sendFeedback } from '../src/lib/feedback';
import { cloudEnabled } from '../src/lib/supabase';
import { colors } from '../src/theme';

/** Feedback about the app: stars, a few words, and permission to quote anonymously. */
export default function SendFeedback() {
  const { t } = useT();
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState('');
  const [canQuote, setCanQuote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const send = async () => {
    setBusy(true);
    const r = await sendFeedback({ rating, message, canQuote });
    setBusy(false);
    if (r === 'sent') setSent(true);
    else if (r === 'invalid') notify(t('fb.title'), t('fb.needStars'));
    else if (r === 'limit') notify(t('fb.failTitle'), t('fb.limit'));
    else notify(t('fb.failTitle'), t('fb.failText'));
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (sent) {
    return (
      <Screen>
        <View style={{ alignItems: 'center', marginTop: 40, gap: 12 }}>
          <Ionicons name="heart" size={56} color={colors.primary} />
          <H1 style={{ textAlign: 'center' }}>{t('fb.thanks')}</H1>
          <P muted style={{ textAlign: 'center' }}>
            {t('fb.thanksText')}
          </P>
          {canQuote ? (
            <Button
              title={t('rv.open')}
              icon="star-outline"
              style={{ marginTop: 12, alignSelf: 'stretch' }}
              onPress={() => router.replace('/reviews')}
            />
          ) : null}
          <Button title={t('common.back')} variant="secondary" style={{ marginTop: 12, alignSelf: 'stretch' }} onPress={back} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <H1>{t('fb.title')}</H1>
      <P muted style={{ marginTop: 6 }}>
        {t('fb.intro')}
      </P>

      <Card style={{ marginTop: 16 }}>
        <Label>{t('fb.rate')}</Label>
        <View accessibilityRole="radiogroup" accessibilityLabel={t('fb.rate')} style={{ flexDirection: 'row', gap: 6, marginTop: 4 }}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Pressable
              key={n}
              accessibilityRole="radio"
              aria-checked={rating === n}
              accessibilityLabel={t('fb.stars', { n })}
              hitSlop={6}
              onPress={() => {
                tap();
                setRating(n);
              }}
              style={{ padding: 4 }}
            >
              <Ionicons name={n <= rating ? 'star' : 'star-outline'} size={34} color={n <= rating ? colors.warning : colors.muted} />
            </Pressable>
          ))}
        </View>

        <Label style={{ marginTop: 16 }}>{t('fb.message')}</Label>
        <Input
          value={message}
          onChangeText={setMessage}
          placeholder={t('fb.placeholder')}
          multiline
          maxLength={FEEDBACK_MAX}
          accessibilityLabel={t('fb.message')}
          style={{ minHeight: 110, textAlignVertical: 'top' }}
        />
        <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'right', marginTop: 4 }}>
          {message.length}/{FEEDBACK_MAX}
        </Text>

        <Row style={{ marginTop: 10, justifyContent: 'space-between' }}>
          <Text style={{ color: colors.text, flex: 1 }}>{t('fb.quote')}</Text>
          <Chip label={canQuote ? t('fb.yes') : t('fb.no')} selected={canQuote} onPress={() => setCanQuote(!canQuote)} />
        </Row>
        <P muted style={{ fontSize: 12, marginTop: 6 }}>
          {t('fb.privacy')}
        </P>
      </Card>

      {!cloudEnabled ? (
        <P muted style={{ marginTop: 12 }}>
          {t('fb.offline')}
        </P>
      ) : null}
      <Button
        title={t('fb.send')}
        icon="send"
        style={{ marginTop: 16 }}
        loading={busy}
        disabled={busy || rating === 0 || !cloudEnabled}
        onPress={send}
      />
    </Screen>
  );
}
