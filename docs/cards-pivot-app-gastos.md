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

## Leitor de notinha sem IA (cards 14 a 16)

Foto da notinha → "Novo gasto" preenchido com valor, data, loja e categoria, para conferir e salvar. Tudo no celular, sem internet e sem custo (ML Kit com modelo embutido + regras). Nada é salvo sozinho, a foto não é guardada e só existe no APK (no Expo Go e na web o botão não aparece). A interpretação do texto fica em `src/domain/receipt.ts`, pura e testada.

### Bibliotecas (verificado em 15/12/2026)

| Uso                         | Biblioteca                                        | Por quê                                                                                                                                                     |
| --------------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Câmera e QR code            | `expo-camera` (58.0.15, do próprio Expo SDK 58)   | `CameraView` tira a foto e lê QR ao vivo; `scanFromURLAsync` lê o QR de uma foto já tirada ou da galeria                                                     |
| Foto da galeria             | `expo-image-picker` (58.0.10)                     | Para notinha que já está salva como foto                                                                                                                    |
| Leitura de texto (OCR)      | `@infinitered/react-native-mlkit-text-recognition` (5.0.1) | Módulo Expo, mantido pela Infinite Red, usa `com.google.mlkit:text-recognition` (modelo **embutido**, funciona offline desde a 1ª vez). Devolve blocos, linhas e **posição** de cada linha |

Alternativas descartadas: `expo-text-extractor` (2.0.0) devolve só uma lista de textos, sem posição, e a posição é o que permite juntar "VALOR TOTAL" com o "87,40" que fica na mesma altura do outro lado da notinha. `@react-native-ml-kit/text-recognition` (2.0.0) funciona, mas não é módulo Expo. O ML Kit embutido aumenta o APK em cerca de 4 MB.

### O que a NFC-e (notinha fiscal do Brasil) oferece

- **Chave de acesso** (44 números, impressa em grupos de 4 e dentro do QR code). Ela contém: estado (2), ano e mês da emissão (4), **CNPJ da loja** (14), modelo `65` = NFC-e (2), série (3), número da nota (9), tipo de emissão (1), código (8) e dígito verificador (1). Dá para validar o dígito (módulo 11) para ter certeza de que a leitura está certa.
- **QR code**: o link de consulta da SEFAZ do estado com `?p=chave|versão|ambiente|...`. Na emissão normal (versões 2 e 3 do QR, NT 2025.001), o QR traz **só a chave**, sem valor. Só em contingência (`tpEmis=9`, notinha emitida sem internet) o QR traz também o dia e o **valor total exato**.
- Ou seja, offline o QR não dá o valor na maioria das notinhas, mas dá algo muito útil: o **CNPJ da loja**, que identifica a loja com certeza para a memória de categoria, e permite **avisar notinha lançada em dobro**.
- O valor exato e o nome oficial da loja só vêm consultando o site da SEFAZ (Card 16, opcional, precisa de internet).

### O que as notinhas reais do pedro mostraram (15/12/2026)

O pedro mandou 5 fotos. Elas mudam o plano em pontos importantes:

| Foto | Tipo | Valor certo | Data | Loja | O que ensina |
| ---- | ---- | ----------- | ---- | ---- | ------------ |
| 1 | Maquininha **Stone**, sem NFC-e | R$ 159,90 | 11/11/2026 | Scarpan | Compra **parcelada**: "3X SEM JUROS DE R$ 53,30". Foto **deitada** (texto girado 90°) |
| 2 | Maquininha **Getnet**, sem NFC-e | R$ 32,90 | 14/12/26 | Padaria Sineria | Não existe a palavra "total": o valor está ao lado de "CREDITO". Ano com 2 dígitos. Foto deitada |
| 3 | **NFC-e** + comprovante do cartão (Rede) na mesma foto | R$ 12,32 | 14/12/26 | Cereais Bramil | Valores com **ponto** ("12.32"). "Valor a Pagar R$" à esquerda e o número à direita, uma linha desalinhada. Chave de acesso legível e **válida** (CNPJ e número da nota batem) |
| 4 | Ticket de lavanderia, sem nota fiscal | R$ 50,00 | 4/12 (manchado) | Disk Lav Lavanderia | "(=) Total", "(-) PIX", "Saldo R$ 0,00". A data de cima é a **previsão de entrega**, não a da compra. Tem nome e endereço do cliente logo abaixo da loja |
| 5 | Ticket de lavanderia (relavagem) | R$ 0,00 | 9/12/2026 | Disk Lav Lavanderia | Total zero: não há gasto. Data escrita por extenso ("9 de dez. de 2026") |

