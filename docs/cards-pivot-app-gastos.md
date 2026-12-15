# Pivot: app de gastos no modelo da planilha

## Visão

O app passa a funcionar como a planilha usada hoje:

- Cada **mês** é uma "aba", com renda, planejamento por categoria, gastos e diferença.
- Um mês novo nasce a partir do anterior.
- Uma área de **Investimentos** controla aportes, retiradas, valor atual e rendimento.
- Uma lista de **Devendo / A receber** registra valores por pessoa.

## Regras para a IA que vai implementar

1. Leia o código existente antes de alterar. Reaproveite telas, componentes e banco.
2. Implemente **um card por vez**, na ordem. Pare ao final de cada um para revisão.
3. Não quebre o que já funciona (lista abaixo).
4. Toda mudança no banco é feita por migração, sem apagar dados.
5. Valores em dinheiro são **inteiros em centavos**. Nunca use float.
6. Datas de gasto são salvas como data local (`AAAA-MM-DD`), sem conversão de fuso.
7. Cálculos ficam em funções puras, com testes antes da tela.
8. Marque `[x]` só quando os critérios de aceite passarem.

### O que já funciona e deve continuar

- Lançamento rápido (valor, categoria e data em 2 toques), com teclado numérico e validação.
- Data atual como padrão, calendário ao tocar na data e lançamento retroativo.
- Ao escolher uma data (ex.: ontem) e adicionar um gasto, a data escolhida **permanece** enquanto o app estiver aberto (ver Card 02).
- Lista de gastos agrupada por dia, com editar e excluir.
- Resumo do mês com total e total por categoria.
- Categorias: criar, renomear, arquivar, restaurar, ícone, cor, reordenar e subcategorias (1 nível).

## Diretrizes de UX (valem para todos os cards)

- A lógica é a da planilha, mas o layout é pensado para o celular: sem tabelas de várias colunas.
- Navegação por três abas inferiores: **Mês**, **Investimentos** e **Pendências**.
- Botão `+` sempre visível, abrindo o lançamento já com o teclado numérico.
- Excluir é deslizar o item e mostrar **"Desfazer"**, sem janela de confirmação.
- Estados importantes nunca dependem só de cor: usar também texto ou ícone.

Esboço da aba Mês:

```
‹        Novembro 2026        ›
Livre para gastar       R$ 455
Gastos R$ 1.030 · Renda R$ 3.200

Lazer        ██████████  passou R$ 104
Transporte   ████░░░░░░  sobram R$ 219
Parcelas     ████████░░  sobram R$ 52
...
                            [ + ]
  Mês    Investimentos    Pendências
```

## Modelo de dados proposto

Adapte aos nomes que já existirem no código.

| Entidade       | Campos principais                                                                  |
| -------------- | ---------------------------------------------------------------------------------- |
| `mes`          | ano, mês, renda                                                                    |
| `categoria`    | nome, ícone, cor, ordem, categoria pai, arquivada, é poupança                      |
| `orcamento`    | mês, categoria, valor planejado                                                    |
| `transacao`    | data, valor, descrição (opcional), categoria, origem (manual, recorrente, parcela) |
| `recorrencia`  | descrição, valor, categoria, dia, ativa                                            |
| `parcelamento` | descrição, valor total, número de parcelas, mês inicial, categoria, dia            |
| `pendencia`    | valor, descrição, pessoa, tipo (devo, me devem), quitada                           |
| `investimento` | nome, arquivado                                                                    |
| `avaliacao`    | investimento, valor atual, data (uma linha por atualização)                        |
| `movimento`    | investimento, tipo (aporte, retirada), valor, data                                 |

---

## CARD 00: Diagnóstico e base

**Objetivo:** saber o que existe de fato antes de mudar.
**Depende de:** nada.

- [x] Descrever a stack, a estrutura de pastas e como os dados são salvos hoje
- [x] Confirmar se há banco local com tabela de transações. Se não houver, criar em SQLite e migrar os dados atuais
- [x] Criar o repositório Git (se não existir) e rodar o app no celular
- [x] Configurar o sistema de migrações e o de testes

**Aceite:** os gastos já lançados continuam lá depois de atualizar o app e fechar e abrir.

## CARD 01: O mês como "aba"

**Objetivo:** navegar entre meses como entre abas da planilha.
**Depende de:** 00.

- [x] Criar a entidade `mes`
- [x] Seletor no topo com setas e escolha de mês e ano
- [x] Cada gasto pertence ao mês da sua data
- [x] Criar o mês automaticamente no primeiro acesso, copiando renda e planejado do mês anterior mais próximo
- [x] Gerar meses para os gastos que já existem
- [x] Ao criar um mês, avisar "Renda e planejado copiados do mês anterior", com atalho para ajustar
- [x] Criar as três abas inferiores (Mês, Investimentos, Pendências) e o botão `+` fixo

