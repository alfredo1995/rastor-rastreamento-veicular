-- ============================================================
-- RASTOR - Showroom visual: popula dados ricos para todas as
-- features ficarem com curvas/distribuicoes realistas no painel.
--
-- 1) Refresh referral_code (remove prefixo DEMO, gera codigo aleatorio)
-- 2) 60 respostas NPS com distribuicao 70/20/10 (promotor/neutro/detrator)
-- 3) 40 indicacoes mix de status (pendente/qualificado/convertido/cancelado)
-- 4) Limpa fila WhatsApp antiga pra nao poluir contador
-- ============================================================

USE tracktvo_rastor_v1;
SET @T := 1;

-- ============================================================
-- 1) Refresh referral_code (sem prefixo DEMO)
-- ============================================================
UPDATE clients
SET referral_code = CONCAT(
  ELT(1 + (id MOD 6), 'RAS', 'TRK', 'MAX', 'GO', 'TM', 'VL'),
  '-',
  UPPER(SUBSTRING(MD5(CONCAT(id, '|', RAND())), 1, 6))
)
WHERE tenant_id = @T;

-- ============================================================
-- 2) NPS: 60 respostas com distribuicao realista
--    42 promotores (70%), 12 neutros (20%), 6 detratores (10%)
-- ============================================================

DELETE FROM nps_responses WHERE tenant_id = @T;

-- Pega 60 OS concluidas (ou agendadas como fallback) pra associar
INSERT INTO nps_responses (tenant_id, client_id, service_order_id, token,
                            nota, comentario, whatsapp_enviado, respondido_em, created_at)
SELECT
  @T,
  so.client_id,
  so.id,
  CONCAT(SUBSTRING(MD5(CONCAT(so.id, '|nps|', RAND())), 1, 32),
         SUBSTRING(MD5(CONCAT(so.id, '|nps2|', RAND())), 1, 16)),
  CASE
    WHEN (so.id MOD 10) < 7 THEN 9 + (so.id MOD 2)         -- 70% promotores (9 ou 10)
    WHEN (so.id MOD 10) < 9 THEN 7 + (so.id MOD 2)         -- 20% neutros (7 ou 8)
    ELSE (so.id MOD 7)                                       -- 10% detratores (0-6)
  END AS nota,
  ELT(1 + (so.id MOD 8),
    'Excelente atendimento, super recomendo!',
    'Tecnico foi muito atencioso, instalacao rapida.',
    'Gostei do servico, equipamento funcionando bem.',
    'Bom atendimento mas demorou um pouco.',
    'Servico OK, sem reclamacoes.',
    'Funciona mas o app poderia ser melhor.',
    'Tecnico chegou atrasado, demorou demais.',
    NULL),
  1,
  DATE_SUB(NOW(), INTERVAL FLOOR(RAND(so.id) * 60) DAY),
  DATE_SUB(NOW(), INTERVAL (FLOOR(RAND(so.id) * 60) + 1) DAY)
FROM (
  SELECT id, client_id, ROW_NUMBER() OVER (ORDER BY id) AS rn
  FROM service_orders
  WHERE tenant_id = @T AND client_id IS NOT NULL
) so
WHERE so.rn <= 60;

-- ============================================================
-- 3) Indicacoes: 40 indicacoes com mix de status
--    20 pendentes, 8 qualificadas, 10 convertidas (com recompensa),
--    2 canceladas
-- ============================================================

DELETE FROM referrals WHERE tenant_id = @T;

INSERT INTO referrals
  (tenant_id, indicador_client_id, indicado_lead_id, codigo_usado,
   status, recompensa_valor, recompensa_aplicada, observacao,
   data_indicacao, data_conversao, created_at, updated_at)
SELECT
  @T,
  ind.id AS indicador_client_id,
  l.id AS indicado_lead_id,
  ind.referral_code,
  CASE
    WHEN sub.rn <= 20 THEN 'pendente'
    WHEN sub.rn <= 28 THEN 'qualificado'
    WHEN sub.rn <= 38 THEN 'convertido'
    ELSE 'cancelado'
  END AS status,
  CASE WHEN sub.rn <= 38 AND sub.rn > 28 THEN 50.00 ELSE 0 END AS recompensa_valor,
  CASE WHEN sub.rn <= 38 AND sub.rn > 28 THEN 1 ELSE 0 END AS recompensa_aplicada,
  CASE WHEN sub.rn <= 38 AND sub.rn > 28 THEN 'Credito de R$ 50,00 aplicado na proxima fatura' ELSE NULL END,
  DATE_SUB(NOW(), INTERVAL FLOOR(RAND(sub.rn) * 90) DAY),
  CASE WHEN sub.rn <= 38 AND sub.rn > 28 THEN DATE_SUB(NOW(), INTERVAL FLOOR(RAND(sub.rn) * 30) DAY) ELSE NULL END,
  DATE_SUB(NOW(), INTERVAL FLOOR(RAND(sub.rn) * 90) DAY),
  NOW()
FROM (
  SELECT
    cl.id AS lead_id,
    c.id AS client_id,
    c.referral_code,
    ROW_NUMBER() OVER (ORDER BY cl.id) AS rn
  FROM client_leads cl
  CROSS JOIN (SELECT id, referral_code FROM clients WHERE tenant_id = @T LIMIT 40) c
  WHERE cl.tenant_id = @T
  ORDER BY cl.id, c.id
  LIMIT 40
) sub
JOIN client_leads l ON l.id = sub.lead_id
JOIN clients ind ON ind.id = sub.client_id;

-- ============================================================
-- 4) Limpa whatsapp_queue antiga (showroom limpo)
-- ============================================================
DELETE FROM whatsapp_queue WHERE tenant_id = @T AND created_at < DATE_SUB(NOW(), INTERVAL 1 DAY);

-- ============================================================
-- RESUMO
-- ============================================================
SELECT 'NPS' AS feature,
  COUNT(*) AS qtd,
  SUM(CASE WHEN nota >= 9 THEN 1 ELSE 0 END) AS promotores,
  SUM(CASE WHEN nota IN (7,8) THEN 1 ELSE 0 END) AS neutros,
  SUM(CASE WHEN nota <= 6 AND nota IS NOT NULL THEN 1 ELSE 0 END) AS detratores,
  ROUND(AVG(CASE WHEN nota IS NOT NULL THEN nota END), 1) AS nota_media
FROM nps_responses WHERE tenant_id = @T
UNION ALL
SELECT 'Referrals',
  COUNT(*),
  SUM(CASE WHEN status = 'pendente' THEN 1 ELSE 0 END),
  SUM(CASE WHEN status = 'convertido' THEN 1 ELSE 0 END),
  SUM(CASE WHEN status = 'cancelado' THEN 1 ELSE 0 END),
  COALESCE(SUM(CASE WHEN recompensa_aplicada = 1 THEN recompensa_valor ELSE 0 END), 0)
FROM referrals WHERE tenant_id = @T
UNION ALL
SELECT 'Codigos refresh',
  (SELECT COUNT(DISTINCT LEFT(referral_code, 3)) FROM clients WHERE tenant_id = @T AND referral_code IS NOT NULL),
  NULL, NULL, NULL, NULL;

SELECT referral_code FROM clients WHERE tenant_id = @T LIMIT 5;
