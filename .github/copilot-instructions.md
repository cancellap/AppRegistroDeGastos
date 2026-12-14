# Instruções do projeto: App de Controle de Gastos

Estas regras valem para todos os agentes e para o chat do Copilot neste repositório.

## O que estamos construindo

App mobile de controle de gastos pessoais. Registro de gasto em 2 toques, categorias totalmente personalizáveis pelo usuário e relatórios semanal, mensal e anual. Funciona offline, com os dados no aparelho.

## Stack (edite aqui se mudar a decisão da Fase 0)

- React Native com Expo, TypeScript em modo estrito
- Expo Router para navegação
- SQLite local (`expo-sqlite`)
- Zustand para estado de interface
- Gráficos: `react-native-gifted-charts` ou Victory Native
- Testes: Jest (lógica e consultas) e React Native Testing Library (telas)

Se o projeto usar Flutter, troque esta seção e peça ao orquestrador para adaptar os agentes.

## Estrutura de pastas

```
app/                 rotas e telas (Expo Router)
src/components/      componentes reutilizáveis
src/db/              schema, migrações e consultas SQL
src/domain/          regras de negócio puras (sem React, sem SQL)
src/stores/          estado de interface
src/theme/           cores, espaçamentos, tipografia
__tests__/           testes
docs/                cards-pivot-app-gastos.md (roteiro), progresso.md e decisões
```

## Regras de dados (não quebrar)

1. Valores sempre em **centavos, inteiros**. Nunca decimais.
2. O dia do gasto é guardado como texto `AAAA-MM-DD`, sem fuso horário.
3. Categoria **nunca é excluída se tem gastos**: ela é arquivada (`arquivada = 1`).
4. Toda transação aponta para a categoria por `category_id`.
5. Toda mudança de schema passa por uma migração numerada em `src/db/migrations/`.

## Regras de código

- Lógica de negócio em `src/domain/`, testável sem rodar o app.
- Nada de strings de SQL espalhadas pelas telas: só em `src/db/`.
- Textos da interface em português do Brasil.
- Componentes pequenos, com acessibilidade (rótulos, contraste, alvos de toque de 44 pt).
- Não adicione dependência nova sem registrar o motivo em `docs/progresso.md`.

## Definição de pronto (vale para cada tarefa)

- A tarefa de `docs/cards-pivot-app-gastos.md` está implementada.
- Há teste automatizado cobrindo a regra principal, e `npm test` passa.
- `npx tsc --noEmit` e o lint passam sem erros.
- O revisor aprovou contra os critérios da tarefa.
- A caixa da tarefa foi marcada e há uma linha nova em `docs/progresso.md`.

## Fonte da verdade

- Lista de tarefas: `docs/cards-pivot-app-gastos.md`
- Registro do que foi feito: `docs/progresso.md`
- Roadmap completo: o documento "Roadmap: App de Controle de Gastos Pessoais"
