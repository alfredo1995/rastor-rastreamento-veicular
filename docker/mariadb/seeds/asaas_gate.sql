-- ============================================================
-- RASTOR - Gate de cobranca Asaas
--
-- Idempotente. Acrescenta as colunas que o gate precisa:
--
--   clients.provider_customer_id  id do cliente no gateway ("cus_..."). Sem
--                                 ele, cada fatura recriaria o cliente no
--                                 Asaas e duplicaria o cadastro.
--   payments.provider             origem do lancamento (asaas, mercadopago...)
--   payments.provider_id          id da cobranca no gateway
--
-- O indice unico (provider, provider_id) e o que impede pagamento duplicado:
-- o Asaas reenvia o mesmo webhook ate receber 200, e sem a chave cada
-- reentrega viraria um segundo pagamento da mesma fatura.
--
-- MariaDB nao aceita "ADD COLUMN IF NOT EXISTS" em toda versao, entao a
-- verificacao vai por information_schema + prepared statement.
-- ============================================================

USE tracktvo_rastor_v1;

-- ── clients.provider_customer_id ─────────────────────────────
SET @existe := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clients' AND COLUMN_NAME = 'provider_customer_id'
);
SET @ddl := IF(@existe = 0,
  'ALTER TABLE clients ADD COLUMN provider_customer_id VARCHAR(100) NULL COMMENT ''id do cliente no gateway de cobranca''',
  'SELECT ''clients.provider_customer_id ja existe''');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── payments.provider ────────────────────────────────────────
SET @existe := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'provider'
);
SET @ddl := IF(@existe = 0,
  'ALTER TABLE payments ADD COLUMN provider VARCHAR(30) NULL',
  'SELECT ''payments.provider ja existe''');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── payments.provider_id ─────────────────────────────────────
SET @existe := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND COLUMN_NAME = 'provider_id'
);
SET @ddl := IF(@existe = 0,
  'ALTER TABLE payments ADD COLUMN provider_id VARCHAR(100) NULL',
  'SELECT ''payments.provider_id ja existe''');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- ── indice unico anti-duplicidade ────────────────────────────
SET @existe := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'payments' AND INDEX_NAME = 'uniq_provider_payment'
);
SET @ddl := IF(@existe = 0,
  'ALTER TABLE payments ADD UNIQUE KEY uniq_provider_payment (provider, provider_id)',
  'SELECT ''payments.uniq_provider_payment ja existe''');
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SELECT 'asaas gate columns OK' AS status;
