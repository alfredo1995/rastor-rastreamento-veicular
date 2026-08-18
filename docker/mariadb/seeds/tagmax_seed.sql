-- ============================================================
-- RASTOR - Linha TAGMAX (TAGs Bluetooth BLE estilo AirTag/Tile)
--
-- Idempotente. Cria/atualiza:
--   - Colunas extras em device_models (com_bateria, vida_util_anos,
--     alimentacao, caracteristicas)
--   - Operadora TAG MAX (mvno do fornecedor TrackMax)
--   - APN tagmax.br (usuario=max, senha=max)
--   - Tecnologia TAG APPLE (descricao=TAG/BLE)
--   - 6 modelos TAGMAX V1..V6
--   - 60 dispositivos showroom (10 por modelo) com identificador TAG-XXXXX
--   - 60 chips com iccid=numero=linha=identificador da TAG (sem SIM real,
--     so um espelho do ID da TAG, conforme regra "repetir o ID DA TAG")
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

-- ============================================================
-- 1) ALTER device_models (idempotente)
-- ============================================================
SET @c1 := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='device_models' AND COLUMN_NAME='com_bateria');
SET @sql := IF(@c1=0, "ALTER TABLE device_models ADD COLUMN com_bateria TINYINT(1) NULL DEFAULT 1 AFTER protocolo", "SELECT 1");
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c2 := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='device_models' AND COLUMN_NAME='vida_util_anos');
SET @sql := IF(@c2=0, "ALTER TABLE device_models ADD COLUMN vida_util_anos INT NULL AFTER com_bateria", "SELECT 1");
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c3 := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='device_models' AND COLUMN_NAME='alimentacao');
SET @sql := IF(@c3=0, "ALTER TABLE device_models ADD COLUMN alimentacao VARCHAR(100) NULL AFTER vida_util_anos", "SELECT 1");
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @c4 := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME='device_models' AND COLUMN_NAME='caracteristicas');
SET @sql := IF(@c4=0, "ALTER TABLE device_models ADD COLUMN caracteristicas TEXT NULL AFTER alimentacao", "SELECT 1");
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- ============================================================
-- 2) Operadora TAG MAX (mvno) + APN + Tecnologia
-- ============================================================

-- Captura fornecedor TrackMax
SET @forn_trackmax := (SELECT id FROM fornecedores WHERE tenant_id=@T AND nome='TrackMax' LIMIT 1);

-- Operadora TAG MAX (idempotente)
INSERT INTO operadoras (tenant_id, nome, tipo, fornecedor_id, tecnologias, status, created_at)
SELECT @T, 'TAG MAX', 'mvno', @forn_trackmax, 'TAG APPLE', 'ativo', NOW()
WHERE NOT EXISTS (SELECT 1 FROM operadoras WHERE tenant_id=@T AND nome='TAG MAX');

UPDATE operadoras SET fornecedor_id=@forn_trackmax, tecnologias='TAG APPLE'
  WHERE tenant_id=@T AND nome='TAG MAX';

SET @op_tagmax := (SELECT id FROM operadoras WHERE tenant_id=@T AND nome='TAG MAX' LIMIT 1);

-- APN tagmax.br
INSERT INTO apns (tenant_id, nome, apn, usuario, senha, operadora_id, status, created_at)
SELECT @T, 'TAG MAX', 'tagmax.br', 'max', 'max', @op_tagmax, 'ativo', NOW()
WHERE NOT EXISTS (SELECT 1 FROM apns WHERE tenant_id=@T AND nome='TAG MAX' AND apn='tagmax.br');

-- Tecnologia TAG APPLE
INSERT INTO tecnologias (tenant_id, nome, descricao, status, created_at)
SELECT @T, 'TAG APPLE', 'TAG/BLE', 'ativo', NOW()
WHERE NOT EXISTS (SELECT 1 FROM tecnologias WHERE tenant_id=@T AND nome='TAG APPLE');

-- ============================================================
-- 3) device_models TAGMAX V1..V6 (idempotente: DELETE+INSERT)
-- ============================================================
DELETE FROM device_models
  WHERE tenant_id=@T AND fabricante='TrackMax' AND nome LIKE 'TAGMAX%';

INSERT INTO device_models
  (tenant_id, nome, modelo, fabricante, portas, tipo, protocolo,
   com_bateria, vida_util_anos, alimentacao, caracteristicas,
   observacao, status, created_at, updated_at)
VALUES
(@T, 'TAGMAX V1', 'V1 BLE',  'TrackMax', 'V1', 'pessoal', 'TMAX',
 1, 2, 'Pilha CR2450 (540-600 mAh)', 'BLE,Compacto',
 'Modelo compacto e economico, ideal para monitoramento basico de bens pessoais e veiculos. Autonomia de ate 2 anos.',
 'ativo', NOW(), NOW()),

(@T, 'TAGMAX V2', 'V2 BLE',  'TrackMax', 'V2', 'pessoal', 'TMAX',
 1, 3, 'Pilha CR2477 (900-1000 mAh)', 'BLE,Autonomia Estendida',
 'Maior autonomia de bateria, perfeito para monitoramento prolongado sem necessidade de manutencao frequente. Autonomia de ate 3 anos.',
 'ativo', NOW(), NOW()),

(@T, 'TAGMAX V3', 'V3 BLE IP67', 'TrackMax', 'V3', 'pessoal', 'TMAX',
 1, 3, 'Pilha CR2477 (900-1000 mAh)', 'BLE,IP67',
 'Resistente a agua e poeira com certificacao IP67. Ideal para ambientes externos e condicoes adversas. Autonomia de ate 3 anos.',
 'ativo', NOW(), NOW()),

