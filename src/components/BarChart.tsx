import React from 'react';
import { Text, View } from 'react-native';
import { colors } from '../theme';

export function BarChart({
  data,
  height = 120,
  color = colors.primary,
  format = (v: number) => String(v),
}: {
  data: { label: string; value: number }[];
  height?: number;
  color?: string;
  format?: (v: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: height + 36 }}>
      {data.map((d, i) => (
        <View key={i} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}>
          <Text style={{ color: colors.muted, fontSize: 10, marginBottom: 2 }} numberOfLines={1}>
            {d.value ? format(d.value) : ''}
          </Text>
          <View
            style={{
              width: '100%',
              height: Math.max(3, (d.value / max) * height),
              backgroundColor: d.value ? color : colors.cardAlt,
              borderRadius: 6,
            }}
          />
          <Text style={{ color: colors.muted, fontSize: 10, marginTop: 4 }} numberOfLines={1}>
            {d.label}
          </Text>
        </View>
      ))}
    </View>
  );
}
