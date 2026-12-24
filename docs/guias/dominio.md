# Trocar para o endereço definitivo

Este guia troca `nome.pages.dev` por um endereço seu, como `app.exemplo.com.br`.

**Faça antes de distribuir o app à equipe.** Para o celular, endereço novo é app novo: quem já instalou precisa instalar e entrar outra vez, e o que não foi enviado fica preso no endereço antigo.

**Como ler:** cada linha é uma ação. Depois da seta (→) está o que deve aparecer. "(o nome pode variar)" marca o que não consegui confirmar na documentação.

Conferido na documentação oficial em 23/12/2026. Não testei numa conta de verdade.

## O que custa dinheiro

| O quê | Quanto | Fonte, vista em 23/12/2026 |
|---|---|---|
| Domínio `.com.br` | R$ 40,00 por ano | [Registro.br](https://registro.br/dominio/) |
| Domínio `.com` e outros, pelo Cloudflare | O preço de custo, que aparece antes de pagar. Em dólar, varia com o final escolhido | [Cloudflare Registrar](https://developers.cloudflare.com/registrar/about/) |
| Ligar o domínio ao Pages | Nada no plano grátis | [Custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/) |

**O domínio é pago todo ano.** Se vencer, o app sai do ar naquele endereço. Deixe a renovação automática ligada, se houver, e um lembrete no calendário.

## 1. Escolher e comprar

1. Pesquise o nome na [busca de marcas do INPI](https://busca.inpi.gov.br/pePI/). → Se outra empresa já usa o nome para aplicativos, escolha outro.
2. Decida onde comprar. → `.com.br` no Registro.br; `.com` pode ser no próprio Cloudflare. Não confirmei se o Cloudflare vende `.com.br`.

**No Registro.br:**

1. Entre em [registro.br](https://registro.br/) e pesquise o nome. → Ele diz se está livre.
2. Crie a conta, registre o nome e pague (os nomes dos botões podem variar). → O domínio aparece na sua conta.

**No Cloudflare:**

1. No painel, abra **Register domains**, digite o nome e clique em **Search**. → Uma lista com preços.
2. Clique em **Purchase** no nome escolhido. → Os anos, os seus dados e o pagamento.
3. Confira o preço e clique em **Complete purchase**. → O domínio aparece na conta. Pule a parte 2.
4. Abra o e-mail de verificação e confirme. → Sem isso, o domínio pode ser suspenso.

## 2. Levar o domínio ao Cloudflare

Só para quem comprou fora do Cloudflare. Página oficial: [Set up a primary zone](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/)

1. No Cloudflare, abra **Domains** e clique em **Onboard a domain**. → Um campo para o domínio.
2. Digite o domínio sem `www`, clique em **Continue** e escolha o plano grátis. → Dois endereços de servidor, os *nameservers*.
3. No Registro.br, abra o domínio e veja se o DNSSEC está ligado. Se estiver, desligue. → Por quê: trocar os servidores com ele ligado pode tirar o domínio do ar.
4. Troque os servidores DNS pelos dois do Cloudflare (o nome do botão pode variar). Copie e cole, sem digitar. → Os dois novos aparecem salvos.
5. Espere. Pode levar até 24 horas. → Um e-mail do Cloudflare, e o domínio como **Active**.

**Já tem site ou e-mail nesse domínio?** Pare e pergunte antes do item 4: eles podem sair do ar.

## 3. Ligar ao app

Use um endereço só para o app, como `app.exemplo.com.br`. Assim o endereço principal fica livre para um site.

1. No Cloudflare, abra **Workers & Pages** e o projeto do SmartList. → A página do projeto.
2. Abra **Custom domains** e clique em **Set up a custom domain**. → Um campo.
3. Digite `app.exemplo.com.br`, com o seu domínio, e clique em **Continue**. → O registro que será criado.
4. Confirme (o nome do botão pode variar). → O endereço na lista. Espere até ficar ativo.
5. Abra o endereço no navegador. → O **SmartList** e o botão **Entrar com Google**. O login ainda não funciona.

**Se aparecer erro 522:** o registro foi criado à mão, sem passar por **Custom domains**. Refaça do item 1.

## 4. Autorizar o login

Página oficial: [Authorized domains](https://firebase.google.com/docs/auth/faq-and-troubleshooting)

1. No Firebase, abra **Security** > **Authentication** > **Settings** > **Authorized domains**. → A lista de endereços.
2. Clique em **Add domain**, digite `app.exemplo.com.br`, sem `https://` e sem barra, e clique em **Add**. → Ele aparece na lista.
3. **Não apague** `nome.pages.dev` nem o que termina em `firebaseapp.com`. → O primeiro ainda é usado na troca; o segundo faz a janela do Google funcionar.
4. No computador, abra o endereço novo e entre. → As suas listas.

Os valores `VITE_...` do Cloudflare não mudam.

## 5. Esvaziar o endereço antigo

Faça em **cada celular** que já usou o app, um por um. **Não pule: o que não foi enviado não passa para o endereço novo.**

1. Com internet, abra o app antigo pelo ícone. → As listas.
2. Espere um minuto e olhe o alto da tela. → Nada de "Enviando" nem de "pendente".
3. Toque em **Sair**. → A tela de entrar.
4. Se aparecer "ainda não foi enviada", toque em **Continuar aqui** e espere a internet terminar o envio. → **Nunca toque em "Sair e perder"** nesta troca.
5. Desinstale o app antigo: segure o ícone e toque em **Desinstalar** (o nome pode variar). → O ícone some.

**Por que sair antes:** além de conferir o que falta enviar, isso desliga os avisos do endereço antigo. Sem isso, o celular poderia receber cada aviso duas vezes.

## 6. Instalar pelo endereço novo

1. No Chrome do celular, abra o endereço novo. → O **SmartList**.
2. Toque nos três pontos > **Install and create shortcut** > **Install**. → O ícone novo.
3. Abra pelo ícone e toque em **Entrar com Google**. → As mesmas listas: elas ficam no servidor.
4. Abra uma lista e toque em **⋯** > **Receber avisos**, se quiser. → "Avisos ligados".

## 7. Mandar o endereço antigo para o novo (opcional)

Só depois que **todos** passaram pela parte 5. Página oficial: [Redirecting *.pages.dev to a custom domain](https://developers.cloudflare.com/pages/how-to/redirect-to-custom-domain/)

1. No Cloudflare, abra **Bulk Redirects** e crie uma lista. → Uma lista vazia.
2. Adicione: **Source URL** `nome.pages.dev`, **Target URL** `https://app.exemplo.com.br`, **Status** `301`. Marque **Preserve query string**, **Subpath matching**, **Preserve path suffix** e **Include subdomains**. → Uma linha.
3. Crie uma regra que use essa lista. → A regra ativa.
4. Abra `nome.pages.dev` numa janela anônima. → O endereço novo.

## Conferência final

- [ ] O endereço novo abre e o login funciona no computador.
- [ ] O app instalado pelo endereço novo abre em modo avião.
- [ ] Nenhum celular tem mais o ícone antigo.
- [ ] A renovação do domínio está no calendário.
- [ ] A parte 2 do [ensaio](ensaio.md) foi repetida no endereço novo.
