-- ============================================================
-- RASTOR - Gateway de SMS (TrackMAX SMS API v1)
--
-- Idempotente. Cria a tabela sms_queue se nao existir.
--
-- sms_queue e o registro local de tudo que saiu pelo gateway: o texto
-- efetivamente enviado (ja normalizado para 160 caracteres), o id devolvido
-- pelo provedor e o ultimo status de entrega conhecido. E ele que responde
-- "esta mensagem chegou?" sem depender de o gateway manter historico.
-- ============================================================

USE tracktvo_rastor_v1;

CREATE TABLE IF NOT EXISTS sms_queue (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id       BIGINT UNSIGNED NOT NULL,
  client_id       BIGINT UNSIGNED NULL,
  invoice_id      BIGINT UNSIGNED NULL,
  numero          VARCHAR(20)     NOT NULL,
  cliente_nome    VARCHAR(255)    NULL,
  texto           TEXT            NOT NULL,
  status          VARCHAR(20)     NOT NULL DEFAULT 'pendente' COMMENT 'pendente|enviado|falha',
  provider_id     VARCHAR(64)     NULL COMMENT 'id devolvido pelo gateway',
  provider_mt_id  VARCHAR(64)     NULL COMMENT 'mtId da operadora',
  entrega_status  VARCHAR(30)     NULL COMMENT 'deliveryStatus consultado no gateway',
  operadora       VARCHAR(60)     NULL,
  erro            TEXT            NULL,
  enviado_em      DATETIME        NULL,
  created_at      DATETIME        NULL,
  updated_at      DATETIME        NULL,
  PRIMARY KEY (id),
  KEY idx_tenant_status (tenant_id, status),
  KEY idx_tenant_provider (tenant_id, provider_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SELECT 'sms_queue table OK' AS status, COUNT(*) AS rows_count FROM sms_queue;
