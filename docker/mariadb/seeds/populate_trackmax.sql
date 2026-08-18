-- ============================================================
-- RASTOR - Cadastros oficiais TrackMax (tenant 1)
--
-- Substitui modelos de rastreador, fornecedores, operadoras, APNs,
-- pacotes de dados e tecnologias do tenant 1 pelos dados reais da
-- linha TrackMax. Idempotente: pode rodar varias vezes sem duplicar.
--
-- Diferente de showroom_seed.sql, esses sao dados de PRODUCAO da
-- TrackMax (sem prefixo DEMO no nome). Em ambientes onde o tenant 1
-- esta sendo usado como Showroom + base de cadastro real, mantemos
-- aqui o cadastro definitivo.
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

-- 1. LIMPA cadastros existentes do tenant (preserva clients/vehicles/etc)
DELETE FROM apns          WHERE tenant_id = @T;
DELETE FROM pacotes_mb    WHERE tenant_id = @T;
DELETE FROM operadoras    WHERE tenant_id = @T;
DELETE FROM tecnologias   WHERE tenant_id = @T;
DELETE FROM device_models WHERE tenant_id = @T;
DELETE FROM fornecedores  WHERE tenant_id = @T;

-- 2. FORNECEDORES (4)
INSERT INTO fornecedores (tenant_id, nome, status, created_at) VALUES
(@T, 'TrackMax',     'ativo', NOW()),
(@T, 'TMAX Telecom', 'ativo', NOW()),
(@T, 'Max Movel',    'ativo', NOW()),
(@T, 'Google',       'ativo', NOW());

-- 3. OPERADORAS (5)
INSERT INTO operadoras (tenant_id, nome, tipo, status, created_at) VALUES
(@T, 'CHIP MAX', 'mvno',  'ativo', NOW()),
(@T, 'ALGAR',    'movel', 'ativo', NOW()),
(@T, 'VIVO',     'movel', 'ativo', NOW()),
(@T, 'CLARO',    'movel', 'ativo', NOW()),
(@T, 'TIM',      'movel', 'ativo', NOW());

-- 4. APNs (5 - uma por operadora)
-- O schema apns tem operadora_id (FK) - resolvemos via subquery no INSERT.
INSERT INTO apns (tenant_id, nome, apn, usuario, senha, operadora_id, status, created_at) VALUES
(@T, 'CHIP MAX', 'trackmax.br',         'max',   'max',   (SELECT id FROM operadoras WHERE tenant_id=@T AND nome='CHIP MAX' LIMIT 1), 'ativo', NOW()),
(@T, 'ALGAR',    'tmax.algar.br',       'algar', 'algar', (SELECT id FROM operadoras WHERE tenant_id=@T AND nome='ALGAR'    LIMIT 1), 'ativo', NOW()),
(@T, 'VIVO',     'tmax.m2m.vivo.com.br','vivo',  'vivo',  (SELECT id FROM operadoras WHERE tenant_id=@T AND nome='VIVO'     LIMIT 1), 'ativo', NOW()),
(@T, 'CLARO',    'tmax.claro.com.br',   'claro', 'claro', (SELECT id FROM operadoras WHERE tenant_id=@T AND nome='CLARO'    LIMIT 1), 'ativo', NOW()),
(@T, 'TIM',      'gn.br',               'tim',   'tim',   (SELECT id FROM operadoras WHERE tenant_id=@T AND nome='TIM'      LIMIT 1), 'ativo', NOW());

-- 5. PACOTES MB (3)
INSERT INTO pacotes_mb (tenant_id, nome, franquia_mb, periodicidade, status, created_at) VALUES
(@T, '20MB Compartilhados', 20, 'mensal', 'ativo', NOW()),
(@T, '10MB Compartilhados', 10, 'mensal', 'ativo', NOW()),
(@T, '10MB Individuais',    10, 'mensal', 'ativo', NOW());

-- 6. TECNOLOGIAS (7)
INSERT INTO tecnologias (tenant_id, nome, status, created_at) VALUES
(@T, 'GSM 2G/4G',     'ativo', NOW()),
(@T, 'GSM NBiot',     'ativo', NOW()),
(@T, 'GSM 4GCATM1',   'ativo', NOW()),
(@T, 'SATELITAL ONE', 'ativo', NOW()),
(@T, 'SATELITAL BI',  'ativo', NOW()),
(@T, 'LORA',          'ativo', NOW()),
(@T, 'WIFI+GSM',      'ativo', NOW());

-- 7. MODELOS DE RASTREADOR (11)
-- Estrutura: nome (produto) + modelo (variante) + portas (codigo)
-- fabricante = 'TrackMax', tipo = 'veiculo' por padrao
INSERT INTO device_models (tenant_id, nome, modelo, fabricante, portas, tipo, status, created_at, updated_at) VALUES
(@T, 'TRACKMAX 4G ONE',   '4G ONE',     'TrackMax', '2509', 'veiculo', 'ativo', NOW(), NOW()),
(@T, 'TRACKMAX MINI 4G',  'MINI 4G',    'TrackMax', '2204', 'veiculo', 'ativo', NOW(), NOW()),
(@T, 'TRACKMAX 4G ID',    'PT2 ID 4G',  'TrackMax', '2244', 'veiculo', 'ativo', NOW(), NOW()),
(@T, 'TRACKMAX SPEED 4G', 'SPEED 4G',   'TrackMax', '2410', 'veiculo', 'ativo', NOW(), NOW()),
(@T, 'TRACKMAX PRO 4G',   'PRO 4G',     'TrackMax', '2424', 'veiculo', 'ativo', NOW(), NOW()),
(@T, 'TRACKMAX PT S20 4G','PORTATIL 4G','TrackMax', '2420', 'pessoal', 'ativo', NOW(), NOW()),
(@T, 'TRACKMAX PT X2 4G', 'X2 4G',      'TrackMax', '2502', 'pessoal', 'ativo', NOW(), NOW()),
(@T, 'TRACKMAX X1',       'X1 2G',      'TrackMax', '2501', 'veiculo', 'ativo', NOW(), NOW()),
(@T, 'TRACKMAX V1',       'V1 2G',      'TrackMax', '2022', 'veiculo', 'ativo', NOW(), NOW()),
(@T, 'TRACKMAX M1',       'M1 2G',      'TrackMax', '2001', 'veiculo', 'ativo', NOW(), NOW()),
(@T, 'TRACKMAX V2',       'V2 2G',      'TrackMax', '2222', 'veiculo', 'ativo', NOW(), NOW());

-- ============================================================
-- RESUMO
-- ============================================================
SELECT
  (SELECT COUNT(*) FROM fornecedores  WHERE tenant_id=@T) AS fornecedores,
  (SELECT COUNT(*) FROM operadoras    WHERE tenant_id=@T) AS operadoras,
  (SELECT COUNT(*) FROM apns          WHERE tenant_id=@T) AS apns,
  (SELECT COUNT(*) FROM pacotes_mb    WHERE tenant_id=@T) AS pacotes,
  (SELECT COUNT(*) FROM tecnologias   WHERE tenant_id=@T) AS tecnologias,
  (SELECT COUNT(*) FROM device_models WHERE tenant_id=@T) AS modelos;
