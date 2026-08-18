-- ============================================================
-- RASTOR - Ajustes pos-populate TrackMax (tenant 1)
--
-- Roda DEPOIS de populate_trackmax.sql. Idempotente.
--
-- 1) Remove modelos de outros fabricantes (globais e/ou tenant)
-- 2) Define protocolo='TMAX' nos modelos TrackMax
-- 3) Recria pacotes_mb (1 por operadora) com valor 6.90-10.90
-- 4) Preenche fornecedores com CNPJ/contato/telefone/email ficticios
-- 5) Preenche WhatsApp ficticio em clients sem whatsapp
-- 6) devices: 70% modelos 4G, 30% 2G; identificador a partir de 199522;
--    fabricante/modelo/tecnologia herdados do device_model
-- 7) chips: linha 5511xxxxxxxxx (13d), iccid 8955/8988 (20d),
--    fornecedor=TrackMax, valor/pacote_dados herdados do pacote da operadora
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

-- ============================================================
-- 1) DEVICE_MODELS: limpar nao-TrackMax e marcar protocolo
-- ============================================================

-- Remove modelos globais (tenant_id IS NULL) - todos eram nao-TrackMax
DELETE FROM device_models WHERE tenant_id IS NULL;

-- Tambem garante que dentro do tenant 1 so sobrem os TrackMax
DELETE FROM device_models WHERE tenant_id = @T AND fabricante <> 'TrackMax';

-- Protocolo TMAX para a linha TrackMax
UPDATE device_models SET protocolo = 'TMAX' WHERE tenant_id = @T AND fabricante = 'TrackMax';

-- ============================================================
-- 2) PACOTES_MB: 1 por operadora com APN cadastrada (valor 6.90-10.90)
-- ============================================================

DELETE FROM pacotes_mb WHERE tenant_id = @T;

INSERT INTO pacotes_mb (tenant_id, nome, operadora_id, franquia_mb, valor, periodicidade, status, created_at, updated_at)
SELECT
  @T,
  CONCAT('PACOTE ', o.nome),
  o.id,
  CASE
    WHEN o.nome = 'CHIP MAX' THEN 20
    WHEN o.nome = 'TIM'      THEN 15
    WHEN o.nome = 'VIVO'     THEN 10
    WHEN o.nome = 'CLARO'    THEN 15
    WHEN o.nome = 'ALGAR'    THEN 10
    ELSE 10
  END,
  -- valor entre 6.90 e 10.90 (faixa fixa por operadora p/ ser deterministico)
  CASE
    WHEN o.nome = 'CHIP MAX' THEN 10.90
    WHEN o.nome = 'TIM'      THEN  9.90
    WHEN o.nome = 'VIVO'     THEN  8.90
    WHEN o.nome = 'CLARO'    THEN  7.90
    WHEN o.nome = 'ALGAR'    THEN  6.90
    ELSE 8.90
  END,
  'mensal', 'ativo', NOW(), NOW()
FROM operadoras o
WHERE o.tenant_id = @T
  AND EXISTS (SELECT 1 FROM apns a WHERE a.tenant_id = @T AND a.operadora_id = o.id);

-- ============================================================
-- 3) FORNECEDORES: dados ficticios (CNPJ/Contato/Telefone/Email)
-- ============================================================

UPDATE fornecedores SET
  cnpj     = '12.345.678/0001-90',
  contato  = 'Joao Silva',
  telefone = '(11) 98765-4321',
  email    = 'comercial@trackmax.com.br'
WHERE tenant_id = @T AND nome = 'TrackMax';

UPDATE fornecedores SET
  cnpj     = '23.456.789/0001-12',
  contato  = 'Maria Santos',
  telefone = '(11) 97654-3210',
  email    = 'vendas@tmaxtelecom.com.br'
WHERE tenant_id = @T AND nome = 'TMAX Telecom';

UPDATE fornecedores SET
  cnpj     = '34.567.890/0001-34',
  contato  = 'Carlos Pereira',
  telefone = '(11) 96543-2109',
  email    = 'contato@maxmovel.com.br'
WHERE tenant_id = @T AND nome = 'Max Movel';

UPDATE fornecedores SET
  cnpj     = '45.678.901/0001-56',
  contato  = 'Ana Costa',
  telefone = '(11) 95432-1098',
  email    = 'parceria@google.com.br'
WHERE tenant_id = @T AND nome = 'Google';

-- ============================================================
-- 4) CLIENTS: WhatsApp ficticio onde estiver vazio
-- ============================================================

UPDATE clients
SET whatsapp = CONCAT('5511',
  LPAD(FLOOR(RAND(id) * 100000), 5, '0'),
  LPAD(FLOOR(RAND(id+1) * 10000), 4, '0')
)
WHERE tenant_id = @T AND (whatsapp IS NULL OR whatsapp = '');

-- ============================================================
-- 5) DEVICES: TrackMax (70% 4G), identificador 199522xxxxxx,
--    fabricante/modelo/tecnologia herdados do device_model
-- ============================================================

-- Pre-calcula contadores de modelos 4G e 2G (tenant 1, fabricante TrackMax, tipo veiculo)
SET @cnt_4g := (SELECT COUNT(*) FROM device_models WHERE tenant_id=@T AND fabricante='TrackMax' AND tipo='veiculo' AND modelo LIKE '%4G%');
SET @cnt_2g := (SELECT COUNT(*) FROM device_models WHERE tenant_id=@T AND fabricante='TrackMax' AND tipo='veiculo' AND modelo LIKE '%2G%');

