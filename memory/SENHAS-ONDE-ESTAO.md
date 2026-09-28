# Onde ficam as senhas (elas NAO estao aqui)

Voce procurou `senhas.md` nesta pasta e nao achou. Ele existe, e fica **fora do
repositorio**, de proposito:

```
C:\Users\Alfredo Gomes\.claude\projects\C--Users-Alfredo-Gomes-Documents-GitHub-rastor-rastreamento-veicular\memory\senhas.md
```

Esse arquivo tem o login e a senha em texto claro de **todas as contas do
sistema**, e e atualizado toda vez que uma conta nasce ou tem a senha
redefinida (ordem do dono, 28/09/2026).

## Por que nao fica nesta pasta

Esta pasta (`memory/` do repositorio) **vai para o GitHub**. Senha aqui e senha
publicada: sai no `git push`, fica no historico do repositorio para sempre
(apagar depois nao resolve — o commit antigo continua la) e viaja no
`git archive` que publica na VPS.

A pasta `.claude/projects/.../memory/` e local desta maquina e nao e arvore
git — conferido com `git rev-parse`, responde "not a git repository".

## Como abrir

No VS Code: **File > Open File**, e colar o caminho acima. Ou, para deixar a
pasta inteira a mao, **File > Add Folder to Workspace** apontando para
`.claude\projects\...\memory`.

## O que este repositorio guarda sobre contas

`memory/reference_credenciais.md` — QUAIS contas existem, de que empresa e com
que perfil. Sem nenhuma senha. Isso nao vaza nada e e o que se procura na
maioria das vezes.
