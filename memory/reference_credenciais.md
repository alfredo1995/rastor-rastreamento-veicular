---
name: credenciais e contas demo do RASTOR
description: Logins, IPs, paths, comandos rápidos pra acessar VPS e cada perfil de usuário
type: reference
---

# Credenciais e referências do RASTOR

## URLs

- **Painel produção:** https://painel.rastor.com.br
- **GitHub:** https://github.com/s5willianmax-design/rastor-v1 (privado)
- **VPS:** root@161.97.163.168 (Contabo Ubuntu 24.04)

## Logins do painel

```
super@rastor.com.br        / Super@2025         (super_admin, tenant=NULL)
admin@rastor.com.br        / Admin@2025         (admin do tenant 1 RASTOR Demo)
instalador@rastor.com.br   / Instalador@2025    (perfil instalador, mobile RN)
```

## SSH

A chave id_ed25519 do Windows local está autorizada em /root/.ssh/authorized_keys.
Comandos diretos:

```bash
ssh root@161.97.163.168
# OU caminho completo (paths absolutos com espaços) usando aspas
```

## Banco

```bash
# Senha root do MariaDB vive em /opt/rastor/.env
DBPW=$(ssh root@161.97.163.168 'grep DB_ROOT_PASSWORD /opt/rastor/.env | cut -d= -f2')
ssh root@161.97.163.168 "docker exec -i rastor-db mysql -uroot -p$DBPW tracktvo_rastor_v1"
```

Database: `tracktvo_rastor_v1`. Usuário aplicação: `tracktvo_rastor_v1` (também).

## Stack viva

```bash
ssh root@161.97.163.168
cd /opt/rastor
docker compose ps           # 3 containers: rastor-api, rastor-web, rastor-db
docker compose logs -f api  # tail do backend Node
docker compose up -d --build api    # rebuild api após scp de arquivos
docker compose restart web  # restart nginx (após scp em public/)
```

## Aplicar SQL seed

```bash
scp docker/mariadb/seeds/<seed>.sql root@161.97.163.168:/tmp/
ssh root@161.97.163.168 'DBPW=$(grep DB_ROOT_PASSWORD /opt/rastor/.env | cut -d= -f2) && \
  docker exec -i rastor-db mysql -uroot -p"$DBPW" tracktvo_rastor_v1 < /tmp/<seed>.sql'
```

## Deploy frontend

```bash
cd frontend && npm run build
# Sai em ../public/
NEW_JS=$(ls public/assets/index-*.js | head -1)
scp public/index.html "$NEW_JS" root@161.97.163.168:/tmp/
ssh root@161.97.163.168 "mv /tmp/index.html /opt/rastor/public/ && \
  mv /tmp/index-*.js /opt/rastor/public/assets/ && \
  docker exec rastor-web nginx -s reload"
```

## Deploy backend

```bash
scp backend-node/src/<file> root@161.97.163.168:/opt/rastor/backend-node/src/<path>
ssh root@161.97.163.168 "cd /opt/rastor && docker compose up -d --build api"
```

## Tokens de teste API

```bash
TOKEN=$(curl -s -X POST https://painel.rastor.com.br/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@rastor.com.br","senha":"Admin@2025"}' \
  | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')

curl -s "https://painel.rastor.com.br/api/dashboard" \
  -H "Authorization: Bearer $TOKEN" | head -c 200
```

## Mobile RN

```bash
cd mobile && npm install
npx expo start            # dev rapido (Expo Go)
npx expo prebuild         # gera ios/ android/
npx expo run:ios          # ou run:android
# Dist: npx eas build (precisa conta Expo)
```

API base configurada em `mobile/app.json` `extra.apiBaseUrl` =
`https://painel.rastor.com.br/api`.

## Tooltips frontend

Componente `<T term="MRR">MRR</T>` em `frontend/src/components/Term.jsx`,
dicionário em `frontend/src/utils/glossary.js`. Adicionar termo: editar
`GLOSSARY` ou `ALIASES`. Sem definição = passthrough sem markup.
