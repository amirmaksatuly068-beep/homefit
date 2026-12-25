import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useNow } from '../lib/useNow';
import { useT } from '../i18n';
import { colors, radius } from '../theme';

/** Плашка таймера отдыха. endAt — момент окончания (ms). */
export function RestTimer({ endAt, onDone, onAdd }: { endAt: number; onDone: () => void; onAdd: (sec: number) => void }) {
  const now = useNow(250);
  const { t } = useT();
  const left = Math.max(0, Math.ceil((endAt - now) / 1000));
  useEffect(() => {
    if (left === 0) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      onDone();
    }
  }, [left === 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, '0');
  return (
    <View
      style={{
        backgroundColor: colors.cardAlt,
        borderRadius: radius.lg,
        padding: 14,
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: 1,
        borderColor: colors.primary,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600' }}>{t('rest.title')}</Text>
        <Text
          style={{ color: colors.primary, fontSize: 32, fontWeight: '800', fontVariant: ['tabular-nums'] }}
          accessibilityLabel={`${t('rest.title')} ${mm}:${ss}`}
        >
          {mm}:{ss}
        </Text>
      </View>
      <Pressable
        onPress={() => onAdd(15)}
        style={{ padding: 10, marginRight: 6 }}
        accessibilityRole="button"
        accessibilityLabel={t('rest.addLabel')}
      >
        <Text style={{ color: colors.text, fontWeight: '700' }}>{t('rest.add')}</Text>
      </Pressable>
      <Pressable
        onPress={onDone}
        accessibilityRole="button"
        style={{ backgroundColor: colors.primary, paddingHorizontal: 16, paddingVertical: 10, borderRadius: radius.md }}
      >
        <Text style={{ color: colors.primaryText, fontWeight: '800' }}>{t('rest.next')}</Text>
      </Pressable>
    </View>
  );
}
