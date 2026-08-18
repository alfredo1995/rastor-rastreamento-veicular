-- ============================================================
-- RASTOR - Regua de Cobranca (Dunning)
--
-- 3 tabelas:
--   dunning_rules      = uma regua (configuracao raiz, varias por tenant)
--   dunning_steps      = passos ordenados de cada regua
--   dunning_executions = log de execucoes do worker (auditoria)
--
-- Idempotente. Cria regua padrao (com 7 passos) no tenant 1 se nao existir.
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

CREATE TABLE IF NOT EXISTS dunning_rules (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id   BIGINT UNSIGNED NOT NULL,
  nome        VARCHAR(100)    NOT NULL,
  descricao   VARCHAR(255)    NULL,
  ativo       TINYINT(1)      NOT NULL DEFAULT 1,
  is_default  TINYINT(1)      NOT NULL DEFAULT 0,
  created_at  DATETIME        NULL,
  updated_at  DATETIME        NULL,
  PRIMARY KEY (id),
  KEY idx_tenant_ativo (tenant_id, ativo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dunning_steps (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id       BIGINT UNSIGNED NOT NULL,
  dunning_rule_id BIGINT UNSIGNED NOT NULL,
  ordem           INT             NOT NULL DEFAULT 0,
  dias_offset     INT             NOT NULL COMMENT 'Negativo=antes vencimento, positivo=apos',
  canal           VARCHAR(20)     NOT NULL DEFAULT 'whatsapp' COMMENT 'whatsapp|email|sms|sistema',
  acao            VARCHAR(30)     NOT NULL DEFAULT 'notificar' COMMENT 'notificar|bloquear|desbloquear|cancelar',
  assunto         VARCHAR(255)    NULL,
  mensagem        TEXT            NULL COMMENT 'Aceita variaveis {cliente_nome},{valor},{vencimento},{link}',
  ativo           TINYINT(1)      NOT NULL DEFAULT 1,
  created_at      DATETIME        NULL,
  updated_at      DATETIME        NULL,
  PRIMARY KEY (id),
  KEY idx_tenant_rule (tenant_id, dunning_rule_id, ordem),
  CONSTRAINT fk_dunning_step_rule FOREIGN KEY (dunning_rule_id) REFERENCES dunning_rules(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS dunning_executions (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id       BIGINT UNSIGNED NOT NULL,
  invoice_id      BIGINT UNSIGNED NOT NULL,
  dunning_step_id BIGINT UNSIGNED NOT NULL,
  executado_em    DATETIME        NOT NULL,
  status          VARCHAR(40)     NOT NULL DEFAULT 'sucesso' COMMENT 'sucesso|falha|simulado|enfileirado_whatsapp|sem_integracao_whatsapp|simulado_bloquear|simulado_cancelar',
  detalhes        TEXT            NULL,
  PRIMARY KEY (id),
  KEY idx_tenant_invoice_step (tenant_id, invoice_id, dunning_step_id),
  KEY idx_tenant_invoice (tenant_id, invoice_id),
  KEY idx_executado_em (executado_em)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- Regua padrao para tenant 1 (idempotente)
-- ============================================================

SET @rule_id := (SELECT id FROM dunning_rules WHERE tenant_id=@T AND is_default=1 LIMIT 1);

INSERT INTO dunning_rules (tenant_id, nome, descricao, ativo, is_default, created_at, updated_at)
SELECT @T, 'Régua Padrão', 'Régua de cobrança padrão da empresa', 1, 1, NOW(), NOW()
WHERE @rule_id IS NULL;

SET @rule_id := (SELECT id FROM dunning_rules WHERE tenant_id=@T AND is_default=1 LIMIT 1);

-- 7 passos default. Recria se ja existir (idempotente)
DELETE FROM dunning_steps WHERE tenant_id=@T AND dunning_rule_id=@rule_id;

INSERT INTO dunning_steps
  (tenant_id, dunning_rule_id, ordem, dias_offset, canal, acao, assunto, mensagem, ativo, created_at, updated_at)
VALUES
(@T, @rule_id, 1, -3,  'whatsapp', 'notificar', NULL,
 'Olá {cliente_nome}, lembramos que sua fatura de {valor} vence em {vencimento}. Pagamento facil pelo PIX/boleto.',
 1, NOW(), NOW()),
(@T, @rule_id, 2, -1,  'whatsapp', 'notificar', NULL,
 'Olá {cliente_nome}, sua fatura de {valor} vence amanhã ({vencimento}). Evite atrasos!',
 1, NOW(), NOW()),
(@T, @rule_id, 3,  1,  'whatsapp', 'notificar', NULL,
 'Olá {cliente_nome}, sua fatura {numero} de {valor} venceu ontem. Pague hoje para evitar multa e juros.',
 1, NOW(), NOW()),
(@T, @rule_id, 4,  3,  'email',    'notificar', 'Fatura em atraso - regularize',
 'Sua fatura de {valor} esta em atraso ha 3 dias. Multa de 2% e juros aplicados. Use o link {link} para pagar.',
 1, NOW(), NOW()),
(@T, @rule_id, 5,  5,  'whatsapp', 'notificar', NULL,
 'ÚLTIMO AVISO: fatura de {valor} esta em atraso. Acesse {link} ou seu rastreador podera ser bloqueado em 5 dias.',
 1, NOW(), NOW()),
(@T, @rule_id, 6, 10,  'sistema',  'bloquear',  NULL,
 'Bloqueio automatico do rastreador apos 10 dias de atraso',
 1, NOW(), NOW()),
(@T, @rule_id, 7, 30,  'sistema',  'cancelar',  NULL,
 'Cancelamento automatico apos 30 dias de inadimplencia',
 1, NOW(), NOW());

-- ============================================================
-- RESUMO
-- ============================================================
SELECT 'rules' AS tabela, COUNT(*) AS qtd FROM dunning_rules WHERE tenant_id=@T
UNION ALL
SELECT 'steps', COUNT(*) FROM dunning_steps WHERE tenant_id=@T
UNION ALL
SELECT 'executions', COUNT(*) FROM dunning_executions WHERE tenant_id=@T;

SELECT s.ordem, s.dias_offset, s.canal, s.acao, s.assunto, LEFT(s.mensagem, 60) AS mensagem
  FROM dunning_steps s
  WHERE s.tenant_id=@T
  ORDER BY s.ordem;
