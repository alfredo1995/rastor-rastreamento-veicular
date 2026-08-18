import React from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { colors, spacing } from '../theme';

export function LoadingState({ label = 'Carregando...' }: { label?: string }) {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.blue} />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

export function EmptyState({
  title = 'Nada por aqui',
  description,
}: {
  title?: string;
  description?: string;
}) {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>{title}</Text>
      {description ? <Text style={styles.label}>{description}</Text> : null}
    </View>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.center}>
      <Text style={[styles.title, { color: colors.red }]}>Erro</Text>
      <Text style={styles.label}>{message}</Text>
      {onRetry ? (
        <Text onPress={onRetry} style={styles.retry}>Tentar novamente</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { padding: spacing.xxl, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 18, fontWeight: '700', marginBottom: spacing.sm },
  label: { color: colors.textTertiary, fontSize: 14, textAlign: 'center', marginTop: spacing.xs },
  retry: { color: colors.blue, fontSize: 15, fontWeight: '600', marginTop: spacing.md },
});
