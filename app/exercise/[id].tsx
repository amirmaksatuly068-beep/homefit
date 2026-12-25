import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { VideoList } from '../../src/components/coach';
import { EQUIPMENT_ICON, prescriptionText } from '../../src/components/ExerciseList';
import { TechniqueSheet, VariantDetails } from '../../src/components/TechniqueSheet';
import { Badge, Button, Card, H1, Label, P, Row, Screen } from '../../src/components/ui';
import { VideoLink } from '../../src/domain/coach';
import { findVideos } from '../../src/lib/ai';
import { getExercise } from '../../src/domain/exercises';
import { personalRecords } from '../../src/domain/stats';
import { CATEGORY_LABEL, EQUIPMENT_LABEL, HEALTH_LABEL, LEVEL_LABEL, MUSCLE_LABEL, useT } from '../../src/i18n';
import { useAppStore } from '../../src/store/useAppStore';
import { colors } from '../../src/theme';

export default function ExerciseDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, lang } = useT();
  const ex = getExercise(id, lang);
  const profile = useAppStore((s) => s.profile);
  const logs = useAppStore((s) => s.logs);
  const [videos, setVideos] = useState<VideoLink[] | null>(null);
  const [loadingVideos, setLoadingVideos] = useState(false);
  const [sheet, setSheet] = useState(false);
  const myVariant = useAppStore((s) => (id ? s.techniqueNotes[id] : undefined));
  const setTechniqueNote = useAppStore((s) => s.setTechniqueNote);
  if (!ex) return null;

  const conflicts = ex.contraindications.filter((c) => profile?.healthAreas.includes(c));
  const record = personalRecords(logs).find((r) => r.exerciseId === ex.id);
  const easier = ex.easier ? getExercise(ex.easier) : undefined;
  const harder = ex.harder ? getExercise(ex.harder) : undefined;

  return (
    <Screen edges={['bottom']}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          height: 160,
          borderRadius: 20,
          backgroundColor: colors.card,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 16,
        }}
      >
        <Ionicons name={EQUIPMENT_ICON[ex.equipment]} size={72} color={colors.primary} />
      </View>
      <H1 style={{ fontSize: 26 }}>{ex.name}</H1>
      <Row gap={6} style={{ flexWrap: 'wrap', marginTop: 10 }}>
        <Badge text={EQUIPMENT_LABEL[ex.equipment]} color={colors.info} />
        <Badge text={CATEGORY_LABEL[ex.category]} color={colors.accent} />
        <Badge text={LEVEL_LABEL[ex.level]} color={colors.primary} />
      </Row>
      <P muted style={{ marginTop: 10 }}>
        {t('ex.muscles', { list: ex.muscles.map((m) => MUSCLE_LABEL[m]).join(', ') })}
      </P>

      {conflicts.length ? (
        <Card style={{ marginTop: 14, borderColor: colors.danger }}>
          <Text style={{ color: colors.danger, fontWeight: '700' }}>
            {t('ex.conflict', { list: conflicts.map((c) => HEALTH_LABEL[c]).join(', ') })}
          </Text>
        </Card>
      ) : null}

      {record ? (
        <Card style={{ marginTop: 14 }}>
          <Row>
            <Ionicons name="trophy" size={20} color={colors.warning} />
            <P>
              {t('ex.record')}
              <Text style={{ fontWeight: '800', color: colors.warning }}>{record.text}</Text>
            </P>
          </Row>
        </Card>
      ) : null}

      <P style={{ marginTop: 16 }}>{ex.description}</P>

      {myVariant ? (
        <Card style={{ marginTop: 16, borderColor: colors.primary }}>
          <Row style={{ marginBottom: 4 }}>
            <Ionicons name="sparkles" size={18} color={colors.primary} />
            <Text style={{ color: colors.primary, fontWeight: '700', flex: 1 }}>{t('ex.myVariant')}</Text>
            <Pressable onPress={() => setTechniqueNote(ex.id, null)} hitSlop={8} accessibilityRole="button">
              <Text style={{ color: colors.muted, fontSize: 13 }}>{t('ex.removeVariant')}</Text>
            </Pressable>
          </Row>
          <Text style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>{myVariant.variantName}</Text>
          <P muted style={{ marginTop: 2 }}>
            {prescriptionText(myVariant.prescription)}
          </P>
          <VariantDetails v={myVariant} />
          {myVariant.videos?.length ? <VideoList videos={myVariant.videos} /> : null}
        </Card>
      ) : null}

      <Button title={t('ex.adapt')} icon="options-outline" style={{ marginTop: 16 }} onPress={() => setSheet(true)} />
      <P muted style={{ fontSize: 12, marginTop: 6 }}>
        {t('ex.adaptHint')}
      </P>
      {sheet ? <TechniqueSheet exerciseId={ex.id} visible onClose={() => setSheet(false)} /> : null}

      <Button
        title={videos ? t('ex.videos') : t('ex.showVideos')}
        icon="logo-youtube"
        variant="secondary"
        loading={loadingVideos}
        style={{ marginTop: 16 }}
        onPress={async () => {
          setLoadingVideos(true);
          setVideos(await findVideos(ex.id));
          setLoadingVideos(false);
        }}
      />
      {videos ? <VideoList videos={videos} /> : null}

      <Label style={{ marginTop: 20 }}>{t('ex.technique')}</Label>
      {ex.steps.map((s, i) => (
        <Row key={i} gap={12} style={{ alignItems: 'flex-start', marginBottom: 10 }}>
          <View
            style={{
              width: 26,
              height: 26,
              borderRadius: 13,
              backgroundColor: colors.primary,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: colors.primaryText, fontWeight: '800' }}>{i + 1}</Text>
          </View>
          <P style={{ flex: 1 }}>{s}</P>
        </Row>
      ))}

      {ex.tips?.length ? (
        <>
          <Label style={{ marginTop: 12 }}>{t('ex.tips')}</Label>
          {ex.tips.map((tip, i) => (
            <P key={i} style={{ marginBottom: 6 }}>
              • {tip}
            </P>
          ))}
        </>
      ) : null}

      {easier || harder ? (
        <>
          <Label style={{ marginTop: 16 }}>{t('ex.progression')}</Label>
          {easier ? (
            <Card style={{ marginBottom: 8 }} onPress={() => router.push(`/exercise/${easier.id}`)}>
              <Row>
                <Ionicons name="arrow-down-circle" size={22} color={colors.success} />
                <P style={{ flex: 1 }}>{t('ex.easier', { name: easier.name })}</P>
              </Row>
            </Card>
          ) : null}
          {harder ? (
            <Card onPress={() => router.push(`/exercise/${harder.id}`)}>
              <Row>
                <Ionicons name="arrow-up-circle" size={22} color={colors.accent} />
                <P style={{ flex: 1 }}>{t('ex.harder', { name: harder.name })}</P>
              </Row>
            </Card>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
