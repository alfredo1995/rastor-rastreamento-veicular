-- ============================================================
-- RASTOR - Ajustes 2: Operadoras (fornecedor + tecnologias) + Tecnologias (Conexao/Dados)
--
-- Idempotente. Roda quantas vezes for preciso.
--
-- 1) Operadoras ganha duas colunas: fornecedor_id (FK opcional pra
--    fornecedores) e tecnologias (CSV de nomes de tecnologias).
-- 2) Tecnologias.descricao recebe a categoria de Conexao/Dados:
--    - CELULAR        -> GSM 2G/4G, GSM 4GCATM1, GSM NBiot
--    - SATELITAL      -> SATELITAL BI, SATELITAL ONE
--    - IOT            -> LORA
--    - CELULAR + WIFI -> WIFI+GSM
-- 3) Popula operadoras do tenant 1 com fornecedor + tecnologias.
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

-- ============================================================
-- 1) ALTER TABLE operadoras (idempotente via INFORMATION_SCHEMA)
-- ============================================================

SET @col_fornecedor := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'operadoras' AND COLUMN_NAME = 'fornecedor_id');
SET @sql := IF(@col_fornecedor = 0,
  'ALTER TABLE operadoras ADD COLUMN fornecedor_id BIGINT UNSIGNED NULL AFTER tipo',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

SET @col_tecnologias := (SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'operadoras' AND COLUMN_NAME = 'tecnologias');
SET @sql := IF(@col_tecnologias = 0,
  'ALTER TABLE operadoras ADD COLUMN tecnologias TEXT NULL AFTER fornecedor_id',
  'SELECT 1');
PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

-- ============================================================
-- 2) Tecnologias: descricao com categoria Conexao/Dados
-- ============================================================

UPDATE tecnologias SET descricao = 'CELULAR'
  WHERE tenant_id = @T AND nome IN ('GSM 2G/4G', 'GSM 4GCATM1', 'GSM NBiot');

UPDATE tecnologias SET descricao = 'SATELITAL'
  WHERE tenant_id = @T AND nome IN ('SATELITAL BI', 'SATELITAL ONE');

UPDATE tecnologias SET descricao = 'IOT'
  WHERE tenant_id = @T AND nome IN ('LORA');

UPDATE tecnologias SET descricao = 'CELULAR + WIFI'
  WHERE tenant_id = @T AND nome IN ('WIFI+GSM');

-- ============================================================
-- 3) Operadoras: popular fornecedor_id e tecnologias
-- ============================================================

-- Captura ids dos fornecedores cadastrados
SET @forn_trackmax := (SELECT id FROM fornecedores WHERE tenant_id = @T AND nome = 'TrackMax'     LIMIT 1);
SET @forn_tmaxtel  := (SELECT id FROM fornecedores WHERE tenant_id = @T AND nome = 'TMAX Telecom' LIMIT 1);
SET @forn_maxmovel := (SELECT id FROM fornecedores WHERE tenant_id = @T AND nome = 'Max Movel'    LIMIT 1);

UPDATE operadoras SET fornecedor_id = @forn_tmaxtel,
  tecnologias = 'GSM 2G/4G,GSM 4GCATM1,GSM NBiot'
  WHERE tenant_id = @T AND nome = 'CHIP MAX';

UPDATE operadoras SET fornecedor_id = @forn_maxmovel,
  tecnologias = 'GSM 2G/4G,GSM 4GCATM1'
  WHERE tenant_id = @T AND nome = 'ALGAR';

UPDATE operadoras SET fornecedor_id = @forn_maxmovel,
  tecnologias = 'GSM 2G/4G,GSM 4GCATM1'
  WHERE tenant_id = @T AND nome = 'VIVO';

UPDATE operadoras SET fornecedor_id = @forn_maxmovel,
  tecnologias = 'GSM 2G/4G,GSM 4GCATM1'
  WHERE tenant_id = @T AND nome = 'CLARO';

UPDATE operadoras SET fornecedor_id = @forn_maxmovel,
  tecnologias = 'GSM 2G/4G,GSM 4GCATM1'
  WHERE tenant_id = @T AND nome = 'TIM';

-- ============================================================
-- RESUMO
-- ============================================================

SELECT 'tecnologias' AS tabela, descricao AS conexao_dados, COUNT(*) AS qtd
  FROM tecnologias WHERE tenant_id = @T
  GROUP BY descricao;

SELECT o.nome AS operadora, f.nome AS fornecedor, o.tecnologias
  FROM operadoras o
  LEFT JOIN fornecedores f ON f.id = o.fornecedor_id
  WHERE o.tenant_id = @T
  ORDER BY o.nome;
