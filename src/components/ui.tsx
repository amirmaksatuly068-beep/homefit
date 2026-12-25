import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { t } from '../i18n/core';
import { colors, getThemeVersion, radius, space } from '../theme';

export function tap() {
  Haptics.selectionAsync().catch(() => {});
}

export function Screen({
  children,
  scroll = true,
  edges = ['top'],
  footer,
}: {
  children: React.ReactNode;
  scroll?: boolean;
  edges?: ('top' | 'bottom')[];
  footer?: React.ReactNode;
}) {
  return (
    <SafeAreaView style={styles.screen} edges={edges}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.scroll, { flex: 1 }]}>{children}</View>
      )}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function H1({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text accessibilityRole="header" style={[styles.h1, style]}>
      {children}
    </Text>
  );
}
export function H2({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Text accessibilityRole="header" style={[styles.h2, style]}>
      {children}
    </Text>
  );
}
export function P({ children, style, muted }: { children: React.ReactNode; style?: StyleProp<TextStyle>; muted?: boolean }) {
  return <Text style={[styles.p, muted && { color: colors.muted }, style]}>{children}</Text>;
}
export function Label({ children, style }: { children: React.ReactNode; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.label, style]}>{children}</Text>;
}

export function Card({
  children,
  style,
  onPress,
  accessible,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  /** Озвучивать карточку целиком (одной фразой). */
  accessible?: boolean;
  accessibilityLabel?: string;
}) {
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [styles.card, pressed && { opacity: 0.8 }, style]}
      >
        {children}
      </Pressable>
    );
  }
  return (
    <View style={[styles.card, style]} accessible={accessible} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}

export function Row({ children, style, gap = 8 }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({
  title,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: BtnVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const bg = { primary: colors.primary, secondary: colors.cardAlt, ghost: 'transparent', danger: colors.danger }[variant];
  // На красной кнопке тёмный текст: у белого контраст 3.2:1, ниже нормы WCAG AA
  const fg = variant === 'primary' || variant === 'danger' ? colors.primaryText : colors.text;
  return (
    <Pressable
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      aria-busy={!!loading}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, opacity: disabled ? 0.4 : pressed ? 0.85 : 1 },
        variant === 'ghost' && { borderWidth: 1, borderColor: colors.border },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Row gap={8} style={{ justifyContent: 'center' }}>
          {icon ? <Ionicons name={icon} size={20} color={fg} /> : null}
          <Text style={[styles.btnText, { color: fg }]}>{title}</Text>
        </Row>
      )}
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  color = colors.primary,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  color?: string;
}) {
  return (
    <Pressable
      // Переключатель — checkbox с отметкой; просто кнопка — button
      accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
      aria-checked={selected}
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={[styles.chip, selected && { backgroundColor: color, borderColor: color }]}
    >
      <Text style={[styles.chipText, selected && { color: colors.primaryText }]}>{label}</Text>
    </Pressable>
  );
}

export function ChoiceCard({
  title,
  subtitle,
  selected,
  onPress,
  icon,
}: {
  title: string;
  subtitle?: string;
  selected?: boolean;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={!!selected}
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      onPress={() => {
        tap();
        onPress();
      }}
      style={[styles.card, { borderWidth: 2, borderColor: selected ? colors.primary : colors.border, marginBottom: 10 }]}
    >
      <Row gap={12}>
        {icon ? <Ionicons name={icon} size={26} color={selected ? colors.primary : colors.muted} /> : null}
        <View style={{ flex: 1 }}>
          <Text style={styles.h3}>{title}</Text>
          {subtitle ? (
            <P muted style={{ marginTop: 2 }}>
              {subtitle}
            </P>
          ) : null}
        </View>
        {selected ? <Ionicons name="checkmark-circle" size={24} color={colors.primary} /> : null}
      </Row>
    </Pressable>
  );
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  suffix,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  /** Что меняем (для экранного диктора): «Подходы», «Вес, кг». */
  label?: string;
}) {
  const name = label ? `${label}: ` : '';
  return (
    <Row gap={12}>
      <Pressable
        style={styles.stepBtn}
        accessibilityRole="button"
        accessibilityLabel={name + t('common.decrease')}
        onPress={() => {
          tap();
          onChange(Math.max(min, +(value - step).toFixed(2)));
        }}
      >
        <Ionicons name="remove" size={22} color={colors.text} />
      </Pressable>
      <Text style={styles.stepValue} accessibilityLiveRegion="polite" accessibilityLabel={`${name}${value}${suffix ? ' ' + suffix : ''}`}>
        {value}
        {suffix ? <Text style={{ fontSize: 14, color: colors.muted }}> {suffix}</Text> : null}
      </Text>
      <Pressable
        style={styles.stepBtn}
        accessibilityRole="button"
        accessibilityLabel={name + t('common.increase')}
        onPress={() => {
          tap();
          onChange(Math.min(max, +(value + step).toFixed(2)));
        }}
      >
        <Ionicons name="add" size={22} color={colors.text} />
      </Pressable>
    </Row>
  );
}

