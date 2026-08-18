-- ============================================================
-- RASTOR - Nota fiscal de servico (NFS-e)
--
-- Idempotente. Cria as quatro tabelas do servico OPCIONAL de emissao.
-- Servidor criado por `prisma db push` ja tem tudo isto; este arquivo existe
-- para o caminho legado, que sobe o banco por SQL.
--
-- Nada aqui muda o comportamento de quem nao contratou: sem linha em
-- fiscal_contracts, a emissao e recusada e o resto do sistema segue igual.
-- ============================================================

USE tracktvo_rastor_v1;

-- ── Catalogo de pacotes (plataforma) ─────────────────────────
CREATE TABLE IF NOT EXISTS fiscal_packages (
  id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nome            VARCHAR(100)    NOT NULL,
  descricao       VARCHAR(255)    NULL,
  notas_incluidas INT             NOT NULL DEFAULT 0 COMMENT 'franquia mensal',
  valor_mensal    DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  valor_excedente DECIMAL(10,2)   NULL COMMENT 'NULO = pacote nao admite excedente',
  status          VARCHAR(20)     NOT NULL DEFAULT 'ativo',
  created_at      DATETIME        NULL,
  updated_at      DATETIME        NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Contratacao por CNPJ ─────────────────────────────────────
-- O CNPJ fica gravado no contrato, e nao so o vinculo com a empresa: e sob
-- ele que a nota sai, e se o cadastro mudar depois, o contrato continua
-- dizendo sob qual documento o servico foi vendido.
CREATE TABLE IF NOT EXISTS fiscal_contracts (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id  BIGINT UNSIGNED NOT NULL,
  cnpj       VARCHAR(20)     NOT NULL,
  package_id BIGINT UNSIGNED NOT NULL,
  status     VARCHAR(20)     NOT NULL DEFAULT 'ativo' COMMENT 'ativo|suspenso|cancelado',
  inicio     DATE            NOT NULL,
  fim        DATE            NULL COMMENT 'NULO = vigencia aberta',
  observacao TEXT            NULL,
  created_at DATETIME        NULL,
  updated_at DATETIME        NULL,
  PRIMARY KEY (id),
  KEY idx_fiscal_contracts_tenant_status (tenant_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Dados que a prefeitura exige, por empresa ────────────────
-- `provider` escolhe por onde a nota sai: 'asaas' ou 'captureservices'
-- (portalenfse.com.br). Os campos do bloco de baixo so o CaptureServices usa —
-- o Asaas resolve prestador e tributos pela propria conta, enquanto o outro
-- exige tudo em cada emissao.
CREATE TABLE IF NOT EXISTS fiscal_settings (
  id                     BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id              BIGINT UNSIGNED NOT NULL,
  provider               VARCHAR(30)     NOT NULL DEFAULT 'asaas',
  municipal_service_id   VARCHAR(60)     NULL COMMENT 'quando a prefeitura publica lista',
  municipal_service_code VARCHAR(60)     NULL COMMENT 'quando nao publica',
  municipal_service_name VARCHAR(255)    NULL,
  descricao_servico      TEXT            NULL,
  aliquota_iss           DECIMAL(5,2)    NOT NULL DEFAULT 0.00,
  iss_retido             TINYINT(1)      NOT NULL DEFAULT 0,
  deducoes               DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  observacoes            TEXT            NULL,
  dias_para_emitir       INT             NOT NULL DEFAULT 0,
  inscricao_municipal    VARCHAR(30)     NULL COMMENT 'CaptureServices: sIM',
  tributacao_rps         VARCHAR(10)     NOT NULL DEFAULT 'T' COMMENT 'CaptureServices: sTributacaoRPS',
  aliquota_pis           DECIMAL(5,2)    NOT NULL DEFAULT 0.00,
  aliquota_cofins        DECIMAL(5,2)    NOT NULL DEFAULT 0.00,
  aliquota_csll          DECIMAL(5,2)    NOT NULL DEFAULT 0.00,
  aliquota_ir            DECIMAL(5,2)    NOT NULL DEFAULT 0.00,
  aliquota_ibs           DECIMAL(5,2)    NOT NULL DEFAULT 0.00 COMMENT 'reforma tributaria (layout 2026)',
  aliquota_cbs           DECIMAL(5,2)    NOT NULL DEFAULT 0.00 COMMENT 'reforma tributaria (layout 2026)',
  layout_2026            TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '1 = usa eNFSe2026 em vez de eNFSe',
  email_notificacao      VARCHAR(255)    NULL COMMENT 'copia da nota; vazio manda para o e-mail do cliente',
  created_at             DATETIME        NULL,
  updated_at             DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_fiscal_settings_tenant (tenant_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Notas pedidas ────────────────────────────────────────────
-- A linha existe mesmo quando a emissao falha: sem esse rastro nao ha como
-- responder "a nota daquela fatura saiu?" sem consultar a prefeitura uma a uma.
CREATE TABLE IF NOT EXISTS fiscal_notes (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id           BIGINT UNSIGNED NOT NULL,
  client_id           BIGINT UNSIGNED NULL,
  invoice_id          BIGINT UNSIGNED NULL,
  provider            VARCHAR(30)     NOT NULL DEFAULT 'asaas',
  provider_id         VARCHAR(100)    NULL,
  status              VARCHAR(30)     NOT NULL DEFAULT 'pendente',
  status_descricao    TEXT            NULL,
  numero              VARCHAR(60)     NULL,
  rps_serie           VARCHAR(20)     NULL,
  rps_numero          VARCHAR(60)     NULL,
  codigo_verificacao  VARCHAR(100)    NULL,
  valor               DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  deducoes            DECIMAL(10,2)   NOT NULL DEFAULT 0.00,
  descricao_servico   TEXT            NULL,
  competencia         DATE            NULL,
  pdf_url             VARCHAR(500)    NULL,
  xml_url             VARCHAR(500)    NULL,
  erro                TEXT            NULL,
  excedente           TINYINT(1)      NOT NULL DEFAULT 0 COMMENT '1 = passou da franquia',
  periodo             VARCHAR(7)      NOT NULL COMMENT 'YYYY-MM do PEDIDO',
  motivo_cancelamento TEXT            NULL,
  cancelada_em        DATETIME        NULL,
  created_at          DATETIME        NULL,
  updated_at          DATETIME        NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uniq_provider_nota (provider, provider_id),
  KEY idx_fiscal_notes_tenant_status (tenant_id, status),
  KEY idx_fiscal_notes_tenant_periodo (tenant_id, periodo),
  KEY idx_fiscal_notes_tenant_invoice (tenant_id, invoice_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ── Pacotes de exemplo ───────────────────────────────────────
-- So entram se o catalogo estiver vazio: sao ponto de partida editavel pelo
-- super_admin, nao tabela de precos oficial. O terceiro NAO admite excedente
-- de proposito, para o comportamento de bloqueio ficar visivel na demonstracao.
INSERT INTO fiscal_packages (nome, descricao, notas_incluidas, valor_mensal, valor_excedente, status, created_at, updated_at)
SELECT * FROM (
  SELECT 'NF Essencial' AS nome, 'Ate 50 notas por mes' AS descricao, 50 AS notas_incluidas,
         49.90 AS valor_mensal, 0.90 AS valor_excedente, 'ativo' AS status, NOW() AS created_at, NOW() AS updated_at
  UNION ALL SELECT 'NF Plus', 'Ate 200 notas por mes', 200, 149.90, 0.70, 'ativo', NOW(), NOW()
  UNION ALL SELECT 'NF Controlado', 'Ate 20 notas por mes, sem excedente', 20, 29.90, NULL, 'ativo', NOW(), NOW()
) AS novos
WHERE NOT EXISTS (SELECT 1 FROM fiscal_packages);

SELECT 'fiscal (NFS-e) OK' AS status,
       (SELECT COUNT(*) FROM fiscal_packages) AS pacotes,
       (SELECT COUNT(*) FROM fiscal_contracts) AS contratos;
