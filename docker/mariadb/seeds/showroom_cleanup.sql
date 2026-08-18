-- ============================================================
-- RASTOR - LIMPEZA DOS DADOS DE SHOWROOM
--
-- Remove TODOS os registros marcados como DEMO no tenant 1.
-- Usa os marcadores definidos em showroom_seed.sql.
-- Idempotente. Roda em qualquer ambiente.
-- Ordem reversa de FKs para evitar violacao.
-- ============================================================

USE tracktvo_rastor_v1;

SET @T := 1;

-- Tickets de suporte (FK -> clients ON CASCADE, mas vamos por seguranca)
DELETE FROM support_tickets WHERE tenant_id=@T AND assunto LIKE '[DEMO]%';

-- Despesas (sem FK)
DELETE FROM expenses WHERE tenant_id=@T AND descricao LIKE '[DEMO]%';

-- Faturas (FK client_id ON CASCADE; cuidando do que e DEMO)
DELETE FROM invoices
 WHERE tenant_id=@T
   AND client_id IN (SELECT id FROM (SELECT id FROM clients WHERE tenant_id=@T AND referencia='DEMO_SHOWROOM') AS t);

-- Service orders (FK vehicle_id, client_id ON CASCADE pelo client)
DELETE FROM service_orders WHERE tenant_id=@T AND numero_os LIKE 'DEMO-OS-%';

-- Plan_vehicle - apaga linkagens dos veiculos demo (CASCADE deletando vehicle ja faria, mas explicitamos)
DELETE FROM plan_vehicle
 WHERE tenant_id=@T
   AND vehicle_id IN (SELECT id FROM (SELECT id FROM vehicles WHERE tenant_id=@T AND placa LIKE 'DEM-%') AS t);

-- Veiculos (FK client_id ON CASCADE, mas explicitamos pra ordem)
DELETE FROM vehicles WHERE tenant_id=@T AND placa LIKE 'DEM-%';

-- Devices em estoque marcados DEMO
DELETE FROM devices WHERE tenant_id=@T AND imei LIKE 'DEMO%';

-- Chips marcados DEMO
DELETE FROM chips WHERE tenant_id=@T AND iccid LIKE 'DEMO%';

-- Clientes (deve ser ultimo das tabelas com FKs apontando pra ele)
DELETE FROM clients WHERE tenant_id=@T AND referencia='DEMO_SHOWROOM';

-- Pontos de instalacao
DELETE FROM installation_points WHERE tenant_id=@T AND nome LIKE 'DEMO -%';

-- Vendedores e instaladores (sem FK que aponte pra eles dos clients ja deletados)
DELETE FROM sellers WHERE tenant_id=@T AND nome LIKE 'DEMO -%';
DELETE FROM installers WHERE tenant_id=@T AND nome LIKE 'DEMO -%';

-- Planos (sem FK ON CASCADE pendente apos plan_vehicle removido)
DELETE FROM plans WHERE tenant_id=@T AND nome LIKE 'DEMO -%';

-- Resumo pos-cleanup
SELECT
  (SELECT COUNT(*) FROM clients WHERE tenant_id=@T AND referencia='DEMO_SHOWROOM') AS clientes_restantes,
  (SELECT COUNT(*) FROM vehicles WHERE tenant_id=@T AND placa LIKE 'DEM-%') AS veiculos_restantes,
  (SELECT COUNT(*) FROM devices WHERE tenant_id=@T AND imei LIKE 'DEMO%') AS devices_restantes,
  (SELECT COUNT(*) FROM chips WHERE tenant_id=@T AND iccid LIKE 'DEMO%') AS chips_restantes,
  (SELECT COUNT(*) FROM sellers WHERE tenant_id=@T AND nome LIKE 'DEMO -%') AS vendedores_restantes,
  (SELECT COUNT(*) FROM installers WHERE tenant_id=@T AND nome LIKE 'DEMO -%') AS instaladores_restantes,
  (SELECT COUNT(*) FROM plans WHERE tenant_id=@T AND nome LIKE 'DEMO -%') AS planos_restantes;
