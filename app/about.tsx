import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Image, Linking, Platform, ScrollView, Text, View } from 'react-native';
import { Button, Card, H1, H2, P, Row, Screen } from '../src/components/ui';
import { Key, useT } from '../src/i18n';
import { APK_READY, APK_URL, PRIVACY_URL, REPO_URL } from '../src/lib/links';
import { medicalDisclaimer } from '../src/domain/safety';
import { useAppStore } from '../src/store/useAppStore';
import { colors } from '../src/theme';

type Icon = React.ComponentProps<typeof Ionicons>['name'];

const FEATURES: [Icon, Key, Key][] = [
  ['sparkles', 'about.f1', 'about.f1t'],
  ['pulse', 'about.f2', 'about.f2t'],
  ['shield-checkmark', 'about.f3', 'about.f3t'],
  ['construct', 'about.f4', 'about.f4t'],
  ['logo-youtube', 'about.f5', 'about.f5t'],
  ['trophy', 'about.f6', 'about.f6t'],
  ['phone-portrait', 'about.f7', 'about.f7t'],
  ['lock-closed', 'about.f8', 'about.f8t'],
];

const SAFETY: Key[] = ['about.s1', 'about.s2', 'about.s3'];

const SCREENS = [
  { src: require('../assets/screens/today.jpg'), label: 'about.shotToday' as Key },
  { src: require('../assets/screens/coach.jpg'), label: 'about.shotCoach' as Key },
  { src: require('../assets/screens/progress.jpg'), label: 'about.shotProgress' as Key },
];

/** Landing page: what HomeFit is, screenshots, how the AI is kept safe, links to the app and the code. */
export default function About() {
  const { t } = useT();
  const hasProfile = useAppStore((s) => !!s.profile);
  const open = () => router.replace(hasProfile ? '/today' : '/onboarding');
  const link = (url: string) => () => void Linking.openURL(url);

  return (
    <Screen>
      <View style={{ alignItems: 'center', marginTop: 12 }}>
        <View
          style={{
            width: 72,
            height: 72,
            borderRadius: 20,
            backgroundColor: colors.primary,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name="barbell" size={40} color={colors.bg} />
        </View>
        <H1 style={{ marginTop: 14, fontSize: 34, textAlign: 'center' }}>HomeFit</H1>
        <P style={{ textAlign: 'center', fontSize: 18, marginTop: 6 }}>{t('about.tagline')}</P>
        <P muted style={{ textAlign: 'center', marginTop: 8 }}>
          {t('about.lead')}
        </P>
      </View>

      <Button title={hasProfile ? t('about.continue') : t('about.start')} icon="play" style={{ marginTop: 20 }} onPress={open} />
      <Row gap={8} style={{ marginTop: 8 }}>
        <View style={{ flex: 1 }}>
          <Button title="GitHub" icon="logo-github" variant="secondary" onPress={link(REPO_URL)} />
        </View>
        {APK_READY && Platform.OS === 'web' ? (
          <View style={{ flex: 1 }}>
            <Button title={t('about.android')} icon="logo-android" variant="secondary" onPress={link(APK_URL)} />
          </View>
        ) : null}
      </Row>
      <P muted style={{ textAlign: 'center', fontSize: 13, marginTop: 8 }}>
        {t('about.free')}
      </P>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 24 }} contentContainerStyle={{ gap: 12 }}>
        {SCREENS.map((s) => (
          // focusable: the horizontal strip can be scrolled with the keyboard (WCAG scrollable-region-focusable)
          <View key={s.label} focusable style={{ alignItems: 'center' }}>
            <Image
              source={s.src}
              accessibilityLabel={t(s.label)}
              style={{ width: 180, height: 390, borderRadius: 18, borderWidth: 1, borderColor: colors.border }}
              resizeMode="cover"
            />
            <Text style={{ color: colors.muted, fontSize: 13, marginTop: 6 }}>{t(s.label)}</Text>
          </View>
        ))}
      </ScrollView>

      <H2 style={{ marginTop: 28 }}>{t('about.featuresTitle')}</H2>
      <View style={{ gap: 10, marginTop: 12 }}>
        {FEATURES.map(([icon, title, text]) => (
          <Card key={title} accessible accessibilityLabel={`${t(title)}. ${t(text)}`}>
            <Row gap={12} style={{ alignItems: 'flex-start' }}>
              <Ionicons name={icon} size={24} color={colors.primary} style={{ marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{t(title)}</Text>
                <P muted style={{ marginTop: 4 }}>
                  {t(text)}
                </P>
              </View>
            </Row>
          </Card>
        ))}
      </View>

      <H2 style={{ marginTop: 28 }}>{t('about.safetyTitle')}</H2>
      <P muted style={{ marginTop: 6 }}>
        {t('about.safetyLead')}
      </P>
      <View style={{ gap: 10, marginTop: 12 }}>
        {SAFETY.map((k, i) => (
          <Row key={k} gap={12} style={{ alignItems: 'flex-start' }}>
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: colors.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text style={{ color: colors.bg, fontWeight: '800' }}>{i + 1}</Text>
            </View>
            <P style={{ flex: 1 }}>{t(k)}</P>
          </Row>
        ))}
      </View>

      <H2 style={{ marginTop: 28 }}>{t('about.privacyTitle')}</H2>
      <P muted style={{ marginTop: 6 }}>
        {t('about.privacyText')}
      </P>
      <Button
        title={t('about.privacyLink')}
        variant="ghost"
        icon="document-text-outline"
        style={{ marginTop: 8 }}
        onPress={link(PRIVACY_URL)}
      />

      <H2 style={{ marginTop: 28 }}>{t('about.techTitle')}</H2>
      <P muted style={{ marginTop: 6 }}>
        {t('about.techText')}
      </P>

      <Card style={{ marginTop: 28 }}>
        <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{t('about.feedbackTitle')}</Text>
        <P muted style={{ marginTop: 4 }}>
          {t('about.feedbackText')}
        </P>
        <Button
          title={t('fb.open')}
          icon="chatbubble-ellipses-outline"
          variant="secondary"
          style={{ marginTop: 12 }}
          onPress={() => router.push('/send-feedback')}
        />
        <Button title={t('rv.open')} icon="star-outline" variant="ghost" style={{ marginTop: 8 }} onPress={() => router.push('/reviews')} />
      </Card>

      <P muted style={{ fontSize: 12, marginTop: 24, textAlign: 'center' }}>
        {medicalDisclaimer()}
      </P>
      <P muted style={{ fontSize: 12, marginTop: 8, marginBottom: 16, textAlign: 'center' }}>
        {t('about.footer')}
      </P>
    </Screen>
  );
}
