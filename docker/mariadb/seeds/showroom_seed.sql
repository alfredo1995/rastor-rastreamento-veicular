-- ============================================================
-- RASTOR - SEED PARA SHOWROOM / APRESENTACOES (volume grande)
--
-- Popula o tenant 1 (RASTOR Demo, usado pelo admin@rastor.com.br)
-- com volume de demonstracao realista. ~21.000 registros.
--
-- ISOLAMENTO: cada registro tem marcador identificavel:
--   clients.referencia        = 'DEMO_SHOWROOM'
--   vehicles.placa            LIKE 'DEM-____'
--   devices.imei              LIKE 'DEMO%'
--   chips.iccid               LIKE 'DEMO%'
--   sellers.nome              LIKE 'DEMO -%'
--   installers.nome           LIKE 'DEMO -%'
--   installation_points.nome  LIKE 'DEMO -%'
--   plans.nome                LIKE 'DEMO -%'
--   service_orders.numero_os  LIKE 'DEMO-OS-%'
--   expenses.descricao        LIKE '[DEMO]%'
--   support_tickets.assunto   LIKE '[DEMO]%'
--
-- Para limpar: rode showroom_cleanup.sql.
-- Idempotente: rode cleanup antes de re-rodar este seed.
-- ============================================================

USE tracktvo_rastor_v1;

SET @T := 1;
SET FOREIGN_KEY_CHECKS = 1;
-- MariaDB 10.2+ usa max_recursive_iterations (default 1000)
SET SESSION max_recursive_iterations = 50000;
SET autocommit = 1;

SELECT id, empresa_nome FROM tenants WHERE id = @T;

-- ============================================================
-- 1. PLANOS (4)
-- ============================================================
INSERT INTO plans (tenant_id, nome, descricao, valor, status, created_at, updated_at) VALUES
(@T, 'DEMO - Basico',         'Rastreamento basico, 1 veiculo',   59.90,  'ativo', NOW(), NOW()),
(@T, 'DEMO - Intermediario',  'Bloqueio + alertas, ate 3 veic',  89.90,  'ativo', NOW(), NOW()),
(@T, 'DEMO - Avancado',       'Frota ate 10 veiculos',          149.90, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Empresarial',    'Frota ilimitada + suporte 24/7', 299.90, 'ativo', NOW(), NOW());

SET @P1 := (SELECT id FROM plans WHERE tenant_id=@T AND nome='DEMO - Basico'        LIMIT 1);
SET @P2 := (SELECT id FROM plans WHERE tenant_id=@T AND nome='DEMO - Intermediario' LIMIT 1);
SET @P3 := (SELECT id FROM plans WHERE tenant_id=@T AND nome='DEMO - Avancado'      LIMIT 1);
SET @P4 := (SELECT id FROM plans WHERE tenant_id=@T AND nome='DEMO - Empresarial'   LIMIT 1);

-- ============================================================
-- 2. VENDEDORES (10)
-- ============================================================
INSERT INTO sellers (tenant_id, user_id, nome, telefone, cidade, comissao, meta_mensal, status, created_at, updated_at) VALUES
(@T, NULL, 'DEMO - Carlos Mendes',     '(85) 99888-1010', 'Fortaleza',     8.00, 15000.00, 'ativo', NOW(), NOW()),
(@T, NULL, 'DEMO - Patricia Souza',    '(85) 99777-2020', 'Sobral',        7.50, 12000.00, 'ativo', NOW(), NOW()),
(@T, NULL, 'DEMO - Roberto Lima',      '(88) 99666-3030', 'Juazeiro N',    9.00, 18000.00, 'ativo', NOW(), NOW()),
(@T, NULL, 'DEMO - Aline Ferreira',    '(85) 99555-4040', 'Maracanau',     7.00, 10000.00, 'ativo', NOW(), NOW()),
(@T, NULL, 'DEMO - Marcio Pacheco',    '(85) 99444-5050', 'Caucaia',       8.00, 14000.00, 'ativo', NOW(), NOW()),
(@T, NULL, 'DEMO - Renata Aguiar',     '(85) 99333-6060', 'Fortaleza',     7.50, 13000.00, 'ativo', NOW(), NOW()),
(@T, NULL, 'DEMO - Bruno Cordeiro',    '(88) 99222-7070', 'Quixada',       8.50, 16000.00, 'ativo', NOW(), NOW()),
(@T, NULL, 'DEMO - Daniela Vasconcelos','(85) 99111-8080', 'Itaitinga',    7.00, 11000.00, 'ativo', NOW(), NOW()),
(@T, NULL, 'DEMO - Gustavo Tavares',   '(85) 99999-9090', 'Eusebio',       9.00, 19000.00, 'ativo', NOW(), NOW()),
(@T, NULL, 'DEMO - Larissa Bezerra',   '(85) 98888-1111', 'Pacatuba',      7.50, 12500.00, 'ativo', NOW(), NOW());

-- ============================================================
-- 3. INSTALADORES / TECNICOS (40)
-- ============================================================
INSERT INTO installers (tenant_id, user_id, nome, telefone, cidade, valor_instalacao, codigo, status, created_at, updated_at)
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 40)
SELECT
  @T, NULL,
  CONCAT('DEMO - ', ELT(((n.i-1) % 20) + 1,
    'Joao da Silva','Pedro Oliveira','Marcos Almeida','Lucas Rodrigues','Mateus Pereira',
    'Andre Cardoso','Felipe Barreto','Vitor Macedo','Ricardo Fontes','Diego Borges',
    'Eduardo Torres','Henrique Pinto','Igor Coelho','Jonas Veloso','Caio Brito',
    'Tiago Lemos','Adriano Pessoa','Wesley Cavalcante','Rodrigo Aragao','Samuel Frota'),
    ' ', LPAD(n.i, 2, '0')),
  CONCAT('(85) 9', LPAD(8000 + n.i * 17 % 1000, 4, '0'), '-', LPAD((n.i * 31) % 10000, 4, '0')),
  ELT(((n.i-1) % 5) + 1, 'Fortaleza','Sobral','Caucaia','Maracanau','Eusebio'),
  100.00 + ((n.i-1) % 6) * 10.00,
  CONCAT('INST-', LPAD(n.i, 3, '0')),
  IF((n.i % 25) = 0, 'inativo', 'ativo'),
  DATE_SUB(NOW(), INTERVAL ((n.i * 5) % 365) DAY),
  NOW()