-- Atribui device_model_id: 70% pra modelos 4G, 30% pra 2G.
-- Distribuicao deterministica baseada em (id MOD 10) e indice estavel
-- por modelo (ROW_NUMBER ordenado por id asc).
UPDATE devices d
JOIN (
  SELECT id, modelo,
         ROW_NUMBER() OVER (ORDER BY id) - 1 AS rn
  FROM device_models
  WHERE tenant_id=@T AND fabricante='TrackMax' AND tipo='veiculo' AND modelo LIKE '%4G%'
) m4g ON ((d.id MOD 10) < 7) AND (d.id MOD @cnt_4g) = m4g.rn
SET d.device_model_id = m4g.id
WHERE d.tenant_id = @T;

UPDATE devices d
JOIN (
  SELECT id, modelo,
         ROW_NUMBER() OVER (ORDER BY id) - 1 AS rn
  FROM device_models
  WHERE tenant_id=@T AND fabricante='TrackMax' AND tipo='veiculo' AND modelo LIKE '%2G%'
) m2g ON ((d.id MOD 10) >= 7) AND (d.id MOD @cnt_2g) = m2g.rn
SET d.device_model_id = m2g.id
WHERE d.tenant_id = @T;

-- Herda fabricante/modelo do device_model + tecnologia 4G/2G derivada do
-- campo modelo do device_model (4G ONE, X1 2G, etc) + identificador 199522...
UPDATE devices d
JOIN device_models dm ON dm.id = d.device_model_id
SET
  d.fabricante   = dm.fabricante,
  d.modelo       = dm.nome,
  d.tecnologia   = CASE
                     WHEN dm.modelo LIKE '%4G%' THEN '4G'
                     WHEN dm.modelo LIKE '%2G%' THEN '2G'
                     ELSE d.tecnologia
                   END,
  d.identificador = CONCAT('199522', LPAD(d.id, 6, '0'))
WHERE d.tenant_id = @T;

-- ============================================================
-- 6) CHIPS: linha 13d (5511...), iccid 20d (8955/8988...),
--    fornecedor TrackMax, valor + pacote herdados da operadora
-- ============================================================

-- Linha: 5511 + 9 digitos aleatorios (total 13)
UPDATE chips SET linha = CONCAT(
  '5511',
  LPAD(FLOOR(RAND(id*7) * 100000), 5, '0'),
  LPAD(FLOOR(RAND(id*11) * 10000), 4, '0')
) WHERE tenant_id = @T;

-- ICCID: 20 digitos. 8988 para CHIP MAX (mvno), 8955 para Vivo/Tim/Claro/Algar
UPDATE chips SET iccid = CONCAT(
  CASE WHEN UPPER(operadora) IN ('CHIP MAX','CHIPMAX') THEN '8988' ELSE '8955' END,
  LPAD(FLOOR(RAND(id*13) * 100000000), 8, '0'),
  LPAD(FLOOR(RAND(id*17) * 100000000), 8, '0')
) WHERE tenant_id = @T;

-- Fornecedor + valor/pacote herdados de pacotes_mb por operadora
UPDATE chips c
LEFT JOIN operadoras o
  ON o.tenant_id = c.tenant_id
 AND UPPER(o.nome) = UPPER(c.operadora)
LEFT JOIN pacotes_mb p
  ON p.tenant_id = c.tenant_id
 AND p.operadora_id = o.id
SET
  c.fornecedor   = 'TrackMax',
  c.pacote_dados = COALESCE(p.nome, c.pacote_dados),
  c.valor        = COALESCE(p.valor, c.valor)
WHERE c.tenant_id = @T;

-- ============================================================
-- RESUMO
-- ============================================================
SELECT
  (SELECT COUNT(*) FROM device_models WHERE tenant_id=@T)                                                     AS modelos_tenant,
  (SELECT COUNT(*) FROM device_models WHERE tenant_id IS NULL)                                                AS modelos_globais,
  (SELECT COUNT(*) FROM device_models WHERE tenant_id=@T AND protocolo='TMAX')                                AS modelos_tmax,
  (SELECT COUNT(*) FROM pacotes_mb    WHERE tenant_id=@T)                                                     AS pacotes,
  (SELECT COUNT(*) FROM fornecedores  WHERE tenant_id=@T AND cnpj IS NOT NULL)                                AS fornecedores_preenchidos,
  (SELECT COUNT(*) FROM clients       WHERE tenant_id=@T AND whatsapp IS NOT NULL AND whatsapp <> '')         AS clients_whatsapp,
  (SELECT COUNT(*) FROM devices       WHERE tenant_id=@T AND fabricante='TrackMax')                           AS devices_trackmax,
  (SELECT COUNT(*) FROM devices       WHERE tenant_id=@T AND modelo LIKE '%4G%')                              AS devices_4g,
  (SELECT COUNT(*) FROM devices       WHERE tenant_id=@T AND modelo LIKE '%2G%')                              AS devices_2g,
  (SELECT COUNT(*) FROM chips         WHERE tenant_id=@T AND fornecedor='TrackMax')                           AS chips_fornecedor,
  (SELECT COUNT(*) FROM chips         WHERE tenant_id=@T AND CHAR_LENGTH(linha)=13)                           AS chips_linha_13d,
  (SELECT COUNT(*) FROM chips         WHERE tenant_id=@T AND CHAR_LENGTH(iccid)=20)                           AS chips_iccid_20d;
