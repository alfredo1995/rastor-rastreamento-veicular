import React, { useState } from 'react';
import {
  View, Text, TextInput, StyleSheet, KeyboardAvoidingView,
  Platform, ActivityIndicator, Alert, TouchableOpacity, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Pill } from '../components/Pill';
import { colors, radius, spacing } from '../theme';
import { useAuth } from '../contexts/AuthContext';

export function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    if (!email || !senha) {
      Alert.alert('Atencao', 'Preencha email e senha.');
      return;
    }
    setLoading(true);
    const r = await login(email.trim(), senha);
    setLoading(false);
    if (!r.ok) Alert.alert('Login falhou', r.error ?? 'Erro desconhecido.');
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View style={styles.content}>
          <View style={styles.logo}>
            <Image
              source={require('../../assets/icon.png')}
              style={styles.logoImg}
              resizeMode="contain"
            />
            <Text style={styles.subtitle}>Rastreamento Veicular</Text>
          </View>

          <View style={styles.form}>
            <Text style={styles.label}>E-mail</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="seu@email.com"
              placeholderTextColor={colors.textTertiary}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
            />

            <Text style={[styles.label, { marginTop: spacing.md }]}>Senha</Text>
            <View style={styles.passRow}>
              <TextInput
                style={[styles.input, styles.passInput]}
                value={senha}
                onChangeText={setSenha}
                placeholder="Sua senha"
                placeholderTextColor={colors.textTertiary}
                secureTextEntry={!showPass}
                autoCapitalize="none"
                autoComplete="password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={handleLogin}
              />
              <TouchableOpacity
                onPress={() => setShowPass((v) => !v)}
                style={styles.passToggle}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={{ color: colors.blue, fontWeight: '600' }}>
                  {showPass ? 'Ocultar' : 'Mostrar'}
                </Text>
              </TouchableOpacity>
            </View>

            <Pill
              label={loading ? '' : 'Entrar'}
              onPress={handleLogin}
              variant="primary"
              disabled={loading}
              style={{ marginTop: spacing.xl }}
            />
            {loading && (
              <ActivityIndicator
                color={colors.blue}
                style={{ position: 'absolute', alignSelf: 'center', bottom: 12 }}
              />
            )}
          </View>

          <Text style={styles.hint}>
            painel.rastor.com.br
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  content: {
    flex: 1,
    padding: spacing.xl,
    justifyContent: 'center',
  },
  logo: { alignItems: 'center', marginBottom: spacing.xxl },
  logoImg: { width: 160, height: 160, marginBottom: spacing.md },
  subtitle: { color: colors.textTertiary, marginTop: 4, fontSize: 14 },

  form: { backgroundColor: colors.surface, padding: spacing.lg, borderRadius: radius.lg },
  label: {
    fontSize: 13, fontWeight: '600',
    color: colors.textSecondary,
    marginBottom: 6, marginLeft: 2,
    textTransform: 'uppercase', letterSpacing: 0.4,
  },
  input: {
    minHeight: 44,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: 16,
    color: colors.text,
  },
  passRow: { flexDirection: 'row', alignItems: 'center' },
  passInput: { flex: 1 },
  passToggle: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },

  hint: {
    textAlign: 'center', color: colors.textTertiary,
    marginTop: spacing.xl, fontSize: 13,
  },
});
