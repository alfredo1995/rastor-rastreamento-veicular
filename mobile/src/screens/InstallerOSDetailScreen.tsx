// Detalhe da OS (perfil instalador) - dados do cliente, veiculo,
// checklist + acoes Iniciar e Concluir.

import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Linking,
  ActivityIndicator, TextInput, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, useNavigation } from '@react-navigation/native';
import { getMyAgenda, startServiceOrder, finishServiceOrder, AgendaItem } from '../services/api';
import { colors, radius, spacing } from '../theme';

const todayISO = () => new Date().toISOString().slice(0, 10);

const STATUS_COLOR: Record<string, string> = {
  aberta: colors.cyan,
  agendada: colors.indigo,
  em_andamento: colors.orange,
  aguardando_peca: colors.yellow,
  concluida: colors.green,
  cancelada: colors.textTertiary,
};

const CHECKLIST_DEFAULT = [
  'Confirmar dados do cliente (nome, CPF, telefone)',
  'Conferir veículo (placa, marca, modelo, ano)',
  'Validar IMEI do equipamento',
  'Verificar chip / linha ativa',
  'Instalar equipamento em local oculto',
  'Testar bloqueio remoto',
  'Testar comunicação com a central',
  'Validar GPS e posição correta no mapa',
  'Coletar assinatura do cliente',
  'Fotografar instalação',
  'Entregar via do contrato ao cliente',
];