FROM n;

-- ============================================================
-- 4. PONTOS DE INSTALACAO (12)
-- ============================================================
INSERT INTO installation_points (tenant_id, nome, responsavel, endereco, cidade, estado, telefone, valor_por_instalacao, status, created_at, updated_at) VALUES
(@T, 'DEMO - Ponto Aldeota',          'Joao Silva',       'Av. Dom Luis, 500',         'Fortaleza',  'CE', '(85) 3211-0001', 120.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Centro',           'Pedro Oliveira',   'Rua Major Facundo, 100',    'Fortaleza',  'CE', '(85) 3211-0002', 120.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Messejana',        'Marcos Almeida',   'Av. Frei Cirilo, 200',      'Fortaleza',  'CE', '(85) 3211-0003', 110.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Caucaia',          'Lucas Rodrigues',  'BR-222, Km 12',             'Caucaia',    'CE', '(85) 3211-0004', 115.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Maracanau',        'Mateus Pereira',   'Av. Coronel Carvalho, 50',  'Maracanau',  'CE', '(85) 3211-0005', 115.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Eusebio',          'Andre Cardoso',    'Av. Eusebio de Queiros, 80','Eusebio',    'CE', '(85) 3211-0006', 110.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Sobral',           'Felipe Barreto',   'Av. Senador Fernandes, 1000','Sobral',    'CE', '(88) 3611-0007', 130.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Juazeiro do N',    'Vitor Macedo',     'Av. Padre Cicero, 2000',    'Juazeiro N', 'CE', '(88) 3511-0008', 130.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Quixada',          'Ricardo Fontes',   'Rua Coronel Vasconcelos, 30','Quixada',   'CE', '(88) 3411-0009', 125.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Iguatu',           'Diego Borges',     'Av. Joao Pessoa, 800',      'Iguatu',     'CE', '(88) 3311-0010', 125.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Crato',            'Eduardo Torres',   'Rua Senador Pompeu, 150',   'Crato',      'CE', '(88) 3211-0011', 130.00, 'ativo', NOW(), NOW()),
(@T, 'DEMO - Ponto Itaitinga',        'Henrique Pinto',   'BR-116, Km 28',             'Itaitinga',  'CE', '(85) 3211-0012', 110.00, 'ativo', NOW(), NOW());

