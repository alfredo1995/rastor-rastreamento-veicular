-- ============================================================
-- RASTOR - Setup da Agenda (Item 4 do roadmap)
--
-- Adiciona hora_agendada em service_orders e popula umas OS pra
-- amanha distribuidas entre os instaladores ativos.
-- Idempotente.
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

-- Coluna hora_agendada (idempotente)
DROP PROCEDURE IF EXISTS add_col_so;
DELIMITER $$
CREATE PROCEDURE add_col_so(IN p_col VARCHAR(64), IN p_def TEXT)
BEGIN
  DECLARE col_exists INT DEFAULT 0;
  SELECT COUNT(*) INTO col_exists FROM INFORMATION_SCHEMA.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'service_orders' AND COLUMN_NAME = p_col;
  IF col_exists = 0 THEN
    SET @s := CONCAT('ALTER TABLE service_orders ADD COLUMN ', p_col, ' ', p_def);
    PREPARE stmt FROM @s; EXECUTE stmt; DEALLOCATE PREPARE stmt;
  END IF;
END$$
DELIMITER ;

CALL add_col_so('hora_agendada', "VARCHAR(5) NULL DEFAULT '08:00' COMMENT 'HH:MM' AFTER data_agendada");

DROP PROCEDURE add_col_so;

-- ============================================================
-- Distribui ~30 OS para amanha em status 'agendada' entre instaladores
-- (so se nao tiver muitas OS amanha ja - idempotente)
-- ============================================================

SET @amanha := DATE_ADD(CURDATE(), INTERVAL 1 DAY);
SET @qtd_amanha := (SELECT COUNT(*) FROM service_orders
  WHERE tenant_id = @T AND data_agendada = @amanha AND status = 'agendada');

-- Se ja tem >= 20 agendadas para amanha, nao recria
SELECT IF(@qtd_amanha >= 20,
  'Ja tem agendadas para amanha, pulando',
  'Distribuindo OS para amanha') AS msg;

-- Pega ate 30 OS aberta/agendada existentes e distribui em horarios
-- sequenciais entre os instaladores ativos
SET @cnt_inst := (SELECT COUNT(*) FROM installers WHERE tenant_id = @T AND status = 'ativo');

-- Se tem pelo menos 1 instalador, redistribui
UPDATE service_orders so
JOIN (
  SELECT id,
         (ROW_NUMBER() OVER (ORDER BY id) - 1) AS rn
  FROM service_orders
  WHERE tenant_id = @T AND status IN ('aberta','agendada')
  LIMIT 30
) src ON src.id = so.id
JOIN (
  SELECT id, (ROW_NUMBER() OVER (ORDER BY id) - 1) AS rn
  FROM installers WHERE tenant_id = @T AND status = 'ativo'
) i ON i.rn = (src.rn % @cnt_inst)
SET so.installer_id = i.id,
    so.data_agendada = @amanha,
    so.hora_agendada = CONCAT(LPAD(8 + FLOOR(src.rn / @cnt_inst), 2, '0'), ':00'),
    so.status = 'agendada',
    so.updated_at = NOW()
WHERE @qtd_amanha < 20;

-- ============================================================
-- RESUMO
-- ============================================================
SELECT data_agendada, COUNT(*) AS qtd
  FROM service_orders WHERE tenant_id = @T AND status = 'agendada'
    AND data_agendada BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY)
  GROUP BY data_agendada
  ORDER BY data_agendada;

SELECT i.nome AS instalador, COUNT(so.id) AS os_amanha
  FROM installers i
  LEFT JOIN service_orders so ON so.installer_id = i.id
    AND so.tenant_id = i.tenant_id
    AND so.data_agendada = DATE_ADD(CURDATE(), INTERVAL 1 DAY)
    AND so.status = 'agendada'
  WHERE i.tenant_id = @T AND i.status = 'ativo'
  GROUP BY i.id, i.nome
  ORDER BY os_amanha DESC
  LIMIT 10;
