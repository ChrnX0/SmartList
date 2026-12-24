# Ensaio geral: antes de a equipe usar

Este guia testa o SmartList de verdade, com três celulares e pedidos de mentira. A empresa é a de verdade: a equipe vai trabalhar nela depois. Reserve uma hora e meia. Faça na ordem.

**Como ler:** cada linha é uma ação. Depois da seta (→) está o que deve aparecer. Se aparecer outra coisa, veja **Se falhar** no fim de cada parte e anote o que viu.

Conferido no código e na documentação oficial em 23/12/2026. Nenhum destes passos foi feito num projeto de verdade: é isso que este ensaio vai fazer.

## A ordem da estreia

1. Contas, app no ar e funções publicadas: [criar-contas.md](criar-contas.md).
2. Partes 1 a 6 deste guia, no endereço `nome.pages.dev`.
3. Endereço definitivo: [dominio.md](dominio.md).
4. Repetir a parte 2 no endereço novo, **sem criar a empresa outra vez**: ela já existe. A parte 2 diz o que pular.
5. Limpar o que foi de teste: **Depois do ensaio**, no fim deste guia.
6. Só então convidar a equipe e mandar [primeiros-passos.md](primeiros-passos.md).
7. Depois de um dia de uso, a parte 7.

> **As funções precisam estar no ar antes de alguém usar o app.** São elas que levam o acesso de uma lista a cada pessoa. Sem elas, quem aceita um convite pode não ver nada, e as listas não ganham data de conclusão.

## 1. Conferir o servidor

