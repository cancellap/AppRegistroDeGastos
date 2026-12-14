# Como rodar o loop no VS Code com o GitHub Copilot

## O que tem nesta pasta

```
.github/
  copilot-instructions.md      regras do projeto, lidas por todos os agentes
  agents/
    orquestrador.agent.md      conduz o loop
    planejador.agent.md        transforma a tarefa em plano com critérios de aceite
    dados.agent.md             SQLite, migrações, consultas
    mobile-ui.agent.md         telas e componentes
    categorias.agent.md        módulo de categorias (Fase 2)
    relatorios.agent.md        relatórios semanal, mensal e anual (Fase 3)
    testes.agent.md            testes, typecheck e lint
    revisor.agent.md           só lê; responde APROVADO ou REPROVADO
docs/
  cards-pivot-app-gastos.md    roteiro em cards (fonte da verdade do loop)
  progresso.md                 registro do que foi aprovado
```

## Instalação

1. Copie a pasta `.github/` e a pasta `docs/` para a raiz do repositório do app.
2. Abra o repositório no VS Code com a extensão GitHub Copilot Chat instalada e atualizada.
3. Abra o chat do Copilot, escolha o seletor de agentes e selecione **Orquestrador**. Se ele não aparecer, digite `/agents`.
4. Confira os nomes das ferramentas no seletor de ferramentas do chat. O campo `tools` ignora o que não existir, então basta ajustar se alguma capacidade estiver faltando (ler, buscar, editar, executar comandos e chamar subagentes).

## Como usar

- Para rodar uma fase: selecione **Orquestrador** e escreva `Fase 0`. Ele pega a primeira tarefa aberta e executa o ciclo planejar, implementar, testar, revisar.
- Para uma tarefa específica: `Faça a tarefa "Criar o banco local e a tabela de transações"`.
- Para usar um especialista sozinho: escolha o agente no seletor (por exemplo, **Revisor** para revisar o que você mesmo escreveu).
- Os botões de handoff do Orquestrador aparecem depois da resposta, para planejar ou revisar sem rodar o loop completo.

## O ciclo de cada tarefa

```
escolher → planejar → implementar → testar → revisar
                           ↑                     |
                           └──── REPROVADO ──────┘   (máximo 3 voltas)
APROVADO → marcar tarefa em docs/cards-pivot-app-gastos.md → registrar em docs/progresso.md → próxima
```

O loop **para sozinho** quando uma tarefa é reprovada 3 vezes, quando falta decisão de produto, quando precisa de dependência nova ou mudança destrutiva no banco, e no fim de cada fase, para você validar no celular.

## Cuidados

- Rode o loop em uma **branch própria** e faça commit a cada tarefa aprovada. O Orquestrador sugere a mensagem, mas você decide o commit.
- Revise você mesmo o diff de cada fase. O Revisor é um segundo olhar, não substitui o seu.
- Os agentes assumem Expo + React Native + TypeScript + SQLite. Se escolher Flutter, troque a seção "Stack" em `copilot-instructions.md` e ajuste as regras de testes.
- Subagentes e agentes personalizados evoluem rápido no VS Code. Se algum campo do cabeçalho mudar, a documentação oficial dos custom agents do VS Code é a referência.
