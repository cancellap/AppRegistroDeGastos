# Gerenciador de Gastos

App pessoal de controle de gastos, feito para funcionar como a planilha mensal que ele substitui: cada mês é uma "aba", com renda, planejado por categoria, gastos e o quanto ainda está livre para gastar.

## O que o app faz

- **Mês:** "Livre para gastar" em destaque, renda, gastos e cada categoria com barra de progresso ("sobram R$ X" ou "passou R$ X"). Um mês novo herda a renda e o planejado do anterior.
- **Lançamento rápido:** valor, categoria e data (Hoje, Ontem ou calendário) em poucos toques, com descrição opcional e sugestões.
- **Mensalidades:** "Repetir todo mês" lança o gasto sozinho nos meses seguintes, com pausar, retomar e encerrar.
- **Parcelamentos:** "Parcelar em N x" gera todas as parcelas de uma vez ("2/10"), com cancelamento das futuras.
- **Pendências:** quem te deve e a quem você deve, agrupado por pessoa.
- **Investimentos:** aportes, retiradas, histórico de valor atual, rendimento e painel com o total do patrimônio.
- **Planilha e backup:** importa a aba do mês e a aba Poupança do Google Sheets (colando ou por CSV) e faz backup completo em JSON.

## Stack

Expo SDK 58 · React Native 0.88 · TypeScript · Expo Router · SQLite local (`expo-sqlite`) · Zustand · Jest + React Native Testing Library.

Os dados ficam só no aparelho (ou no navegador, na versão web). Use **Planilha e backup › Exportar backup** para guardar uma cópia.

## Como rodar

```bash
npm install
npx expo start          # abre o menu para Android, iOS ou web
npm run web             # direto no navegador
```

Para instalar no celular sem loja, há um perfil de build `preview` (APK) em `eas.json`.

## Verificações

```bash
npm test                # testes
npx tsc --noEmit        # tipos
npm run lint            # lint
npm run format          # formata o código (Prettier)
npm run check           # tudo que o CI confere
```

## Organização

```
app/                    telas (Expo Router); abas em app/(tabs)
src/db/                 acesso ao SQLite; migrações em src/db/migrations
src/domain/             cálculos puros (dinheiro em centavos, datas AAAA-MM-DD)
src/components/         componentes; os compartilhados ficam em src/components/ui
src/constants/theme.ts  cores (claro e escuro), fontes, espaços e raios
__tests__/              testes
docs/                   roteiro (cards-pivot-app-gastos.md) e registro (progresso.md)
```

Regras do projeto: dinheiro sempre em centavos inteiros, datas salvas como data local sem fuso, toda mudança no banco por migração sem apagar dados. Detalhes em `.github/copilot-instructions.md`.