export function InstallerOSDetailScreen() {
  const route = useRoute<any>();
  const nav = useNavigation<any>();
  const id = route.params?.id;

  const [os, setOs] = useState<AgendaItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [observacoes, setObservacoes] = useState('');
  const [assinatura, setAssinatura] = useState('');
  const [checked, setChecked] = useState<boolean[]>(CHECKLIST_DEFAULT.map(() => false));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // Reusa /agenda/me e procura a OS pelo id (sem endpoint /agenda/os/:id especifico)
      const r = await getMyAgenda(todayISO());
      let found = r.items.find((x) => Number(x.id) === Number(id)) ?? null;
      if (!found) {
        // Fallback: tenta amanha
        const tom = new Date(); tom.setDate(tom.getDate() + 1);
        const tomIso = tom.toISOString().slice(0, 10);
        const r2 = await getMyAgenda(tomIso);
        found = r2.items.find((x) => Number(x.id) === Number(id)) ?? null;
      }
      setOs(found);
      if (found) setObservacoes(found.observacoes ?? '');
    } finally { setLoading(false); }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  async function handleStart() {
    if (!os) return;
    setBusy(true);
    try {
      await startServiceOrder(os.id);
      Alert.alert('OK', 'OS iniciada.');
      await load();
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      Alert.alert('Erro', err.response?.data?.message ?? 'Falha ao iniciar.');
    } finally { setBusy(false); }
  }

  async function handleFinish() {
    if (!os) return;
    if (!assinatura.trim()) {
      Alert.alert('Assinatura', 'Por favor, peça ao cliente para informar o nome completo (assinatura).');
      return;
    }
    const pendentes = checked.filter((c) => !c).length;
    if (pendentes > 0) {
      const ok = await new Promise<boolean>((resolve) => {
        Alert.alert(
          'Checklist incompleto',
          `${pendentes} itens pendentes. Concluir mesmo assim?`,
          [
            { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Concluir', onPress: () => resolve(true) },
          ],
        );
      });
      if (!ok) return;
    }
    setBusy(true);
    try {
      await finishServiceOrder(os.id, { observacoes, assinatura });
      Alert.alert('OK', 'OS concluída com sucesso.', [
        { text: 'OK', onPress: () => nav.goBack() },
      ]);
    } catch (e: unknown) {
      const err = e as { response?: { data?: { message?: string } } };
      Alert.alert('Erro', err.response?.data?.message ?? 'Falha ao concluir.');
    } finally { setBusy(false); }
  }

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.blue} />
      </SafeAreaView>
    );
  }

  if (!os) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => nav.goBack()}>
            <Text style={styles.back}>← Voltar</Text>
          </TouchableOpacity>
        </View>
        <Text style={{ padding: spacing.lg, color: colors.textTertiary }}>OS não encontrada.</Text>
      </SafeAreaView>
    );
  }

  const c = STATUS_COLOR[os.status] ?? colors.cyan;
  const podeIniciar = os.status === 'agendada' || os.status === 'aberta';
  const podeConcluir = os.status === 'em_andamento';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => nav.goBack()}>
          <Text style={styles.back}>← Voltar</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{os.numero_os ?? `OS #${os.id}`}</Text>
        <View style={[styles.statusPill, { backgroundColor: `${c}1A` }]}>
          <Text style={[styles.statusText, { color: c }]}>{os.status?.replace(/_/g, ' ').toUpperCase()}</Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Hora + tipo */}
        <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: spacing.md }]}>
          <View style={styles.timeBadge}>
            <Text style={styles.timeText}>{os.hora_agendada || '--:--'}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.tipo}>{String(os.tipo_servico ?? '-').replace(/_/g, ' ').toUpperCase()}</Text>
            <Text style={styles.valor}>R$ {Number(os.valor ?? 0).toFixed(2)}</Text>
          </View>
        </View>

        {/* Cliente */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Cliente</Text>
          <Text style={styles.cardTitle}>{os.client_nome ?? '-'}</Text>
          {os.client_telefone && (
            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm }}>
              <TouchableOpacity onPress={() => Linking.openURL(`tel:${String(os.client_telefone).replace(/\D/g, '')}`)} style={styles.actionBtn}>
                <Text style={styles.actionBtnText}>Ligar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => Linking.openURL(`https://wa.me/55${String(os.client_telefone).replace(/\D/g, '').replace(/^55/, '')}`)}
                style={[styles.actionBtn, { backgroundColor: colors.green }]}>
                <Text style={styles.actionBtnText}>WhatsApp</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Veiculo + Endereco */}
        <View style={styles.card}>
          {os.vehicle_placa && (
            <>
              <Text style={styles.cardLabel}>Veículo</Text>
              <Text style={styles.cardTitle}>{os.vehicle_placa}</Text>
            </>
          )}
          {os.endereco && (
            <>
              <Text style={[styles.cardLabel, { marginTop: spacing.md }]}>Endereço</Text>
              <Text style={styles.cardText}>{os.endereco}</Text>
              <TouchableOpacity
                onPress={() => Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(os.endereco ?? '')}`)}
                style={[styles.actionBtn, { marginTop: spacing.sm, alignSelf: 'flex-start' }]}>
                <Text style={styles.actionBtnText}>Abrir no Maps</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* Descricao */}
        {os.descricao_problema && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Descrição do Serviço</Text>
            <Text style={styles.cardText}>{os.descricao_problema}</Text>
          </View>
        )}

        {/* Checklist */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Checklist da Instalação</Text>
          {CHECKLIST_DEFAULT.map((item, i) => (
            <TouchableOpacity key={i}
              onPress={() => setChecked((prev) => prev.map((v, j) => j === i ? !v : v))}
              style={styles.checkRow}>
              <View style={[styles.checkbox, checked[i] && { backgroundColor: colors.green, borderColor: colors.green }]}>
                {checked[i] && <Text style={styles.checkMark}>✓</Text>}
              </View>
              <Text style={[styles.checkText, checked[i] && { textDecorationLine: 'line-through', color: colors.textTertiary }]}>{item}</Text>
            </TouchableOpacity>
          ))}
          <Text style={styles.checkProgress}>
            {checked.filter(Boolean).length} de {CHECKLIST_DEFAULT.length} concluídos
          </Text>
        </View>

        {/* Observacoes */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Observações</Text>
          <TextInput
            multiline
            value={observacoes}
            onChangeText={setObservacoes}
            placeholder="Anotações da instalação..."
            placeholderTextColor={colors.textTertiary}
            style={styles.textarea}
          />
        </View>

        {/* Assinatura */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Assinatura do Cliente (nome completo)</Text>
          <TextInput
            value={assinatura}
            onChangeText={setAssinatura}
            placeholder="Nome completo do responsável"
            placeholderTextColor={colors.textTertiary}
            style={styles.input}
          />
        </View>

        {/* Acoes */}
        {podeIniciar && (
          <TouchableOpacity onPress={handleStart} disabled={busy}
            style={[styles.bigBtn, { backgroundColor: colors.orange }]}>
            <Text style={styles.bigBtnText}>{busy ? '...' : 'Iniciar OS'}</Text>
          </TouchableOpacity>
        )}
        {podeConcluir && (
          <TouchableOpacity onPress={handleFinish} disabled={busy}
            style={[styles.bigBtn, { backgroundColor: colors.green }]}>
            <Text style={styles.bigBtnText}>{busy ? '...' : 'Concluir OS'}</Text>
          </TouchableOpacity>
        )}
        {os.status === 'concluida' && (
          <View style={[styles.bigBtn, { backgroundColor: colors.green + '22' }]}>
            <Text style={[styles.bigBtnText, { color: colors.green }]}>Concluída</Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.separator,
    backgroundColor: colors.surface, gap: spacing.sm,
  },
  back: { color: colors.blue, fontSize: 16 },
  headerTitle: { color: colors.text, fontSize: 16, fontWeight: '700', flex: 1, textAlign: 'center' },
  statusPill: { paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: 999 },
  statusText: { fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },

  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.sm },

  card: {
    backgroundColor: colors.surface, borderRadius: radius.lg,
    padding: spacing.md, marginBottom: spacing.sm,
  },
  cardLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: spacing.xs },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '600' },
  cardText: { color: colors.text, fontSize: 14 },

  timeBadge: {
    width: 64, height: 64, borderRadius: radius.md,
    backgroundColor: colors.blue + '18',
    alignItems: 'center', justifyContent: 'center',
  },
  timeText: { color: colors.blue, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  tipo: { color: colors.text, fontSize: 14, fontWeight: '700' },
  valor: { color: colors.green, fontSize: 16, fontWeight: '700', marginTop: 2 },

  actionBtn: {
    backgroundColor: colors.blue, borderRadius: radius.md,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
  },
  actionBtnText: { color: '#FFF', fontSize: 13, fontWeight: '600' },

  checkRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  checkbox: {
    width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.separator,
    alignItems: 'center', justifyContent: 'center',
  },
  checkMark: { color: '#FFF', fontSize: 14, fontWeight: '700' },
  checkText: { color: colors.text, fontSize: 14, flex: 1 },
  checkProgress: { color: colors.textSecondary, fontSize: 12, marginTop: spacing.sm, textAlign: 'right' },

  input: {
    backgroundColor: colors.bg, borderRadius: radius.md,
    padding: spacing.md, fontSize: 16, color: colors.text,
  },
  textarea: {
    backgroundColor: colors.bg, borderRadius: radius.md,
    padding: spacing.md, fontSize: 14, color: colors.text,
    minHeight: 80, textAlignVertical: 'top',
  },

  bigBtn: {
    borderRadius: radius.md, padding: spacing.lg,
    alignItems: 'center', marginTop: spacing.md,
  },
  bigBtnText: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});
