-- ============================================================
-- RASTOR - NPS pos-OS (Net Promoter Score automatico apos conclusao de OS)
--
-- Idempotente. Cria tabela nps_responses se nao existir.
-- ============================================================

USE tracktvo_rastor_v1;

CREATE TABLE IF NOT EXISTS nps_responses (
  id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id          BIGINT UNSIGNED NOT NULL,
  client_id          BIGINT UNSIGNED NULL,
  service_order_id   BIGINT UNSIGNED NULL,
  token              VARCHAR(64)     NOT NULL,
  nota               TINYINT         NULL COMMENT '0-10',
  comentario         TEXT            NULL,
  whatsapp_enviado   TINYINT(1)      NOT NULL DEFAULT 0,
  respondido_em      DATETIME        NULL,
  created_at         DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_token (token),
  KEY idx_tenant_client (tenant_id, client_id),
  KEY idx_tenant_so (tenant_id, service_order_id),
  KEY idx_tenant_resp (tenant_id, respondido_em)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SELECT 'nps_responses table OK' AS status, COUNT(*) AS rows_count FROM nps_responses;
