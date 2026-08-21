-- dialeto: postgres

-- `sem_placa` volta a ser calculada pelo banco
--
-- MOTIVO
-- A coluna existe para a listagem de veiculos ordenar "sem placa por ultimo"
-- por INDICE em vez de filesort, e para os dois bancos concordarem na ordem
-- (PostgreSQL poe NULL por ultimo no ASC, MySQL na frente). Ver
-- modules/vehicles/vehicles.service.ts e o delta
-- 2026-08-17-vehicles-ordem-sem-filesort.sql, que a criou GERADA no MariaDB.
--
-- No corte para o PostgreSQL, em 19/08/2026, quem criou a estrutura foi o
-- `prisma db push` — e o schema Prisma nao sabe expressar coluna gerada, entao
-- ela nasceu como SMALLINT comum. Os valores vieram copiados do MariaDB e
-- congelaram naquele instante.
--
-- O ESTRAGO, medido em 21/08/2026: o veiculo 403 (placa AXT7902, cadastrado em
-- 20/08) tem `sem_placa` NULO. Como o PostgreSQL ordena nulo por ultimo, um
-- veiculo COM placa passou a aparecer DEPOIS dos 91 sem placa — exatamente o
-- contrario do que a coluna existe para fazer. E isso vale para todo veiculo
-- cadastrado ou editado desde o corte: a lista se degrada uma linha por vez,
-- sem erro, sem log, sem ninguem notar.
--
-- POR QUE E REPETIVEL
-- `prisma db push` reconcilia o banco com o schema, e no schema ela e um
-- `Int?` comum. Todo push desfaz o que este arquivo faz. Por isso ele mora em
-- `repetiveis/` e roda DEPOIS do push, a cada instalacao e a cada atualizacao.
--
-- Converter coluna comum em gerada nao existe no PostgreSQL: e preciso
-- derrubar e recriar. O bloco abaixo so faz isso quando ela AINDA NAO e
-- gerada, entao rodar de novo nao custa nada e nao mexe em dado.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_name = 'vehicles'
       AND column_name = 'sem_placa'
       AND is_generated = 'ALWAYS'
  ) THEN
    -- O indice depende da coluna e cai junto; recriado no fim.
    DROP INDEX IF EXISTS vehicles_tenant_ordem_index;
    ALTER TABLE vehicles DROP COLUMN IF EXISTS sem_placa;

    -- Vazio conta como sem placa: a plataforma devolve '' e nao NULL para
    -- veiculo sem emplacamento, e tratar so o NULL deixaria metade de fora.
    ALTER TABLE vehicles
      ADD COLUMN sem_placa SMALLINT
      GENERATED ALWAYS AS (
        CASE WHEN placa IS NULL OR placa = '' THEN 1 ELSE 0 END
      ) STORED;
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS vehicles_tenant_ordem_index
  ON vehicles (tenant_id, sem_placa, placa);