**Aceite:** alterar o planejado de um mês não muda os meses anteriores. Um gasto retroativo aparece no mês da data dele.

## CARD 02: Lançamento (descrição, data e exclusão)

**Objetivo:** registrar Data, Valor, Descrição e Categoria, como na planilha, com menos digitação e menos erro.
**Depende de:** 00.

- [x] Campo de descrição **opcional**, sem atrapalhar o lançamento rápido
- [x] Mostrar a descrição na lista (sem descrição, mostrar a categoria)
- [x] Permitir editar a descrição
- [x] Sugerir descrições já usadas ao digitar (ex.: "ub" sugere "uber") e marcar a categoria correspondente, permitindo trocar
- [x] Data em botões `Hoje | Ontem | 📅`
- [x] Destacar a data quando não for hoje
- [x] A data escolhida permanece nos próximos lançamentos e volta para hoje ao reabrir o app (inclusive ao voltar do segundo plano em outro dia)
- [x] Excluir deslizando o item, com "Desfazer"

**Aceite:** continua possível lançar um gasto em menos de 10 segundos sem descrição. Dois lançamentos seguidos com "Ontem" ficam em ontem; ao fechar e reabrir, o padrão é hoje. "Desfazer" restaura o gasto excluído.

## CARD 03: Renda e planejado por categoria ✅

**Objetivo:** definir quanto pretendo gastar em cada categoria no mês.
**Depende de:** 01.

- [x] Editar a renda do mês
- [x] Editar o valor planejado de cada categoria no mês
- [x] Conjunto inicial "Minha planilha": Transporte, Necessidades, Celular, Cabelo, Inglês, Outros, Mensalidades, Lazer, Poupança, Parcelas, Internet Casa
- [x] Não duplicar categorias que já existem
- [x] Arquivar categoria mantendo o histórico dos gastos

**Aceite:** uma categoria arquivada some do lançamento, mas continua nos meses em que teve gasto ou planejado.

## CARD 04: Tela do mês ✅

**Objetivo:** tela principal, equivalente à aba mensal.
**Depende de:** 02 e 03.

- [x] Topo em destaque: **Livre para gastar**; abaixo, Gastos e Renda
- [x] `Diferença = Planejado - Gastos`
- [x] `Livre para gastar = soma das diferenças das categorias que não são poupança`
- [x] Marcar quais categorias são poupança (começando por "Poupança")
- [x] Lista de categorias com barra de progresso e o texto "sobram R$ X" ou "passou R$ X"
- [x] Categorias estouradas no topo; as demais na ordem definida pelo usuário
- [x] Categoria sem planejado e sem gasto fica recolhida no fim (sem divisão por zero)
- [x] Detalhe do mês ao tocar no topo: Renda, Planejado, Gastos, Diferença e valor não planejado (`Renda - Planejado`)
- [x] Gastos de subcategoria somam na categoria pai
- [x] Tocar na categoria abre os gastos dela no mês
- [x] Acesso à lista por dia

**Aceite:** com Lazer (planejado 350, gasto 400), Transporte (350, 100) e Poupança (1.500, 0), o "Livre para gastar" é R$ 200 e Lazer aparece no topo com "passou R$ 50". Os totais batem com a soma das categorias.

## CARD 05: Mensalidades (gastos recorrentes) ✅

**Objetivo:** não redigitar assinaturas todo mês.
**Depende de:** 01 e 02.

- [x] Opção **"Repetir todo mês"** na própria tela de lançamento (descrição, valor, categoria e dia vêm do gasto)
- [x] O gasto lançado já vale como a ocorrência daquele mês
- [x] Lista das recorrências para editar, pausar e encerrar
- [x] Lançar automaticamente ao criar o mês
- [x] Dia inexistente no mês (ex.: 31) usa o último dia
- [x] Editar ou excluir um lançamento não altera a recorrência
- [x] Pausar ou encerrar sem apagar o histórico

**Aceite:** reabrir o app várias vezes não duplica lançamentos, e um lançamento excluído não volta.

## CARD 06: Parcelamentos ✅

**Objetivo:** lançar uma compra parcelada uma única vez.
**Depende de:** 01 e 02.

