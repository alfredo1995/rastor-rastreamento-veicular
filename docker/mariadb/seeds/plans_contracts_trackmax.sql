-- ============================================================
-- RASTOR - Planos + Modelos de Contrato (tenant 1)
--
-- Idempotente. Substitui planos e contract_templates do tenant 1
-- pelos modelos oficiais TrackMax.
--
-- 4 planos: Mensal Sem Fidelidade, Trimestral, Anual (12 meses),
-- Bienal (24 meses) - cobre os tempo_contrato 12 e 24 pedidos.
--
-- 4 modelos de contrato com variaveis dinamicas reais
-- (placa, cpf_cnpj, valor_mensal, etc).
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

-- ============================================================
-- 1) CONTRACT_TEMPLATES (4 modelos)
-- ============================================================

DELETE FROM contract_templates WHERE tenant_id = @T;

INSERT INTO contract_templates (tenant_id, nome, referencia, conteudo, created_at, updated_at) VALUES
(@T, 'Contrato de Rastreamento Veicular - Mensal', 'CTR-MENSAL-001',
'CONTRATO DE PRESTACAO DE SERVICOS DE RASTREAMENTO VEICULAR

Pelo presente instrumento particular, de um lado:

CONTRATADA: {empresa_nome}, inscrita no CNPJ {empresa_cnpj}, doravante denominada CONTRATADA.

CONTRATANTE: {cliente_nome}, CPF/CNPJ {cpf_cnpj}, residente em {endereco}, {bairro}, {cidade}/{estado}, CEP {cep}, telefone {telefone}, e-mail {email}, doravante denominado CONTRATANTE.

Tem entre si, justo e contratado, o seguinte:

CLAUSULA 1 - DO OBJETO
O presente contrato tem por objeto a prestacao de servicos de rastreamento e monitoramento veicular pela CONTRATADA, atraves de equipamento eletronico instalado no veiculo {veiculo_marca} {veiculo_modelo}, ano {veiculo_ano}, cor {veiculo_cor}, placa {placa}, chassi {chassi}, de propriedade do CONTRATANTE.

CLAUSULA 2 - DA VIGENCIA
O presente contrato tem vigencia mensal, renovado automaticamente, podendo ser rescindido por qualquer das partes mediante comunicacao previa de 30 dias.

CLAUSULA 3 - DO VALOR E FORMA DE PAGAMENTO
O CONTRATANTE pagara a quantia de {valor_mensal} mensal, atraves de {forma_pagamento}, com vencimento em data definida em contrato anexo.

CLAUSULA 4 - DAS OBRIGACOES DA CONTRATADA
4.1 Disponibilizar o servico 24 horas por dia, 7 dias por semana;
4.2 Manter o equipamento em funcionamento adequado;
4.3 Prestar suporte tecnico em horario comercial;
4.4 Garantir sigilo das informacoes do CONTRATANTE.

CLAUSULA 5 - DAS OBRIGACOES DO CONTRATANTE
5.1 Efetuar os pagamentos nos prazos acordados;
5.2 Comunicar mudanca de endereco ou de propriedade do veiculo;
5.3 Nao remover ou danificar o equipamento;
5.4 Responder por dano causado intencionalmente ao equipamento.

CLAUSULA 6 - DA MULTA POR ATRASO
O atraso no pagamento implicara em multa de 2% sobre o valor da fatura e juros de 1% ao mes.

CLAUSULA 7 - DO FORO
Fica eleito o foro da Comarca de {cidade}/{estado} para dirimir quaisquer questoes decorrentes deste contrato.

E, por estarem justos e contratados, firmam o presente em 2 vias de igual teor.

{cidade}, {data_extenso}.',
NOW(), NOW()),

