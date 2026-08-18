-- ============================================================
-- RASTOR - Funil de Vendas (Pipeline) - extensao client_leads
--
-- Idempotente. Adiciona campos pra suportar pipeline completo:
--   - estagio (novo/qualificado/proposta/negociacao/ganho/perdido)
--   - origem (site, indicacao, etc)
--   - valor_estimado (R$)
--   - veiculo_marca / veiculo_ano / veiculo_quantidade
--   - whatsapp / email_secundario
--   - motivo_perda + motivo_detalhe
--   - proxima_acao (datetime)
--   - observacao (text)
--   - client_id (FK quando convertido)
--   - data_conversao
--
-- Migra dados existentes (status -> estagio).
-- Popula 80 leads ficticios distribuidos pelos estagios pra showroom.
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

-- ============================================================
-- 1) ALTER TABLE (idempotente via INFORMATION_SCHEMA)
-- ============================================================

DROP PROCEDURE IF EXISTS add_col_if_missing;
DELIMITER $$
CREATE PROCEDURE add_col_if_missing(IN p_col VARCHAR(64), IN p_def TEXT)
BEGIN
  DECLARE col_exists INT DEFAULT 0;
  SELECT COUNT(*) INTO col_exists FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'client_leads' AND COLUMN_NAME = p_col;
  IF col_exists = 0 THEN
    SET @s := CONCAT('ALTER TABLE client_leads ADD COLUMN ', p_col, ' ', p_def);
    PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

CALL add_col_if_missing('estagio',            "VARCHAR(30) NOT NULL DEFAULT 'novo' AFTER status");
CALL add_col_if_missing('origem',             "VARCHAR(50) NULL AFTER estagio");
CALL add_col_if_missing('valor_estimado',     "DECIMAL(10,2) NOT NULL DEFAULT 0 AFTER origem");
CALL add_col_if_missing('veiculo_marca',      "VARCHAR(100) NULL AFTER veiculo_modelo");
CALL add_col_if_missing('veiculo_ano',        "VARCHAR(4) NULL AFTER veiculo_marca");
CALL add_col_if_missing('veiculo_quantidade', "INT NOT NULL DEFAULT 1 AFTER veiculo_ano");
CALL add_col_if_missing('whatsapp',           "VARCHAR(20) NULL AFTER telefone");
CALL add_col_if_missing('email_secundario',   "VARCHAR(255) NULL AFTER email");
CALL add_col_if_missing('motivo_perda',       "VARCHAR(50) NULL AFTER updated_at");
CALL add_col_if_missing('motivo_detalhe',     "TEXT NULL AFTER motivo_perda");
CALL add_col_if_missing('proxima_acao',       "DATETIME NULL AFTER motivo_detalhe");
CALL add_col_if_missing('observacao',         "TEXT NULL AFTER proxima_acao");
CALL add_col_if_missing('client_id',          "BIGINT UNSIGNED NULL AFTER observacao");
CALL add_col_if_missing('data_conversao',     "DATETIME NULL AFTER client_id");

DROP PROCEDURE add_col_if_missing;

-- Migra status legado pra estagio
UPDATE client_leads SET estagio =
  CASE status
    WHEN 'novo'       THEN 'novo'
    WHEN 'contatado'  THEN 'qualificado'
    WHEN 'convertido' THEN 'ganho'
    WHEN 'descartado' THEN 'perdido'
    ELSE 'novo'
  END
WHERE tenant_id = @T AND (estagio = '' OR estagio IS NULL OR estagio = 'novo');

-- ============================================================
-- 2) Showroom: 80 leads ficticios distribuidos
-- ============================================================

DELETE FROM client_leads WHERE tenant_id = @T;

-- 25 NOVOS, 18 QUALIFICADOS, 14 PROPOSTAS, 9 NEGOCIACAO, 8 GANHOS, 6 PERDIDOS = 80
SET @cnt_sellers := (SELECT COUNT(*) FROM sellers WHERE tenant_id = @T AND status = 'ativo' AND user_id IS NOT NULL);

-- Helper: tabela com 80 nomes ficticios + dados
INSERT INTO client_leads
  (tenant_id, nome, cpf_cnpj, telefone, whatsapp, email,
   cidade, estado, veiculo_modelo, veiculo_marca, veiculo_ano, veiculo_quantidade,
   plano, valor_estimado, origem, estagio, status, vendedor_id, observacao,
   created_at, updated_at)