1. No Firebase, abra **Functions** (o lugar no menu pode variar). → Sete funções, todas em `southamerica-east1`: `aoCriarHistorico`, `refazerAcessos` e cinco com nome começado por `aoMudar`.
2. Abra o Firestore, na aba **Rules**. → O texto começa com "O porteiro do banco".
3. Abra a aba **Indexes** (o nome pode variar). → Nenhum índice "em construção". Se houver, espere acabar.
4. Abra o [Cloud Scheduler](https://console.cloud.google.com/cloudscheduler) e escolha o projeto. → Um agendamento com `refazerAcessos` no nome. No dia seguinte, confira ali se a última execução deu certo.

**Se falhar:** falta função ou agendamento? Volte ao passo 12 do guia das contas, em **Liberar as Cloud Functions**, e rode o bloco até aparecer `PRONTO`. As regras são outras? Repita **Publicar as regras**. Não siga sem as sete funções.

## 2. Preparar os três celulares

Você precisa de três contas Google. Uma delas pode ser a sua. As outras duas são de teste e saem da empresa no fim.

**Repetindo no endereço novo?** Faça só os dois primeiros itens, logo abaixo da tabela: instalar o app e entrar. A empresa já existe e as três contas já estão nela: depois de entrar, cada celular mostra as listas de antes.

| Celular | Quem faz de conta que é | Conta |
|---|---|---|
| 1 | Organizador | A sua |
| 2 | Loja A | Outra conta |
| 3 | Fábrica | Outra conta |

1. Nos três, instale o app: passo 13 do guia das contas. → O ícone do SmartList em cada um.
2. Nos três, abra **pelo ícone** e toque em **Entrar com Google**. → O nome da pessoa aparece.
3. No celular 1, digite o nome da sua empresa em **Nome da empresa** e toque em **Criar empresa**. → A tela da empresa. Errou o nome? No fim da tela, toque em **Mudar nome**.

### Fechar a criação de empresas

**Por quê:** sem isto, qualquer pessoa com conta Google pode criar uma empresa no seu projeto, e quem paga é você. Faça uma vez só; vale também no endereço novo. Página oficial: [Add data in the console](https://firebase.google.com/docs/firestore/using-console).

1. No computador, abra o Firestore na aba **Data** e clique em **Add collection**, na primeira coluna (pode aparecer como **Start collection**). → Um campo para o nome da coleção.
2. Digite `sistema` e clique em **Next**. → Os campos do primeiro documento.
3. Em **Document ID**, digite `criacao`, sem acento. Em **Field**, `fechada`. Em **Type**, escolha **boolean**. Em **Value**, **true** (os nomes dos campos podem variar). → Os quatro preenchidos. Com `string` no lugar de `boolean`, não fecha.
4. Clique em **Save**. → `sistema` > `criacao` > `fechada: true`.
5. Para conferir, no celular 2, que ainda não tem empresa: digite um nome em **Nome da empresa** e toque em **Criar empresa**. → "A criação de empresas pode estar fechada." Se a empresa nascer, confira os nomes e o tipo do item 3 e conte no chat.

**Para desfazer:** troque `fechada` para **false** ou apague o documento `criacao`, no menu dele > **Delete document**. → Qualquer conta volta a poder criar. Quem já está na empresa não sente diferença, com a criação aberta ou fechada.

### Convidar as duas contas de teste

4. Em **Pessoas**, digite o e-mail da Loja A e toque em **Convidar**. Repita com o da Fábrica. → Os dois em "Convidados que ainda não entraram".
5. Nos celulares 2 e 3, toque em **Aceitar convite**. → "Nenhuma lista foi liberada para você ainda."

**Se falhar:** o login pelo ícone não funciona? Anote o aparelho e a mensagem; há um plano pronto para esse caso. O convite não aparece? Confira se o e-mail digitado é o mesmo da conta.

## 3. Um dia de trabalho

1. Celular 1: **Criar espaço**, nome `Fábrica`, **Criar**. Repita com `Loja A`. → Os dois espaços na tela.
2. No espaço Fábrica: **Criar lista** > **Lista vazia**, nome `Produtos`, **Criar lista**. → A lista aberta.
3. Toque em **Novo item**, digite `Morango` e toque em **Incluir item**. A folha continua aberta: repita com `Uva` e `Coco` e toque em **Fechar**. → Três itens.
4. Volte. No espaço Loja A: **Criar lista** > **Pedido de loja**, nome `Pedido · Loja A`, **Criar lista**. → A lista aberta.
5. **⋯** > **Editar campos** > **Puxar produtos de outra lista** > **Produtos** > **Salvar campos**. → De volta ao pedido.
6. **⋯** > **Compartilhar**. Em Loja A, **Alterar** > **Editor** > **Salvar**. Na Fábrica, **Alterar** > **Só dá baixa** > **Salvar**. → O papel aparece embaixo de cada nome.
7. Olhe os celulares 2 e 3. → Em segundos, `Pedido · Loja A` aparece sozinho. **É a prova de que as funções estão trabalhando.** `Produtos` não aparece para eles.
8. Celular 2: abra o pedido e toque no **+**. → Morango, Uva e Coco na escolha de **Produto**. Toque em **Fechar**.

**Se falhar:** a lista não apareceu em um minuto? Volte à parte 1. O produto não aparece na escolha? Espere um minuto e abra de novo; se continuar, anote.

## 4. Modo avião

1. Celular 2, com o pedido aberto: ligue o modo avião e confira se o Wi-Fi desligou. → "Sem conexão" no alto.
2. Peça 10 de Morango, 4 de Uva e 6 de Coco, em **Novo item**. → Os três na lista, e "Sem conexão · 3 alterações pendentes" no alto.
3. Feche o app, tirando-o dos recentes, e abra de novo pelo ícone. → Os três pedidos continuam lá, e "Sem conexão · 3 alterações pendentes" continua no alto.
4. Olhe o celular 3. → Os pedidos ainda não chegaram.
5. Desligue o modo avião no celular 2, com o app aberto. → O aviso do alto some, e os três itens aparecem no celular 3.
6. Celular 3: toque no nome **Morango**, digite `4` e toque em **Dar baixa de 4**. → "faltam 6 de 10", também no celular 2.
7. Toque em **Uva**, digite `5` e confirme. → Uva sai da lista. Em **Concluídos**, ela mostra "+1 a mais".
8. Celular 1: em Produtos, toque em **Coco**, troque por `Coco queimado` e **Salvar**. → O nome muda no pedido dos outros dois.
9. Celular 3: toque no ✓ de Morango e de Coco queimado. → "Tudo concluído."
10. No computador, abra o Firestore na aba **Data** e siga `empresas` > a sua > `listas` > o pedido. → O campo `concluidaEm` tem data e hora. Se estiver `null`, espere um minuto. No celular, a lista mostra a mesma data embaixo de "Tudo concluído.", e cada item, a dele em **Concluídos**.

**Se falhar:** algo ficou pendente com internet? Deixe o app aberto por um minuto. Apareceu "alteração não foi aceita"? Copie o texto inteiro e anote o que você fez antes.

## 5. Avisos no Android

1. Celular 2, com o pedido aberto: toque no **⋯** do alto, em **Receber avisos** e em **Permitir**. → "Avisos ligados".
2. Feche o app. No celular 1, inclua um item no pedido. → O aviso chega ao celular 2 em segundos.
3. Toque no aviso. → O app abre na lista certa.
4. Feche o app de novo. No celular 1, inclua três itens seguidos. → Um aviso só, "3 novidades em…".
5. No celular 2, abra o app e toque em **Sair**. No celular 3, dê baixa num item. → Nada chega ao celular 2.
6. No celular 2, toque em **Entrar com Google** e escolha a mesma conta. → As listas de antes. A parte 6 precisa dele.
7. Anote se apareceu algum aviso genérico, do tipo "este site foi atualizado em segundo plano".

**Se falhar:** não há botão **Receber avisos**? Falta uma chave: passo 9 do guia das contas. O aviso não chega? Veja se o Android não está economizando bateria do Chrome e se as notificações do SmartList estão ligadas. Depois anote e mande no chat.

## 6. Duplicar 20 itens

**Por quê:** é a operação que mais exige das regras do banco. No banco de mentira passou; falta o de verdade.

1. Celular 1: no pedido, inclua itens até ter 20. Podem repetir o produto. → 20 itens, contando os concluídos.
2. Toque em **⋯** > **Duplicar lista**. → A tela com **Nome da lista nova**.
3. Digite `Teste de 20`, deixe **Levar os itens** marcado e toque em **Duplicar**. → A lista nova.
4. Espere o aviso do alto sumir e conte os itens no celular 2. → 20 itens, sem nada baixado. Pode levar alguns segundos.

**Se falhar:** apareceu "não foi aceita"? É provável que um limite das regras tenha sido atingido. **Não estreie.** Mande o texto no chat. Apareceu algo sobre índice? Volte ao item 3 da parte 1.

## 7. Comparar com a cota grátis

Faça no fim do primeiro dia de uso normal.

1. No Firebase, abra **Databases & Storage** > **Firestore** > **Usage**. → Gráficos de leituras, gravações e exclusões.
2. Anote os números do dia na tabela. → Fica fácil comparar.
3. Abra **Settings** > **Usage and billing**. → O gasto do mês. **É este que vale:** o gráfico é uma estimativa e costuma mostrar menos.

| O quê | Grátis | Dia 1 | Dia 2 | Dia 3 |
|---|---|---|---|---|
| Leituras do Firestore | 50.000 por dia | | | |
| Gravações do Firestore | 20.000 por dia | | | |
| Exclusões do Firestore | 20.000 por dia | | | |
| Dados guardados | 1 GiB no total | | | |
| Chamadas das funções | 2 milhões por mês | | | |

Fontes, vistas em 23/12/2026: [cotas do Firestore](https://firebase.google.com/docs/firestore/quotas) e [preços do Firebase](https://firebase.google.com/pricing). O dia da cota vira por volta da meia-noite na Califórnia, que é de madrugada em Brasília.

A rotina da madrugada sozinha gasta cerca de 1.500 leituras por dia, com 10 pessoas e 100 listas.

**Se passar de metade da cota:** conte no chat antes de convidar mais gente. **Se passar da cota:** o app continua funcionando, e o que passou é cobrado.

## O que nunca foi testado de verdade

Os testes automáticos usam um Firebase de mentira e um Chrome de computador. Só este ensaio, ou o uso, vai mostrar:

- o login com Google dentro do app instalado no Android;
- o aviso saindo do Google e chegando ao celular com o app fechado;
- as funções publicadas: o bloco do Cloud Shell só rodou com um `gcloud` de mentira;
- a rotina das 3h30 disparando no horário: o código dela foi testado, o relógio do Google não;
- os limites das regras e os índices no banco de verdade;
- quanto o app gasta num dia com a equipe inteira;
- quanto o Firestore cobra em São Paulo acima da cota: confira na página de cobrança;
- o iPhone: nada foi testado nele;
- leitor de tela com uma pessoa que o use: houve conferência automática e teste só com teclado;
- o que o Android faz com os dados do app quando falta espaço no celular.

## Depois do ensaio

Faça depois de repetir a parte 2 no endereço novo e antes de convidar a equipe. Os itens 1 a 4 são no celular 1.

1. Abra cada lista do ensaio (`Pedido · Loja A`, `Teste de 20` e `Produtos`) e toque em **⋯** > **Arquivar lista**. → Elas saem do início e ficam em **Arquivadas**. Nada é apagado.
2. No espaço `Fábrica`, toque em **Compartilhar** > **Arquivar espaço** e volte. Repita com o espaço `Loja A`. → Os dois saem do início. Por quê: a equipe vai criar os dela, e haveria dois com o mesmo nome.
3. No início, em **Pessoas**, ache a conta que fez a Loja A e toque em **Alterar** > **Remover da empresa** > **Remover**. → Ela sai da lista de pessoas.
4. Repita com a conta que fez a Fábrica. → Em **Pessoas**, só você.
5. Olhe os celulares 2 e 3, com internet. → "Você não faz mais parte de", com o nome da empresa, e nenhuma lista.
6. Conte no chat o que falhou, com o número da parte e do item.