Conclusões:

- **Comprovante de maquininha é tão comum quanto NFC-e** e entra já no Card 14 (antes estava em "fica para depois").
- A leitura precisa aceitar foto deitada: se não achar valor, girar a imagem 90° e tentar de novo.
- Compra parcelada na maquininha deve sugerir o **Parcelar** do Card 06 já preenchido.
- O QR/chave só aparece em 1 das 5 fotos. Ele continua útil (Card 15), mas o leitor de texto é o principal.

---

## CARD 14: Ler a notinha e preencher valor e data ✅

**Objetivo:** tirar foto da notinha e abrir o "Novo gasto" com valor e data preenchidos, para conferir e salvar.
**Depende de:** 02 e 11 (APK do EAS).

- [x] Instalar `expo-camera`, `expo-image-picker` e `@infinitered/react-native-mlkit-text-recognition` com `npx expo install`; configurar permissão de câmera no `app.json` (texto: "Para ler a notinha do gasto")
- [x] Botão de câmera no "Novo gasto", ao lado do valor, abrindo a tela **Ler notinha**. Só aparece quando o módulo nativo existe (APK no Android)
- [x] Tela Ler notinha: câmera em tela cheia, moldura vertical de notinha, botão de foto, botão de flash e "Escolher da galeria". Dica curta: "Enquadre a notinha inteira, com o total aparecendo"
- [x] Depois da foto: carregamento curto ("Lendo a notinha…"), leitura do texto com o ML Kit e volta para o "Novo gasto" preenchido
- [x] Se a leitura não achar valor, girar a foto 90° (e depois 270°) com `expo-image-manipulator` e ler de novo. Fotos 1 e 2 do pedro estão deitadas
- [x] `parseReceipt(texto)` em `src/domain/receipt.ts`, pura e testada:
  - Valor: procurar, nesta ordem, "VALOR A PAGAR", "VALOR TOTAL" (inclusive "VALOR TOTAL DA COMPRA"), "(=) TOTAL", "TOTAL R$", "VALOR PAGO", e nos comprovantes de maquininha "CRÉDITO", "DÉBITO", "VOUCHER" e "PIX" seguidos de `R$`. Juntar o rótulo com o número da mesma linha pela posição vertical, com folga de uma linha (na foto 3 o número fica meia linha acima do rótulo)
  - Ignorar "QTD. TOTAL DE ITENS", "TRIBUTOS", "DESCONTO", "TROCO", "VALOR RECEBIDO", "DINHEIRO", "SALDO", "CRÉDITO ATUAL", "(-)" e números de cartão (`****4265`, `xxxxxxxx9329`). Sem rótulo, usar o maior valor em formato `0,00` que não seja um desses, com confiança baixa
  - Aceitar vírgula **ou ponto** como decimal ("32,90" e "12.32") e milhar com ponto ("1.234,56")
  - Aceitar os erros comuns de leitura nos números (`O`→`0`, `l`/`I`→`1`, `S`→`5`, espaço no lugar da vírgula) só dentro de valores
  - Vários valores totais iguais na mesma foto (NFC-e + comprovante do cartão, foto 3) reforçam a confiança; diferentes, vale o rótulo de maior prioridade
  - **Parcelado** na maquininha ("3X SEM JUROS DE R$ 53,30", "PARCELADO 3X"): o valor é o total (R$ 159,90) e o "Novo gasto" abre com **Parcelar em 3x** ligado (Card 06), para o pedro confirmar
  - Total **R$ 0,00** (foto 5): não abre o "Novo gasto"; mostra "Essa notinha está com total R$ 0,00. Nada para lançar"
  - Data: "Emissão"/"Emitido em" ou a data na linha da hora da compra. Aceitar `dd/mm/aaaa`, `dd/mm/aa`, `dd.mm.aa` e por extenso ("9 de dez. de 2026"). Ignorar datas depois de "Previsão de entrega", "Vencimento" e "Validade", e datas futuras. Data com mais de 60 dias atrás é ignorada (provável leitura errada)
  - Valor em centavos inteiros, nunca float
