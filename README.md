# Calculadora

Uma calculadora feita com HTML, CSS e JavaScript, com histórico de operações e consulta da cotação do dólar.

## Funcionalidades

- Operações de soma, subtração, multiplicação e divisão
- Cálculo de porcentagens em relação à operação (por exemplo, `200 + 10% = 220`)
- Entrada por botões ou pelo teclado
- Memória da calculadora persistente com `MC`, `MR`, `M+` e `M−`
- Histórico de cálculos salvo no navegador: selecione uma operação para restaurar o resultado no visor, exporte-o para CSV ou limpe o histórico
- Anotações ao lado da cotação, salvas automaticamente no navegador e removidas pelo botão "Limpar"
- Cotação atual de USD, EUR ou GBP em reais e conversão de BRL para a moeda selecionada
- Temas com cores do Brasil e dos Estados Unidos, com preferência salva no navegador
- Validação e tratamento de erros para operações inválidas, divisão por zero e falhas na consulta de cotação
- Instalável como aplicativo e disponível offline após o primeiro acesso

## Melhorias de estabilidade

- Bloqueio de operações incompletas e entradas inválidas
- Exibição de mensagem de erro em caso de divisão por zero ou cálculo impossível
- Recuperação segura ao limpar ou carregar o histórico salvo no navegador
- Mensagens claras quando a cotação do dólar não está disponível

## Tecnologias

- HTML
- CSS
- JavaScript
- [AwesomeAPI](https://docs.awesomeapi.com.br/api-de-moedas) para consultar cotações USD/BRL, EUR/BRL e GBP/BRL

## Como executar

1. Abra `index.html` em um navegador. Não é necessário instalar dependências.
2. Para desenvolvimento, também é possível abrir a pasta no VS Code e iniciar um servidor local, por exemplo, com a extensão Live Server.

É necessária uma conexão com a internet para carregar e atualizar as cotações. A última cotação de cada moeda, a preferência da moeda selecionada, a calculadora e o histórico ficam salvos no `localStorage` desse navegador; cotações já consultadas podem ser usadas sem conexão.

## Por que `node script.js` não funciona?

Este projeto é executado no navegador. O arquivo `script.js` acessa recursos do navegador, como `document` e `localStorage`, que não existem no ambiente Node.js. Por isso, execute o `index.html` no navegador em vez de rodar o script diretamente com Node.

## Testes

Instale as dependências de desenvolvimento e execute todos os testes:

```bash
npm ci
npx playwright install chromium
npm test
```

Os testes cobrem as regras da calculadora e os principais fluxos da interface,
incluindo teclado, histórico, tema, anotações, cotação e conversão.
Os testes E2E usam Playwright em Chromium para validar a aplicação no navegador,
incluindo os arquivos essenciais da PWA e o layout em dispositivos móveis.

O workflow do GitHub Actions executa a mesma instalação e os testes automaticamente
em cada push e pull request.
