-- Criar tenant demo
INSERT IGNORE INTO tenants (id, empresa_nome, nome_fantasia, cnpj, email, telefone, endereco, bairro, cidade, estado, cep, plano, status, created_at, updated_at) VALUES 
(1, 'RASTOR Demo', 'RASTOR Demo', '00.000.000/0001-00', 'admin@rastor.com.br', '1100000000', 'Rua Demo', 'Centro', 'São Paulo', 'SP', '01000-000', 'basico', 'ativo', NOW(), NOW());

-- Criar usuario admin demo (senha: Admin@2025)
INSERT IGNORE INTO users (id, tenant_id, nome, email, senha, telefone, perfil, status, created_at, updated_at) VALUES 
(1, 1, 'Admin Demo', 'admin@rastor.com.br', '$2y$12$eIj7M0fgNLQcWYBHq0w1EuULiDHaU9EpKcC4RXK7GcL8IYQM5lVJK', '1100000000', 'admin', 'ativo', NOW(), NOW());

SELECT 'Setup SQL concluído!' as status;