(@T, 'TAGMAX V4', 'V4 BLE IP67 Iman', 'TrackMax', 'V4', 'pessoal', 'TMAX',
 1, 3, 'Pilha CR2477 (900-1000 mAh)', 'BLE,IP67,Magnetico',
 'Combina protecao IP67 com fixacao magnetica. Instalacao instantanea em superficies metalicas, perfeito para veiculos e maquinas. Autonomia de ate 3 anos.',
 'ativo', NOW(), NOW()),

(@T, 'TAGMAX V5', 'V5 BLE Cabeada', 'TrackMax', 'V5', 'pessoal', 'TMAX',
 0, NULL, '5V a 36V DC (sem pilha)', 'BLE,Cabeada,Frota',
 'Modelo com alimentacao externa por fios (5V a 36V). Autonomia ilimitada quando conectado a bateria do veiculo. Ideal para frotas e uso permanente.',
 'ativo', NOW(), NOW()),

(@T, 'TAGMAX V6', 'V6 BLE Chaveiro', 'TrackMax', 'V6', 'pessoal', 'TMAX',
 1, 3, 'Pilha CR2477 (900-1000 mAh)', 'BLE,Chaveiro',
 'Formato chaveiro compacto com autonomia de ate 3 anos. Perfeito para monitoramento prolongado sem necessidade de manutencao frequente.',
 'ativo', NOW(), NOW());

-- ============================================================
-- 4) Showroom: 60 TAGs (10 por modelo) em devices + chips
--    iccid = numero = linha = identificador (regra "repetir o ID DA TAG")
-- ============================================================

-- Limpa devices/chips de TAGs ja inseridos no showroom (idempotente)
DELETE c FROM chips c
  WHERE c.tenant_id=@T AND c.operadora='TAG MAX';

DELETE d FROM devices d
  JOIN device_models dm ON dm.id = d.device_model_id
  WHERE d.tenant_id=@T AND dm.fabricante='TrackMax' AND dm.nome LIKE 'TAGMAX%';

-- Insere 60 devices (10 por modelo). Identificador padrao TAG-<modelo>-<seq>
-- Ex: TAG-V1-00001, TAG-V1-00002, ..., TAG-V6-00010
INSERT INTO devices
  (tenant_id, imei, identificador, device_model_id, modelo, fabricante, tecnologia,
   com_chip, fornecedor, valor, status, created_at, updated_at)
SELECT
  @T,
  CONCAT('TAGMAX', LPAD(dm_rn.rn * 100 + n.i, 9, '0')) AS imei,
  CONCAT('TAG-', dm_rn.suffix, '-', LPAD(n.i, 5, '0'))  AS identificador,
  dm_rn.id,
  dm_rn.nome,
  'TrackMax',
  'TAG APPLE',
  1, 'TrackMax',
  CASE dm_rn.suffix
    WHEN 'V1' THEN 49.90
    WHEN 'V2' THEN 69.90
    WHEN 'V3' THEN 89.90
    WHEN 'V4' THEN 99.90
    WHEN 'V5' THEN 79.90
    WHEN 'V6' THEN 79.90
    ELSE 69.90
  END,
  'estoque', NOW(), NOW()
FROM (
  SELECT id, nome,
         SUBSTRING_INDEX(SUBSTRING_INDEX(modelo, ' ', 1), ' ', -1) AS suffix,
         ROW_NUMBER() OVER (ORDER BY id) - 1 AS rn
  FROM device_models
  WHERE tenant_id=@T AND fabricante='TrackMax' AND nome LIKE 'TAGMAX%'
) dm_rn
CROSS JOIN (
  SELECT 1 AS i UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5
  UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9 UNION SELECT 10
) n;

-- Insere chips com iccid=numero=linha=identificador da TAG
-- (regra: ICCID e CHIP repetem o ID DA TAG)
INSERT INTO chips
  (tenant_id, iccid, numero, telefone, linha, operadora, fornecedor, valor,
   pacote_dados, apn, status, created_at, updated_at)
SELECT
  @T,
  d.identificador,
  d.identificador,
  d.identificador,
  d.identificador,
  'TAG MAX',
  'TrackMax',
  0,
  'Sem rede (BLE)',
  'tagmax.br',
  'em_uso',
  NOW(), NOW()
FROM devices d
JOIN device_models dm ON dm.id = d.device_model_id
WHERE d.tenant_id=@T AND dm.fabricante='TrackMax' AND dm.nome LIKE 'TAGMAX%';

-- ============================================================
-- RESUMO
-- ============================================================
SELECT 'modelos' AS tabela, COUNT(*) AS qtd
  FROM device_models WHERE tenant_id=@T AND fabricante='TrackMax' AND nome LIKE 'TAGMAX%'
UNION ALL
SELECT 'tags_devices', COUNT(*)
  FROM devices d JOIN device_models dm ON dm.id=d.device_model_id
  WHERE d.tenant_id=@T AND dm.fabricante='TrackMax' AND dm.nome LIKE 'TAGMAX%'
UNION ALL
SELECT 'tags_chips', COUNT(*) FROM chips WHERE tenant_id=@T AND operadora='TAG MAX'
UNION ALL
SELECT 'operadoras_tagmax', COUNT(*) FROM operadoras WHERE tenant_id=@T AND nome='TAG MAX'
UNION ALL
SELECT 'apns_tagmax', COUNT(*) FROM apns WHERE tenant_id=@T AND nome='TAG MAX'
UNION ALL
SELECT 'tecnologias_tag_apple', COUNT(*) FROM tecnologias WHERE tenant_id=@T AND nome='TAG APPLE';

SELECT nome, modelo, com_bateria, vida_util_anos, alimentacao, caracteristicas
  FROM device_models
  WHERE tenant_id=@T AND fabricante='TrackMax' AND nome LIKE 'TAGMAX%'
  ORDER BY nome;