- [x] Opção **"Parcelar em \_\_x"** na própria tela de lançamento; o valor digitado é o total e a data define o mês inicial
- [x] Mostrar a prévia antes de salvar (ex.: "3x, a primeira de R$ 33,33")
- [x] Não permitir "Parcelar" e "Repetir todo mês" ao mesmo tempo
- [x] Gerar uma parcela por mês, exibindo "2/10" na descrição
- [x] A última parcela absorve a diferença de centavos
- [x] Permitir cadastrar parcelamento já em andamento (começar da parcela N)
- [x] Cancelar remove só as parcelas futuras

**Aceite:** R$ 100,00 em 3x gera 33,33, 33,33 e 33,34.

## CARD 07: Devendo / A receber ✅

**Objetivo:** controlar valores por pessoa.
**Depende de:** 00.

- [x] Registrar valor, descrição, pessoa e tipo (devo ou me devem)
- [x] Marcar como quitado
- [x] Totais em aberto por tipo
- [x] A lista é única: itens em aberto não somem na virada do mês

**Aceite:** esses valores não alteram o total de gastos do mês.

## CARD 08: Investimentos e movimentos ✅

**Objetivo:** replicar os blocos de investimento da planilha.
**Depende de:** 00.

- [x] Criar, renomear e arquivar investimentos (ex.: Caixinha, Bitcoin)
- [x] Registrar aportes e retiradas (vários no mesmo mês), com editar e excluir
- [x] Botão **"Atualizar valor"** em cada investimento, salvando cada atualização no histórico com a data (o valor atual é o mais recente)
- [x] Calcular:
  - `Aportes = soma dos aportes`
  - `Retirado = soma das retiradas`
  - `Total investido = Aportes - Retirado`
  - `Rendimento = Valor atual - Total investido`
- [x] Mostrar aviso se houver movimento posterior à última atualização do valor atual
- [x] Aportes e retiradas não alteram os gastos do mês (ver "Em aberto")

**Aceite:** aportes de R$ 1.000 e R$ 500, retirada de R$ 200 e valor atual de R$ 1.400 resultam em total investido de R$ 1.300 e rendimento de R$ 100.

## CARD 09: Painel de investimentos ✅

**Objetivo:** visão consolidada, como os gráficos da planilha.
**Depende de:** 08.

- [x] Valor total e valor investido somando todos os investimentos
- [x] Lista por investimento com valor atual, rendimento e percentual do patrimônio (sem gráfico de pizza)
- [x] Barra comparando total investido e rendimento total
- [x] Rendimento negativo aparece com sinal e texto

**Aceite:** os totais são a soma exata dos investimentos, e um investimento muito pequeno continua visível na lista.

## CARD 10: Importar a planilha e fazer backup ✅

**Objetivo:** trazer o histórico e não perder dados.
**Depende de:** 04 e 08.

- [x] Importar CSV de gastos: `data;valor;descricao;categoria`
- [x] Importar CSV de movimentos: `investimento;tipo;valor;data`
- [x] Aceitar valores no formato `R$ 1.234,56`
- [x] Linhas sem data: pedir o mês e usar o dia 1
- [x] Pré-visualizar antes de gravar, apontando erros e duplicados
- [x] Exportar e importar backup completo em JSON

**Formato real da planilha (Google Sheets, lido em 14/12/2026):** uma aba por mês (`NOV/26`), com resumo à esquerda (Renda, Planejado, Gastos e a tabela Planejado · Gastos · Diferença por categoria), gastos no meio (Data · Valor · Descrição · Categoria, muitas linhas sem data) e Devedores/Devendo à direita; aba `Poupança` com colunas Valor + Mês (`jun./25`) de aportes e retiradas por investimento. Por isso o app aceita colar a aba do mês inteira (acha a tabela de gastos pela coluna "Categoria" e importa também renda e planejado) e colar as colunas da aba Poupança escolhendo o investimento e o tipo na tela. A lista Devedores/Devendo das abas não é importada (ela se repete mês a mês).

**Aceite:** um mês importado tem os mesmos totais da planilha. Trocar de celular e restaurar o backup não perde nada.

## CARD 11: Lançamento rápido fora do app ✅

**Objetivo:** registrar um gasto sem procurar o app: da tela inicial até o "Novo gasto" pronto para digitar o valor em 1 toque, e salvo com mais 1.
**Depende de:** 02 e 10 (precisa do APK do EAS; não funciona no Expo Go).

