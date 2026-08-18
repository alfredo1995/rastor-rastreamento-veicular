import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ViewStyle } from 'react-native';
import { colors, radius, spacing } from '../theme';

export type StatusVariant = 'ativo' | 'inativo' | 'suspenso' | 'cancelado' | 'inadimplente' | 'pendente' | 'pago' | 'concluida' | 'aberta' | string | undefined;

export function ListItem({
  title,
  subtitle,
  avatarLetter,
  avatarColor = colors.blue,
  status,
  rightLabel,
  onPress,
  style,
}: {
  title: string;
  subtitle?: string;
  avatarLetter?: string;
  avatarColor?: string;
  status?: StatusVariant;
  rightLabel?: string;
  onPress?: () => void;
  style?: ViewStyle;
}) {
  const initials = avatarLetter ?? title.split(/\s+/).slice(0, 2).map(p => p[0]).join('').toUpperCase();
  const Wrapper: any = onPress ? TouchableOpacity : View;
  return (
    <Wrapper style={[styles.row, style]} onPress={onPress} activeOpacity={0.7}>
      <View style={[styles.avatar, { backgroundColor: avatarColor }]}>
        <Text style={styles.avatarText}>{initials}</Text>
      </View>
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text> : null}
      </View>
      <View style={styles.right}>
        {status ? <StatusBadge status={status} /> : null}
        {rightLabel ? <Text style={styles.rightLabel}>{rightLabel}</Text> : null}
        {onPress ? <Text style={styles.chevron}>›</Text> : null}
      </View>
    </Wrapper>
  );
}

function StatusBadge({ status }: { status: StatusVariant }) {
  if (!status) return null;
  const colorMap: Record<string, string> = {
    ativo: colors.green,
    pago: colors.green,
    concluida: colors.green,
    inativo: colors.textTertiary,
    suspenso: colors.orange,
    pendente: colors.orange,
    aberta: colors.blue,
    cancelado: colors.red,
    inadimplente: colors.red,
  };
  const c = colorMap[String(status).toLowerCase()] ?? colors.blue;
  return (
    <View style={[styles.badge, { backgroundColor: c + '22' }]}>
      <Text style={[styles.badgeText, { color: c }]}>{String(status).toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: colors.surface, borderRadius: radius.lg,
    padding: spacing.md,
  },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#FFF', fontWeight: '700', fontSize: 14 },
  body: { flex: 1, marginLeft: spacing.md },
  title: { color: colors.text, fontSize: 16, fontWeight: '600' },
  subtitle: { color: colors.textTertiary, fontSize: 13, marginTop: 2 },
  right: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rightLabel: { color: colors.textSecondary, fontSize: 13 },
  chevron: { color: colors.textTertiary, fontSize: 22, lineHeight: 22, marginLeft: 4 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  badgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },
});