-- ============================================================
-- 5. CLIENTES (600)
-- ============================================================
INSERT INTO clients (tenant_id, nome, cpf_cnpj, telefone, email, cidade, estado, forma_pagamento, periodicidade, valor_mensal, quant_veiculos, status, referencia, created_at, updated_at)
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 600)
SELECT
  @T,
  CONCAT('DEMO - ',
    ELT(((n.i-1) % 30) + 1,
      'Ana Beatriz','Bruno Henrique','Carla Vitoria','Daniel Augusto','Eduarda Faria',
      'Felipe Goncalves','Gabriela Helena','Heitor Igor','Isabela Julia','Joao Lucas',
      'Karina Manuela','Leonardo Nicolas','Mariana Olivia','Nicolas Otavio','Olivia Patricia',
      'Pedro Quirino','Quezia Rafaela','Rafael Samuel','Sofia Tamara','Tomas Ulisses',
      'Ursula Vanessa','Vitor Wesley','Wanda Ximena','Xavier Yuri','Yasmin Zabel',
      'Antonio Bento','Beatriz Cintia','Caio Diego','Debora Estela','Enzo Francisco'),
    ' ',
    ELT((((n.i-1) DIV 30) % 20) + 1,
      'Carvalho','Santos','Mendes','Costa','Lima','Souza','Pereira','Oliveira','Almeida','Rodrigues',
      'Pinheiro','Cavalcante','Bezerra','Goncalves','Cardoso','Barbosa','Vieira','Moreira','Sales','Frota'),
    ' ', LPAD(n.i, 4, '0')),
  CASE WHEN n.i % 17 = 0
    THEN CONCAT(LPAD(11 + (n.i % 80), 2, '0'), '.', LPAD((n.i * 13) % 1000, 3, '0'), '.', LPAD((n.i * 19) % 1000, 3, '0'), '/0001-', LPAD(n.i % 100, 2, '0'))
    ELSE CONCAT(LPAD(100 + (n.i % 800), 3, '0'), '.', LPAD((n.i * 7) % 1000, 3, '0'), '.', LPAD((n.i * 11) % 1000, 3, '0'), '-', LPAD(n.i % 100, 2, '0'))
  END,
  CONCAT('(85) 9', LPAD(1000 + (n.i * 7) % 9000, 4, '0'), '-', LPAD((n.i * 31) % 10000, 4, '0')),
  CONCAT('cliente', LPAD(n.i, 4, '0'), '@demo.rastor.com.br'),
  ELT(((n.i-1) % 8) + 1, 'Fortaleza','Caucaia','Maracanau','Sobral','Juazeiro N','Eusebio','Quixada','Itaitinga'),
  'CE',
  ELT(((n.i-1) % 4) + 1, 'pix','boleto','cartao','pix'),
  'mensal',
  ELT(((n.i-1) % 4) + 1, 59.90, 89.90, 149.90, 299.90),
  ELT(((n.i-1) % 4) + 1, 1, 2, 4, 8),
  CASE
    WHEN n.i % 47 = 0 THEN 'cancelado'
    WHEN n.i % 31 = 0 THEN 'suspenso'
    WHEN n.i % 19 = 0 THEN 'inadimplente'
    ELSE 'ativo'
  END,
  'DEMO_SHOWROOM',
  DATE_SUB(NOW(), INTERVAL ((n.i * 3) % 700) DAY),
  NOW()
FROM n;

