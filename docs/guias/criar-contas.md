# Criar as contas e pôr o app no ar

Este guia leva o SmartList do repositório até o ícone no seu celular. Faça na ordem, de preferência num computador. A última parte é no Android.

**Como ler:** cada linha é uma ação. Depois da seta (→) está o que deve aparecer. Se aparecer outra coisa, pare e pergunte antes de continuar.

**Sobre os nomes:** botões e menus estão em inglês, como na documentação oficial. Se a sua tela estiver em português, procure a tradução. Onde está escrito "(o nome pode variar)", não consegui confirmar o texto exato na documentação.

Conferido na documentação oficial em 22/12/2026. Não testei os passos numa conta de verdade.

## Antes de começar

Você vai precisar de uma conta Google, da sua conta no GitHub, de um cartão e de um celular Android com Chrome.

**O que não dá para desfazer:**

| Escolha | Passo | Se errar |
|---|---|---|
| ID do projeto no Firebase | 2 | Só criando outro projeto |
| Localização do banco: `southamerica-east1` | 5 | **Não pode ser trocada depois** |
| Endereço `algo.pages.dev` | 10 | Só apagando o projeto no Cloudflare e criando outro |

**O que pode custar dinheiro:**

- O plano Blaze (passo 6) exige cartão. Há uma cota grátis; o que passar dela é cobrado.
- O alerta de orçamento (passo 7) **só manda e-mail**. Ele não interrompe nenhum gasto.
- O limite de gasto (passo 8) pausa o serviço, mas existe **só para o Cloud Functions**. Para o banco de dados (Firestore) só há alerta.
- O Cloudflare Pages é usado aqui no plano grátis, sem cartão.

**O que é público e o que é segredo:**

- **Público:** os valores `VITE_...` vão dentro do app, e qualquer visitante consegue vê-los. Eles só identificam o projeto; quem protege os dados são as regras do banco.
- **Segredo:** o arquivo JSON do passo 12 dá poder de alterar o projeto. Ele vai só para o segredo do GitHub: nunca para o chat, o código ou o Cloudflare.

Abra um bloco de notas para guardar os valores públicos. **Não anote o arquivo JSON nele.**

## 1. Juntar o código na `main`