- [x] **Atalhos do ícone** (segurar o ícone do app): "Novo gasto" e as 3 categorias mais usadas nos últimos 30 dias. Cada atalho abre o "Novo gasto" com o teclado numérico aberto e, se for de categoria, com ela já marcada
- [x] Os atalhos de categoria se atualizam ao salvar um gasto (categoria arquivada sai do atalho)
- [x] **Widget na tela inicial do Android** (tamanho 4x1, redimensionável): botão "+ Novo gasto" e até 3 categorias mais usadas, com ícone e cor da categoria. Tocar abre o mesmo "Novo gasto" dos atalhos
- [x] Visual do widget com os tokens do redesign (lima, cantos arredondados, claro e escuro conforme o sistema)
- [x] Por padrão o widget **não mostra valores**. Opção para exibir "Livre para gastar" do mês atual, atualizada ao salvar, editar ou excluir um gasto e na virada do mês. Se o bloqueio com digital (Card 13) estiver ligado, essa opção fica desligada e indisponível
- [x] Mesmo caminho de abertura para atalho, widget e lembrete diário: link `gerenciadordegastos://lancamento?categoria=<id>`. Categoria inexistente ou arquivada abre sem categoria marcada
- [x] Com o app já aberto em outra tela, o atalho leva ao "Novo gasto" sem perder a tela de trás (Voltar retorna a ela)
- [x] A data segue a regra do Card 02 (abre em hoje se o app estava fechado)
- [x] A escolha das 3 categorias é uma função pura testada (empate: a que foi usada mais recentemente; sem histórico: as 3 primeiras da ordem das categorias)

**Como fazer (sugestão):** atalhos com `expo-quick-actions` e widget com `react-native-android-widget` (ambos com config plugin do Expo; o `expo-widgets` é só iOS). Testar no APK gerado com `eas build -p android --profile preview`.

**Aceite:** com o app fechado, tocar em "Transporte" no widget abre o "Novo gasto" com Transporte marcado e o teclado aberto; digitar 12 e tocar em Salvar grava R$ 12,00 hoje em Transporte. Arquivar Transporte tira a categoria do widget e dos atalhos.

## CARD 12: Resumo do mês no 5º dia útil ✅

**Objetivo:** fechar o mês como na planilha, sem precisar abrir o app para saber como foi.
**Depende de:** 04 e o lembrete diário (já existe, `src/notifications/reminder.ts`).

- [x] Notificação no **5º dia útil** de cada mês, com o resumo do mês anterior. Exemplo: "Novembro: R$ 2.340 em gastos, 8% a menos que outubro. Lazer foi o que mais cresceu (+R$ 120)."
- [x] **Dia útil** = segunda a sexta, menos os feriados nacionais: 1/1, Sexta-feira Santa (calculada pela Páscoa), 21/4, 1/5, 7/9, 12/10, 2/11, 15/11, 20/11 e 25/12. Carnaval e Corpus Christi (ponto facultativo) e feriados estaduais ou municipais **não** entram. Sábado não conta
- [x] Cálculo do 5º dia útil em função pura, com testes: dez/2026 → 07/12; jan/2027 → 08/01 (1º de janeiro cai na sexta); set/2027 → 08/09 (7 de setembro); nov/2027 → 08/11 (Finados na terça)
- [x] Conteúdo calculado por função pura a partir dos dados do mês:
  - Gastos do mês = mesmo total "Gastos" da aba Mês (investimentos fora, como hoje; a categoria Poupança entra, como na planilha)
  - Comparação com o mês anterior em R$ e %, com "a mais" ou "a menos" escrito (nunca só sinal ou cor)
  - Categoria que mais cresceu = maior aumento em R$ entre os dois meses, só categorias de gasto. Se nenhuma cresceu, dizer a que mais caiu
  - Se houve planejado: "Ficou R$ 455 dentro do planejado" ou "Passou R$ 104 do planejado" (pelo "Livre para gastar" do fim do mês)
  - Mês anterior sem gastos ou primeiro mês com dados: sem comparação, só o total
- [x] Notificação local agendada para a data exata (gatilho de data, às 9h por padrão), com id fixo por mês para não duplicar. Ao abrir o app, reagendar os próximos 3 meses. Como o texto é fixado no agendamento, o do mês que ainda não fechou é genérico ("Seu resumo de dezembro está pronto. Toque para ver."), e é trocado pelo texto com números na primeira abertura depois que o mês acaba
- [x] Tocar na notificação abre a aba Mês já no mês resumido
- [x] Ligar, desligar e escolher o horário na tela de Lembretes, ao lado do lembrete diário (usa o mesmo canal e a mesma permissão). Ligado por padrão para quem já deu permissão de notificação
- [x] Gastos lançados depois do agendamento (ex.: retroativo no mês resumido) são considerados se o app for aberto antes do 5º dia útil

**Fica para depois:** feriados estaduais e municipais; resumo por tarefa em segundo plano (`expo-background-task`) para atualizar os números mesmo sem abrir o app.