-- IDs de demo clients para usar nas FKs (tabela temp -> faster lookup)
DROP TEMPORARY TABLE IF EXISTS _demo_clients;
CREATE TEMPORARY TABLE _demo_clients (idx INT NOT NULL AUTO_INCREMENT PRIMARY KEY, client_id BIGINT UNSIGNED NOT NULL);
INSERT INTO _demo_clients (client_id) SELECT id FROM clients WHERE tenant_id=@T AND referencia='DEMO_SHOWROOM' ORDER BY id;

DROP TEMPORARY TABLE IF EXISTS _demo_active_clients;
CREATE TEMPORARY TABLE _demo_active_clients (idx INT NOT NULL AUTO_INCREMENT PRIMARY KEY, client_id BIGINT UNSIGNED NOT NULL, valor_mensal DECIMAL(10,2));
INSERT INTO _demo_active_clients (client_id, valor_mensal)
  SELECT id, valor_mensal FROM clients WHERE tenant_id=@T AND referencia='DEMO_SHOWROOM' AND status='ativo' ORDER BY id;

-- ============================================================
-- 6. VEICULOS (1500) - distribui round-robin entre os clientes
-- ============================================================
INSERT INTO vehicles (tenant_id, client_id, placa, marca, modelo, ano, cor, tipo, status, created_at, updated_at)
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 1500)
SELECT
  @T,
  dc.client_id,
  CONCAT('DEM-', LPAD(n.i, 4, '0')),
  ELT(((n.i-1) % 8) + 1, 'Volkswagen','Fiat','Chevrolet','Ford','Toyota','Honda','Hyundai','Renault'),
  ELT(((n.i-1) % 8) + 1, 'Gol','Uno','Onix','Ka','Corolla','Civic','HB20','Logan'),
  CAST(2017 + ((n.i-1) % 8) AS CHAR),
  ELT(((n.i-1) % 5) + 1, 'Branco','Prata','Preto','Vermelho','Cinza'),
  IF((n.i % 18) = 0, 'moto', IF((n.i % 13) = 0, 'caminhao', 'carro')),
  IF((n.i % 25) = 24, 'inativo', 'ativo'),
  DATE_SUB(NOW(), INTERVAL ((n.i * 2) % 600) DAY),
  NOW()
FROM n
JOIN _demo_clients dc ON dc.idx = ((n.i - 1) % 600) + 1;

-- ============================================================
-- 7. RASTREADORES / DEVICES (1700) - 80% instalados, 20% estoque
-- ============================================================
INSERT INTO devices (tenant_id, imei, modelo, fabricante, lote, fornecedor, valor, status, created_at, updated_at)
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 1700)
SELECT
  @T,
  CONCAT('DEMO', LPAD(n.i, 11, '0')),
  ELT(((n.i-1) % 5) + 1, 'GT06N','TK103B','GS06D','TK420','GV300'),
  ELT(((n.i-1) % 5) + 1, 'Concox','Coban','Suntech','Coban','Queclink'),
  CONCAT('LOTE-2026-', LPAD(((n.i-1) % 12) + 1, 2, '0')),
  ELT(((n.i-1) % 4) + 1, 'DEMO - Importadora Alpha','DEMO - Tracker Solutions','DEMO - GPS Brasil','DEMO - GlobalSat'),
  150.00 + ((n.i-1) % 6) * 25.00,
  IF(n.i > 1360, 'estoque', 'instalado'),
  DATE_SUB(NOW(), INTERVAL ((n.i * 2) % 730) DAY),
  NOW()
FROM n;

-- ============================================================
-- 8. CHIPS (1850) - 80% em uso, 20% disponivel
-- ============================================================
INSERT INTO chips (tenant_id, iccid, telefone, operadora, apn, status, created_at, updated_at)
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 1850)
SELECT
  @T,
  CONCAT('DEMO00', LPAD(n.i, 13, '0')),
  CONCAT('(85) 9', LPAD(2000 + n.i, 4, '0'), '-', LPAD((n.i * 13) % 10000, 4, '0')),
  ELT(((n.i-1) % 4) + 1, 'Vivo','Claro','TIM','Algar'),
  ELT(((n.i-1) % 4) + 1, 'zap.vivo.com.br','virtueyes.com.br','timbrasil.br','algar.com.br'),
  IF(n.i > 1480, 'disponivel', 'em_uso'),
  DATE_SUB(NOW(), INTERVAL ((n.i * 2) % 730) DAY),
  NOW()
