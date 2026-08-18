-- ============================================================
-- RASTOR - Cria user demo "instalador@rastor.com.br" perfil instalador
-- e linka com o primeiro installer ativo (DEMO - Joao da Silva 01).
-- Idempotente.
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

-- 1) Cria o user (idempotente via NOT EXISTS)
INSERT INTO users (tenant_id, nome, email, senha, perfil, status, created_at, updated_at)
SELECT @T, 'Instalador Demo', 'instalador@rastor.com.br',
  '$2y$12$SY6/A0SiLDxqX.JC3OIGP.zNCJSNhLCKuBp.Kqct1DgoLjCSdnWSe',  -- bcrypt('Instalador@2025')
  'instalador', 'ativo', NOW(), NOW()
WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = 'instalador@rastor.com.br' AND tenant_id = @T);

SET @user_inst := (SELECT id FROM users WHERE email = 'instalador@rastor.com.br' AND tenant_id = @T LIMIT 1);

-- 2) Linka com o primeiro installer ativo do tenant que ainda nao tem user_id
UPDATE installers
SET user_id = @user_inst, updated_at = NOW()
WHERE tenant_id = @T
  AND id = (SELECT id FROM (
    SELECT id FROM installers WHERE tenant_id = @T AND status = 'ativo'
    ORDER BY id ASC LIMIT 1
  ) sub)
  AND (user_id IS NULL OR user_id = @user_inst);

-- 3) Reatribui ao menos 5 OS de amanha pra esse instalador (showroom)
SET @amanha := DATE_ADD(CURDATE(), INTERVAL 1 DAY);
SET @inst_id := (SELECT id FROM installers WHERE user_id = @user_inst AND tenant_id = @T LIMIT 1);

UPDATE service_orders
SET installer_id = @inst_id, updated_at = NOW()
WHERE tenant_id = @T
  AND data_agendada = @amanha
  AND status = 'agendada'
  AND id IN (
    SELECT id FROM (
      SELECT id FROM service_orders
      WHERE tenant_id = @T AND data_agendada = @amanha AND status = 'agendada'
      ORDER BY id ASC LIMIT 5
    ) sub
  );

-- ============================================================
-- RESUMO
-- ============================================================
SELECT u.id, u.nome, u.email, u.perfil, i.nome AS installer_nome, i.id AS installer_id,
       (SELECT COUNT(*) FROM service_orders so
         WHERE so.tenant_id = @T AND so.installer_id = i.id
           AND so.data_agendada = @amanha AND so.status = 'agendada') AS os_amanha
FROM users u
LEFT JOIN installers i ON i.user_id = u.id AND i.tenant_id = u.tenant_id
WHERE u.email = 'instalador@rastor.com.br';