**Aceite:** com novembro em R$ 2.340 e outubro em R$ 2.540, a notificação de dezembro chega em 07/12 dizendo "8% a menos que outubro" e a categoria certa; tocar nela abre novembro. Em janeiro de 2027 ela chega no dia 08, não no dia 07.

## CARD 13: Bloqueio com digital ✅

**Objetivo:** só quem desbloqueia o celular vê os gastos.
**Depende de:** nada (funciona no Expo Go no Android; testar também no APK).

- [x] Opção "Bloquear com digital" em uma tela de Segurança (atalho junto de Lembretes e Planilha e backup). **Desligada por padrão**
- [x] Ao ligar, pedir a digital uma vez para confirmar. Sem digital cadastrada no celular, não liga e explica como cadastrar
- [x] Com o bloqueio ligado, pedir a digital **ao abrir o app** e ao voltar do segundo plano depois de **1 minuto**. Menos de 1 minuto não pede (evita pedir de novo ao voltar do seletor de arquivo do importar, do compartilhar do backup e do calendário)
- [x] Alternativa: PIN, padrão ou senha do próprio celular, sempre disponível (nunca fica trancado fora do app)
- [x] Enquanto bloqueado, uma tela cobre tudo: ícone de cadeado, "Gastos bloqueados" e botão "Desbloquear". Nenhum valor aparece por trás. Com o bloqueio ligado, a mesma capa cobre o app sempre que ele sai do primeiro plano (melhor esforço para a tela de apps recentes; bloquear prints do sistema ficou de fora)
- [x] Cancelar a digital mantém a tela de bloqueio com o botão para tentar de novo
- [x] Atalhos, widget (Card 11) e notificações (lembrete diário e Card 12) abrem a tela de bloqueio primeiro e, depois de desbloquear, seguem para o destino
- [x] Desligar o bloqueio também pede a digital
- [x] A preferência fica no banco (migração nova de preferências do app), entra no backup e, ao restaurar em outro celular, só volta ligada se o celular tiver digital cadastrada
- [x] Na web o bloqueio não existe e a opção não aparece
- [x] Regra de "precisa pedir?" (ligado, tempo em segundo plano) em função pura testada

**Como fazer (sugestão):** `expo-local-authentication` (`hasHardwareAsync`, `isEnrolledAsync`, `authenticateAsync` com o fallback do aparelho), checado no `_layout` junto do `AppState`.

**Aceite:** com o bloqueio ligado, fechar e abrir o app pede a digital antes de mostrar qualquer valor; sair para o seletor de arquivo e voltar em 10 segundos não pede; voltar depois de 2 minutos pede. Tocar no lembrete diário com o app bloqueado pede a digital e depois abre o "Novo gasto".

---

## O que acontece com o plano antigo

| Tarefa pendente                                | Destino                                    |
| ---------------------------------------------- | ------------------------------------------ |
| Repositório, ambiente e banco local            | Card 00                                    |
| Arquivar categoria mantendo histórico          | Card 03                                    |
| Conjuntos prontos (Básico, Estudante, Família) | Substituído por "Minha planilha" (Card 03) |
| Categorias de receita                          | Substituído pela renda do mês (Card 03)    |
| Orçamento por categoria                        | Cards 03 e 04                              |
| Gastos recorrentes                             | Card 05                                    |
| Parcelamentos                                  | Card 06                                    |
| Exportar e importar CSV e JSON                 | Card 10                                    |
| Esboçar telas                                  | Coberto pelas descrições dos cards         |

## Backlog (depois do pivot)

- [ ] Usar o app por uma semana e anotar o que atrapalha (fazer logo após o Card 04)
- [ ] Relatórios semanal e anual, médias e comparação entre períodos (resumo mensal: Card 12)
- [ ] Gráfico de evolução do patrimônio (usa o histórico do Card 08)
- [ ] Mesclar categorias
- [ ] Contas (dinheiro, cartão, conta corrente)
- [ ] Alertas de 80% e 100% do planejado e lembrete diário
- [x] Bloqueio por biometria ou PIN (digital: Card 13)
- [ ] Tema claro e escuro, moeda e data pelo idioma
- [x] Widget ou atalho de lançamento (Card 11)
- [ ] Testes das telas, ícone, abertura e publicação em teste fechado

## Em aberto (não implementar sem definir)

- **Campo "Cartão de crédito"** da aba mensal: é o valor da fatura, o limite ou um planejamento? Ele entra no total de gastos?
- **Poupança x aportes:** um aporte em investimento deve contar automaticamente como gasto realizado em Poupança no mês?