FROM n;

-- ============================================================
-- 9. PLAN_VEHICLE (vincula veiculos ativos a planos, espalhado em 90 dias)
-- ============================================================
INSERT INTO plan_vehicle (tenant_id, vehicle_id, plan_id, client_id, vendedor_id, created_at, updated_at)
SELECT
  @T,
  v.id,
  CASE (v.client_id % 4)
    WHEN 0 THEN @P1 WHEN 1 THEN @P2 WHEN 2 THEN @P3 ELSE @P4
  END,
  v.client_id,
  NULL,
  DATE_SUB(NOW(), INTERVAL ((v.id * 7) % 88) DAY),
  NOW()
FROM vehicles v
WHERE v.tenant_id = @T AND v.placa LIKE 'DEM-%' AND v.status = 'ativo';

-- ============================================================
-- 10. ORDENS DE SERVICO (2000)
-- ============================================================
DROP TEMPORARY TABLE IF EXISTS _demo_vehicles;
CREATE TEMPORARY TABLE _demo_vehicles (idx INT NOT NULL AUTO_INCREMENT PRIMARY KEY, vehicle_id BIGINT UNSIGNED NOT NULL, client_id BIGINT UNSIGNED NOT NULL);
INSERT INTO _demo_vehicles (vehicle_id, client_id) SELECT id, client_id FROM vehicles WHERE tenant_id=@T AND placa LIKE 'DEM-%' ORDER BY id;

DROP TEMPORARY TABLE IF EXISTS _demo_installers;
CREATE TEMPORARY TABLE _demo_installers (idx INT NOT NULL AUTO_INCREMENT PRIMARY KEY, installer_id BIGINT UNSIGNED NOT NULL);
INSERT INTO _demo_installers (installer_id) SELECT id FROM installers WHERE tenant_id=@T AND nome LIKE 'DEMO -%' ORDER BY id;

INSERT INTO service_orders (tenant_id, numero_os, tipo_servico, client_id, vehicle_id, installer_id, valor, data_agendada, data_inicio, data_conclusao, status, descricao_problema, created_at, updated_at)
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 2000)
SELECT
  @T,
  CONCAT('DEMO-OS-', LPAD(n.i, 5, '0')),
  ELT(((n.i-1) % 6) + 1, 'instalacao','manutencao','retirada','troca_equipamento','vistoria','suporte_tecnico'),
  dv.client_id,
  dv.vehicle_id,
  di.installer_id,
  100.00 + ((n.i-1) % 8) * 25.00,
  DATE_SUB(CURDATE(), INTERVAL ((n.i-1) % 180) DAY),
  CASE WHEN (n.i % 5) = 0 THEN NULL ELSE DATE_SUB(NOW(), INTERVAL ((n.i * 2) % 200) DAY) END,
  CASE WHEN (n.i % 3) = 0 THEN DATE_SUB(NOW(), INTERVAL ((n.i * 2) % 100) DAY) ELSE NULL END,
  CASE
    WHEN n.i % 20 IN (0,1,2,3,4,5,6,7,8,9,10) THEN 'concluida'
    WHEN n.i % 20 IN (11,12) THEN 'em_andamento'
    WHEN n.i % 20 IN (13,14) THEN 'agendada'
    WHEN n.i % 20 IN (15,16) THEN 'aberta'
    WHEN n.i % 20 = 17 THEN 'aguardando_peca'
    ELSE 'cancelada'
  END,
  CONCAT('Demo: servico tipo ', ELT(((n.i-1) % 6) + 1, 'instalacao','manutencao','retirada','troca','vistoria','suporte'), ' realizado.'),
  DATE_SUB(NOW(), INTERVAL ((n.i * 2) % 365) DAY),
  NOW()
FROM n
JOIN _demo_vehicles dv ON dv.idx = ((n.i - 1) % (SELECT COUNT(*) FROM _demo_vehicles)) + 1
JOIN _demo_installers di ON di.idx = ((n.i - 1) % 40) + 1;