- [x] No "Novo gasto" preenchido, uma faixa no topo: "Lido da notinha. Confira antes de salvar", com miniatura da foto (tocar amplia, para comparar). Campos preenchidos pela leitura ficam com contorno lima; campo com confiança baixa mostra "confira?"
- [x] Não achou o valor: abre com o teclado no valor e o aviso "Não achei o total. Digite o valor". Não achou nada: toast "Não consegui ler. Tente com mais luz" e volta para a câmera
- [x] A data lida segue a regra do Card 02 só para este gasto: não muda a data "fixada" dos próximos lançamentos
- [x] Apagar a foto do cache ao salvar ou cancelar
- [x] Erros de leitura vão para o Diagnóstico (`reportError`)
- [x] No Diagnóstico, "Compartilhar texto da última notinha" (texto exato que o ML Kit devolveu, com as posições). É assim que as fotos viram testes: o texto real do ML Kit, não uma digitação nossa
- [x] Testes com os textos das 5 fotos do pedro (por enquanto transcritos das fotos; trocar pelo texto real do ML Kit, compartilhado pelo Diagnóstico, no primeiro teste no APK) (anonimizados: nome e endereço do cliente, final do cartão, CPF e números de autorização trocados) e mais 5 conforme ele for usando (mercado com desconto, com troco, posto, farmácia, restaurante)

**Fica para depois:** atalho "Ler notinha" no ícone e no widget (Card 11).

**Aceite:** com o APK e as notinhas reais do pedro: a da padaria (Getnet, deitada) abre com R$ 32,90 em 14/12; a do Bramil abre com R$ 12,32 em 14/12; a da Scarpan abre com R$ 159,90, 11/11 e Parcelar em 3x ligado; a da lavanderia abre com R$ 50,00 e **não** usa a data da previsão de entrega; a relavagem avisa que o total é zero. Uma notinha com "Troco R$ 12,60" não usa o troco como valor. No Expo Go o botão de câmera não aparece e nada quebra.

## CARD 15: Loja, categoria e memória por loja

**Objetivo:** preencher também a descrição (loja) e a categoria, aprendendo com o que o pedro escolhe.
**Depende de:** 14.

- [ ] **Loja**: das primeiras linhas antes do "CNPJ" (ou logo depois de "CNPJ do Emitente" e de "VIA CLIENTE - COMPRA"), preferir o nome fantasia. Pular nomes de maquininha e de rede ("Stone", "Getnet", "Rede", "Cielo", "PagSeguro", "SiTef", "Via Cliente") e linhas de endereço, telefone e CEP. No ticket da lavanderia, parar na primeira linha de `****` (abaixo dela vêm nome e endereço do cliente). Limpar código de loja/caixa ("- PV17", "LJ 00017"), "LTDA", "ME", "EIRELI", "S/A", "S.A.", "COMERCIO DE", números e pontuação sobrando; deixar em formato de título ("SUPERMERCADO BOM PRECO LTDA" → "Supermercado Bom Preço")
- [ ] **Chave da NFC-e** (testada à mão na foto 3: `3326 1232 2963 7800 2467 6531 1000 0707 5211 8209 2092` → RJ, dez/2026, CNPJ 32.296.378/0024-67, NFC-e 70752 série 311, dígito 2 confere): ler o QR code da foto com `scanFromURLAsync` (e, se falhar, procurar os 44 números no texto lido). Validar o dígito verificador (módulo 11). Extrair CNPJ, estado e ano/mês. Função pura `parseNfceKey` testada
- [ ] Se o QR for de contingência (traz valor), usar esse valor como **valor exato** (confiança alta), no lugar do lido no texto
- [ ] Migração nova `017_store_memory`: tabela `store_memory` (chave da loja = CNPJ, ou o nome limpo quando não houver CNPJ; nome mostrado; categoria; última vez usada; vezes usada) e coluna `transactions.receipt_key` (chave de acesso, opcional). Atualizar `EXPECTED_SCHEMA` e o backup JSON
- [ ] **Categoria**, nesta ordem:
  1. Memória da loja (mesmo CNPJ ou mesmo nome): categoria escolhida da última vez
  2. Sugestões de descrição que já existem (Card 02): se o pedro já lançou "Bom Preço" à mão, usar a categoria daquele lançamento
  3. Palavras-chave, mapeadas para as categorias da planilha pelo nome: mercado, supermercado, atacadão, hortifruti, padaria, açougue, farmácia, drogaria → **Necessidades**; posto, combustível, gasolina, etanol, estacionamento → **Transporte**; cereais, restaurante, lanchonete, bar, pizzaria, hamburgueria, cinema, ingresso → **Lazer**; salão, barbearia → **Cabelo**. Categoria arquivada ou inexistente fica de fora
  4. Nenhuma: deixa sem categoria marcada (o pedro escolhe)
