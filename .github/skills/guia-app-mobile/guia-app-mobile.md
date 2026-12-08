# Guia: como desenvolver um bom app mobile

Vale para React Native ou Flutter. O `cards-pivot-app-gastos.md` diz **o que** fazer; este guia diz **como** fazer. Se os dois discordarem sobre o produto, valem os cards.

---

## 1. Princípios

1. **A ação principal é a mais fácil.** Neste app, é lançar um gasto.
2. **Menos digitação.** Use padrões, sugestões e o que o usuário já informou.
3. **Errar é barato.** Prefira "Desfazer" a "Tem certeza?".
4. **Nunca perder dados.** Isso vem antes de qualquer funcionalidade nova.
5. **Funciona sem internet.** O banco local é a fonte da verdade.
6. **Simples primeiro.** Só crie abstração quando houver repetição real.

---

## 2. Usabilidade

### Toque e layout

- Área de toque mínima de **48x48 dp** (Android) ou **44x44 pt** (iOS).
- Ações principais na metade de baixo, ao alcance do polegar.
- Uma ação principal por tela.
- Respeitar área segura (notch e barra de gestos).
- Teclado aberto não pode esconder o campo nem o botão de salvar.
- O botão e o gesto de voltar do Android fazem o esperado.

### Formulários

- Teclado certo para cada campo (numérico para valores).
- Campo de valor preenche a partir dos centavos: digitar `1250` mostra `12,50`.
- Foco automático no primeiro campo.
- Erro perto do campo, dizendo como corrigir ("Informe um valor maior que zero").
- Não apagar o que foi digitado quando houver erro.
- Bloquear toque duplo no "Salvar".

### Feedback e estados

Toda tela precisa prever estes estados:

| Estado | O que mostrar |
|---|---|
| Carregando | Indicador, só se demorar |
| Vazio | O que é a tela e um botão para a primeira ação |
| Erro | Mensagem clara e "Tentar de novo" |
| Sucesso | Confirmação curta, sem travar o uso |

- Responder ao toque imediatamente (destaque ou vibração leve).

### Acessibilidade

- Contraste mínimo de **4,5:1** em texto normal e **3:1** em texto grande.
- Nunca usar só cor para informar (somar texto ou ícone).
- Suportar fonte grande do sistema sem cortar valores.
- Rótulo para leitor de tela em botões só com ícone.

### Consistência visual

- Definir em um único arquivo: cores, espaçamentos (4, 8, 12, 16, 24, 32), tamanhos de fonte e raios.
- Criar componentes reutilizáveis: botão, campo, item de lista, barra de progresso.
- Mesma palavra para a mesma coisa em todo o app.
- Formatar moeda e data em um só lugar (`pt-BR`, `R$ 1.234,56`).

---

## 3. Arquitetura

Separe em três camadas, organizadas por funcionalidade:

```
src/  (ou lib/ no Flutter)
  features/
    gastos/
      ui/        telas e componentes
      domain/    regras e cálculos (funções puras)
      data/      acesso ao banco
    investimentos/
    pendencias/
  shared/        tema, componentes, formatação
  database/      conexão e migrações
```

- A **tela** só mostra dados e recebe ações.
- O **domínio** calcula e não conhece tela nem banco.
- Os **dados** são acessados por repositórios. Nenhuma tela escreve SQL.
- Dependências apontam para o domínio, nunca o contrário.

---

## 4. Código

- Nomes que explicam a intenção: `calcularLivreParaGastar`, não `calc2`.
- Escolher um idioma para o código e manter.
- Funções e componentes pequenos, com uma responsabilidade.
- Tipagem forte: evitar `any` (TypeScript) e `dynamic` (Dart).
- Não duplicar regra de negócio.
- Valores derivados (totais, rendimento) são calculados, não salvos.
- Estado local fica no componente; global só para o que várias telas usam.
- Nunca engolir erro: tratar, registrar e avisar o usuário.
- Comentários explicam o **porquê**.
- Linter e formatador rodando antes de cada commit.

### Dinheiro e datas

- Dinheiro em **centavos inteiros**. Converter só para exibir.
- Data de gasto como `AAAA-MM-DD`, sem fuso.
- Receber "hoje" como parâmetro nas regras, para poder testar viradas de mês e ano.

---

## 5. Banco de dados

- Toda mudança de estrutura é uma **migração** numerada. Nunca editar uma já usada.
- Operações com várias gravações (parcelas, importação) dentro de uma **transação**.
- Chaves estrangeiras ativadas.
- Índices nos campos filtrados (data, categoria).
- Arquivar em vez de apagar o que tem histórico.
- Fazer backup antes de testar migração com dados reais.

---

## 6. Testes

| Tipo | O que cobrir | Quanto |
|---|---|---|
| Unitário | Cálculos, parcelas, datas, importação | Muitos |
| Integração | Repositórios e migrações | Alguns |
| Interface | Lançar, editar, excluir e desfazer | Poucos |
| Manual no celular | Uso real, fonte grande, tema escuro | A cada card |

- Bug corrigido ganha um teste que o reproduz.
- Casos de borda: zero, 31 de janeiro, virada de ano, categoria arquivada, lista vazia.

---

## 7. Desempenho

- Listas longas com renderização sob demanda (`FlatList` ou `ListView.builder`).
- Somar e agrupar no banco, não carregando tudo na memória.
- Não fazer trabalho pesado na thread da interface.
- Medir antes de otimizar, em um celular real e em modo release.

---

## 8. Segurança e privacidade

- Pedir só as permissões necessárias.
- PIN e segredos no armazenamento seguro (Keychain / Keystore).
- Não registrar valores nem descrições em logs.
- Nunca colocar chaves, senhas ou backups no Git.
- Avisar que o arquivo de backup contém dados financeiros.
- Validar o arquivo importado antes de gravar qualquer coisa.

---

## 9. Git e trabalho com IA

- Um card por branch; commits pequenos (`feat:`, `fix:`, `test:`, `refactor:`).
- A `main` sempre abre e funciona.
- Antes de codar, a IA explica o plano e lista os arquivos que vai alterar.
- Não adicionar biblioteca sem justificar.
- Não misturar refatoração grande com funcionalidade nova.
- Revisar o diff antes de aceitar. Se você não entendeu, peça explicação.

---

## 10. Checklist de pronto (para cada card)

- [ ] Critérios de aceite do card atendidos
- [ ] Testado em um celular real
- [ ] Estados vazio e de erro tratados
- [ ] Funciona sem internet, com fonte grande e teclado aberto
- [ ] Dados continuam após fechar e atualizar o app
- [ ] Testes e linter passando
- [ ] Nada que já funcionava quebrou
- [ ] Commit feito e card marcado
