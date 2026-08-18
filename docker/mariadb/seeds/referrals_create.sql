-- ============================================================
-- RASTOR - Programa de Indicacao (Referrals)
-- "Indique e ganhe": cada cliente tem codigo unico; novo lead pode
-- usar o codigo na landing pra creditar o indicador.
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

-- Coluna referral_code em clients (idempotente)
DROP PROCEDURE IF EXISTS add_col_clients;
DELIMITER $$
CREATE PROCEDURE add_col_clients(IN p_col VARCHAR(64), IN p_def TEXT)
BEGIN
  DECLARE col_exists INT DEFAULT 0;
  SELECT COUNT(*) INTO col_exists FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'clients' AND COLUMN_NAME = p_col;
  IF col_exists = 0 THEN
    SET @s := CONCAT('ALTER TABLE clients ADD COLUMN ', p_col, ' ', p_def);
    PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

CALL add_col_clients('referral_code', "VARCHAR(20) NULL UNIQUE AFTER usuario_plataforma");

DROP PROCEDURE add_col_clients;

-- Gera codigo pra cada cliente que nao tem ainda
-- Formato: <iniciais nome (2)>-<random hex 4>
UPDATE clients
SET referral_code = CONCAT(
  UPPER(LEFT(REPLACE(REPLACE(nome, ' ', ''), '-', ''), 4)),
  '-',
  SUBSTRING(MD5(CONCAT(id, '|', RAND())), 1, 5)
)
WHERE tenant_id = @T AND referral_code IS NULL;

-- Tabela referrals
CREATE TABLE IF NOT EXISTS referrals (
  id                    BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tenant_id             BIGINT UNSIGNED NOT NULL,
  indicador_client_id   BIGINT UNSIGNED NOT NULL,
  indicado_lead_id      BIGINT UNSIGNED NULL,
  indicado_client_id    BIGINT UNSIGNED NULL,
  codigo_usado          VARCHAR(20)     NOT NULL,
  status                VARCHAR(20)     NOT NULL DEFAULT 'pendente' COMMENT 'pendente|qualificado|convertido|cancelado',
  recompensa_valor      DECIMAL(10, 2)  NOT NULL DEFAULT 0,
  recompensa_aplicada   TINYINT(1)      NOT NULL DEFAULT 0,
  observacao            TEXT            NULL,
  data_indicacao        DATETIME        NULL,
  data_conversao        DATETIME        NULL,
  created_at            DATETIME        NULL,
  updated_at            DATETIME        NULL,
  PRIMARY KEY (id),
  KEY idx_tenant_indicador (tenant_id, indicador_client_id),
  KEY idx_tenant_status (tenant_id, status),
  KEY idx_codigo (codigo_usado)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================
-- RESUMO
-- ============================================================
SELECT
  (SELECT COUNT(*) FROM clients WHERE tenant_id=@T AND referral_code IS NOT NULL) AS clientes_com_codigo,
  (SELECT COUNT(*) FROM clients WHERE tenant_id=@T) AS total_clientes,
  (SELECT COUNT(*) FROM referrals WHERE tenant_id=@T) AS referrals_total;

SELECT id, nome, referral_code FROM clients WHERE tenant_id=@T LIMIT 5;
