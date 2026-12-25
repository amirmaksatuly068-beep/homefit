import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EQUIPMENT_ICON } from '../../src/components/ExerciseList';
import { Badge, Chip, H1, Input, Row } from '../../src/components/ui';
import { listExercises } from '../../src/domain/exercises';
import { hasEquipment } from '../../src/domain/safety';
import { Category, EquipmentType } from '../../src/domain/types';
import { CATEGORY_LABEL, EQUIPMENT_LABEL, LEVEL_LABEL, MUSCLE_LABEL, useT } from '../../src/i18n';
import { useAppStore } from '../../src/store/useAppStore';
import { colors, radius } from '../../src/theme';

const EQ: EquipmentType[] = ['kettlebell', 'dumbbell', 'pullup_bar', 'dip_bars', 'bodyweight'];
const CATS: Category[] = ['push', 'pull', 'legs', 'core', 'full', 'skill'];

export default function Exercises() {
  const { t, lang } = useT();
  const profile = useAppStore((s) => s.profile);
  const [q, setQ] = useState('');
  const [eq, setEq] = useState<EquipmentType | null>(null);
  const [cat, setCat] = useState<Category | null>(null);
  const [mine, setMine] = useState(false);

  const list = useMemo(
    () =>
      listExercises(lang).filter(
        (e) =>
          (!q || e.name.toLowerCase().includes(q.toLowerCase())) &&
          (!eq || e.equipment === eq) &&
          (!cat || e.category === cat) &&
          (!mine || !profile || hasEquipment(e, profile.equipment)),
      ),
    [q, eq, cat, mine, profile, lang],
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        ListHeaderComponent={
          <View style={{ marginBottom: 12 }}>
            <H1>{t('ex.title')}</H1>
            <Input
              value={q}
              onChangeText={setQ}
              placeholder={t('ex.search')}
              accessibilityLabel={t('ex.search')}
              style={{ marginTop: 14 }}
            />
            <Row gap={8} style={{ flexWrap: 'wrap', marginTop: 12 }}>
              <Chip label={t('ex.mine')} selected={mine} onPress={() => setMine(!mine)} color={colors.info} />
              {EQ.map((x) => (
                <Chip key={x} label={EQUIPMENT_LABEL[x]} selected={eq === x} onPress={() => setEq(eq === x ? null : x)} />
              ))}
            </Row>
            <Row gap={8} style={{ flexWrap: 'wrap', marginTop: 8 }}>
              {CATS.map((x) => (
                <Chip
                  key={x}
                  label={CATEGORY_LABEL[x]}
                  selected={cat === x}
                  onPress={() => setCat(cat === x ? null : x)}
                  color={colors.accent}
                />
              ))}
            </Row>
          </View>
        }
        ListEmptyComponent={<Text style={{ color: colors.muted, textAlign: 'center', marginTop: 30 }}>{t('ex.empty')}</Text>}
        renderItem={({ item: e }) => (
          <Pressable
            onPress={() => router.push(`/exercise/${e.id}`)}
            accessibilityRole="button"
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              padding: 12,
              marginBottom: 8,
              borderRadius: radius.md,
              backgroundColor: colors.card,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                backgroundColor: colors.cardAlt,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={EQUIPMENT_ICON[e.equipment]} size={22} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700', fontSize: 15 }}>{e.name}</Text>
              <Text style={{ color: colors.muted, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                {e.muscles.map((m) => MUSCLE_LABEL[m]).join(', ')}
              </Text>
            </View>
            <Badge
              text={LEVEL_LABEL[e.level]}
              color={e.level === 'beginner' ? colors.success : e.level === 'intermediate' ? colors.warning : colors.danger}
            />
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}