- [ ] Ao **salvar** um gasto vindo da notinha, gravar na memória a loja com a categoria e a descrição finais (se o pedro trocou o nome da loja para "Mercado", da próxima vez aparece "Mercado")
- [ ] **Notinha em dobro**: se a chave de acesso já está em um gasto, avisar "Essa notinha já foi lançada em 12/12 (R$ 87,40)", com "Ver gasto" e "Lançar mesmo assim"
- [ ] Tela em Planilha e backup (ou Diagnóstico): lista "Lojas lembradas" com nome e categoria, permitindo trocar a categoria ou esquecer a loja
- [ ] **Medir o acerto**: contar, só no celular, quantas vezes valor, data, loja e categoria lidos foram mantidos ou trocados antes de salvar, e mostrar a porcentagem no Diagnóstico. Serve para saber se vale ajustar as regras
- [ ] Testes: limpeza de nome, chave válida e inválida, prioridade da categoria (memória vence palavra-chave), contingência com valor

**Aceite:** com as fotos do pedro, as lojas saem como "Scarpan", "Padaria Sineria", "Cereais Bramil" e "Disk Lav Lavanderia"; a do Bramil cai em Necessidades e a padaria também. A primeira notinha do "Posto Ipiranga" abre com "Posto Ipiranga" e Transporte; a primeira de uma loja desconhecida abre sem categoria e o pedro escolhe Lazer; a segunda notinha dessa mesma loja (mesmo CNPJ) já abre em Lazer. Fotografar a mesma notinha duas vezes mostra o aviso de notinha em dobro.

## CARD 16 (opcional, precisa de internet): Consultar a NFC-e na SEFAZ

**Objetivo:** com internet, trocar os dados lidos pelos dados oficiais da nota (valor exato, nome da loja e itens).
**Depende de:** 15.
**Por que é opcional:** foge do "sem internet"; cada estado tem um site de consulta diferente (o QR já traz o endereço certo), alguns pedem captcha ou mudam o layout sem aviso, então quebra com o tempo. Fazer só se o acerto medido no Card 15 ficar abaixo do esperado.

- [ ] Com internet, abrir o link do QR em segundo plano e ler da página: valor total, nome e CNPJ da loja e data de emissão. Começar só pelo estado onde o pedro compra (ex.: SP ou RJ), um leitor por estado
- [ ] Se a consulta falhar, demorar mais de 5 segundos ou o layout não bater, seguir com o que foi lido offline, sem erro na tela
- [ ] Opção para guardar os itens da nota (descrição e valor de cada item) no gasto, para buscar depois ("quanto gastei com café?")

**Aceite:** com internet, uma notinha de mercado do estado escolhido abre com o valor exato da SEFAZ mesmo com a foto meio torta; sem internet, o resultado é igual ao do Card 15.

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
