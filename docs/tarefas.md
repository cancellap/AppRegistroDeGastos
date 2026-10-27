# Tarefas: App de Controle de Gastos

Marque com `x` conforme for concluindo. Cada fase termina com um app utilizável.

## Fase 0: Preparação (cerca de 1 semana)

- [x] Definir a stack (React Native ou Flutter) e criar o projeto
- [ ] Criar o repositório no Git e configurar o ambiente no celular
- [ ] Esboçar no papel as telas: lançar gasto, lista e resumo
- [ ] Criar o banco local e a tabela de transações

## Fase 1: MVP de registro (cerca de 2 a 3 semanas)

- [x] Tela de lançamento rápido: valor, categoria e data em 2 toques
- [x] Categorias iniciais criadas na primeira abertura
- [x] Lista de gastos agrupada por dia, com editar e excluir
- [x] Resumo do mês: total e total por categoria
- [x] Validar o valor (sem negativos nem vazio) e usar teclado numérico
- [ ] Usar o app por uma semana e anotar o que atrapalha

**Critério de saída:** lançar um gasto em menos de 10 segundos e os dados continuam lá depois de fechar o app.

## Fase 2: Categorias personalizáveis (cerca de 2 semanas)

- [x] Tela de gerenciar categorias: criar, renomear, arquivar e restaurar
- [x] Escolher ícone e cor para cada categoria
- [ ] Reordenar categorias por arrastar
- [ ] Subcategorias com um nível de profundidade
- [ ] Arquivar categoria mantendo o histórico dos gastos
- [ ] Mesclar duas categorias movendo os gastos (com testes antes da tela)
- [ ] Conjuntos prontos para começar: Básico, Estudante, Família
- [ ] Categorias de receita separadas das de gasto
- [x] Pode adicionar gastos retroativo a data atual, mas o padrao manter a data atual. E quando clicar na data abrir um calendario, mas quando eu selecionar a data ontem e adicionar um gasto, tem que manter a data de ontem.

**Critério de saída:** apagar todas as categorias iniciais, criar as suas e os relatórios continuam corretos.

## Fase 3: Relatórios semanal, mensal e anual (cerca de 3 semanas)

- [ ] Seletor de período (Semana, Mês, Ano) com setas de navegação
- [ ] Consultas agregadas no SQLite: por dia, categoria e mês
- [ ] Gráfico semanal: barras por dia
- [ ] Gráfico mensal: rosca ou barras por categoria
- [ ] Gráfico anual: linha ou barras por mês
- [ ] Total, média diária e variação em relação ao período anterior
- [ ] Tocar em categoria ou barra abre a lista de gastos do período
- [ ] Conferir totais de semana, mês e ano com a soma manual

**Critério de saída:** os totais de semana, mês e ano batem entre si e com a soma manual.

## Fase 4: Orçamentos e automações (cerca de 3 semanas)

- [ ] Contas (dinheiro, cartão, conta corrente) no lançamento
- [ ] Orçamento por categoria e mês com barra de progresso
- [ ] Alerta ao passar de 80% e de 100% do orçamento
- [ ] Gastos recorrentes lançados automaticamente
- [ ] Lembrete diário para registrar os gastos
- [ ] Parcelamentos divididos em vários meses

## Fase 5: Backup e polimento (cerca de 2 semanas)

- [ ] Exportar e importar CSV e backup completo em JSON
- [ ] Bloqueio do app por biometria ou PIN
- [ ] Tema claro e escuro, moeda e data pelo idioma do aparelho
- [ ] Widget ou atalho na tela inicial para lançamento rápido
- [ ] Testes das telas principais, ícone e tela de abertura
- [ ] Publicar teste fechado (Google Play ou TestFlight) e testar troca de celular com backup

**Critério de saída:** trocar de celular, importar o backup e não perder nada.
