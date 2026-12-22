# SmartList

App de listas compartilhadas, instalável no celular. O desenho e o plano estão em `docs/superpowers/`.

## Comandos

Precisa do Node 24. Na primeira vez, rode `npm ci` (instala as dependências do app) e `npm ci --prefix servidor` (as do servidor, que têm pasta própria).

| Comando | O que faz |
|---|---|
| `npm run dev` | Abre o app no computador enquanto você edita |
| `npm run build` | Gera a versão de publicar, na pasta `dist/` |
| `npm run preview` | Mostra no navegador o que o `build` gerou |
| `npm run tipos` | Procura erros de tipo no código |
| `npm test` | Roda os testes rápidos (pasta `src/`) |
| `npm run test:regras` | Confere quem pode ler e gravar no banco, com um Firebase de mentira (precisa do Java 25) |
| `npm run test:functions` | Testa o código do servidor (pasta `servidor/`), com um Firebase de mentira (precisa do Java 25) |
| `npm run test:e2e` | Testa o app inteiro num navegador, com um Firebase de mentira (precisa do Java 25) |
| `npm run peso` | Confere se o JavaScript passou de 350 KB (rode depois do `build`) |

Antes do primeiro `test:e2e`, baixe o navegador de teste: `npx playwright install chromium`.

Para criar as contas e pôr o app no ar, siga o [guia passo a passo](docs/guias/criar-contas.md).

Para ligar o app ao seu projeto do Firebase, copie `.env.example` para `.env.local` e preencha.
