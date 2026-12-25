import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { getExercise } from '../domain/exercises';
import { EquipmentType, PlannedExercise } from '../domain/types';
import { t } from '../i18n/core';
import { colors } from '../theme';

export const EQUIPMENT_ICON: Record<EquipmentType, keyof typeof Ionicons.glyphMap> = {
  kettlebell: 'barbell',
  dumbbell: 'barbell-outline',
  pullup_bar: 'git-commit-outline',
  dip_bars: 'pause-outline',
  bodyweight: 'body-outline',
};

export function prescriptionText(pe: PlannedExercise): string {
  const amount = pe.seconds != null ? `${pe.seconds} ${t('common.sec')}` : `${pe.reps ?? '-'}`;
  const w = pe.weightKg != null ? ` · ${pe.weightKg} ${t('common.kg')}` : '';
  return `${pe.sets} × ${amount}${w}`;
}

export function ExerciseList({ items }: { items: PlannedExercise[] }) {
  return (
    <View style={{ gap: 2 }}>
      {items.map((pe, i) => {
        const ex = getExercise(pe.exerciseId);
        if (!ex) return null;
        return (
          <Pressable
            key={pe.exerciseId + i}
            onPress={() => router.push(`/exercise/${ex.id}`)}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, gap: 12 }}
          >
            <View
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                backgroundColor: colors.cardAlt,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Ionicons name={EQUIPMENT_ICON[ex.equipment]} size={20} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>{ex.name}</Text>
              {pe.note ? <Text style={{ color: colors.accent, fontSize: 12, marginTop: 2 }}>{pe.note}</Text> : null}
            </View>
            <Text style={{ color: colors.muted, fontSize: 14, fontWeight: '600' }}>{prescriptionText(pe)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
