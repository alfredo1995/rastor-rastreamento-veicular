-- ============================================================
-- RASTOR - Tabela payouts (Fechamentos mensais de vendedores e tecnicos)
--
-- Idempotente. Cria tabela se nao existir.
-- ============================================================

USE tracktvo_rastor_v1;

CREATE TABLE IF NOT EXISTS payouts (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id       BIGINT UNSIGNED NOT NULL,
  tipo            VARCHAR(20)     NOT NULL COMMENT 'vendedor | tecnico',
  pessoa_id       BIGINT UNSIGNED NOT NULL COMMENT 'sellers.id ou installers.id ou users.id',
  pessoa_origem   VARCHAR(20)     NULL COMMENT 'sellers | installers | users',
  pessoa_nome     VARCHAR(255)    NOT NULL COMMENT 'snapshot do nome no momento do fechamento',
  periodo         VARCHAR(7)      NOT NULL COMMENT 'YYYY-MM',
  valor_total     DECIMAL(10, 2)  NOT NULL DEFAULT 0,
  valor_pago      DECIMAL(10, 2)  NOT NULL DEFAULT 0,
  status          VARCHAR(20)     NOT NULL DEFAULT 'pendente' COMMENT 'pendente | parcial | pago | cancelado',
  forma_pagamento VARCHAR(30)     NULL COMMENT 'pix | transferencia | dinheiro | boleto | outros',
  ciclo           VARCHAR(20)     NOT NULL DEFAULT 'mensal' COMMENT 'mensal | quinzenal',
  comprovante_url VARCHAR(500)    NULL,
  nf_url          VARCHAR(500)    NULL,
  observacao      TEXT            NULL,
  data_pagamento  DATETIME        NULL,
  created_at      DATETIME        NULL,
  updated_at      DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_tenant_tipo_pessoa_periodo (tenant_id, tipo, pessoa_id, periodo),
  KEY idx_tenant_periodo (tenant_id, periodo),
  KEY idx_tenant_tipo (tenant_id, tipo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SELECT 'payouts table OK' AS status, COUNT(*) AS rows_count FROM payouts;
