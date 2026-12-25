import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { confirmAction } from '../../src/lib/dialog';
import { Badge, Button, Card, H1, Label, P, Row, Screen, Section } from '../../src/components/ui';
import { MEDICAL_DISCLAIMER } from '../../src/domain/safety';
import { GOAL_LABEL, HEALTH_LABEL, LEVEL_LABEL } from '../../src/i18n/ru';
import { cloudEnabled } from '../../src/lib/supabase';
import { plural } from '../../src/lib/utils';
import { useAppStore } from '../../src/store/useAppStore';
import { colors } from '../../src/theme';

export default function ProfileScreen() {
  const profile = useAppStore((s) => s.profile);
  const resetAll = useAppStore((s) => s.resetAll);
  if (!profile) return null;
  const eq = profile.equipment;
  const eqText = [
    eq.kettlebells.length ? `Гири: ${[...eq.kettlebells].sort((a, b) => a - b).join(', ')} кг` : null,
    eq.dumbbells.length ? `Гантели: ${[...eq.dumbbells].sort((a, b) => a - b).join(', ')} кг` : null,
    eq.pullupBar ? 'Турник' : null,
    eq.dipBars ? 'Брусья' : null,
  ].filter(Boolean);

  return (
    <Screen>
      <Row style={{ justifyContent: 'space-between' }}>
        <H1>{profile.name}</H1>
        <Badge text={LEVEL_LABEL[profile.level]} />
      </Row>

      <Card style={{ marginTop: 16 }}>
        <Label>Цели</Label>
        <P>{profile.goals.map((g) => GOAL_LABEL[g]).join(', ')}</P>
        <Label style={{ marginTop: 12 }}>Расписание</Label>
        <P>
          {profile.daysPerWeek} {plural(profile.daysPerWeek, 'тренировка', 'тренировки', 'тренировок')} в неделю по{' '}
          {profile.minutesPerSession} мин
        </P>
        <Label style={{ marginTop: 12 }}>Инвентарь</Label>
        <P>{eqText.length ? eqText.join(' · ') : 'Только свой вес'}</P>
        <Label style={{ marginTop: 12 }}>Ограничения по здоровью</Label>
        <P>{profile.healthAreas.length ? profile.healthAreas.map((h) => HEALTH_LABEL[h]).join(', ') : 'Нет'}</P>
        {profile.healthNotes ? <P muted>{profile.healthNotes}</P> : null}
        <Button
          title="Изменить анкету"
          variant="secondary"
          icon="create-outline"
          style={{ marginTop: 16 }}
          onPress={() => router.push('/onboarding?edit=1')}
        />
      </Card>

      <Section title="ИИ-тренер и облако">
        <Card>
          <Row>
            <Ionicons name={cloudEnabled ? 'cloud-done' : 'cloud-offline'} size={22} color={cloudEnabled ? colors.success : colors.muted} />
            <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }}>
              {cloudEnabled ? 'Подключено: ИИ-тренер активен' : 'Офлайн-режим'}
            </Text>
          </Row>
          <P muted style={{ marginTop: 6 }}>
            {cloudEnabled
              ? 'План, адаптацию, чат и разбор тренировок делает ИИ (Gemini). Данные синхронизируются с облаком.'
              : 'Все данные хранятся на телефоне, план строит встроенный алгоритм. Чтобы включить ИИ-тренера, запусти на компьютере «Пульт HomeFit» и пройди шаги подключения.'}
          </P>
          {cloudEnabled ? (
            <Button
              title="Аккаунт и синхронизация"
              variant="ghost"
              icon="person-circle-outline"
              style={{ marginTop: 12 }}
              onPress={() => router.push('/account')}
            />
          ) : null}
        </Card>
      </Section>

      <Section title="Важно">
        <P muted>{MEDICAL_DISCLAIMER}</P>
      </Section>

      <View style={{ marginTop: 24 }}>
        <Button
          title="Сбросить все данные"
          variant="ghost"
          icon="trash-outline"
          onPress={() =>
            confirmAction('Сбросить всё?', 'Профиль, план и история будут удалены с этого устройства.', 'Удалить', () => {
              resetAll();
              router.replace('/onboarding');
            })
          }
        />
        <P muted style={{ textAlign: 'center', marginTop: 16, fontSize: 12 }}>
          HomeFit v{Constants.expoConfig?.version ?? '1.0.0'}
        </P>
      </View>
    </Screen>
  );
}