export function Scale({
  value,
  onChange,
  from = 1,
  to = 5,
  labels,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  from?: number;
  to?: number;
  labels?: [string, string];
  /** Вопрос шкалы для экранного диктора. */
  label?: string;
}) {
  const items = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  return (
    <View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={label}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}
      >
        {items.map((n) => (
          <Pressable
            key={n}
            accessibilityRole="radio"
            aria-checked={value === n}
            accessibilityLabel={labels && n === from ? `${n} (${labels[0]})` : labels && n === to ? `${n} (${labels[1]})` : String(n)}
            onPress={() => {
              tap();
              onChange(n);
            }}
            style={[styles.scaleItem, value === n && { backgroundColor: colors.primary, borderColor: colors.primary }]}
          >
            <Text style={[styles.scaleText, value === n && { color: colors.primaryText }]}>{n}</Text>
          </Pressable>
        ))}
      </View>
      {labels ? (
        <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
          <Text style={styles.small}>{labels[0]}</Text>
          <Text style={styles.small}>{labels[1]}</Text>
        </Row>
      ) : null}
    </View>
  );
}

export function Input(props: TextInputProps) {
  return <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, props.style]} />;
}

export function Badge({ text, color = colors.primary }: { text: string; color?: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: color + '22', borderColor: color + '66' }]}>
      <Text style={[styles.badgeText, { color }]}>{text}</Text>
    </View>
  );
}

export function ProgressBar({ value, color = colors.primary, label }: { value: number; color?: string; label?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <View
      style={styles.progressTrack}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
    >
      <View style={[styles.progressFill, { width: `${Math.max(0, Math.min(1, value)) * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

export function Section({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={{ marginTop: space(6) }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space(3) }}>
        <H2>{title}</H2>
        {right}
      </Row>
      {children}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg },
    scroll: { padding: space(5), paddingBottom: space(10) },
    footer: { padding: space(4), borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.bg },
    h1: { color: colors.text, fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
    h2: { color: colors.text, fontSize: 20, fontWeight: '700' },
    h3: { color: colors.text, fontSize: 17, fontWeight: '700' },
    p: { color: colors.text, fontSize: 15, lineHeight: 21 },
    label: { color: colors.muted, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 8 },
    small: { color: colors.muted, fontSize: 12 },
    card: { backgroundColor: colors.card, borderRadius: radius.lg, padding: space(4), borderWidth: 1, borderColor: colors.border },
    btn: { height: 54, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
    btnText: { fontSize: 16, fontWeight: '700' },
    chip: {
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    chipText: { color: colors.text, fontSize: 14, fontWeight: '600' },
    stepBtn: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.cardAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepValue: { color: colors.text, fontSize: 22, fontWeight: '800', minWidth: 60, textAlign: 'center' },
    scaleItem: {
      width: 44,
      height: 44,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    scaleText: { color: colors.text, fontSize: 16, fontWeight: '700' },
    input: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      color: colors.text,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 16,
    },
    badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1, alignSelf: 'flex-start' },
    badgeText: { fontSize: 12, fontWeight: '700' },
    progressTrack: { height: 8, borderRadius: 4, backgroundColor: colors.cardAlt, overflow: 'hidden' },
    progressFill: { height: '100%', borderRadius: 4 },
  });

type Styles = ReturnType<typeof makeStyles>;
let built: { version: number; styles: Styles } | null = null;

/** Styles for the current theme: rebuilt after a theme switch (colors are read when they are built). */
export const styles = new Proxy({} as Styles, {
  get(_, key: string) {
    const v = getThemeVersion();
    if (!built || built.version !== v) built = { version: v, styles: makeStyles() };
    return built.styles[key as keyof Styles];
  },
});