SELECT
  @T,
  CONCAT('LEAD - ', ELT(1 + (n.i MOD 20),
    'Carlos','Patricia','Roberto','Aline','Marcio','Renata','Bruno','Daniela',
    'Gustavo','Larissa','Felipe','Camila','Andre','Juliana','Rafael','Beatriz',
    'Marcelo','Fernanda','Eduardo','Mariana'),
    ' ', ELT(1 + ((n.i*3) MOD 15),
    'Silva','Santos','Oliveira','Souza','Lima','Pereira','Costa','Ferreira',
    'Almeida','Rodrigues','Cardoso','Mendes','Vasconcelos','Tavares','Bezerra'),
    ' ', LPAD(n.i, 3, '0')),
  -- CPF/CNPJ
  IF(n.i MOD 5 = 0,
    CONCAT(LPAD(FLOOR(RAND(n.i*7) * 100000000), 8, '0'), '/0001-', LPAD(FLOOR(RAND(n.i*11) * 100), 2, '0')),
    CONCAT(LPAD(FLOOR(RAND(n.i*13) * 1000), 3, '0'), '.',
           LPAD(FLOOR(RAND(n.i*17) * 1000), 3, '0'), '.',
           LPAD(FLOOR(RAND(n.i*19) * 1000), 3, '0'), '-',
           LPAD(FLOOR(RAND(n.i*23) * 100),  2, '0'))),
  -- telefone
  CONCAT('(85) 9', LPAD(FLOOR(RAND(n.i*7)  * 100000000), 8, '0')),
  CONCAT('5585',   LPAD(FLOOR(RAND(n.i*11) * 100000000), 9, '0')),
  CONCAT(LOWER(REPLACE(ELT(1 + (n.i MOD 8), 'carlos','patricia','roberto','aline','marcio','renata','bruno','daniela'), ' ', '')),
         '.', LPAD(n.i, 3, '0'), '@example.com'),
  -- cidade/estado
  ELT(1 + (n.i MOD 5), 'Fortaleza','Caucaia','Maracanau','Eusebio','Sobral'),
  'CE',
  -- veiculo
  ELT(1 + (n.i MOD 8), 'Onix','HB20','Strada','Saveiro','Argo','Civic','Corolla','Polo'),
  ELT(1 + (n.i MOD 6), 'Chevrolet','Hyundai','Fiat','Volkswagen','Honda','Toyota'),
  CAST(2018 + (n.i MOD 8) AS CHAR),
  CASE WHEN n.i MOD 7 = 0 THEN 1 + (n.i MOD 5) ELSE 1 END,
  -- plano
  ELT(1 + (n.i MOD 4), 'Plano Basico Mensal','Plano Premium Anual (12 meses)','Plano Master Bienal (24 meses)','Plano Cortesia (Periodo de Teste)'),
  -- valor estimado
  ELT(1 + (n.i MOD 4), 89.90, 79.90, 69.90, 0) * (CASE WHEN n.i MOD 7 = 0 THEN (1 + (n.i MOD 5)) ELSE 1 END),
  -- origem
  ELT(1 + (n.i MOD 7), 'site','whatsapp','indicacao','instagram','google_ads','facebook_ads','telefone'),
  -- estagio (distribuido)
  CASE
    WHEN n.i <= 25                THEN 'novo'
    WHEN n.i <= 25 + 18           THEN 'qualificado'
    WHEN n.i <= 25 + 18 + 14      THEN 'proposta'
    WHEN n.i <= 25 + 18 + 14 + 9  THEN 'negociacao'
    WHEN n.i <= 25 + 18 + 14 + 9 + 8  THEN 'ganho'
    ELSE 'perdido'
  END,
  -- status legado
  CASE
    WHEN n.i <= 25                THEN 'novo'
    WHEN n.i <= 25 + 18           THEN 'contatado'
    WHEN n.i <= 25 + 18 + 14 + 9 + 8  THEN 'contatado'
    WHEN n.i <= 25 + 18 + 14 + 9 + 8 + 0 THEN 'convertido'
    ELSE 'descartado'
  END,
  -- vendedor_id (round robin entre sellers - LIMIT OFFSET com expressao
  -- nao funciona em MariaDB, entao usamos ROW_NUMBER() na subquery)
  (SELECT s.user_id FROM (
     SELECT user_id, (ROW_NUMBER() OVER (ORDER BY id) - 1) AS rn
     FROM sellers WHERE tenant_id = @T AND status = 'ativo' AND user_id IS NOT NULL
   ) s WHERE s.rn = ((n.i - 1) MOD @cnt_sellers) LIMIT 1),
  -- observacao
  ELT(1 + (n.i MOD 5),
    'Cliente interessado em rastreador 4G',
    'Solicitou orcamento de instalacao + monitoramento',
    'Frota de transporte, busca solucao com geocerca',
    'Veiculo financiado, banco exige rastreador',
    'Usa o veiculo para trabalho, quer protecao'),
  -- created_at: distribuir nos ultimos 60 dias
  DATE_SUB(NOW(), INTERVAL FLOOR(RAND(n.i*29) * 60) DAY),
  NOW()
FROM (
  SELECT (h*10 + d + 1) AS i FROM
    (SELECT 0 AS h UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4
     UNION SELECT 5 UNION SELECT 6 UNION SELECT 7) hh
  CROSS JOIN
    (SELECT 0 AS d UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4
     UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) dd
  WHERE (h*10 + d + 1) <= 80
) n;

-- ============================================================
-- 3) Marca alguns ganhos com motivo e link pra cliente convertido
--    (apenas espelha um fluxo real; nao cria de fato registros em clients)
-- ============================================================

UPDATE client_leads SET data_conversao = updated_at
  WHERE tenant_id = @T AND estagio = 'ganho';

UPDATE client_leads SET
  motivo_perda = ELT(1 + (id MOD 5), 'preco', 'sem_interesse', 'concorrente', 'sem_contato', 'outros'),
  motivo_detalhe = 'Lead descartado conforme follow-up'
  WHERE tenant_id = @T AND estagio = 'perdido';

-- Marca proxima_acao em alguns leads ativos
UPDATE client_leads SET proxima_acao = DATE_ADD(NOW(), INTERVAL (id MOD 7) DAY)
  WHERE tenant_id = @T AND estagio IN ('novo','qualificado','proposta','negociacao')
    AND id MOD 3 = 0;

-- ============================================================
-- RESUMO
-- ============================================================
SELECT estagio, COUNT(*) AS qtd, ROUND(SUM(valor_estimado), 2) AS valor_total
  FROM client_leads
  WHERE tenant_id = @T
  GROUP BY estagio
  ORDER BY FIELD(estagio, 'novo','qualificado','proposta','negociacao','ganho','perdido');

SELECT origem, COUNT(*) AS qtd
  FROM client_leads WHERE tenant_id = @T
  GROUP BY origem ORDER BY qtd DESC;