(@T, 'Contrato de Rastreamento Veicular - Anual (12 meses)', 'CTR-ANUAL-002',
'CONTRATO DE PRESTACAO DE SERVICOS DE RASTREAMENTO VEICULAR - PLANO ANUAL

CONTRATADA: {empresa_nome}, CNPJ {empresa_cnpj}.

CONTRATANTE: {cliente_nome}, CPF/CNPJ {cpf_cnpj}, residente em {endereco}, {bairro}, {cidade}/{estado}, CEP {cep}, telefone {telefone}, e-mail {email}.

CLAUSULA 1 - DO OBJETO
Prestacao de servicos de rastreamento e monitoramento do veiculo {veiculo_marca} {veiculo_modelo}, placa {placa}, chassi {chassi}, ano {veiculo_ano}, cor {veiculo_cor}.

CLAUSULA 2 - DO PRAZO E FIDELIDADE
Vigencia de 12 (doze) meses contados da assinatura. Em caso de rescisao antecipada pelo CONTRATANTE, sera devida multa equivalente a 30% do saldo das mensalidades vincendas.

CLAUSULA 3 - DO VALOR
Mensalidade de {valor_mensal}, com pagamento via {forma_pagamento}. O CONTRATANTE recebe desconto de 10% sobre o valor da tabela mensal pela adesao ao plano anual.

CLAUSULA 4 - DOS SERVICOS INCLUIDOS
4.1 Rastreamento em tempo real via aplicativo;
4.2 Bloqueio remoto do veiculo;
4.3 Cerca eletronica (geofence);
4.4 Botao de panico;
4.5 Historico de rotas (12 meses);
4.6 Suporte tecnico via WhatsApp e telefone;
4.7 Manutencao preventiva 1 vez ao ano.

CLAUSULA 5 - DAS OBRIGACOES DO CONTRATANTE
Pagar pontualmente; nao remover o equipamento; comunicar transferencia de propriedade.

CLAUSULA 6 - DA MULTA POR ATRASO
Multa de 2% e juros de 1% ao mes sobre o valor em atraso.

CLAUSULA 7 - DO FORO
Foro da Comarca de {cidade}/{estado}.

{cidade}, {data_extenso}.',
NOW(), NOW()),

(@T, 'Contrato de Rastreamento Veicular - Bienal (24 meses)', 'CTR-BIENAL-003',
'CONTRATO DE PRESTACAO DE SERVICOS DE RASTREAMENTO VEICULAR - PLANO BIENAL

CONTRATADA: {empresa_nome}, CNPJ {empresa_cnpj}.

CONTRATANTE: {cliente_nome}, CPF/CNPJ {cpf_cnpj}, residente em {endereco}, {bairro}, {cidade}/{estado}, CEP {cep}, telefone {telefone}, e-mail {email}.

CLAUSULA 1 - DO OBJETO
Prestacao de servicos de rastreamento, monitoramento e antifurto para o veiculo {veiculo_marca} {veiculo_modelo}, placa {placa}, chassi {chassi}, ano {veiculo_ano}, cor {veiculo_cor}.

CLAUSULA 2 - DO PRAZO E FIDELIDADE
Vigencia de 24 (vinte e quatro) meses. Em caso de rescisao antecipada pelo CONTRATANTE apos os primeiros 12 meses, multa de 20% sobre o saldo das mensalidades vincendas. Antes dos 12 meses, multa de 50% sobre o saldo.

CLAUSULA 3 - DO VALOR
Mensalidade de {valor_mensal} via {forma_pagamento}. Desconto de 20% sobre a tabela mensal pela adesao ao plano bienal. Equipamento em comodato.

CLAUSULA 4 - DOS SERVICOS INCLUIDOS
4.1 Rastreamento em tempo real (aplicativo iOS/Android e web);
4.2 Bloqueio remoto do veiculo;
4.3 Cerca eletronica (geofence) ilimitada;
4.4 Botao de panico com central 24h;
4.5 Historico completo de rotas (24 meses);
4.6 Relatorios mensais de uso;
4.7 Suporte tecnico prioritario;
4.8 Manutencao preventiva semestral;
4.9 1 (uma) recolocacao do equipamento sem custo adicional;
4.10 Backup de bateria de 24h em caso de violacao do equipamento.

CLAUSULA 5 - DAS OBRIGACOES DO CONTRATANTE
Pagamento pontual; nao remover o equipamento; comunicar transferencia ou furto imediatamente; permitir manutencao preventiva semestral.

CLAUSULA 6 - DA MULTA POR ATRASO
Multa de 2% e juros de 1% ao mes. Atraso superior a 60 dias autoriza suspensao dos servicos.

CLAUSULA 7 - GARANTIA DO EQUIPAMENTO
Em caso de defeito tecnico nao causado por mau uso, troca gratuita em ate 48h uteis.

CLAUSULA 8 - DO FORO
Foro da Comarca de {cidade}/{estado}.

{cidade}, {data_extenso}.',
NOW(), NOW()),

