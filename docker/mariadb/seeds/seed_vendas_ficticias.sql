-- ============================================================
-- RASTOR - Vendas ficticias para os 10 vendedores DEMO (tenant 1)
--
-- Estrutura: clients.vendedor_id e FK pra users.id, sellers.user_id
-- aponta pro user vendedor. Cria 1 user por seller (se nao existir),
-- liga sellers.user_id, distribui clients via vendedor_id, cria
-- seller_sales + seller_commissions pra maio/2026.
--
-- Idempotente.
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;
SET @MES_INI := '2026-05-01 00:00:00';
SET @MES_FIM := '2026-05-31 23:59:59';

-- ============================================================
-- 1) Cria 1 user por seller que nao tem user_id (perfil vendedor)
--    Email sintetico: vendedor.<seller_id>@rastor.local
--    Senha bcrypt do "Vendedor@2025" (mesmo padrao Admin@2025)
-- ============================================================
INSERT INTO users (tenant_id, nome, email, senha, perfil, status, created_at, updated_at)
SELECT s.tenant_id,
       s.nome,
       CONCAT('vendedor.', s.id, '@rastor.local'),
       '$2y$12$c2OwWp1Yx3OAKj6rrSUEzulpKRf.0YnkrI64v2aAEd0B3RyJDqJZ.',  -- bcrypt('Vendedor@2025')
       'vendedor',
       'ativo',
       NOW(), NOW()
FROM sellers s
LEFT JOIN users u ON u.email = CONCAT('vendedor.', s.id, '@rastor.local')
WHERE s.tenant_id = @T AND s.status = 'ativo' AND u.id IS NULL;

-- Liga sellers.user_id ao user recem-criado (idempotente: roda toda vez sem erro)
UPDATE sellers s
JOIN users u ON u.email = CONCAT('vendedor.', s.id, '@rastor.local') AND u.tenant_id = s.tenant_id
SET s.user_id = u.id
WHERE s.tenant_id = @T;

-- ============================================================
-- 2) Limpa seller_sales/commissions previas
-- ============================================================
DELETE FROM seller_commissions WHERE tenant_id = @T;
DELETE FROM seller_sales       WHERE tenant_id = @T;

-- ============================================================
-- 3) Distribui ~33% dos clients ativos entre os vendedores
--    via round-robin sobre sellers.user_id
-- ============================================================
SET @cnt_sellers := (SELECT COUNT(*) FROM sellers WHERE tenant_id = @T AND status = 'ativo' AND user_id IS NOT NULL);

UPDATE clients SET vendedor_id = NULL WHERE tenant_id = @T;

UPDATE clients c
JOIN (
  SELECT user_id, ROW_NUMBER() OVER (ORDER BY id) - 1 AS rn
  FROM sellers WHERE tenant_id = @T AND status = 'ativo' AND user_id IS NOT NULL
) s ON s.rn = (c.id MOD @cnt_sellers)
SET c.vendedor_id = s.user_id
WHERE c.tenant_id = @T
  AND c.status = 'ativo'
  AND (c.id MOD 3) = 0;

-- ============================================================
-- 4) Move ~3/7 dos clients atribuidos para created_at em maio/2026
-- ============================================================
UPDATE clients
SET created_at = DATE_ADD(@MES_INI, INTERVAL FLOOR(RAND(id*7) * 28) DAY)
WHERE tenant_id = @T
  AND vendedor_id IS NOT NULL
  AND (id MOD 7) IN (0, 1, 2);

-- ============================================================
-- 5) seller_sales: 1 linha por client com vendedor no periodo
--    Usa seller_id (nao user_id)
-- ============================================================
INSERT INTO seller_sales (tenant_id, seller_id, client_id, valor, data, created_at)
SELECT @T,
       s.id,
       c.id,
       COALESCE(c.valor_mensal, 89.90),
       DATE(c.created_at),
       c.created_at
FROM clients c
JOIN sellers s ON s.user_id = c.vendedor_id AND s.tenant_id = c.tenant_id
WHERE c.tenant_id = @T
  AND c.vendedor_id IS NOT NULL
  AND c.created_at BETWEEN @MES_INI AND @MES_FIM;

-- ============================================================
-- 6) seller_commissions: 60% pago / 40% pendente (deterministico)
-- ============================================================
INSERT INTO seller_commissions
  (tenant_id, seller_id, invoice_id, valor, status, data_receber, data_recebido, created_at, updated_at)
SELECT
  @T,
  s.id,
  NULL,
  ROUND(COALESCE(c.valor_mensal, 89.90) * s.comissao / 100, 2),
  CASE WHEN (c.id MOD 5) < 3 THEN 'pago' ELSE 'pendente' END,
  '2026-05-30',
  CASE WHEN (c.id MOD 5) < 3 THEN '2026-05-30' ELSE NULL END,
  c.created_at,
  c.created_at
FROM clients c
JOIN sellers s ON s.user_id = c.vendedor_id AND s.tenant_id = c.tenant_id
WHERE c.tenant_id = @T
  AND c.vendedor_id IS NOT NULL
  AND c.created_at BETWEEN @MES_INI AND @MES_FIM;

-- ============================================================
-- RESUMO
-- ============================================================
SELECT s.nome,
       COUNT(c.id) AS vendas_mes,
       COALESCE(SUM(c.valor_mensal), 0) AS valor_vendas,
       COUNT(DISTINCT sc.id) AS comissoes_qtd,
       COALESCE(SUM(sc.valor), 0) AS comissao_total,
       COALESCE(SUM(CASE WHEN sc.status = 'pago' THEN sc.valor ELSE 0 END), 0) AS comissao_paga
FROM sellers s
LEFT JOIN clients c ON c.vendedor_id = s.user_id
  AND c.tenant_id = s.tenant_id
  AND c.created_at BETWEEN @MES_INI AND @MES_FIM
LEFT JOIN seller_commissions sc ON sc.seller_id = s.id
  AND sc.tenant_id = s.tenant_id
  AND sc.created_at BETWEEN @MES_INI AND @MES_FIM
WHERE s.tenant_id = @T AND s.status = 'ativo'
GROUP BY s.id, s.nome
ORDER BY vendas_mes DESC;
