---
name: guia-app-mobile
description: Diretrizes de usabilidade, arquitetura e código do app mobile de gastos. Use ao criar, alterar, refatorar, testar ou revisar telas, componentes, regras de negócio, banco de dados ou migrações, e ao implementar um card de feature.
---

# Guia do app mobile

## Como usar

1. Leia [guia-app-mobile.md](./guia-app-mobile.md) antes de planejar ou alterar código.
2. Se existir `cards-pivot-app-gastos.md` na raiz do repositório, leia o card em questão. Em conflito sobre o produto, valem os cards.
3. Antes de codar, apresente o plano e os arquivos que serão alterados.
4. Implemente apenas o que foi pedido, um card por vez.
5. Ao terminar, confira o "Checklist de pronto" do guia e diga o que não foi possível verificar.

## Regras que nunca podem ser quebradas

- Dinheiro em centavos inteiros, nunca float.
- Data de gasto como `AAAA-MM-DD`, sem conversão de fuso.
- Mudança no banco somente por nova migração, sem perder dados.
- Nenhuma tela acessa o banco diretamente.
- Não registrar valores nem descrições em logs.
