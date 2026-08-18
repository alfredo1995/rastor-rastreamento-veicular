-- Criar banco de dados
CREATE DATABASE IF NOT EXISTS tracktvo_rastor_v1 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE tracktvo_rastor_v1;

-- Usuário local (senha será 1995 no .env depois)
CREATE USER IF NOT EXISTS 'tracktvo_rastor_v1'@'localhost' IDENTIFIED BY '1995';
GRANT ALL PRIVILEGES ON tracktvo_rastor_v1.* TO 'tracktvo_rastor_v1'@'localhost';
FLUSH PRIVILEGES;

-- Importar schema completo
SOURCE api/sql/rastor_v2_schema.sql;

-- Importar planos pré-cadastrados
SOURCE api/sql/platform_plans.sql;

-- Criar usuário admin demo (senha: Admin@2025 = bcrypt com cost 12)
-- hash gerado: $2y$12$eIj7M0fgNLQcWYBHq0w1EuULiDHaU9EpKcC4RXK7GcL8IYQM5lVJK
INSERT INTO users (tenant_id, nome, email, telefone, senha, perfil, status, created_at) VALUES 
(1, 'Admin Demo', 'admin@rastor.com.br', '1100000000', '$2y$12$eIj7M0fgNLQcWYBHq0w1EuULiDHaU9EpKcC4RXK7GcL8IYQM5lVJK', 'admin', 'ativo', NOW())
ON DUPLICATE KEY UPDATE id=id;

SELECT 'Setup concluído!' as status;