-- ============================================================
-- 11. FATURAS (8000) - historico mensal de cada cliente ativo
-- 600 ativos x ~14 meses = ~8400, LIMIT 8000
-- ============================================================
INSERT INTO invoices (tenant_id, client_id, valor, vencimento, status, recorrente, created_at, updated_at)
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 8000)
SELECT
  @T,
  dac.client_id,
  dac.valor_mensal,
  -- Vencimento: inverte ordem - n.i=1 mais recente, n.i=8000 mais antigo
  DATE_SUB(CURDATE(), INTERVAL FLOOR((n.i - 1) / (SELECT COUNT(*) FROM _demo_active_clients)) MONTH),
  -- Status: faturas dos meses passados predominantemente pagas, do mes atual mistas, futuras pendentes
  CASE
    WHEN FLOOR((n.i - 1) / (SELECT COUNT(*) FROM _demo_active_clients)) >= 1 AND n.i % 11 != 0 THEN 'pago'
    WHEN n.i % 13 = 0 THEN 'atrasado'
    WHEN n.i % 17 = 0 THEN 'cancelado'
    ELSE 'pendente'
  END,
  1,
  DATE_SUB(NOW(), INTERVAL FLOOR((n.i - 1) / (SELECT COUNT(*) FROM _demo_active_clients)) * 30 + ((n.i % 28)) DAY),
  CASE
    WHEN FLOOR((n.i - 1) / (SELECT COUNT(*) FROM _demo_active_clients)) >= 1 AND n.i % 11 != 0 THEN
      DATE_SUB(NOW(), INTERVAL FLOOR((n.i - 1) / (SELECT COUNT(*) FROM _demo_active_clients)) * 30 - 5 DAY)
    ELSE NOW()
  END
FROM n
JOIN _demo_active_clients dac ON dac.idx = ((n.i - 1) % (SELECT COUNT(*) FROM _demo_active_clients)) + 1;

-- ============================================================
-- 12. DESPESAS (50)
-- ============================================================
INSERT INTO expenses (tenant_id, descricao, categoria, valor, data, fornecedor, status, created_at, updated_at)
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 50)
SELECT
  @T,
  CONCAT('[DEMO] ', ELT(((n.i-1) % 10) + 1,
    'Compra de rastreadores GPS','Pagamento de comissao vendedor','Anuncios Google Ads',
    'Mensalidade plataforma Traccar','Combustivel da equipe','Compra de chips de operadora',
    'Manutencao de software interno','Aluguel do escritorio','Conta de luz / internet',
    'Pro-labore administrativo')),
  ELT(((n.i-1) % 7) + 1, 'equipamento','comissao','marketing','plataforma','operacional','equipamento','outro'),
  300.00 + ((n.i-1) % 10) * 250.00,
  DATE_SUB(CURDATE(), INTERVAL ((n.i-1) * 5) DAY),
  ELT(((n.i-1) % 5) + 1, 'DEMO Importadora Alpha','DEMO Google Brasil','DEMO TrackMax SaaS','DEMO Petrobras BR','DEMO ImobiliarIA Aldeota'),
  IF(n.i <= 35, 'pago', IF(n.i <= 45, 'pendente', 'cancelado')),
  DATE_SUB(NOW(), INTERVAL ((n.i * 2) + 5) DAY),
  NOW()
FROM n;

-- ============================================================
-- 13. SUPPORT TICKETS (15)
-- ============================================================
INSERT INTO support_tickets (tenant_id, client_id, user_id, assunto, descricao, prioridade, status, created_at, updated_at)
WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 15)
SELECT
  @T,
  dc.client_id,
  NULL,
  CONCAT('[DEMO] ', ELT(((n.i-1) % 5) + 1,
    'Rastreador nao envia posicao','Solicitacao de troca de chip',
    'Cobranca duplicada na fatura','Veiculo nao bloqueia remotamente',
    'Aplicativo nao abre no Android')),
  'Demo: descricao do problema relatado pelo cliente. Aguardando atendimento da equipe tecnica.',
  ELT(((n.i-1) % 4) + 1, 'media','baixa','alta','urgente'),
  ELT(((n.i-1) % 5) + 1, 'aberto','em_andamento','aguardando','resolvido','aberto'),
  DATE_SUB(NOW(), INTERVAL (n.i * 3) DAY),
  NOW()