(@T, 'Termo de Comodato e Cortesia (Periodo de Teste)', 'CTR-CORTESIA-004',
'TERMO DE CESSAO EM COMODATO E PERIODO DE CORTESIA

CONTRATADA: {empresa_nome}, CNPJ {empresa_cnpj}.

CONTRATANTE: {cliente_nome}, CPF/CNPJ {cpf_cnpj}, residente em {endereco}, {bairro}, {cidade}/{estado}, CEP {cep}, telefone {telefone}, e-mail {email}.

CLAUSULA 1 - DO OBJETO
A CONTRATADA cede em comodato (uso gratuito), pelo prazo de 30 dias, equipamento de rastreamento veicular para instalacao no veiculo {veiculo_marca} {veiculo_modelo}, placa {placa}, chassi {chassi}, de propriedade do CONTRATANTE, com fins exclusivos de avaliacao do servico.

CLAUSULA 2 - DA GRATUIDADE
Durante os 30 dias do periodo de teste nao havera cobranca de mensalidade. Apos esse periodo, salvo manifestacao em contrario, o servico sera convertido em contrato mensal regular ao valor de {valor_mensal}.

CLAUSULA 3 - DA PROPRIEDADE
O equipamento e de propriedade da CONTRATADA. Em caso de desistencia, devera ser devolvido em ate 5 dias uteis, em perfeitas condicoes de uso, sob pena de cobranca do valor de R$ 350,00 referente ao equipamento.

CLAUSULA 4 - DOS SERVICOS DURANTE A CORTESIA
Rastreamento em tempo real, bloqueio remoto, cerca eletronica, suporte via WhatsApp em horario comercial.

CLAUSULA 5 - DA RESCISAO
Qualquer das partes pode cancelar o periodo de cortesia mediante comunicacao com 48h de antecedencia.

CLAUSULA 6 - DO FORO
Foro da Comarca de {cidade}/{estado}.

{cidade}, {data_extenso}.',
NOW(), NOW());

-- ============================================================
-- 2) PLANS (4 planos cobrindo tempo_contrato 0/3/12/24)
-- ============================================================

-- Captura ids dos templates recem-criados (referencia mais segura que "ultimo id")
SET @t_mensal  = (SELECT id FROM contract_templates WHERE tenant_id=@T AND referencia='CTR-MENSAL-001'  LIMIT 1);
SET @t_anual   = (SELECT id FROM contract_templates WHERE tenant_id=@T AND referencia='CTR-ANUAL-002'   LIMIT 1);
SET @t_bienal  = (SELECT id FROM contract_templates WHERE tenant_id=@T AND referencia='CTR-BIENAL-003'  LIMIT 1);
SET @t_cortesia= (SELECT id FROM contract_templates WHERE tenant_id=@T AND referencia='CTR-CORTESIA-004' LIMIT 1);

DELETE FROM plans WHERE tenant_id = @T;

INSERT INTO plans (tenant_id, nome, descricao, valor, periodicidade, tempo_contrato, modelo_contrato_id, carencia_dias, promocional, status, created_at, updated_at) VALUES
(@T, 'Plano Basico Mensal',
 'Rastreamento em tempo real, bloqueio remoto e cerca eletronica. Sem fidelidade, cancele quando quiser.',
 89.90, 'mensal', NULL, @t_mensal, 30, 0, 'ativo', NOW(), NOW()),

(@T, 'Plano Premium Anual (12 meses)',
 '12 meses de fidelidade, 10% de desconto, suporte prioritario, manutencao preventiva 1x ao ano.',
 79.90, 'mensal', 12, @t_anual, 30, 0, 'ativo', NOW(), NOW()),

(@T, 'Plano Master Bienal (24 meses)',
 '24 meses de fidelidade, 20% de desconto, manutencao preventiva semestral, backup de bateria 24h, equipamento em comodato.',
 69.90, 'mensal', 24, @t_bienal, 30, 0, 'ativo', NOW(), NOW()),

(@T, 'Plano Cortesia (Periodo de Teste)',
 '30 dias gratuitos para avaliacao do servico. Conversao automatica em plano mensal apos o periodo.',
 0.00, 'mensal', NULL, @t_cortesia, 30, 1, 'ativo', NOW(), NOW());

-- ============================================================
-- RESUMO
-- ============================================================
SELECT
  (SELECT COUNT(*) FROM contract_templates WHERE tenant_id=@T) AS templates,
  (SELECT COUNT(*) FROM plans              WHERE tenant_id=@T) AS planos,
  (SELECT COUNT(*) FROM plans              WHERE tenant_id=@T AND tempo_contrato = 12) AS planos_12m,
  (SELECT COUNT(*) FROM plans              WHERE tenant_id=@T AND tempo_contrato = 24) AS planos_24m;