Página oficial: [Merging a pull request](https://docs.github.com/en/github/collaborating-with-issues-and-pull-requests/merging-a-pull-request)

**Por quê:** o Cloudflare publica o que está na `main`, a versão oficial do código. Hoje ela está vazia; sem este passo não há app para publicar.

1. Abra o repositório SmartList no GitHub e clique em **Pull requests**. → Uma lista com a proposta de mudança.
2. Abra a proposta. → Uma página com a descrição e, perto do fim, o resultado dos testes.
3. Confira se os testes passaram. → Marcas verdes. Se houver vermelho, pare e pergunte.
4. Se a proposta estiver como rascunho, clique em **Ready for review** (o nome pode variar). → O botão de juntar fica disponível.
5. Clique em **Merge pull request**. → Um pedido de confirmação.
6. Clique em **Confirm merge**. → A proposta aparece como **Merged**.
7. Clique em **Code**. → Na `main` aparecem pastas como `src` e `docs`.

O robô de testes (aba **Actions**) roda de novo e avisa "Nada foi publicado no Firebase". É o esperado: a chave só chega no passo 12.

## 2. Criar o projeto no Firebase

Página oficial: [Add Firebase to your JavaScript project](https://firebase.google.com/docs/web/setup)

1. Entre em [console.firebase.google.com](https://console.firebase.google.com/) com a sua conta Google. → A página inicial do Firebase.
2. Clique no botão de criar projeto (o nome pode variar). → Um campo para o nome.
3. Digite `SmartList`. → Abaixo do nome aparece o ID do projeto, algo como `smartlist-1a2b3`.
4. Se quiser outro ID, clique no ícone de editar agora. → O campo do ID abre. **Depois de criado, o ID não muda.**
5. Aceite os termos, se aparecerem, e clique em **Continue**. → A próxima pergunta.
6. Se oferecer a ajuda por IA (Gemini), deixe desligada. → A próxima pergunta. Por quê: o app não usa.
7. Se oferecer o Google Analytics, deixe desligado. → O botão de criar. Por quê: o app não usa.
8. Clique em **Create project** e espere. → A página do projeto.
9. Anote o ID do projeto. → Você vai reconhecê-lo nos próximos passos.

## 3. Registrar o app web e anotar os valores

Página oficial: [Register your app](https://firebase.google.com/docs/web/setup)

1. Na página do projeto, clique no ícone **Web** (`</>`). Se não o vir, clique antes em **Add app**. → Um campo para o apelido do app.
2. Digite `SmartList web`. → O botão de registrar fica disponível.
3. Se houver uma opção de configurar o Firebase Hosting, deixe desmarcada. → Nada muda. Por quê: quem hospeda é o Cloudflare.
4. Clique em **Register app**. → Um trecho de código com `firebaseConfig`.
5. Copie para o bloco de notas os cinco valores da tabela, sem as aspas. → Cinco linhas anotadas.
6. Volte para a página do projeto. → O app aparece na lista.

| No Firebase | Nome que vamos usar no Cloudflare |
|---|---|
| `apiKey` | `VITE_FIREBASE_API_KEY` |
| `authDomain` | `VITE_FIREBASE_AUTH_DOMAIN` |
| `projectId` | `VITE_FIREBASE_PROJECT_ID` |
| `messagingSenderId` | `VITE_FIREBASE_MESSAGING_SENDER_ID` |
| `appId` | `VITE_FIREBASE_APP_ID` |

Para ver esses valores de novo: **Settings** > **General** > cartão **Your apps** > **Config**.

## 4. Ligar o login com Google

Página oficial: [Authenticate using Google](https://firebase.google.com/docs/auth/web/google-signin)

1. No menu, abra **Security** > **Authentication**. → A página de login do projeto.
2. Se houver um botão de começar, como **Get started** (o nome pode variar), clique nele. → As abas da página.
3. Abra a aba **Sign-in method**. → A lista de formas de entrar.
4. Clique em **Google** e ligue a chave de ativar. → Os campos do Google abrem.
5. Se pedir um nome público, digite `SmartList`; se pedir um e-mail de suporte, escolha o seu (os nomes podem variar). → Campos preenchidos. Por quê: podem aparecer para quem entra no app.
6. Clique em **Save**. → **Google** aparece como ativado.

## 5. Criar o banco de dados

Páginas oficiais: [Get started with Firestore](https://firebase.google.com/docs/firestore/quickstart) e [Locations](https://firebase.google.com/docs/firestore/locations)

> **Atenção: a localização escolhida aqui não pode ser trocada depois.** Leia o passo 5 duas vezes antes de avançar.

1. No menu, abra **Databases & Storage** > **Firestore**. → A página do Firestore.
2. Clique em **Create database**. → As perguntas de criação.
3. Se perguntar a edição, escolha **Standard edition**. → A próxima pergunta.
4. Se pedir o ID do banco, deixe `(default)`. → O campo continua com `(default)`. Por quê: o app procura o banco com esse nome.
5. Em localização, escolha **`southamerica-east1` (São Paulo)**. → O texto `southamerica-east1` aparece selecionado. **Se não aparecer, não continue.**
6. Clique em **Next**. → A escolha do modo inicial.
7. Escolha **Production mode**. → Um aviso de que o acesso começa negado. Por quê: no outro modo, qualquer pessoa poderia ler e apagar os dados.
8. Clique em **Create** e espere. → O banco vazio.

## 6. Ativar o plano Blaze

Página oficial: [Firebase pricing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)

> **Este passo pede cartão.** O Blaze mantém uma cota grátis e cobra pelo que passar dela. Exceção: os arquivos das Cloud Functions guardados acima de 500 MB custam cerca de US$ 0,10 por GB por mês.

**Por quê:** as Cloud Functions, que vão enviar os avisos, só funcionam nesse plano. Elas são publicadas no fim do passo 12.

1. Abra a [página de mudança de plano](https://console.firebase.google.com/project/_/overview?purchaseBillingPlan=metered) e escolha o SmartList, se pedir. → A oferta do plano Blaze.
2. Siga para escolher ou criar uma conta de cobrança (o nome pode variar). → Um formulário de país e pagamento.
3. Confira os termos e preencha os seus dados e o cartão. → A conta de cobrança aparece ligada ao projeto.
4. Se já oferecer um alerta de orçamento, use os valores do passo 7 abaixo. → O alerta fica criado, e você só confere no passo 7.
5. Confirme a mudança de plano. → O projeto mostra **Blaze**.

## 7. Criar o alerta de orçamento

Página oficial: [Budget alerts](https://firebase.google.com/docs/projects/billing/budget-alerts)

> **O alerta só avisa por e-mail. Ele não para o gasto.** Vale para todos os serviços do projeto.

1. No Firebase, abra **Settings** > **Usage and billing** > **Details & settings**. → A página de gastos.
2. Na parte de alertas de orçamento, clique em **Create first budget**. → Abre o Google Cloud, na página **Budgets & alerts**.
3. Crie um orçamento com o nome `SmartList`. → A escolha do que ele cobre.
4. Escolha o projeto SmartList e **All services**. → Um campo para o valor.
5. Escolha valor fixo e digite um valor mensal que não vá pesar, por exemplo R$ 30. → O valor aparece. Confira a moeda: ela é a da sua conta de cobrança.
6. Crie alertas em 50% e 100% do gasto real (**Actual**) e em 150% do previsto (**Forecasted**). → Três linhas de alerta.
7. Deixe marcado o envio de e-mail aos administradores da cobrança (o nome pode variar). → O seu e-mail recebe os avisos.
8. Salve (o nome do botão pode variar). → `SmartList` aparece na lista de orçamentos.

## 8. Limitar o gasto do Cloud Functions

Página oficial: [Spend caps](https://firebase.google.com/docs/projects/billing/spend-caps)

> **Este limite cobre só o Cloud Functions** e está em **Preview**: pode mudar. Ele também pode levar alguns minutos para agir, e o que for gasto nesse intervalo é cobrado.

1. Volte a **Settings** > **Usage and billing** > **Details & settings**. → A página de gastos.
2. Ache o cartão **Service-level spend caps**. → Uma lista de serviços.
3. Em **Cloud Functions for Firebase**, digite um valor mensal um pouco abaixo do seu máximo, por exemplo R$ 20. → O valor no campo. Por quê: a folga cobre o atraso.
4. Clique em **Configure**. → O serviço aparece como **Configured**.

Se o serviço ainda não aparecer na lista, anote e volte aqui depois de publicar as funções (fim do passo 12).

**Quando o limite é atingido:** as funções param até o mês virar ou até você liberar. Os avisos param de chegar, as datas de conclusão param de ser marcadas e quem você tirar de um espaço continua vendo as listas dele. Tirar a pessoa da empresa ou direto da lista continua valendo na hora. Depois que as funções voltam, a rotina das 3h30 da madrugada seguinte acerta sozinha os acessos. Se não puder esperar, tire o acesso e dê de novo; se era para tirar, dê e tire outra vez. Salvar sem mudar nada não adianta. As datas de conclusão que faltaram não voltam, mas o item continua concluído.

## 9. Criar a chave dos avisos (Web Push)

Página oficial: [Configure web credentials with FCM](https://firebase.google.com/docs/cloud-messaging/web/get-started)

1. Abra **Settings** > **General** e clique na aba **Cloud Messaging**. → As opções de mensagens.
2. Vá até **Web configuration**. → A parte **Web Push certificates**.
3. Clique em **Generate Key Pair**. → Um texto longo e a data de criação.
4. Copie esse texto para o bloco de notas, com o nome `VITE_VAPID_KEY`. → Agora são seis valores anotados.

O texto mostrado é a metade pública da chave: pode ficar no app. A metade privada fica com o Google; nunca a copie para lugar nenhum.

**Para que serve:** é com ela que o celular aceita os avisos do SmartList, e de mais ninguém. Sem ela, ou sem `VITE_FIREBASE_MESSAGING_SENDER_ID`, o app funciona inteiro, mas o botão **Receber avisos** não aparece. **Não gere outra chave depois:** quem já ligou os avisos teria de ligar de novo.

Os avisos usam três serviços do Google (**FCM Registration API**, **Firebase Cloud Messaging API** e **Firebase Installations API**). Em projeto novo eles costumam vir ligados; o bloco do passo 12 liga de qualquer jeito.

## 10. Publicar no Cloudflare Pages

Páginas oficiais: [Create account](https://developers.cloudflare.com/fundamentals/account/create-account/), [Git integration](https://developers.cloudflare.com/pages/get-started/git-integration/) e [Branch build controls](https://developers.cloudflare.com/pages/configuration/branch-build-controls/)

Só comece se o passo 1 estiver pronto.

### Criar a conta e ligar ao GitHub

1. Abra [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up), preencha e-mail e senha e clique em **Create Account**. → O painel do Cloudflare. Se já tiver conta, só entre.
2. Abra o e-mail do Cloudflare e confirme o endereço. → Uma mensagem de e-mail verificado.
3. No painel, abra **Workers & Pages**. → A página de aplicativos.
4. Clique em **Create application**, se aparecer. → As opções de criação.
5. **No fim da página**, clique no link que leva ao Pages: **Get started** ou **Continue to Pages**. → As opções do Pages. Por quê: a tela abre em outro produto, o Workers.
6. Clique em **Import an existing Git repository** e escolha **GitHub**. → O GitHub pede autorização.
7. Escolha **Only select repositories**, marque só o SmartList e confirme. → Você volta ao Cloudflare. Por quê: ele não precisa ver os seus outros projetos.
8. Selecione o SmartList e clique em **Begin setup**. → A tela **Set up builds and deployments**.

Se a tela pedir um **Deploy command**, você está no Workers. Volte ao passo 3.

### Configurar

1. Em **Project name**, escolha o nome do endereço. → Ele vira `nome.pages.dev`. **Esse endereço não pode ser trocado depois.**
2. Em **Production branch**, escolha `main`. → `main` selecionada.
3. Em **Build command**, digite `npm run build`. → O comando no campo.
4. Em **Build output directory**, digite `dist`. → A pasta no campo.
5. Abra a parte **Environment variables**. → Campos de nome e valor.
6. Adicione as sete linhas da tabela, uma a uma. → Sete variáveis na lista. Copie os nomes exatamente, em maiúsculas.
7. Clique em **Save and Deploy**. → O registro da publicação, linha por linha.
8. Espere terminar. → Uma mensagem de sucesso e o endereço `nome.pages.dev`.
9. Abra o endereço. → O título **SmartList** e o botão **Entrar com Google**. O login ainda não funciona: falta o passo 11.

| Nome | Valor |
|---|---|
| `NODE_VERSION` | `24` |
| `VITE_FIREBASE_API_KEY` | o valor anotado |
| `VITE_FIREBASE_AUTH_DOMAIN` | o valor anotado |
| `VITE_FIREBASE_PROJECT_ID` | o valor anotado |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | o valor anotado |
| `VITE_FIREBASE_APP_ID` | o valor anotado |
| `VITE_VAPID_KEY` | o valor anotado |

**O arquivo JSON do passo 12 nunca entra aqui.**

### Desligar as versões de rascunho

**Por quê:** sem isso, cada rascunho do código ganharia um endereço próprio usando os seus dados reais.

1. No projeto do Pages, abra **Settings** > **Build** > **Branch control**. → As opções de ramos.
2. Em **Preview branch**, escolha **None**. → **None** selecionado.
3. Salve, se houver botão (o nome pode variar). → Ao reabrir a página, continua **None**.

### Se algo der errado

- **O app diz "ainda não foi configurado. Faltam: ...":** confira os nomes em **Settings** > **Variables and Secrets**. Uma correção só vale na próxima publicação; peça uma nova na aba **Deployments**, em **Retry deployment** (o nome pode variar).
- **A publicação falhou:** copie as últimas linhas do registro e mande no chat. Confira antes que não há nada do arquivo JSON nelas.

## 11. Autorizar o endereço no login

Página oficial: [Authorized domains](https://firebase.google.com/docs/auth/faq-and-troubleshooting)

**Por quê:** o login com Google só funciona em endereços que você autorizou.

1. No Firebase, abra **Security** > **Authentication** > **Settings**. → As configurações de login.
2. Ache **Authorized domains**. → Uma lista de endereços.
3. Clique em **Add domain**. → Um campo de texto.
4. Digite o endereço sem `https://` e sem barra no fim, como `nome.pages.dev`. → O endereço no campo.
5. Clique em **Add**. → Ele aparece na lista.
6. No computador, abra o app e clique em **Entrar com Google**. → A janela do Google e, depois, o seu nome no app.

## 12. Dar ao GitHub a chave de publicar as regras

Páginas oficiais: [Create service accounts](https://docs.cloud.google.com/iam/docs/service-accounts-create), [Create service account keys](https://docs.cloud.google.com/iam/docs/keys-create-delete) e [Using secrets in GitHub Actions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets)

**Por quê:** as regras dizem quem pode ler e gravar no banco. O robô do GitHub as publica a cada mudança na `main`, usando uma conta só dele, chamada conta de serviço.

> **Aqui aparece o único segredo deste guia.** Não abra o arquivo durante uma gravação de tela e não o mande a ninguém, nem no chat.

### Criar a conta do robô

1. Abra [Service Accounts](https://console.cloud.google.com/iam-admin/serviceaccounts) no Google Cloud e escolha o projeto SmartList. → Uma lista de contas.
2. Clique em **Create service account**. → Um formulário.
3. Digite o nome `publicador-github`. → O ID é preenchido sozinho.
4. Clique em **Create and continue**. → A escolha de papéis (permissões).
5. Adicione os três papéis da tabela, e só eles. → Três papéis na lista.
6. Clique em **Continue** e depois em **Done**. → `publicador-github` aparece na lista de contas.

| Papel | Identificação | Para quê |
|---|---|---|
| **Firebase Rules Admin** | `roles/firebaserules.admin` | Publicar as regras |
| **Cloud Datastore Index Admin** | `roles/datastore.indexAdmin` | Publicar os índices, que aceleram as buscas |
| **Service Usage Consumer** | `roles/serviceusage.serviceUsageConsumer` | Conferir se o serviço do banco está ligado |

**Por que não "Owner" ou "Editor":** se a chave vazar, quem a pegar só pode fazer o que esses papéis permitem. Eles não dão acesso direto aos dados, mas permitem trocar as regras que os protegem. Por isso a chave continua sendo segredo.

Estes três papéis publicam só as regras. Para publicar também as Cloud Functions, faça depois a parte **Liberar as Cloud Functions**, no fim deste passo.

### Baixar a chave

1. Clique no e-mail da conta `publicador-github`. → Os detalhes dela.
2. Abra a aba **Keys**. → A lista de chaves, vazia.
3. Clique em **Add key** > **Create new key**. → A escolha do formato.
4. Escolha **JSON** e clique em **Create**. → Um arquivo `.json` é baixado. Ele só pode ser baixado uma vez.

Se aparecer que a criação de chaves está bloqueada pela organização, pare e pergunte. Isso pode acontecer em contas Google de empresa; não desligue o bloqueio por conta própria.

### Guardar no GitHub

1. No repositório, abra **Settings** > **Secrets and variables** > **Actions**. → A página de segredos.
2. Na aba **Secrets**, clique em **New repository secret**. → Os campos **Name** e **Secret**.
3. Em **Name**, digite `FIREBASE_SERVICE_ACCOUNT`. → O nome no campo.
4. Abra o arquivo `.json` num editor de texto, copie tudo e cole em **Secret**. → Um texto que começa com `{` e termina com `}`.
5. Clique em **Add secret**. → O nome aparece na lista. O valor não aparece mais, nem para você.
6. **Apague o arquivo `.json` do computador e esvazie a lixeira.** → O arquivo não existe mais. Por quê: a cópia do GitHub basta; se precisar de outra, crie uma chave nova.
7. Copie qualquer outra palavra. → A chave sai da área de transferência.

**Se a chave vazar:** volte à aba **Keys** da conta, apague a chave e crie outra.

### Publicar as regras

1. No repositório, abra **Actions** e clique em **CI**. → A lista de execuções.
2. Abra a execução mais recente da `main`. → Os trabalhos `testes` e `publicar`.
3. Clique em **Re-run all jobs** e depois em **Re-run jobs**. → Os trabalhos recomeçam.
4. Espere terminar. → `publicar` fica verde, e o aviso "Nada foi publicado no Firebase" não aparece.
5. No Firebase, abra o Firestore e a aba **Rules**. → O texto começa com "O porteiro do banco".

Se `publicar` ficar vermelho em `firebase deploy --only functions`, as regras já foram publicadas. Falta só a parte abaixo.

### Liberar as Cloud Functions

Páginas oficiais: [Firebase IAM permissions](https://firebase.google.com/docs/projects/iam/permissions), [Firebase Cloud Messaging roles](https://docs.cloud.google.com/iam/docs/roles-permissions/firebasecloudmessaging), [Eventarc roles](https://docs.cloud.google.com/eventarc/docs/roles-permissions), [Troubleshoot Cloud Run functions](https://docs.cloud.google.com/functions/docs/troubleshooting), [Schedule functions](https://firebase.google.com/docs/functions/schedule-functions) e [Cloud Scheduler roles](https://docs.cloud.google.com/scheduler/docs/access-control)

**Por quê:** as Cloud Functions são o código que espalha os acessos, marca as datas de conclusão e envia os avisos no celular. Uma delas roda sozinha toda madrugada e conserta o acesso que tiver ficado para trás. Antes da primeira publicação, o Google precisa ligar alguns serviços e dar permissões. Faça uma vez só, depois dos passos 6 (Blaze), 8 (limite de gasto) e da criação do `publicador-github`. Não convide ninguém antes de as funções estarem publicadas.

> **Não testei esta parte num projeto de verdade.** A lógica do bloco foi testada só com um `gcloud` de mentira.

1. Abra o [Google Cloud](https://console.cloud.google.com/) com a conta dona do projeto e escolha o SmartList no alto. → O nome do projeto aparece no topo.
2. Clique em **Activate Cloud Shell**, o ícone `>_` no alto à direita. → Uma janela preta abre embaixo. Se pedir autorização, aceite.
3. Digite `gcloud config set project ` seguido do ID do projeto (passo 2) e aperte Enter. → `Updated property [core/project]`.
4. Copie o bloco abaixo inteiro, cole na janela preta e aperte Enter. → Várias linhas; leva alguns minutos.
5. Espere a última linha. → `PRONTO`. Se aparecer `FALTOU`, a lista diz o que não deu certo e o que fazer. Não siga sem o `PRONTO`.
6. Espere mais 5 minutos. → Nada muda na tela. Por quê: as permissões demoram um pouco a valer.
7. No GitHub, repita **Publicar as regras**, acima. → `publicar` fica verde por inteiro.
8. No Firebase, abra **Functions** (o lugar no menu pode variar). → Sete funções em `southamerica-east1`: `aoCriarHistorico`, que envia os avisos, `refazerAcessos`, que roda às 3h30, e cinco com nome começado por `aoMudar` (`AcessoEspaco`, `AcessoLista`, `AcessoMembro`, `Convite` e `Item`).

**Já tinha rodado o bloco antes?** Rode de novo inteiro: repetir não estraga nada, e ele agora traz a permissão de enviar avisos e a de agendar.

```bash
P=$(gcloud config get-value project 2> /dev/null)
N=$(gcloud projects describe "$P" --format='value(projectNumber)')
FALTA=""
fazer() { O_QUE=$1; shift; echo "... $O_QUE"; "$@" > /dev/null || FALTA="$FALTA
- $O_QUE"; }
dar() { fazer "papel $2 para $1" gcloud projects add-iam-policy-binding "$P" --member="serviceAccount:$1" --role="$2" --condition=None --quiet; }
liberar() {
if [ -z "$N" ]; then FALTA="
- achar o projeto: repita o item 3 e confira o ID"; return; fi
fazer "ligar os serviços" gcloud services enable cloudfunctions.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com run.googleapis.com eventarc.googleapis.com pubsub.googleapis.com storage.googleapis.com compute.googleapis.com cloudscheduler.googleapis.com fcm.googleapis.com fcmregistrations.googleapis.com firebaseinstallations.googleapis.com --project="$P"
fazer "conta do Pub/Sub" gcloud beta services identity create --service=pubsub.googleapis.com --project="$P" --quiet
fazer "conta do Eventarc" gcloud beta services identity create --service=eventarc.googleapis.com --project="$P" --quiet
ROBO=publicador-github@$P.iam.gserviceaccount.com
dar $ROBO roles/cloudfunctions.admin
dar $ROBO roles/iam.serviceAccountUser
dar $ROBO roles/serviceusage.serviceUsageAdmin
dar $ROBO roles/artifactregistry.admin
dar $ROBO roles/cloudscheduler.admin
dar $ROBO roles/firebasecloudmessaging.viewer
CONTA=$N-compute@developer.gserviceaccount.com
dar $CONTA roles/cloudbuild.builds.builder
dar $CONTA roles/run.invoker
dar $CONTA roles/eventarc.eventReceiver
dar $CONTA roles/datastore.user
dar $CONTA roles/firebasecloudmessaging.admin
dar service-$N@gcp-sa-pubsub.iam.gserviceaccount.com roles/iam.serviceAccountTokenCreator
}
liberar
if [ -z "$FALTA" ]; then echo PRONTO; else echo "FALTOU:$FALTA
O que fazer: espere 2 minutos e cole o bloco inteiro de novo. Se faltar outra vez, copie tudo e mande no chat."; fi
```

| Quem recebe | Papel | Para quê | Conferido? |
|---|---|---|---|
| Robô do GitHub | Cloud Functions Admin e Service Account User | Publicar as funções | Sim, na documentação do Firebase |
| Robô | Service Usage Admin | Ligar serviços que o Firebase conferir a cada publicação | Documentado para ligar serviços; exigido a cada publicação é conclusão minha, lendo o programa do Firebase |
| Robô | Artifact Registry Administrator | Ligar a limpeza das versões antigas, que ocupam espaço pago | O programa do Firebase pede este papel na mensagem de erro |
| Robô | Cloud Scheduler Admin | Criar e mudar o horário da rotina da madrugada | Sim: é o único papel pronto do Google que cria e muda agendamentos |
| Robô | Firebase Cloud Messaging API Viewer | Ler a identificação do projeto (`firebase.projects.get`), sem ler os dados | A permissão está nele, na documentação; que ela seja suficiente, não confirmei |
| Conta que roda as funções | Cloud Build Service Account | Montar as funções | Sim |
| Conta que roda as funções | Cloud Run Invoker e Eventarc Event Receiver | Receber o aviso de cada mudança no banco | Sim |
| Conta que roda as funções | Cloud Datastore User | Ler e gravar no banco | Não confirmei se já viria pronta; dar de novo não faz mal |
| Conta que roda as funções | Firebase Cloud Messaging API Admin | Enviar os avisos no celular | A permissão de enviar (`cloudmessaging.messages.create`) está nele, na documentação; que ele seja suficiente, só o primeiro envio de verdade confirma |
| Serviço Pub/Sub do Google | Service Account Token Creator | Entregar os avisos | Pela documentação já viria pronto, mas o programa do Firebase procura por ele e para se não achar |

**Quanto custa a rotina:** um agendamento. O Google dá 3 por mês sem cobrar, por conta de faturamento; do quarto em diante são US$ 0,10 por mês cada ([preços do Cloud Scheduler](https://cloud.google.com/scheduler/pricing), visto em 23/12/2026). A rotina também gasta leituras do banco: no meu teste, com 10 pessoas e 100 listas, cerca de 1.500 por dia, 3% das 50 mil grátis.

**Atenção:** com estes papéis, a chave do GitHub passa a poder publicar código que lê e altera todos os dados. Ela já era segredo; agora vale mais ainda.

**Se a primeira publicação falhar falando em "Eventarc Service Agent":** espere alguns minutos e rode de novo. É a permissão que ainda não chegou.

## 13. Conferir no seu Android

Página oficial: [Use web apps](https://support.google.com/chrome/answer/9658361/use-progressive-web-apps-android?co=GENIE.Platform%3DAndroid&hl=en)

**Por quê:** o login dentro de um app instalado pode se comportar diferente do login no navegador. É melhor descobrir agora.

- [ ] Abra o Chrome no celular e entre em `nome.pages.dev`. → O título **SmartList**.
- [ ] Toque em **More** (três pontos) > **Install and create shortcut** > **Install**. → O ícone do SmartList na tela inicial ou na lista de apps.
- [ ] Feche o Chrome. → Só o ícone fica.
- [ ] Abra o SmartList **pelo ícone**. → O app abre sem a barra de endereço.
- [ ] Toque em **Entrar com Google** e escolha a sua conta. → O seu nome aparece.
- [ ] Feche o app por completo, tirando-o da lista de apps recentes. → O app some da lista.
- [ ] Ligue o modo avião e confira se o Wi-Fi também está desligado. → O celular fica sem internet.
- [ ] Abra o SmartList pelo ícone. → **O seu nome continua lá, e no alto aparece "Sem conexão".**
- [ ] Desligue o modo avião. → "Sem conexão" some sozinho.

**Conte no chat:** o endereço `nome.pages.dev` e o que aconteceu em cada item. Se o login falhar pelo ícone, diga em qual item parou e o que apareceu na tela. Há um plano pronto para esse caso.

**Depois disso:** faça o [ensaio geral](ensaio.md) com três celulares e a [troca para o endereço definitivo](dominio.md) antes de chamar a equipe.
