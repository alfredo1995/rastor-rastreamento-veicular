// Config de qualidade do backend.
//
// O foco aqui NAO e estilo — e manter o codigo compreensivel por um
// desenvolvedor humano. As regras abaixo sao os limites acordados de
// complexidade; ver tools/analyze-code.mjs para o relatorio completo.
//
//   npx eslint src            -> aponta o que passou do limite
//   npm run analyze           -> relatorio de complexidade e acoplamento
//
// Os limites estao como WARN de proposito: o codigo atual ja tem 12 funcoes
// acima do teto e travar o build agora pararia o time. A regra existe para
// impedir que a divida CRESCA — ao mexer num arquivo, o aviso aparece.
// Quando a fila de refatoracao zerar, promover para 'error'.

import js from '@eslint/js'
import tseslint from '@typescript-eslint/eslint-plugin'
import tsparser from '@typescript-eslint/parser'

export default [
  { ignores: ['dist/**', 'node_modules/**', 'prisma/**', 'tools/**'] },
  js.configs.recommended,
  {
    files: ['src/**/*.ts'],
    languageOptions: {
      parser: tsparser,
      parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
    },
    plugins: { '@typescript-eslint': tseslint },
    rules: {
      // O compilador TypeScript ja resolve identificadores; a regra do ESLint
      // so produziria falso-positivo com os globais de runtime do Node.
      'no-undef': 'off',

      // ── limites de complexidade (o requisito de manutenibilidade humana) ──
      complexity: ['warn', { max: 10 }],          // ciclomatica por funcao
      'max-depth': ['warn', 4],                   // niveis de aninhamento
      'max-lines-per-function': ['warn', { max: 50, skipComments: true, skipBlankLines: true }],
      'max-params': ['warn', 5],
      'max-nested-callbacks': ['warn', 3],
      'max-statements': ['warn', 30],

      // ── armadilhas reais, nao estilo ──
      'no-unused-vars': 'off',
      // `_` no inicio marca "existe de proposito, nao uso": vale para argumento
      // (argsIgnorePattern) E para variavel. Sem `varsIgnorePattern`, o idioma
      // que descarta campos sensiveis por destructuring — `const { senha: _s,
      // ...rest } = user` — era acusado de "variavel nao usada", quando a
      // variavel esta justamente TIRANDO o campo do `rest`. Apagar o `_s`
      // vazaria o campo; o aviso e que estava errado, nao o codigo.
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      eqeqeq: ['warn', 'smart'],
      'no-await-in-loop': 'warn',                 // costuma indicar N+1
      'require-atomic-updates': 'error',
      'no-return-await': 'warn',
    },
  },
  {
    // Testes descrevem cenarios; funcoes longas ali sao normais.
    files: ['src/**/*.test.ts'],
    rules: { 'max-lines-per-function': 'off', 'max-statements': 'off', 'no-await-in-loop': 'off' },
  },
]