FROM n
JOIN _demo_clients dc ON dc.idx = n.i;

-- ============================================================
-- 14. PATCH FINAL - distribui datas no mes corrente para o
-- dashboard mostrar receita, OS concluidas e finalizados
-- com numeros realistas (ate aqui muitas datas ficam fora do mes)
-- ============================================================

-- 80 faturas pagas com updated_at nos ultimos 25 dias
UPDATE invoices
SET updated_at = DATE_SUB(NOW(), INTERVAL FLOOR(RAND() * 25) DAY)
WHERE tenant_id = @T AND status = 'pago'
ORDER BY id DESC LIMIT 80;

-- 300 das pendentes vencidas viram pagas no mes corrente (reduz atrasadas)
UPDATE invoices
SET status = 'pago', updated_at = DATE_SUB(NOW(), INTERVAL FLOOR(RAND() * 30) DAY)
WHERE tenant_id = @T AND status = 'pendente' AND vencimento < CURDATE()
ORDER BY id DESC LIMIT 300;

-- 200 OS concluidas com data_conclusao no mes corrente
UPDATE service_orders
SET updated_at = DATE_SUB(NOW(), INTERVAL FLOOR(RAND() * 25) DAY),
    data_conclusao = DATE_SUB(NOW(), INTERVAL FLOOR(RAND() * 25) DAY)
WHERE tenant_id = @T AND status = 'concluida' AND numero_os LIKE 'DEMO-OS-%'
ORDER BY id DESC LIMIT 200;

-- Cleanup das temporarias
DROP TEMPORARY TABLE IF EXISTS _demo_clients;
DROP TEMPORARY TABLE IF EXISTS _demo_active_clients;
DROP TEMPORARY TABLE IF EXISTS _demo_vehicles;
DROP TEMPORARY TABLE IF EXISTS _demo_installers;

-- ============================================================
-- RESUMO
-- ============================================================
SELECT
  (SELECT COUNT(*) FROM clients WHERE tenant_id=@T AND referencia='DEMO_SHOWROOM') AS clientes,
  (SELECT COUNT(*) FROM vehicles WHERE tenant_id=@T AND placa LIKE 'DEM-%') AS veiculos,
  (SELECT COUNT(*) FROM devices WHERE tenant_id=@T AND imei LIKE 'DEMO%') AS rastreadores,
  (SELECT COUNT(*) FROM chips WHERE tenant_id=@T AND iccid LIKE 'DEMO%') AS chips,
  (SELECT COUNT(*) FROM sellers WHERE tenant_id=@T AND nome LIKE 'DEMO -%') AS vendedores,
  (SELECT COUNT(*) FROM installers WHERE tenant_id=@T AND nome LIKE 'DEMO -%') AS instaladores,
  (SELECT COUNT(*) FROM installation_points WHERE tenant_id=@T AND nome LIKE 'DEMO -%') AS pontos,
  (SELECT COUNT(*) FROM plans WHERE tenant_id=@T AND nome LIKE 'DEMO -%') AS planos,
  (SELECT COUNT(*) FROM plan_vehicle WHERE tenant_id=@T) AS plan_veh,
  (SELECT COUNT(*) FROM service_orders WHERE tenant_id=@T AND numero_os LIKE 'DEMO-OS-%') AS os,
  (SELECT COUNT(*) FROM invoices WHERE tenant_id=@T AND client_id IN (SELECT id FROM clients WHERE referencia='DEMO_SHOWROOM')) AS faturas,
  (SELECT COUNT(*) FROM expenses WHERE tenant_id=@T AND descricao LIKE '[DEMO]%') AS despesas,
  (SELECT COUNT(*) FROM support_tickets WHERE tenant_id=@T AND assunto LIKE '[DEMO]%') AS tickets;
