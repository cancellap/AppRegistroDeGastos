# Instruções do projeto: App de Controle de Gastos

Regras para quem mexer no código (pessoa ou assistente de IA).

## O que é

App pessoal de controle de gastos, reflexo da planilha do dono. Funciona offline, com os dados no aparelho. Textos da interface em português do Brasil.

## Stack

- Expo + React Native, TypeScript em modo estrito
- Expo Router (telas em `app/`, abas em `app/(tabs)`)
- SQLite local (`expo-sqlite`)
- Zustand para estado de interface (`src/stores`, avisos em `src/feedback`)
- Gráficos próprios com `react-native-svg` (`src/components/charts`)
- Testes: Jest + React Native Testing Library; consultas testadas com SQLite real (`node:sqlite`)

## Estrutura de pastas

```
app/                    telas (Expo Router)
src/db/                 acesso ao SQLite; migrações em src/db/migrations
src/domain/             regras e cálculos puros (sem React, sem SQL)
src/components/         componentes; compartilhados em ui/, os de uma tela numa pasta dela (month/, expenses/)
src/hooks/              hooks (tema, carregamento da aba Mês, animações)
src/constants/theme.ts  cores (claro e escuro), fontes, espaços e raios
src/feedback/           avisos (toast), vibração e registro de erros
__tests__/              testes
docs/                   roteiro (cards-pivot-app-gastos.md) e registro (progresso.md)
```

## Regras de dados (não quebrar)

1. Valores sempre em **centavos, inteiros**. Nunca decimais.
2. Datas guardadas como texto `AAAA-MM-DD`, data local sem fuso.
3. Categoria com gastos **nunca é excluída**: é arquivada (`archived_at`).
4. Toda mudança de banco é uma migração numerada nova em `src/db/migrations/`, registrada em `src/db/schema.ts`, sem apagar dados. Nunca edite uma migração que já foi publicada.
5. `CREATE TABLE IF NOT EXISTS` não garante o formato: um aparelho pode ter uma tabela antiga com o mesmo nome. Ao criar ou mudar tabela, atualize `EXPECTED_SCHEMA` em `src/db/schema-check.ts` (o teste `database-schema-check` avisa se esquecer). O app confere o banco ao abrir e mostra os problemas em Planilha e backup.

## Regras de código

- Cálculo e regra de negócio em `src/domain/`, testável sem rodar o app.
- Tela é só montagem: carregar dados vai para um hook, pedaços com mais de ~80 linhas viram componente. Evite telas com mais de ~400 linhas.
- Listas que crescem com o uso (gastos, movimentos) usam `FlatList`/`SectionList`, não `ScrollView` + `map`.
- Nomes de mês vêm de `src/domain/month.ts` (`monthName`, `monthTitle`, `monthLabel`, `monthLongTitle`).
- SQL só em `src/db/`, nunca nas telas.
- Transação sempre com `runInTransaction(db, ...)` (`src/db/transaction.ts`), nunca `db.withTransactionAsync` direto, e nunca uma dentro da outra.
- Sim/não do banco (0/1) vira `boolean` na saída de `src/db/` (ex.: `withArchivedFlag`), as telas não veem 0/1.
- Todo `catch` que mostra mensagem amigável também chama `reportError('Tela: ação', erro)` (`src/feedback/error-log.ts`), para o motivo real aparecer em Planilha e backup.
- Use os componentes de `src/components/ui` e as cores de `useTheme()` em vez de cores fixas.
- Testes que dependem de "hoje" fixam o relógio (`jest.useFakeTimers({ now, advanceTimers: true })`).
- Imports: `@/...` aponta para `src/` (ex.: `@/db`, `@/domain/date`) e `@/app/...` para as telas. Nada de `@/../`.
- Formatação é do Prettier (`npm run format`); não formate à mão.

## Pronto quer dizer

- `npm run check` passa (tipos, lint sem avisos, formatação e testes). O GitHub roda o mesmo em todo PR.
- Há teste cobrindo a regra principal.
