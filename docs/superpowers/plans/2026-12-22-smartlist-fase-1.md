# SmartList fase 1: plano de construção

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** colocar no ar o app de listas compartilhadas da fase 1: login Google, listas com campos, agrupamento, quantidade com baixa parcial, permissões, offline e avisos.

**Architecture:** um app web instalável (PWA) em React fala direto com o Firestore, que guarda uma cópia no aparelho e sincroniza sozinho. As regras do Firestore, no servidor, decidem quem pode o quê. Sete Cloud Functions fazem só o que o aparelho não pode fazer com segurança: propagar acessos, consertá-los toda madrugada, datar conclusões e enviar avisos.

**Tech Stack:** React 19, TypeScript 7, Vite 8, vite-plugin-pwa 2, React Router 8, Firebase JS 13, firebase-functions 7, firebase-admin 14, Vitest 5, Playwright 1.66, Cloudflare Pages.

**Spec:** [`docs/superpowers/specs/2026-12-22-app-de-listas-design.md`](../specs/2026-12-22-app-de-listas-design.md)

## Como ler este plano

São 13 tarefas em 4 blocos. Cada tarefa vira um pull request (uma proposta de mudança que você aprova) e termina com algo que dá para testar. O parágrafo **"O que é"** de cada tarefa é para o dono; o resto é para quem constrói.

| Bloco | Tarefas | O que você consegue fazer no fim |
|---|---|---|
| A. Fundação | 1 a 3 | Instalar o app no celular e entrar com Google |
| B. Motor | 4 a 7 | Nada visível: contas, segurança e sincronização testadas |
| C. Telas | 8 a 11 | Usar o app de verdade com a equipe |
| D. Avisos e estreia | 12 e 13 | Receber notificações e usar no domínio próprio |

Palavras que aparecem muito:

- **Repositório**: a pasta do projeto no GitHub, com todo o histórico.
- **Emulador**: um Firebase de mentira que roda no computador, para testar sem tocar em dados reais.
- **Regras (rules)**: o porteiro do banco. Roda no servidor, então vale mesmo se alguém burlar a tela.
- **Cloud Function**: um pedaço de código que roda no servidor quando algo muda no banco.
- **Service worker**: o pedaço do app que fica no celular mesmo fechado. Abre o app sem internet e mostra avisos.
- **Commit / CI**: salvar uma versão / o robô que roda os testes a cada versão.

## O que só o dono pode fazer

| Quando | O quê | Atenção |
|---|---|---|
| Tarefa 3 | Criar o projeto no Firebase e ativar o plano Blaze com cartão | Banco em `southamerica-east1` (São Paulo). **A localização não pode ser trocada depois.** |
| Tarefa 3 | Criar alerta de orçamento e o limite de gasto de Functions | O limite existe para Functions, está em Preview e pode atrasar alguns minutos. Para o Firestore só há alerta. |
| Tarefa 3 | Criar o projeto no Cloudflare Pages ligado ao repositório | O app fica em `*.pages.dev` até haver domínio. |
| Tarefa 7 | Aprovar a direção visual | Antes de as telas serem construídas. |
| Tarefa 13 | Comprar o domínio | Verificar antes se o nome está livre e a marca no INPI. |

## Global Constraints

- PWA + Firebase (Auth Google, Firestore com offline, FCM, Functions no Blaze) + Cloudflare (domínio, DNS, Pages). Decisão fechada.
- Interface, nomes de coleções e nomes de funções de domínio em português do Brasil.
- Node 24 e Java 25. `@firebase/rules-unit-testing` 6 pede Node ≥ 24.12; `firebase-tools` 16 recusa Java abaixo de 25.
- Firestore e Functions em `southamerica-east1`; banco `(default)`.
- Baixa é documento próprio e imutável. Permissão é verificada nas regras, nunca só na tela.
- Nenhuma tela espera a resposta do servidor para seguir: offline, a promessa de escrita do Firestore fica aberta até reconectar.
- Nada é apagado de verdade por usuário: item vai para "Excluídos", lista e espaço são arquivados, campo é marcado como removido.
- JavaScript total ≤ 350 KB gzip. Base medida em 2026-12-22 (React, Router e Firebase, sem código nosso): 297 KB, dos quais 84 KB são React e Router.
- Código das Cloud Functions em `servidor/`, com `functions.source` apontando para lá no `firebase.json`. O nome `functions/` na raiz é reservado pelo Cloudflare Pages.
- Área de toque ≥ 48 px. Contraste AA. Fonte do sistema (nenhum download).
- Fora da fase 1: dashboard, soma entre lojas, kanban, Play Store, integração com Google Tarefas ou Notas.

## Review Focus

1. Acesso retirado enquanto a pessoa estava offline: ao reconectar, a baixa é recusada e **a pessoa é avisada**, em vez de o número sumir em silêncio (Tarefa 6).
2. Quantidade digitada como "2,5", "2.5" ou "1.500": vira 2,5, 2,5 e 1500; texto inválido não vira zero (Tarefa 4).
3. Celular com relógio adiantado: o histórico não mostra horário no futuro e a baixa não é recusada (Tarefas 4 e 5).
4. Celular compartilhado: ao sair, a próxima pessoa não encontra listas da anterior; se houver alteração não enviada, o app avisa antes de sair (Tarefa 6).
5. Produto excluído ou campo removido que ainda é usado em pedido ou agrupamento: o item continua visível, no grupo "Sem <campo>" (Tarefa 4).

## Decisões deixadas em aberto pelo desenho

| Tema | Decisão | Motivo |
|---|---|---|
| Interface | React + CSS Modules, sem biblioteca de componentes | Documentação farta e peso controlado. Usa `<dialog>` e `<details>` do navegador. |
| Restante | O item guarda `baixada`; cada baixa soma com `increment` no mesmo lote que grava o histórico | O número vem pronto (menos leituras) e duas baixas offline se somam. Testado no emulador, ver "Prova feita". |
| Quantidade | Inteiro em milésimos (2,5 → `2500`), até 1 bilhão de unidades por pedido e por baixa | Evita erro de arredondamento de decimal; o teto barra número absurdo. |
| Lista sem quantidade | Mesmo motor, com pedido 1 e baixa 1; a tela não mostra número nem excedente | Um só caminho de código. |
| `[−] 6 [+]` na linha | Altera o **pedido**; só Editor e Organizador veem os botões | É o que o desenho da tela mostra. A baixa é outro botão. |
| Dois "concluir tudo" offline no mesmo item | Somam, e o item mostra "+N a mais" | Segue a regra de excedente. O histórico mostra os dois e um deles pode ser desfeito. |
| Restaurar | Zera o que foi baixado, mantém o histórico; baixas anteriores não podem mais ser desfeitas. Se outra pessoa deu baixa no meio tempo, a restauração é recusada e a baixa fica | Desfazer depois de zerar descontaria duas vezes, e uma sobra não poderia mais ser desfeita. |
| Convite | O organizador cadastra o e-mail Google e manda o link do app por onde quiser | Sem serviço de e-mail pago. Entra só quem tem aquele e-mail. |
| Avisos por padrão | Ligados para quem recebeu ou criou a lista; desligados para organizador que só enxerga por ser organizador | Senão o organizador recebe aviso de tudo. |
| Nome do espaço | Visível a qualquer membro da empresa | Espaço não define permissão; as listas dentro continuam protegidas. |

**Alternativa que não segui:** a documentação da Cloudflare hoje recomenda [Workers em vez de Pages para projetos novos](https://developers.cloudflare.com/pages/). O plano mantém Pages, como decidido. O app é só arquivo estático, então mudar depois mexe apenas na publicação.

## Prova feita antes de escrever

Rodei no emulador do Firestore, em 2026-12-22, um protótipo das regras com 19 verificações, todas aprovadas. As que sustentam o plano:

- baixa cujo número não bate com o histórico é recusada; item alterado sem histórico, também;
- duas pessoas offline baixando 1 e 3, sobre 2 já baixados, resultam em 6;
- desfazer duas vezes, restaurar duas vezes e reenviar a mesma baixa são recusados;
- quem não está em `leitores` não lê; organizador lê tudo.

**Limite da prova:** o emulador aceitou lote de 15 itens, que faz mais consultas do que as [20 por lote](https://firebase.google.com/docs/firestore/security/rules-conditions#access_call_limits) documentadas para produção. Ele não serve para testar esse limite. Por isso o plano fixa 5 itens por lote (cada item faz 4 consultas, e 5 × 4 = 20) e confere no projeto real antes das telas (Tarefa 7).

## Modelo de dados

```text
empresas/{empresaId}            nome, criadoPor, criadoEm
  membros/{uid}                 uid, nome, email, fotoUrl, organizador, avisos{listaId: bool}
    aparelhos/{fid}             atualizadoEm                    (fid = endereço do aparelho para avisos)
  convites/{email minúsculo}    email, organizador, papeisEspaco{espacoId: Papel}, papeisLista{listaId: Papel}, criadoPor,
                                nomeEmpresa, convidadoPorNome
  espacos/{espacoId}            nome, ordem, papeis{uid: Papel}, criadores[uid], arquivado
  listas/{listaId}              nome, espacoId, campos[], agrupamento[], temQuantidade, unidades[],
                                papeis{uid: Papel}, papeisEspaco{uid: Papel}*, leitores[uid]*, leitoresRef[uid]*,
                                referencias[listaId], estruturaPor, duplicadaDe, arquivada, concluidaEm*, criadoPor, criadoEm
    itens/{itemId}              valores{campoId: Valor}, pedida, baixada, unidade, dataPedido "AAAA-MM-DD",
                                restauradoEm, concluidoEm*, excluidoEm, criadoPor, criadoEm,
                                ultimo{id, tipo, uid, em}
    historico/{histId}          itemId, tipo, quantidade, alvo, mudancas, uid, em, registradoEm, silencioso
```

`*` = mantido por Cloud Function. `em` = relógio do aparelho; `registradoEm` = relógio do servidor.

Regra central: **todo item criado ou alterado vai no mesmo lote que um registro em `historico`**, e `ultimo.id` aponta para ele. É isso que permite ao servidor conferir a conta.

```ts
// src/dominio/tipos.ts
export type Papel = 'editor' | 'baixa' | 'leitor';           // organizador fica em membros
export type TipoCampo = 'texto'|'numero'|'escolha'|'data'|'pessoa'|'marcacao'|'quantidade'|'referencia';
export interface Campo { id: string; nome: string; tipo: TipoCampo; opcoes?: string[]; listaRef?: string; listaRefNome?: string; removido?: boolean; ordem: number }
export interface NivelGrupo { campoId: string; campoRefId?: string }   // campoRefId: agrupar por campo da lista referenciada
export type Valor = string | number | boolean | null;                  // referencia = itemId; pessoa = uid; data = "AAAA-MM-DD"
export type TipoHistorico = 'criacao'|'baixa'|'estorno'|'restauracao'|'edicao'|'exclusao'|'recuperacao';
```

`Empresa`, `Membro`, `Convite`, `Espaco`, `Lista`, `Item` e `Historico` seguem os campos acima, com `id: string`. `Lista.campos: Campo[]`, `Lista.agrupamento: NivelGrupo[]`. Datas de servidor são `Timestamp | null`.

**Campos mudados por duas pessoas ao mesmo tempo:**
- A tela ordena por `ordem`, que pode ter vírgula, e desempata pelo `id`. A posição no array não diz nada. Se faltar `ordem`, vale a posição.
- Salvar tira do array a versão conhecida e põe a nova só dos campos que a pessoa mudou, criou ou moveu. Mudanças em campos diferentes nunca se perdem.
- O array pode ficar com duas versões do mesmo campo. Vale a última. Quem lê `campos` no app usa sempre `arrumarLista`.
- O servidor segue a mesma regra (`versoesQueValem`, um teste compara as duas): só a versão que vale dá leitura em outra lista, e ele apaga as que perderam. Para **bloquear**, olha todas. O app não faz essa limpeza: tirar versões do array pelo aparelho pode apagar um campo.

**Limites que ficam quando duas pessoas mexem sem uma ver a outra** (uma delas sem internet, por exemplo). Se uma já viu a mudança da outra, nada disto acontece.
- **O mesmo campo:** vale inteira a versão que chegou por último. Ex.: uma troca o nome e a outra as opções de Tipo; fica só o que chegou por último.
- **Só mover também conta:** mover um campo desfaz o que a outra mudou **nesse** campo. Ex.: Otto põe opções em Tipo; Olga, sem ver, só sobe Tipo; as opções do Otto somem. Os outros campos não são afetados.
- **Unidades e grupos** são gravados inteiros, e vale a última gravação. Ex.: uma inclui "pote" e a outra "balde"; fica só a unidade de quem gravou por último.
- **Aviso de recusa, caso raro:** se o app fecha antes da resposta, ao abrir ele procura no banco a versão que gravou. Se a gravação foi recusada, mas havia lá uma versão velha igual, ele entende que deu certo e não avisa. O contrário também pode acontecer: a gravação foi aceita, outra pessoa mudou o mesmo campo depois e o servidor apagou a versão que perdeu; o app avisa que ela pode não ter sido aceita.
- `temQuantidade` é calculado dos campos na leitura. Continua gravado porque as regras exigem; nada no servidor depende dele.

**De quem depende um campo que puxa de outra lista (referência):**
- De quem assinou (`estruturaPor`) e, na falta dessa pessoa, de quem criou a lista (`criadoPor`). Vale enquanto **uma das duas** lê a origem, por papel direto, pelo espaço ou por organizar. Leitura que vem só de outra referência não conta.
- O que o servidor viu alguém pôr enquanto organizava vale sempre. Exceção: se depois mexe no campo, pela primeira vez, alguém que já perdeu o cargo quando o servidor olha, o campo passa a depender dessa pessoa e de quem criou a lista. Na cópia que segue a original, isso não muda.
- Cópia feita por quem organiza depende das mesmas pessoas que a original. Cópia feita por outra pessoa depende só dela.

## Arquivos

```text
src/dominio/      contas puras, sem tela e sem banco: tipos, quantidade, item, agrupamento, permissao, modelos
src/dados/        conversa com o Firebase: firebase, pendentes, sessao, empresa, listas, itens, avisos
src/telas/        uma pasta por tela: entrar, inicio, lista, editor-lista, pessoas
src/ui/           peças reaproveitadas e estilo: tokens.css, Botao, Folha, Aviso, Foto, BarraConexao
src/sw.ts         service worker
servidor/src/     acessos.ts, conclusao.ts, avisos.ts, index.ts
firestore.rules · firestore.indexes.json · firebase.json
tests/regras/     regras no emulador        tests/functions/  functions no emulador
tests/e2e/        app inteiro no navegador
```

---

## Bloco A. Fundação

### Task 1: App vazio que instala e abre sem internet

**O que é:** a casca do app e o robô que testa cada mudança. Vem primeiro porque tudo depende dela.

**Files:**
- Create: `package.json`, `.nvmrc`, `.gitignore`, `tsconfig.json`, `vite.config.ts`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/sw.ts`, `src/ui/tokens.css`, `public/_headers`, `public/icones/`, `scripts/peso.mjs`, `.github/workflows/ci.yml`, `README.md`
- Test: `tests/e2e/casca.spec.ts`

**Interfaces:**
- Produces: `npm run dev`, `npm run build`, `npm run tipos` (`tsc --noEmit`), `npm test` (Vitest em `src/`), `npm run test:e2e`, `npm run peso`

- [ ] **Step 1:** criar `package.json` com as versões do Tech Stack e `engines.node` `>=24.12`; `.nvmrc` com `24`.
- [ ] **Step 2: teste que falha.** Em `casca.spec.ts`, contra `vite preview`:

```ts
test('abre sem internet depois da primeira visita', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.goto('/qualquer/rota');
  await expect(page.getByRole('heading', { name: 'SmartList' })).toBeVisible();
});
```

- [ ] **Step 3:** rodar `npm run test:e2e`. Esperado: FAIL.
- [ ] **Step 4:** implementar. `VitePWA` com `strategies: 'injectManifest'`, `srcDir: 'src'`, `filename: 'sw.ts'`, `registerType: 'prompt'`; manifesto `name` "SmartList", `lang` "pt-BR", `display` "standalone", ícones 192, 512 e maskable. `sw.ts` usa `cleanupOutdatedCaches`, `precacheAndRoute` e uma rota de navegação para `index.html`. `_headers`: `/sw.js` com `Cache-Control: no-cache`. **Não criar `404.html`**: ele desliga o retorno ao `index.html` no Pages.
- [ ] **Step 5:** `scripts/peso.mjs` soma o gzip de `dist/**/*.js` e sai com erro acima de 350 KB.
- [ ] **Step 6:** `ci.yml` em `pull_request` e `push` na `main`: Node 24, Java 25 (Temurin), `npm ci`, `tipos`, `test`, `build`, `peso`, `test:e2e`.
- [ ] **Step 7:** rodar tudo de novo. Esperado: PASS. Commit `feat: casca do app instalável`.

### Task 2: Entrar com Google

**O que é:** o botão "Entrar com Google" e o banco com cópia no aparelho. Aqui ainda usamos o emulador, sem conta real.

**Files:**
- Create: `firebase.json`, `.env.example`, `src/dados/firebase.ts`, `src/dados/sessao.ts`, `src/telas/entrar/Entrar.tsx`, `tests/e2e/apoio.ts`
- Modify: `src/App.tsx`, `package.json`, `.github/workflows/ci.yml`
- Test: `tests/e2e/entrar.spec.ts`

**Interfaces:**
- Produces: `app`, `auth`, `db` (de `firebase.ts`); `useSessao(): { estado: 'carregando'|'fora'|'dentro'; usuario: User | null }`; `entrar(): Promise<void>`; `entrarComo(page, { sub, email, nome }): Promise<void>` (só testes)

- [ ] **Step 1: teste que falha.** `entrar.spec.ts`: visitante vê "Entrar com Google"; após `entrarComo(page, {sub:'ana', email:'ana@teste.com', nome:'Ana'})` vê "Ana"; recarrega offline e continua vendo "Ana".
- [ ] **Step 2:** rodar `firebase emulators:exec --only auth,firestore "npm run test:e2e"`. Esperado: FAIL.
- [ ] **Step 3:** implementar `firebase.ts` com `initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager(), cacheSizeBytes: CACHE_SIZE_UNLIMITED }) })`. Sem isso o Firestore web não guarda nada no aparelho; com o limite padrão, ele pode descartar listas antigas que a pessoa já abriu.
- [ ] **Step 4:** `entrar()` usa `signInWithPopup`. O outro método, `signInWithRedirect`, exige um intermediário no nosso domínio porque o app não está no Firebase Hosting ([fonte](https://firebase.google.com/docs/auth/web/redirect-best-practices)).
- [ ] **Step 5:** `entrarComo` usa `signInWithCredential` com um token falso do emulador, exposto só quando `VITE_EMULADOR=1`. Acrescentar ao teste: o build de produção não contém a palavra `entrarComo`.
- [ ] **Step 6:** testes PASS. Commit `feat: login com Google`.

### Task 3: No ar e no seu celular

**O que é:** ligar o app às contas reais e testar no seu Android. É cedo de propósito: se o login falhar dentro do app instalado, descobrimos antes de construir em cima.

**Files:**
- Create: `docs/guias/criar-contas.md`, `firestore.rules`, `firestore.indexes.json`, `src/ui/BarraConexao.tsx`
- Modify: `.github/workflows/ci.yml`, `src/App.tsx`
- Test: `src/ui/BarraConexao.test.tsx`

**Interfaces:**
- Produces: URL `*.pages.dev`; segredo `FIREBASE_SERVICE_ACCOUNT` no GitHub; variáveis `VITE_FIREBASE_*` e `VITE_VAPID_KEY` no Pages; `<BarraConexao pendentes={number} />`

- [ ] **Step 1:** escrever `criar-contas.md` com um passo por linha e o que deve aparecer na tela: projeto Firebase; Blaze; Firestore em `southamerica-east1`; provedor Google; app web; chave Web Push; alerta de orçamento; limite de Functions; Pages com build `npm run build`, saída `dist`, `NODE_VERSION=24`, branches de preview **desligadas** (senão rascunhos usariam os dados reais); domínio `pages.dev` nos domínios autorizados do Auth.
- [ ] **Step 2:** `firestore.rules` inicial nega tudo. O banco nunca fica aberto, nem por um dia.
- [ ] **Step 3:** trabalho `publicar` no `ci.yml`: em `push` na `main`, com `needs` nos testes, roda `firebase deploy --only firestore`. A Tarefa 7 acrescenta `,functions`.
- [ ] **Step 4:** `BarraConexao` mostra "Sem conexão · N alterações pendentes", "Enviando N alterações" ou nada. Teste com `navigator.onLine` simulado e `pendentes` 0 e 3.
- [ ] **Step 5: conferência no Android, feita pelo dono.** Instalar; entrar com Google **pelo ícone instalado**; fechar; modo avião; abrir. Esperado: continua logado e vê "Sem conexão".
- [ ] **Step 6:** se o login falhar no app instalado: trocar para `signInWithRedirect` com `authDomain` no nosso domínio e uma Pages Function em `functions/__/auth/[[path]].ts` repassando para `https://<projeto>.firebaseapp.com/__/auth/`.
- [ ] **Step 7:** commit `chore: publicação e guia de contas`.

---

## Bloco B. Motor

### Task 4: As contas do app

**O que é:** as regras de negócio em funções puras, sem tela nem banco. São fáceis de testar e é onde um erro daria número errado.

**Files:**
- Create: `src/dominio/tipos.ts`, `quantidade.ts`, `item.ts`, `agrupamento.ts`, `permissao.ts`, `modelos.ts`
- Test: `src/dominio/*.test.ts`

**Interfaces:**
- Produces:
  - `lerQuantidade(texto: string): number | null` e `mostrarQuantidade(milesimos: number): string`
  - `situacao(item: Item): { restante: number; excedente: number; concluido: boolean }`
  - `horaExibida(h: Pick<Historico,'em'|'registradoEm'>): Date`
  - `podeDesfazer(h: Historico, item: Item, eu: string, papel: Papel | 'organizador', jaEstornadas: Set<string>): boolean`
  - `agrupar(itens: Item[], lista: Lista, refs: Map<string, Map<string, Item>>, listasRef: Map<string, Lista>, nomes?: Map<string, string>): Grupo[]` com `Grupo = { chave: string; titulo: string; total: number; grupos: Grupo[]; itens: Item[] }`
  - `papelNaLista(lista: Lista, membro: Membro): Papel | 'organizador' | null` (o maior entre `papeis` e `papeisEspaco`)
  - `tituloItem(item: Item, lista: Lista, refs: Map<string, Map<string, Item>>, listasRef: Map<string, Lista>): string` (primeiro campo `texto` ou `referencia` não removido; vazio vira "Sem nome")
  - `MODELOS: Readonly<Record<'pedidoLoja'|'compras'|'manutencao'|'pedidoCliente', Modelo>>`, com `Modelo` = `Pick<Lista,'campos'|'agrupamento'|'temQuantidade'|'unidades'>` somente leitura em todos os níveis; quem cria lista copia antes (Tarefa 9)

- [ ] **Step 1: testes que falham.**

```ts
expect(lerQuantidade('2,5')).toBe(2500);
expect(lerQuantidade('2.5')).toBe(2500);
expect(lerQuantidade('1.500')).toBe(1_500_000);   // ponto + 3 dígitos = milhar
expect(lerQuantidade('1.500,25')).toBe(1_500_250);
for (const t of ['', 'abc', '0', '-3', '1,2345']) expect(lerQuantidade(t)).toBeNull();
expect(mostrarQuantidade(1_500_250)).toBe('1.500,25');

expect(situacao(item({ pedida: 6000, baixada: 2000 }))).toEqual({ restante: 4000, excedente: 0, concluido: false });
expect(situacao(item({ pedida: 6000, baixada: 8000 }))).toEqual({ restante: 0, excedente: 2000, concluido: true });
```

- [ ] **Step 2:** testes de tempo e desfazer: relógio adiantado usa `registradoEm`; `registradoEm` nulo (ainda offline) usa `em`; `baixa` desfaz só a própria; `editor` e `organizador` desfazem qualquer uma; `leitor`, nenhuma; baixa anterior a `restauradoEm` ou já estornada, ninguém.
- [ ] **Step 3:** testes de agrupamento: dois níveis com contagem somada; nível por campo da lista referenciada; valor vazio, produto inexistente e campo removido caem em "Sem <nome do campo>", sempre por último; ordem alfabética `pt-BR`, exceto campo `escolha`, que segue `opcoes`; sem agrupamento devolve um grupo com `titulo: ''`.
- [ ] **Step 4:** modelos com este conteúdo:

| Modelo | Campos | Agrupa por | Unidades |
|---|---|---|---|
| Pedido de loja | Produto (texto), Tipo (escolha), Subtipo (escolha), Quantidade | Tipo → Subtipo | unidade, caixa A, caixa B |
| Compras | Insumo (texto), Categoria (escolha), Fornecedor (texto), Quantidade | Categoria | unidade, kg, caixa, pacote |
| Manutenção | Serviço (texto), Local (escolha), Prioridade (Alta, Média, Baixa), Responsável (pessoa) | Local | sem quantidade |
| Pedido de cliente | Produto (texto), Cliente (texto), Entrega (data), Quantidade | Cliente | unidade, caixa A, caixa B |

  Testes: cada modelo tem no máximo um campo `quantidade`; "Manutenção" tem `temQuantidade: false`; todo `agrupamento` aponta para campo existente.
- [ ] **Step 5:** rodar `npm test` (FAIL), implementar, rodar (PASS). Commit `feat: regras de negócio`.

### Task 5: O porteiro do banco

**O que é:** as regras que decidem, no servidor, quem lê e quem escreve. Se só a tela bloqueasse, alguém com conhecimento técnico passaria por ela.

**Files:**
- Modify: `firestore.rules`, `firestore.indexes.json`, `package.json`, `.github/workflows/ci.yml`
- Test: `tests/regras/pessoas.test.ts`, `listas.test.ts`, `itens.test.ts`

**Interfaces:**
- Consumes: modelo de dados acima
- Produces: `npm run test:regras`; contrato de escrita de item usado pela Tarefa 6

| Documento | Ler | Criar / alterar |
|---|---|---|
| empresa | membros | criar: qualquer logado, com o próprio membro organizador no mesmo lote; alterar: organizador |
| membro | membros da empresa; o próprio, por busca em todas as empresas | criar: quem tem convite com seu e-mail verificado e o mesmo `organizador`; alterar: organizador (menos o próprio `organizador`), e a própria pessoa só `nome`, `fotoUrl` e `avisos`; remover: organizador, menos a si mesmo, e só se não sobrar convite para o e-mail da pessoa (os dois saem no mesmo lote); senão ela aceitaria e voltaria |
| aparelho | o próprio | o próprio |
| convite | organizador; dono do e-mail | organizador; `criadoPor` é quem cria e, ao alterar, fica como estava ou vira quem altera; `organizador` não volta de `true` para `false` (para rebaixar, apaga-se e cria-se outro) |
| espaço | membros | organizador |
| lista | organizador; `leitores`; `leitoresRef` | criar: organizador ou `criadores` do espaço, com `papeis == {uid: 'editor'}`, `leitores == [uid]` e campos `*` vazios, em espaço que existe (arquivado também vale, para não perder o pedido feito offline); alterar: organizador, exceto os campos `*` mas incluindo `leitores`; um novo `espacoId` precisa existir; criador só `nome` e `arquivada` |
| item | como a lista | contrato abaixo; apagar: ninguém |
| histórico | organizador; `leitores` | só criar, junto com o item; alterar e apagar: ninguém |

Organizador criando lista também pode definir `papeis` e `leitores` livremente. Quem grava `campos` ou `referencias` grava `estruturaPor` com o próprio uid: a Tarefa 7 usa isso para impedir que alguém crie uma lista apontando para outra que não pode ver e ganhe leitura dela. Toda leitura exige `exists(membros/uid)`, para que remover alguém valha na hora.

- [ ] **Step 1:** escrever o contrato do item. O núcleo, já provado no emulador, é:

```text
function hist() { return getAfter(caminhoHistorico(request.resource.data.ultimo.id)).data; }
function alvo() { return get(caminhoHistorico(hist().alvo)).data; }

// comum a toda alteração
hist().registradoEm == request.time   // o registro nasceu neste lote: um antigo não soma de novo
&& hist().itemId == itemId && hist().tipo == request.resource.data.ultimo.tipo && hist().uid == request.auth.uid && request.resource.data.ultimo.uid == request.auth.uid
&& request.resource.data.baixada == resource.data.baixada + hist().quantidade && request.resource.data.baixada >= 0

// baixa        papel editor|baixa|organizador; 0 < quantidade <= 1_000_000_000_000; muda só baixada e ultimo
// estorno      id == 'estorno_' + alvo; quantidade == -alvo().quantidade; alvo().tipo == 'baixa'; alvo().itemId == itemId;
//              autor da baixa, editor ou organizador;
//              restauradoEm == null || alvo().registradoEm > restauradoEm; muda só baixada e ultimo
// restauracao  editor|organizador; quantidade < 0; baixada == 0 depois; restauradoEm == request.time; muda só baixada, ultimo, restauradoEm
// edicao       editor|organizador; quantidade == 0; muda só valores, pedida, unidade, dataPedido, ultimo; 0 < pedida <= 1_000_000_000_000;
//              no histórico, mudancas é mapa não vazio (nos outros tipos é nulo)
// exclusao     editor|organizador; quantidade == 0; excluidoEm == request.time; muda só excluidoEm e ultimo
// recuperacao  editor|organizador; quantidade == 0; excluidoEm == null; muda só excluidoEm e ultimo
// criacao      editor|organizador; quantidade == 0; baixada == 0; 0 < pedida <= 1_000_000_000_000; campos * nulos; só aqui silencioso pode ser true

// no histórico: registradoEm == request.time, uid == request.auth.uid e o item, depois do lote, tem ultimo.id == histId
// endereço reservado: estorno mora em 'estorno_' + alvo, e nenhum outro tipo usa id que começa com 'estorno_'
//   (senão alguém ocuparia o endereço e impediria o desfazer)
```

`em` não é conferido: recusar por relógio errado faria a pessoa perder a baixa.

- [ ] **Step 2: testes que falham.** Um `assertSucceeds` e um `assertFails` por célula da tabela. Mais estes, por nome: `baixa com número diferente do histórico`, `item sem histórico`, `histórico sem item`, `duas baixas offline somam`, `estorno repetido`, `estorno de baixa de outro item`, `restauração repetida`, `estorno de baixa anterior à restauração`, `reenvio da mesma baixa`, `papel baixa altera pedida`, `papel baixa desfaz baixa alheia`, `leitor dá baixa`, `membro removido lê lista`, `leitoresRef lê itens mas não histórico`, `convite com e-mail não verificado`, `membro se promove a organizador`, `cliente grava concluidoEm`, `aparelho com em no futuro é aceito`.
- [ ] **Step 3:** rodar `npm run test:regras` (`firebase emulators:exec --only firestore "vitest run --dir tests/regras"`). Esperado: FAIL.
- [ ] **Step 4:** completar as regras até PASS. Se uma escrita isolada passar de 10 consultas a outros documentos, reduzir: esse é o limite documentado e o emulador pode não acusar.
- [ ] **Step 5:** `firestore.indexes.json`: índice de `itens` por `excluidoEm` + `concluidoEm` desc; índice de `historico` por `itemId` + `registradoEm` desc; índices de grupo de coleção para `membros.uid` e `convites.email`.
- [ ] **Step 6:** incluir `test:regras` no CI. Commit `feat: regras de segurança`.

### Task 6: Gravar offline sem perder nada

**O que é:** as funções que gravam item e baixa, e a lista de "alterações pendentes". O Firestore não informa quantas alterações faltam enviar nem avisa de uma recusa depois que o app foi fechado; por isso guardamos esse controle.

**Files:**
- Create: `src/dados/pendentes.ts`, `src/dados/itens.ts`, `src/dados/limpeza.ts`, `src/dados/bancada.ts` (só na versão do emulador), `src/ui/{AvisoRecusa,BotaoSair}.tsx`
- Modify: `src/dados/sessao.ts`, `src/App.tsx`
- Test: `src/dados/pendentes.test.ts`, `tests/regras/gravar.test.ts`, `tests/e2e/pendentes.spec.ts`

**Interfaces:**
- Consumes: `db`; `tipos.ts`; `situacao`
- Produces:
  - `enviar(op: { caminho: string; descricao: string } & ({ historicoNovo: true } | { esperado: Record<string, Json> | null }), gravar: () => Promise<void>): void`. Quem não grava histórico informa `esperado`: os campos que a gravação deixa em `caminho` (pelo menos um; aceita `'papeis.uid'`), ou `null` se o documento deve sumir. Não usar campo com data do servidor nem com `increment`
  - `type Operacao`: o que foi passado a `enviar`, mais `id`, `uid`, `em`, `recusada?`, `incerta?`
  - `usePendentes(): number`; `contarPendentes(): number`; `aoRecusar(fn: (ops: Operacao[]) => void): () => void`; `dispensarRecusas(ops: Operacao[]): void`; `conferirAntigas(): Promise<Operacao[]>`; `esquecerPessoa(uid: string): void`; `useRecusas(): Operacao[]` (recusas não dispensadas, de todas as abas); `vigiarAntigas(): () => void` (confere ao abrir e quando outra aba fecha)
  - `type Ref = { empresaId: string; listaId: string; titulo?: (item: Pick<Item,'valores'>) => string }`. `titulo` dá o nome do item ao aviso; sem ele, o aviso diz "um item"
  - `ler<T>(documento: DocumentSnapshot): T`: documento com `id`, lido com `serverTimestamps: 'estimate'`; usar em toda leitura
  - `criarItem(ref: Ref, dados: Pick<Item,'valores'|'pedida'|'unidade'> & { dataPedido?: string }): string`
  - `darBaixa(ref: Ref, item: Item, milesimos: number): void`; `baixarTudo(ref: Ref, item: Item): void`
  - `desfazerBaixa(ref: Ref, item: Item, baixa: Historico): void`; `restaurar(ref: Ref, item: Item): void`
  - `editarItem(ref: Ref, item: Item, mudancas: Partial<Pick<Item,'valores'|'pedida'|'unidade'|'dataPedido'>>): void`; `somarPedido(ref: Ref, item: Item, delta: number): void`
  - `excluirItem(ref: Ref, item: Item): void`; `recuperarItem(ref: Ref, item: Item): void`
  - `sair(): Promise<'saiu' | 'ha-pendentes' | 'talvez-pendentes' | 'ha-recusas'>`; `sairMesmoAssim(): Promise<void>`

- [ ] **Step 1: testes que falham de `pendentes`.** Gravação aberta conta 1; ao resolver, 0; ao falhar, 0 e `aoRecusar` recebe a operação, **com uma exceção, só para operação marcada com `historicoNovo: true` (o `caminho` é um registro de histórico criado agora): antes de avisar, confere no servidor; se o registro já existe, a gravação chegou, a resposta se perdeu e o reenvio foi recusado por ser repetido, então não há aviso**; se a conferência falhar, por falta de internet ou de acesso, avisa; qualquer outra recusa sempre avisa, mesmo que o documento exista: **renomear lista, recusado, dispara `aoRecusar`**; duas abas somam (uma chave de `localStorage` por operação); `conferirAntigas` espera `waitForPendingWrites` e devolve só o que não valeu. Para histórico novo, é o que não existe no servidor. **Para as outras, o documento existir não prova nada (renomear lista recusado com o app fechado passaria calado): compara `esperado` com o servidor e, se for diferente, devolve com `incerta: true`, e o aviso diz "pode não ter sido aceita"**, porque outra pessoa pode ter mudado o mesmo campo. A leitura é sempre do servidor (`getDocFromServer`), nunca da cópia. Sem acesso para conferir, também é incerta; sem internet, espera e tenta de novo. **Cada registro guarda o `uid`: num celular dividido, Bia não vê nem conta o que é da Ana. O que sobrou da Ana espera por ela e é conferido quando ela entrar.** A recusa fica guardada até a pessoa tocar no aviso, mesmo que o app feche antes. Se o `localStorage` falhar, a gravação segue e a contagem vale só para a aba. Recusa que nem dá para conferir também é `incerta`. **Se a aba que gravou fecha, outra aba aberta confere no lugar dela: cada aba segura uma trava do navegador (Web Lock) e as outras esperam por ela. Enquanto a dona vive, só ela dá o resultado.** A recusa aparece em todas as abas e some de todas com um toque.
- [ ] **Step 2: testes que falham de `gravar`, no emulador com as regras reais.** Cada função da lista é aceita; `criarItem` sem data usa a de hoje no aparelho; `baixarTudo` grava o restante; `editarItem` guarda `{campo: {de, para}}` em `mudancas`; `somarPedido` usa `increment`, então dois `+1` offline somam 2, e guarda `{pedida: {de, para}}` em `mudancas`; **resposta perdida: a mesma baixa enviada duas vezes conta uma vez e não gera aviso de recusa**; **permissão retirada durante o offline: a baixa é recusada, `baixada` volta ao valor do servidor e `aoRecusar` dispara**; baixa ou pedido zero, negativo, quebrado ou acima de `MAXIMO_MILESIMOS` lança `RangeError` e não grava; edição que não muda nada, `baixarTudo` sem restante e `restaurar` sem nada baixado não gravam; em `editarItem`, campo de `valores` que não veio fica como está.
As leituras usam `serverTimestamps: 'estimate'`, para que data pendente não pareça ausente; "ainda não enviado" vem de `metadata.hasPendingWrites`.

- [ ] **Step 3:** implementar. Um único `gravarComHistorico` interno monta o lote e é o único que marca `historicoNovo: true`; as funções públicas só escolhem tipo, quantidade e campos. `descricao` é o texto que a pessoa lerá, como "Baixa de 2 em Morango".
- [ ] **Step 4:** no início do app, chamar `conferirAntigas()` e `navigator.storage.persist()` (pede ao navegador para não apagar os dados quando faltar espaço). Recusas aparecem em aviso que só some com toque: "1 alteração não foi aceita: Baixa de 2 em Morango".
- [ ] **Step 5:** `sair()` devolve `'ha-pendentes'` sem sair quando o contador é maior que 0. **Contador zero não prova que tudo chegou: também pergunta ao Firestore (`waitForPendingWrites`, até 2 segundos; se estourar, `'talvez-pendentes'`) e, havendo recusa não dispensada, devolve `'ha-recusas'`. O aviso de sair mostra as recusas e nunca diz "tudo foi enviado" no lugar delas. Se a sessão cair sem o botão Sair, a cópia fica marcada com o uid da dona; quando entra outra pessoa, ela é apagada antes de o app aparecer. Essa marca, e a de saída em andamento, ficam num IndexedDB próprio (`smartlist`), gravado com `durability: 'strict'` antes de mostrar o app: no `localStorage`, uma queda a traria de volta velha e o app apagaria a cópia de quem está usando. Se não der para gravar, o app para com "Tentar de novo", sem recarregar sozinho. Os registros pendentes da anterior ficam para avisá-la na volta. Limite conhecido: o navegador grava o `localStorage` no disco com atraso; se ele morrer logo depois da baixa e a permissão também for retirada, a recusa passa sem aviso.** Sair de fato executa `signOut`, `terminate(db)`, `clearIndexedDbPersistence(db)` e recarrega. Antes de apagar o banco, as tabelas são esvaziadas: uma aba travada impede a exclusão, mas não isso. As outras abas recarregam. Se nada der certo, ou se o app fechar no meio, uma marca fica no aparelho e o app termina a limpeza ao abrir, antes de deixar alguém entrar. Teste e2e: Ana sai, Bia entra no mesmo aparelho, fica offline e não vê dados de Ana.
- [ ] **Step 6:** PASS. Commit `feat: gravação offline com pendências`.

### Task 7: Servidor e direção visual

**O que é:** duas partes que destravam as telas. No servidor, o código que espalha acessos e marca datas de conclusão. No visual, uma tela de exemplo para você aprovar.

**Files:**
- Create: `servidor/package.json`, `servidor/src/acessos.ts`, `servidor/src/conclusao.ts`, `servidor/src/index.ts`, `src/ui/{Botao,Folha,Aviso,Foto}.tsx`, `src/telas/lista/Exemplo.tsx`
- Modify: `src/ui/tokens.css`, `package.json`, `.github/workflows/ci.yml`
- Test: `tests/functions/acessos.test.ts`, `tests/functions/conclusao.test.ts`

**Interfaces:**
- Produces:
  - `recalcularLista(db: Firestore, empresaId: string, listaId: string): Promise<void>`
  - `aplicarConvite(db: Firestore, empresaId: string, uid: string, email: string): Promise<void>`
  - `limparMembro(db: Firestore, empresaId: string, uid: string): Promise<void>`
  - `recalcularConclusao(db: Firestore, ref: { empresaId: string; listaId: string; itemId: string }, agora: Date): Promise<void>`
  - Gatilhos `aoMudarAcesso` (espaços, listas e membros: três exportações sobre `acessos.ts`) e `aoMudarItem`; Node 24, `southamerica-east1`, `maxInstances: 5`
  - `<Folha aberta titulo aoFechar>`, `<Aviso texto acao? vez?>` (`vez` aumenta a cada aviso, para texto igual ser anunciado de novo), `<Foto membro>`

- [ ] **Step 1: testes que falham de acessos.** Espaço liberado para Bia: todas as listas dele ganham `papeisEspaco.bia` e `leitores` com Bia; lista nova no espaço, também; retirar desfaz, mas preserva acesso direto; Pedido que referencia Produtos: leitores do Pedido entram em `leitoresRef` de Produtos, e saem quando a referência é removida; **referência só vale se `estruturaPor` é organizador ou já lê a lista de destino; a inválida é APAGADA, em `referencias` e no campo (`listaRef` sai e o campo fica `removido: true`)**; **assinatura emprestada: Caio, que só cria listas, cria uma apontando para a Secreta; a referência é apagada; depois a organizadora edita os campos dessa lista e Caio continua fora de `leitoresRef` da Secreta**; **valem só as referências de `campos[].listaRef`, e a função refaz `referencias` a partir delas: referência proibida só no campo, com `referencias` vazio, também é apagada; cópia antiga de `campos`, regravada pela organizadora depois da limpeza (aparelho que estava offline), não traz a referência de volta**; **"já lê a lista de destino" conta só organizador ou `leitores` do destino, nunca `leitoresRef`: quem está só em `leitoresRef` da Secreta, por causa da própria referência, tem a referência apagada; senão ela se justificaria sozinha**; `duplicadaDe` copia `papeis` só se `criadoPor` tinha acesso à origem; convite aceito aplica papéis e é apagado, para não servir de novo a quem for removido; membro removido some de tudo.
- [ ] **Step 2: testes que falham de conclusão.** `baixada >= pedida` grava `concluidoEm` = o menor entre `ultimo.em` e `agora`; restaurar ou aumentar `pedida` volta a nulo; último item aberto concluído grava `lista.concluidaEm`; restaurar apaga; lista vazia ou só com excluídos não conclui; rodar duas vezes não grava de novo.
- [ ] **Step 3:** implementar em transação, sempre relendo o documento atual (eventos podem chegar repetidos e fora de ordem) e gravando só se algo mudou, para o gatilho não se chamar sem fim. Os `id` dos campos com referência apagada ficam em `listas/{listaId}/servidor/referencias`, que o app não lê nem grava (as regras negam o que não conhecem): um campo dessa relação nunca mais recebe `listaRef`. Quem quiser mesmo a referência cria um campo novo. Rodar `npm run test:functions`: PASS.
- [ ] **Step 4:** montar `Exemplo.tsx` com dados falsos do desenho (Picolé, Tradicionais, Skimos), claro e escuro, em 360×740. Direção: fundo neutro, uma cor de destaque, número grande e alinhado à direita, cabeçalho de grupo fixo ao rolar, animação só ao recolher e com `prefers-reduced-motion` respeitado.
- [ ] **Step 5: aprovação do dono** sobre as imagens. As telas seguintes usam estes componentes.
- [ ] **Step 6: conferência no projeto real**, assim que ele existir e antes de qualquer tela, com empresa de teste: um lote de 5 itens novos com histórico (confirma as 20 consultas por lote, que o emulador não cobra) e uma escrita de cada tipo de histórico. O mesmo lote confere o limite de [1.000 expressões por pedido](https://firebase.google.com/docs/firestore/quotas#security_rules): cada item com histórico usa cerca de 600, e a documentação não diz se o lote soma. Se for recusado, reduzir o lote ou as regras antes da Tarefa 8.
- [ ] **Step 7:** incluir `test:functions` no CI e `,functions` no trabalho `publicar`; commit `feat: functions de acesso e conclusão, base visual`.

---

## Bloco C. Telas

### Task 8: Empresa e pessoas

**O que é:** criar a empresa, convidar por e-mail Google e ver quem faz parte.

**Files:**
- Create: `src/dados/{empresa,cancelamentos,escondidos}.ts`, `src/ui/useFocoDeVolta.ts`, `src/telas/inicio/CriarEmpresa.tsx`, `src/telas/inicio/AceitarConvite.tsx`, `src/telas/pessoas/{Pessoas,Cancelamentos}.tsx`
- Modify: `src/App.tsx`
- Test: `tests/e2e/empresa.spec.ts`

**Interfaces:**
- Consumes: `useSessao`, `enviar` (com `esperado`, ver Tarefa 6)
- Produces: `useEmpresa(): { empresa: Empresa; eu: Membro; membros: Map<string, Membro> } | null`; `criarEmpresa(nome: string): Promise<string>`; `convidar(c: Omit<Convite,'id'|'criadoPor'|'nomeEmpresa'|'convidadoPorNome'>): void`; `aceitarConvite(c: Convite): Promise<void>`; `mudarOrganizador(uid: string, valor: boolean): void`; `removerMembro(uid: string): void`; `cancelarConvite(email: string): void`; `useCancelamentos(): Cancelamento[]`; `vigiarCancelamentos(): () => void`; `esconderConvite(c: ConviteRecebido): Promise<void>`; `mostrarConvites(): void`; `useSituacao().escondidos: number`

- [ ] **Step 1: teste que falha.** Ana cria "Sorvetes Teste" e convida `Bia@Teste.com`; Bia entra com `bia@teste.com`, vê o convite com os nomes informados (Ana, Sorvetes Teste) e o e-mail da própria conta, aceita e aparece em Pessoas; Caio, sem convite, vê só "Criar empresa" e a orientação de pedir convite; Ana não vê opção de remover a si mesma; Ana remove Bia, que tinha outro convite pendente, e Bia não consegue voltar.
- [ ] **Step 2:** implementar. O e-mail é gravado em minúsculas. `convidar` grava também `nomeEmpresa` e `convidadoPorNome`, tirados de `useEmpresa`: antes de aceitar, a pessoa só pode ler o convite. A tela do convite mostra o e-mail da conta que entrou e trata os dois nomes como informados por quem convidou, não verificados: "Quem convidou informou: Ana, de Sorvetes Teste". `removerMembro` apaga o membro e o convite do mesmo e-mail (em minúsculas) no mesmo lote, exista ou não o convite. Após convidar, o botão "Compartilhar link" usa `navigator.share`, com cópia para a área de transferência como reserva. Criar empresa e aceitar convite exigem internet; offline, o botão explica isso.
- [ ] **Step 3:** PASS. Commit `feat: empresa e convites`.
- [ ] **Step 4: cancelar convite.** Vale sem internet. Apagar o convite dá certo mesmo que a pessoa já tenha entrado, então o resultado vem do servidor, depois do apagamento, com o convite lido primeiro e a lista de membros em seguida: "já entrou" (com o botão de remover), "cancelado" ou "há um convite valendo" (outro organizador refez). Fica guardado no aparelho até a pessoa tocar em "Entendi", em todas as abas; como as recusas, espera por quem cancelou se outra conta entrar. "Sair" pergunta antes se falta o resultado ou se há um que não seja "cancelado"; quem confirma sai e o perde. Na empresa aberta, o aviso acompanha a lista. Cancelar e convidar de novo sem internet: se a fila se perder, ou se o convite novo for igual ao antigo, o app avisa que o cancelamento pode não ter sido aceito. Convidar como organizador pede confirmação. **Limite:** o aviso só aparece dentro de Pessoas; quem ficou sem empresa só o vê na pergunta de sair.
- [ ] **Step 5: esconder convite recebido.** Só neste aparelho e nesta conta; precisa de internet. Guarda o `createTime` do convite, lido pela API REST porque o SDK do navegador não o entrega: refeito, mesmo igual, aparece de novo; só alterado, continua escondido. As chaves `smartlist:escondidos:` e `smartlist:fora:` saem logo depois da cópia do Firestore, ao sair ou quando outra pessoa entra.
- [ ] **Step 6: escuta muda e convite sem efeito.** Com duas abas, a escuta pode nunca receber a resposta do servidor. O app então pergunta por fora: conta os cadastros (`getCountFromServer`) e lê os convites pela API REST, 3 segundos depois de abrir se nada chegou, ao descobrir que a pessoa saiu e ao voltar para o app. Escondido, não pergunta. Convite de organizador para quem já entrou como pessoa comum: depois de 10 segundos, o app de quem o assinou o apaga e avisa uma vez. **Limite:** convite com papéis de lista ou de espaço, para quem já entrou, fica como está, sem aviso, mesmo que também seja de organizador: a função do servidor pode repetir por até 24 horas, e apagar o convite antes tiraria da pessoa as listas dela. Hoje nenhuma tela cria um assim. **Resolver antes da primeira tela que ponha papéis num convite.**

### Task 9: Espaços e criação de listas

**O que é:** a tela inicial, com espaços e listas, e o editor de campos. Criar uma lista pronta leva um toque no modelo e a confirmação do nome.

**Files:**
- Create: `src/dados/listas.ts`, `src/telas/inicio/Inicio.tsx`, `src/telas/editor-lista/EditorLista.tsx`, `src/telas/editor-lista/NovaLista.tsx`
- Test: `src/dados/listas.test.ts`, `tests/e2e/listas.spec.ts`

**Interfaces:**
- Consumes: `MODELOS`, `useEmpresa`, `enviar` (com `esperado`, ver Tarefa 6)
- Produces: `useListas(): Lista[]`; `useEspacos(): Espaco[]`; `criarEspaco(nome: string): string`; `criarLista(espacoId: string, nome: string, base: keyof typeof MODELOS | 'vazia'): string`; `salvarEstrutura(lista: Lista, e: Pick<Lista,'campos'|'agrupamento'|'unidades'|'temQuantidade'>): void`; `arquivarLista(lista: Lista, valor: boolean): void`; `arquivarEspaco(espaco: Espaco, valor: boolean): void`

- [x] **Step 1: testes que falham.** `salvarEstrutura` deriva `referencias` dos campos `referencia` não removidos; recusa segundo campo `quantidade` com "A lista já tem um campo de quantidade"; recusa troca de tipo de campo existente. Em "Pedido de loja", a opção "Puxar produtos de outra lista" troca Produto por um campo `referencia` e agrupa pelos campos Tipo e Subtipo da lista escolhida. No navegador: empresa nova mostra os 4 modelos, não uma tela vazia; criar "Pedido de loja" abre a lista pronta; campo removido some da lista e volta em "Campos removidos" com os dados; quem não tem acesso não vê a lista nem o espaço sem listas; lista criada offline continua após recarregar.
- [x] **Step 2:** implementar. `MODELOS` é somente leitura: `criarLista` copia o modelo (`structuredClone`) para um tipo que pode ser alterado. Em espaço arquivado, a tela esconde "criar lista"; as regras aceitam, para não perder o que foi feito offline. Organizador busca todas as listas; os demais, `where('leitores','array-contains',uid)`: as regras recusam busca que possa trazer lista proibida. Reordenar campos e níveis usa botões "subir" e "descer".
- [x] **Step 2b, vindo da Tarefa 7:** uma referência fica suspensa quando quem a criou perde o acesso ao destino, e volta sozinha quando o acesso volta. Nesse caso a tela explica ("Sem acesso à lista Produtos"), em vez de mostrar "Sem nome". Referência apagada pelo servidor só volta como campo novo, com `id` novo.
- [x] **Step 3:** PASS. Commit `feat: espaços, listas e campos`.

### Task 10: A tela da lista

**O que é:** o coração do app: grupos que abrem e fecham, baixa com um toque, histórico e desfazer.

**Files:**
- Create: `src/telas/lista/{Lista,Grupo,LinhaItem,FolhaBaixa,FolhaHistorico,EditorItem,Concluidos,Excluidos}.tsx`, `src/dados/{useItens,useBuscas,escuta,grupos}.ts`
- Test: `src/telas/lista/{LinhaItem,Lista}.test.tsx`, `src/telas/lista/textos.test.ts`, `tests/e2e/{lista,lista-medidas,lista-500}.spec.ts`

**Interfaces:**
- Consumes: funções de `itens.ts` (a tela põe `titulo` no `Ref`, feito com `tituloItem`), `ler`, `agrupar`, `situacao`, `podeDesfazer`, `papelNaLista`
- Produces: `useItens`, que devolve `abertos`, `concluidos`, `haMais`, `buscarMais`, `excluidos`, `refs`, `listasRef`, `semAcesso`, `faltando`, `situacao` e `situacaoExcluidos`; `useHistorico(ref, itemId)`; `darBaixa` e `baixarTudo` devolvem a `Baixa`, que `desfazerBaixa` recebe

- [x] **Step 1: testes que falham de `LinhaItem`.** Pedido 6 e baixado 2 mostra "4" e "de 6"; excedente mostra "+2 a mais"; a foto é a de `ultimo.uid` e o toque nela abre o histórico; papel `baixa` não vê `[−] [+]`; `leitor` não vê botão de baixa; lista sem quantidade mostra só a caixa de marcar; `[−]` desligado quando o pedido é 1 ou menos.
- [x] **Step 2: teste que falha no navegador.** Pedido de 6 Morango; baixa parcial de 2; "Concluir" leva a Concluídos com o aviso "Morango concluído · Desfazer"; desfazer traz de volta com 4; restaurar pela seção Concluídos zera e mantém o histórico; excluir mostra "Desfazer" e o item fica em Excluídos; mudar o pedido depois de uma baixa e tocar em Desfazer reverte só a baixa, e o pedido novo fica; dois toques rápidos no mesmo ponto concluem um item só, não o que subiu para debaixo do dedo; lista sem agrupamento não mostra cabeçalho de grupo vazio; lista sem itens explica como adicionar o primeiro; Ana e Bia offline dão baixa de 1 e 3, reconectam e as duas veem 4 baixados.
- [x] **Step 3:** implementar `useItens` com duas escutas: abertos (`excluidoEm == null`, `concluidoEm == null`) e concluídos (`concluidoEm > Timestamp(0)`, decrescente, 50 por vez). Juntar por `id` e separar por `situacao(item).concluido`: offline, o servidor ainda não gravou `concluidoEm`. O cabeçalho mostra "Concluídos (50+)" quando `haMais`. Excluídos só são buscados ao abrir a seção.
- [x] **Step 4:** o botão de baixar tudo desliga assim que é tocado, até a tela mostrar a baixa: dois toques rápidos gravariam o restante duas vezes. Isso não protege o item seguinte, que sobe para o mesmo lugar: por isso a linha concluída espera no lugar (ver as decisões abaixo). Desfazer é um estorno da baixa (`desfazerBaixa`), nunca a volta do item inteiro ao que era. `[+]` desliga em `MAXIMO_MILESIMOS`. `[−] [+]` acumulam toques por 800 ms e gravam uma vez, com gravação imediata em `visibilitychange`; sem isso, cinco toques criariam cinco registros. Grupos abertos ficam lembrados por lista no aparelho.
- [x] **Step 4b, vindo da Tarefa 7:** montar a tela com as peças de `Exemplo.tsx` e `tokens.css` (visual em blocos, aprovado por enquanto). Passar `nomes` a `agrupar`. Manter o vão de 8 px entre `[+]` e a baixa, que ignora o toque pela posição do dedo, e os testes com letra larga: iPhone e Windows não têm a fonte Roboto. Conferir no aparelho o `[+]`, que avança 8 px sobre o número.
- [x] **Step 5:** histórico por item, do mais novo ao mais antigo, com foto, nome, quantidade e hora. Texto por tipo: "Ana deu baixa de 2", "Bia desfez a baixa de 2", "Ana mudou Entrega de 10/01 para 12/01".
- [x] **Step 6:** medir com 500 itens e CPU 4× mais lenta no Playwright: abrir a lista já em cache em menos de 1,5 s. Se passar do limite, montar só os grupos abertos. **Medido:** de 774 a 1.007 ms em cinco aberturas; não passou, então nada foi otimizado. Montar só os abertos também não ajudaria: os grupos nascem abertos. `content-visibility: auto` baixou para cerca de 0,7 s, mas deixava linhas em branco na captura de página inteira e reservava altura errada; foi retirado. O teste fica em `lista-500.spec.ts`. **Ressalva resolvida:** reabrir passava do limite. O teste, que faz pausas entre as aberturas, falhou no GitHub (1.526 ms) e em 1 de 3 rodadas no computador (picos de 2.345 e 4.381 ms, talvez ruído da máquina); sem as pausas, reabrir levava de 1.602 a 1.787 ms. Agora as buscas da última lista ficam ligadas por 60 s depois da saída (`espera.ts`), e reabrir nesse tempo leva de 463 a 1.077 ms sem pausas e de 447 a 620 ms com elas. A primeira abertura levou de 762 a 1.194 ms. Reabrir depois dos 60 s, ou depois de passar por outra lista, relê tudo do aparelho; esses dois casos não foram medidos. **Medido de novo com a linha que espera no lugar:** abrir, de 812 a 1.190 ms em dez aberturas; a baixa aparece em cerca de 80 ms.
- [x] **Step 7:** PASS. Commit `feat: tela da lista`.

**Decisões da Tarefa 10:**
- A tela de exemplo saiu; as verificações dela valem agora para a tela real, em `lista-medidas.spec.ts`, `Lista.test.tsx` e `LinhaItem.test.tsx`.
- Tocar no nome abre a baixa parcial, e "Editar item" fica nela. Dentro do grupo, os itens seguem a ordem alfabética.
- **A lista não anda debaixo do dedo.** O item que a própria pessoa conclui fica no lugar, com a mesma altura, já como concluído e sem ação. As linhas concluídas saem juntas depois de 1.000 ms sem toque na lista (com 500 ms, quem tocava a cada 600 a 800 ms perdia metade dos toques); só então somem títulos vazios e cresce a seção Concluídos. A gravação e o aviso com "Desfazer" são imediatos. Antes, a lista subia na hora, e quem dava baixa de cima para baixo concluía o item errado.
- Nos 300 ms depois de a lista andar, a tela ignora toques só no que mudou de lugar. O teclado nunca espera.
- Quando um toque abre, troca ou fecha uma folha da lista, outro toque a até 48 px dali, por 500 ms, não faz nada: nem na folha nova, nem na lista, nem no aviso. Antes, o toque duplo em "Editar item" caía em "Excluir item". Digitar, o teclado e toques longe dali continuam livres. O mesmo vale para o aviso que aparece debaixo do dedo depois do ✓.
- Lista que puxa nomes de outra mostra "Carregando os itens…" até os nomes chegarem, por no máximo 2 segundos (0,5 sem internet). Depois que os itens aparecem, não somem mais por isso.
- Toques em [−] e [+] de um item que some da tela esperam por ele cerca de 5 segundos; se ele não voltar, ou voltar excluído, se perdem.
- "Enviando…" só aparece quando o envio passa de 2 segundos: antes, a barra entrava a cada baixa e empurrava a lista para debaixo do dedo.
- Excluídos aparece só para quem pode editar.
- Falta conferir no aparelho o `[+]`, que avança 8 px sobre o número (Step 4b).

### Task 11: Compartilhar, duplicar e arquivar

**O que é:** escolher quem acessa cada lista ou espaço e abrir o pedido da semana a partir do anterior.

**Files:**
- Create: `src/telas/lista/{Compartilhar,Duplicar}.tsx`, `src/telas/inicio/{CompartilharEspaco,Arquivadas}.tsx`, `src/telas/pessoas/Papeis.tsx`
- Modify: `src/dados/{listas,itens,pendentes}.ts`, `src/dominio/permissao.ts`, `src/ui/toqueDuplo.ts`, `servidor/src/{acessos,index}.ts`
- Test: `tests/regras/duplicar.test.ts`, `tests/functions/{acessos,gatilhos}.test.ts`, `tests/e2e/compartilhar.spec.ts`

**Interfaces:**
- Produces: `definirPapel(lista: Lista, uid: string, papel: Papel | null): void`; `definirPapelEspaco(espaco: Espaco, uid: string, papel: Papel | null): void`; `definirCriador(espaco: Espaco, uid: string, pode: boolean): void`; `duplicarLista(lista: Lista, nome: string, itens: Item[] | null): string`

- [x] **Step 1: testes que falham.** `definirPapel(…, null)` tira a pessoa de `papeis` **e** de `leitores` na mesma gravação, para valer na hora; Bia com a lista aberta perde o acesso e vê "Você não tem mais acesso a esta lista", sem os itens; Loja A, em `criadores`, cria lista no espaço liberado e não em outro.
- [x] **Step 2:** testes de duplicação: copia campos, agrupamento, unidades e acesso; itens copiados começam com `baixada: 0`, `dataPedido` de hoje e histórico `criacao` com `silencioso: true`; a lista nova vai numa gravação própria, antes dos itens (no mesmo lote, as regras ainda não a enxergam); 20 itens viram 4 lotes de no máximo 5, porque cada item faz 4 consultas e o limite é 20 por lote.
- [x] **Step 3:** implementar. A tela explica cada papel em uma linha, com os textos da tabela 4.4 do desenho. Lista arquivada abre só para leitura; uma baixa feita offline antes do arquivamento ainda é aceita.
- [x] **Step 3b, vindo da Tarefa 7:** duplicar mantém o `id` dos campos; com `id` novo, a cópia perderia os bloqueios e as suspensões. **Decisão do dono, antes de começar:** a loja que duplica o próprio pedido só mantém o campo Produto se tiver papel em Produtos. Recomendado: dar `leitor` em Produtos às lojas; em troca, elas veem a lista Produtos e o histórico dela.
- [x] **Step 3c, vindo da Tarefa 8 (Step 6):** convite com papéis de lista ou de espaço, para quem já entrou, fica sem efeito e sem aviso. Nada na Tarefa 9 põe papéis num convite. Resolver aqui, antes da primeira tela que faça isso.
- [x] **Step 4:** PASS, em vários commits pequenos. **Medido:** JavaScript em 312,9 KB gzip (limite 350); as telas novas cabem em 360 e 320 px, com letra larga e a 200%.

**Decisões da Tarefa 11:**
- Cada papel é gravado sozinho, nunca o mapa inteiro: dois organizadores ao mesmo tempo não se apagam. **Divergência do Step 1:** quem ainda tem acesso pelo espaço não sai de `leitores` ao perder o papel direto, e a tela diz que a pessoa continua vendo a lista.
- **Papel das lojas em Produtos: o dono ainda não decidiu.** O recomendado, `leitor`, está na constante `PAPEL_SUGERIDO_NAS_PUXADAS` (`src/dominio/permissao.ts`; `null` desliga). É só uma oferta, já marcada, para quem passa a poder criar listas no espaço; quem organiza pode desmarcar. Quem já podia criar não recebe a oferta: o papel se dá em Compartilhar, na lista.
- Quem duplica sem papel na lista puxada lê, antes, qual campo não vai na cópia.
- Os itens da cópia vêm do servidor, todos os não excluídos. Sem internet, a tela avisa e só duplica os campos: a cópia do aparelho pode estar incompleta. Se um lote for recusado, o aviso diz os nomes dos itens que faltaram ("Cópia de Morango, Uva e Limão para a lista X"), encurtados em 30 letras.
- Lista arquivada é só leitura para todos, também para organizador. Dela só dá para duplicar, ver o histórico e desarquivar. Toques em [−] e [+] ainda por gravar são gravados; o que estava preenchido no editor de item se perde, com aviso.
- **Espaço arquivado:** aparece em Arquivadas, mas só sai do início quando não tem lista em uso. Tirá-lo antes esconderia listas que a equipe ainda usa.
- Quem criou a lista pode arquivá-la enquanto a vê, com acesso direto ou só pelo espaço. Sem acesso nenhum, não pode.
- **A cópia nasce só com quem duplicou**, também quando é um organizador. O servidor dá acesso a quem tem a original naquele momento, e respeita um papel já dado na cópia. Gravar os papéis que o aparelho conhecia devolvia o acesso a quem outro organizador tinha acabado de tirar.
- **Quem acabou de entrar por um convite:** o servidor usa o convite começando do zero, e apagaria um acesso dado nesse instante. Por isso, em Compartilhar, o lugar de "Alterar" mostra "Entrando na empresa. O acesso aparece em instantes." até o convite sumir; com a folha aberta, "Salvar" espera e a escolha fica. A espera dura no máximo 1 minuto desde que o aparelho a viu começar: depois disso dá para mudar, com o aviso "Está demorando. Se mudar agora, confira depois se ficou." O mesmo vale enquanto os convites não chegam do servidor ("Conferindo os convites…"). Recarregar o app recomeça a conta. Convite de organizador para quem já é membro não segura ninguém.
- O convite para quem já entrou é somado no servidor (gatilho `aoMudarConvite`): nunca baixa um papel nem tira nada. **Falta publicar as funções.** **As Cloud Functions vão ao ar antes do app:** a cópia de uma lista nasce só com quem duplicou, e é a função que dá acesso aos outros; sem `aoMudarConvite`, o convite de quem já entrou nunca some, e cada mudança de acesso dessa pessoa espera 1 minuto. As funções novas funcionam com o app antigo; o contrário, não. **O merge na `main` não garante essa ordem:** o Cloudflare publica o app logo, e as funções só saem depois dos testes do CI, e só se a chave `FIREBASE_SERVICE_ACCOUNT` existir. No primeiro lançamento, confirmar que as funções estão no ar antes de alguém usar o app.
- Corrigidos no servidor dois defeitos antigos: um aviso de entrada repetido ou atrasado podia zerar o acesso de quem acabou de entrar, ou de quem recebeu um convite novo.
- **Logo depois de sair da lista**, com as buscas dela ainda ligadas por 60 s: quem perde o acesso não vê mais nada ao reabrir, nem de relance; quem muda de papel vê só os botões do papel novo. Testado no navegador pelas telas de compartilhar, com acesso direto e pelo espaço.
- Compartilhar de uma cópia com menos de 1 minuto, ou ainda por enviar, avisa que quem tem acesso à original ainda vai aparecer: tirar o acesso de quem ainda não apareceu não grava nada. **Limite:** com o relógio do aparelho mais de 1 minuto adiantado, o aviso some cedo.
- Duplicar não liga buscas para dar nome aos itens no aviso de recusa: usa a cópia do aparelho, sem custo de leitura, e espera por ela no máximo 1 segundo. Item que puxa o nome de uma lista que o aparelho não tem aparece como "Sem nome".
- Se a busca dos itens falha, nada é duplicado. Quando a rede volta, o Firestore leva uns 2 segundos para notar; até lá, tentar de novo repete o aviso.
- **Limites conhecidos:** (a) a pessoa saiu da empresa, voltou, e o convite dela foi refeito entre a entrada e o aviso ao servidor, com a limpeza da saída atrasada: o papel antigo pode ficar. (b) Dois organizadores mudam a mesma pessoa, um sem ver o outro: vale o último que chegou ao servidor, inclusive na oferta de Produtos.
- Histórico: o segundo toque em "Desfazer" caía no "Desfazer" de outra baixa, que descia para ali. Corrigido, com o mesmo cuidado nas telas novas.

---

## Bloco D. Avisos e estreia

### Task 12: Avisos no celular

**O que é:** a notificação que chega com o app fechado quando alguém adiciona item ou dá baixa.

**Files:**
- Create: `servidor/src/avisos.ts`, `src/dados/avisos.ts`, `src/telas/lista/BotaoAvisos.tsx`
- Modify: `src/sw.ts`, `servidor/src/index.ts`
- Test: `tests/functions/avisos.test.ts`, `src/dados/avisos.test.ts`

**Interfaces:**
- Produces: `destinatarios(lista: Lista, membros: Membro[], autor: string): string[]`; `montarAviso(h: Historico, item: Item, lista: Lista, autor: Membro, nomeItem: string): { titulo: string; corpo: string }`; gatilho `aoCriarHistorico`; `ligarAvisos(): Promise<'ligado'|'negado'|'sem-suporte'>`; `definirAviso(listaId: string, valor: boolean): void`

- [x] **Step 1: testes que falham.** `destinatarios`: exclui o autor; inclui `leitores` sem preferência; respeita `avisos[listaId] === false`; inclui organizador fora de `leitores` só com `true`. Só `criacao` e `baixa` geram aviso; `silencioso` não gera. Texto: título "Pedido · Loja A", corpo "Ana deu baixa de 2 em Morango".
- [x] **Step 2:** implementar o envio com `sendEachForMulticast({ fids, data })`, até 500 por chamada, apagando o aparelho em `messaging/installation-id-not-registered`. No cliente, `register(messaging, { vapidKey, serviceWorkerRegistration })` e `onRegistered`, que grava em `aparelhos/{fid}`. **Não usar `getToken`: está obsoleto** ([fonte](https://firebase.google.com/docs/cloud-messaging/web/get-started)). O módulo de mensagens carrega só ao ligar avisos.
- [x] **Step 3:** no `sw.ts`, registrar `notificationclick` **antes** de importar o Firebase (senão ele toma o clique) e, em `onBackgroundMessage`, mostrar com `tag: listaId`. Já havendo aviso da mesma lista, trocar por "3 novidades em Pedido · Loja A": um pedido de 30 itens não vira 30 notificações.
- [x] **Step 4:** pedir permissão só ao tocar em "Receber avisos", nunca ao abrir o app: se a pessoa nega uma vez, só reverte nas configurações do Android. Ao sair da conta, apagar o `aparelho`.
- [ ] **Step 5: conferência no Android, feita pelo dono:** app fechado, outra conta dá baixa, o aviso chega e o toque abre a lista.
  1. Antes: chave Web Push criada (guia das contas, passo 9), bloco do passo 12 rodado de novo e funções publicadas, com `aoCriarHistorico` na lista.
  2. No celular, abra uma lista, toque em **Receber avisos** e em **Permitir**. Deve aparecer "Avisos ligados".
  3. Feche o app. Em outro aparelho, com outra conta que veja a lista, dê baixa num item. O aviso deve chegar em segundos.
  4. Toque no aviso: a lista certa abre. Dê três baixas seguidas: os avisos viram um só, "3 novidades em…".
  5. No celular, toque em **Sair**. Repita a baixa no outro aparelho: nada deve chegar.
  6. Anote também se aparece algum aviso genérico do Chrome, do tipo "este site foi atualizado em segundo plano".
- [x] **Step 6:** PASS. Commit `feat: avisos`.

**Medido:** JavaScript em 340,2 KB gzip (limite 350; antes 312,9). O módulo de mensagens (uns 8 KB) entra na cópia que o app guarda no aparelho, mas só é executado por quem liga os avisos: fora da cópia, uma versão aberta antes de uma publicação não conseguia mais ligá-los. Sair com internet que não responde leva 2,4 s com os avisos ligados (antes 13,2 s; sem avisos, 0,3 s), com teste de limite em 4,5 s. As telas novas cabem em 360 e 320 px, com letra larga e a 200%.

**Decisões da Tarefa 12:**
- **Quem recebe** é calculado na hora do envio, com a lista, o espaço e os membros atuais; `leitores` pode estar atrasado. Cada pessoa recebe a sua mensagem, com o uid dela em `para`, por `sendEach` em lotes de 500. **Divergência:** não é `sendEachForMulticast`, que manda o mesmo texto para todos.
- **Nome que vem de outra lista** só vai para quem a lê pelos papéis de agora, ou por uma ligação já conferida que ainda vale agora (quem a fez ainda lê a outra lista, organiza ou saiu da empresa; ou quem criou o pedido a lê). `leitores` e `leitoresRef` da outra lista não são usados: podem estar atrasados. Os demais recebem "um item". Ligação suspensa também vira "um item".
- **Registro com mais de 10 minutos não avisa:** o gatilho normalmente roda em segundos, e uma baixa feita sem internet conta a partir de quando chega ao servidor. O Google guarda o aviso por até 4 horas para um celular desligado: cobre uma parte do turno, e depois disso a lista já mudou.
- **Com o app na tela, nenhum aviso:** a lista já se atualiza sozinha.
- **Avisos juntos** trocam o texto em silêncio; só o primeiro toca. O mesmo registro não conta duas vezes.
- **O aparelho só mostra** o aviso se `para` for a pessoa atual, os avisos estiverem ligados para ela e ela não estiver saindo. Vale também sem internet.
- **Sair, trocar de conta ou a sessão acabar sozinha** desliga o aparelho e fecha os avisos da barra. Quem voltar toca em "Receber avisos" de novo. O prazo para falar com o servidor é de 2 segundos, mais 1 se os avisos estavam sendo ligados naquele instante; sem internet, só a parte local acontece, e o cadastro velho é apagado no primeiro envio que o Google recusar.
- **O cadastro do aparelho é gravado e apagado pela API REST** do Firestore, com corte, e não pelo SDK: um pedido do SDK sem resposta impedia o banco de ser encerrado e custava mais 10 segundos na saída. Nada fica na fila para a próxima pessoa.
- **Ligar e desligar uma lista** vale para a pessoa, em todos os aparelhos; ligar o aparelho vale para todas as empresas dela.
- **Toque no aviso com algo por salvar:** a tela não muda; o pé mostra "Abrir". O mesmo quando a empresa do aviso só chega depois. Se a pessoa não participa mais da empresa, o app diz isso e esquece o toque; enquanto o servidor não confirma as empresas dela, espera, e ir para outra tela também esquece. `definirAviso` recebe `{ id, nome }`, e não só o id, para o aviso de recusa dizer o nome da lista.

**Opção para baixar o peso, não feita:** trocar o Firebase do service worker por código próprio levaria o total a 324,6 KB (medido na revisão, contra 339,9). Dependeria do formato interno das mensagens do Google, que pode mudar sem aviso.

**Limites conhecidos:**
- O envio de verdade pelo Google e o aviso no Android **não foram testados**: nos testes, os endereços do Google, a inscrição do navegador, a pergunta da permissão e a abertura da janela pelo toque são imitados.
- O Chrome pode mostrar um aviso genérico, sem dados, quando o aparelho recusa uma mensagem de outra conta.
- Se o Google descartar o cadastro de um aparelho, ele só é refeito em até 7 dias, ou ao tocar de novo em "Receber avisos".
- Não há botão para desligar o aparelho inteiro sem sair da conta: isso se faz nas configurações do Android.

### Task 13: Ensaio geral e domínio

**O que é:** o roteiro de um dia real, do pedido à conclusão, e a troca para o endereço definitivo.

**Files:**
- Create: `tests/e2e/dia-real.spec.ts`, `docs/guias/ensaio.md`, `docs/guias/dominio.md`, `docs/guias/primeiros-passos.md`

- [x] **Step 1: teste `dia-real`.** Organizador cria Produtos e "Pedido · Loja A" que o referencia; libera Loja A como Editor e Fábrica como "Só dá baixa"; Loja A pede 3 sabores offline e reconecta; Fábrica baixa um parcial e um com excedente; renomear o sabor em Produtos aparece no pedido; concluir tudo data a lista; duplicar abre o pedido seguinte. Um quarto membro não vê nada disso.
- [x] **Step 2:** acessibilidade: `@axe-core/playwright` sem falhas sérias em início, lista e compartilhar; lista utilizável só com teclado.
- [ ] **Step 3: no projeto real**, com empresa de teste: duplicar uma lista com 20 itens pelo app. Os limites das regras (20 consultas por lote e 1.000 expressões) já foram conferidos na Tarefa 7; aqui se confirma o caminho completo.
- [ ] **Step 4:** depois de um dia de uso, comparar leituras e gravações no console com as cotas gratuitas: 50 mil leituras e 20 mil gravações por dia. Anotar no `ensaio.md`.
- [ ] **Step 5:** domínio: comprar, ligar ao Pages, incluir nos domínios autorizados do Auth. Quem instalou pelo `pages.dev` precisa instalar de novo e entrar outra vez: fazer isto **antes** de distribuir à equipe. Conferir antes que ninguém tem alterações pendentes no endereço antigo.
- [ ] **Step 6: ensaio do dono** com 3 celulares, seguindo `ensaio.md`, incluindo modo avião. Commit `docs: guias de estreia`.

Os passos 3 a 6 são do dono. Os guias estão prontos: `ensaio.md`, `dominio.md` e `primeiros-passos.md`.

**Medido (no emulador):**
- Rotina da madrugada com 1 empresa, 10 pessoas e 100 listas: tudo certo, 1.519 leituras (3% das 50 mil grátis por dia), nenhuma gravação, 7,7 s; tudo errado, 2.796 leituras, 303 gravações, 15,4 s.
- Regras com o limite de campos: ainda sobram mais de 64 expressões dobradas numa gravação de lista antes do teto de 1.000.
- `dia-real` leva de 14 a 17 s.

**Decisões da Tarefa 13:**
- **`dia-real` chama as funções de verdade.** O teste escuta o banco e entrega cada mudança às funções exportadas por `servidor/src/index.ts`. Só a entrega do evento é imitada; o CI não mudou. `aoCriarHistorico`, que envia avisos, ficou de fora: falaria com o Google.
- **Rotina `refazerAcessos`**, às 3h30 de São Paulo, uma empresa e uma lista por vez: em paralelo, as transações brigavam. Grava só o que difere. Erro em uma não para as outras.
- **A rotina só soma convites**, com `somarConvite`; nunca usa `aplicarConvite`, que começa os papéis do zero. Convite mais antigo que a entrada da pessoa só conta depois de 25 horas, porque o Google repete um aviso por até 24.
- **Limite de 100 campos por lista**, contando os removidos. Uma lista que já passe disso pode ser editada e diminuída, só não pode crescer. No limite, o app troca "Novo campo" por uma explicação.
- **O nome lido de cada linha contém o que está à vista, na mesma ordem.** Isso mudou o nome do botão de "Morango: faltam 6, caixa A" para "Morango, caixa A: faltam 6". As iniciais da foto passaram para o CSS.
- **Voltar de "Descartar o que você mudou?"** devolve o foco ao formulário. O teste só com teclado mostrou que ele se perdia.

**Limites conhecidos:**
- A rotina não refaz datas de conclusão: seria preciso ler todos os itens abertos todo dia. O item continua concluído; só a data falta.
- Se os avisos de saída e de volta de uma pessoa se perderem os dois, o acesso da primeira passagem não é retirado.
- Um papel tirado à mão enquanto um convite está aplicado pela metade pode voltar uma vez, na madrugada. Tirar de novo resolve, porque o convite sai assim que todos os papéis são dados. Exceção: se a gravação do próprio papel falhar sempre em uma das listas, o convite fica, e o papel volta a cada noite até isso ser corrigido.
- Convite de quem entrou há mais de um dia, se editado depois, é tratado como já usado.
- Lista com mais de 100 campos (só existe se foi criada antes do limite): editar funciona, mesmo quando o app faz duas gravações; renomear com 130 campos foi aceito. Duplicar é recusado, porque a cópia é uma lista nova.
- Lista no limite: se dois organizadores mudam o mesmo campo sem internet, a segunda mudança é recusada, porque o campo ficaria em duas versões e a lista cresceria.
- Um campo guardado em duas versões ocupa duas vagas, no app e na regra, até o servidor juntar as versões.
- Se o aviso de criação de uma cópia se perder, ela ganha os papéis que a original tem na noite da rotina, não os do dia em que foi feita.
- O emulador não dispara agendamentos: o teste confere o horário configurado e chama o código, mas o relógio do Google nunca foi exercitado.

---

## Cobertura do desenho

| Seção do desenho | Tarefas |
|---|---|
| 4.1 Listas, agrupamento, referência, modelos | 4, 9, 10 |
| 4.2 Quantidade, baixa, estorno, excedente, histórico | 4, 5, 6, 10 |
| 4.3 Datas | 6, 7 |
| 4.4 Pessoas e permissões | 5, 7, 8, 11 |
| 4.5 Duplicar, arquivar, criar no espaço | 9, 11 |
| 4.6 Avisos | 12 |
| 4.7 Offline | 1, 2, 3, 6, 10 |
| Anti-objetivos | Tela vazia: 9. Apagar sem volta: 5, 10. Número errado: 5, 6. Ver lista indevida: 5, 11. |

## Pendências das revisões

Feitas na Tarefa 13: rotina "refazer tudo", limite de 100 campos, `empresaId` e `listaId` nos registros de erro, `PRONTO` ou `FALTOU` no bloco do Cloud Shell.

**Antes do uso real, em tarefa própria, logo depois da 13:**
- [x] **(a) `pendentes.ts` em IndexedDB.** Feito. O registro de cada envio agora fica em dois lugares: no `localStorage`, que responde na hora e avisa as outras abas, e num IndexedDB próprio (`smartlist-pendentes`), que chega ao disco na hora. Ao abrir, o app compara os dois antes de contar. Decisões e limites logo abaixo.
- [x] **(b) Posse da referência em `acessos.ts`.** Feito. Quando quem assinou a referência perde a leitura da origem, ela passa a valer por quem criou a lista, **só se essa pessoa lê a origem agora**, conferido na mesma transação. Decisões e limites depois dos do item (a).

**Decisões do item (a):**
- **Banco próprio, e não o `smartlist`:** mudar a versão daquele poderia travar outra aba, a saída ou o service worker.
- **O toque não espera o disco.** O pedido de gravação sai antes de o Firestore receber a baixa, mas ninguém espera por ele.
- **O que é apagado deixa uma marca por um dia,** só com o código e a hora. Sem ela, o registro voltaria por um `localStorage` velho ou por uma gravação atrasada de outra aba.
- **Entre as duas cópias, vale a que sabe da recusa.** Na dúvida o app avisa de novo: aviso repetido é melhor que silêncio.
- **Sair espera a cópia só por um prazo curto,** ao mesmo tempo que as outras esperas. Se ela não respondeu, "Sair" diz que pode haver algo não enviado.

**Limites que sobram do item (a):**
- Queda nos primeiros milésimos de segundo depois do toque: o registro e a baixa podem se perder juntos.
- A garantia só vale depois que o IndexedDB abriu: um toque dado antes disso, seguido de queda, ainda pode perder o registro.
- Aparelho sem IndexedDB ou sem espaço: funciona como antes, só com o `localStorage`. Se couber apagar mas não couber a marca, o registro é apagado sem ela, e um `localStorage` velho depois de uma queda pode trazê-lo de volta.
- Uma aba com a versão antiga do app que apaga um registro enquanto nenhuma aba nova está aberta: uma recusa já vista pode aparecer mais uma vez.
- Se o IndexedDB travar ou recusar tudo durante a saída, os registros da pessoa podem ficar no aparelho. `copiaEmDia` devolve false nesse caso, mas a saída segue assim mesmo, para não prender ninguém. Só ela os vê, quando entrar de novo.
- `cancelamentos.ts` guarda o resultado de um convite cancelado só no `localStorage` e tem o mesmo defeito: numa queda logo depois do toque, a pessoa deixa de saber que o convidado já tinha entrado (3 de 3 vezes; fechando direito, nenhuma de 3). O cancelamento em si é contado e, se recusado, avisado. A solução não é a mesma: a chave é o convite, que pode ser cancelado de novo, e a marca de apagado impediria a segunda vez.

**Decisões do item (b):**
- **A posse não é trocada no banco: a conta olha as duas pessoas.** Trocar faria o resultado depender de qual aviso chegou primeiro. Assim, se quem assinou volta a ler, a referência também volta.
- **Não reabre a assinatura emprestada.** Quem criou só sustenta uma referência que ele mesmo poderia ter feito. Se ele aponta para o que não lê, o campo é apagado, mesmo que outra pessoa que já não organiza edite depois. Se ele tem um convite a aplicar, o convite decide. `criadoPor` é conferido pelas regras ao criar e não muda depois.
- **Origem trocada por quem perdeu o cargo antes de o servidor olhar:** vale só se quem criou a lista lê a origem nova. Se lê, ele mesmo poderia ter feito a troca. Se não lê, o campo é apagado.
- **Campo já conferido, em que ninguém mais lê a origem:** fica suspenso, em vez de ser apagado como antes. Não dá leitura a ninguém, e o resultado não muda se os dois perdem o acesso ao mesmo tempo.
- **A cópia não usa a posse da original quando quem copiou não organiza:** `duplicadaDe` vem do aparelho, e bastaria saber o endereço do pedido de outra pessoa para ler a origem dela.
- **O aviso no celular usa a mesma conta** (`referenciaVale`) para mostrar o nome do item.

**Limites que sobram do item (b):**
- Se quem criou a lista também sai da empresa, a referência que valia por ele para. Outra pessoa que organiza precisa criar o campo de novo.
- Quem assinou e saiu da empresa enquanto ainda lia a origem não derruba o que valia, como antes. Nesse caso a referência não depende de quem criou a lista.
- Já existia antes: com o campo removido, ou apontando para outra lista, o servidor não acompanha quem perde a origem. Se a pessoa perde o acesso, sai da empresa e só depois alguém que organiza recupera o campo, ele volta a valer.
- Já existia antes, raro: um organizador aponta o campo para uma lista que nem ele, sem o cargo, nem quem criou o pedido leem, volta para a certa e perde o cargo, e o aviso da primeira troca chega por último. O campo é apagado, mesmo que o certo pudesse valer.
- Cópia feita antes desta correção pode levar duas noites para voltar a dar leitura, se a rotina passar por ela antes da original. Até lá falta leitura, nunca sobra.
- Se quem criou a lista organiza, vale por essa pessoa qualquer origem que outro organizador pôs pouco antes de perder o cargo, mesmo que ela não a tenha escolhido.

**Do dono, antes do uso real:** no projeto de verdade, conferir os limites das regras e os índices (`ensaio.md`, partes 1 e 6).

**Adiados naquela revisão e resolvidos no fechamento da fase 1:**
- [x] **O app pode ir ao ar antes das regras.** O Cloudflare publica a `main` sem esperar o GitHub, que só publica as regras depois dos testes. Resolvido como **processo, a seguir em todo PR:** regra nova vai num PR anterior ao do app que depende dela, e só depois de publicada o segundo entra. Cada regra nova também aceita o que o app antigo grava, porque ele continua aberto em celulares por dias.
- [x] **Nome como era na entrada.** Cada pessoa muda o próprio nome, por empresa, em **Mudar meu nome**. A foto continua a da entrada (veja "Ficam de fora").
- [x] **O convite exige o endereço exato da conta.** A regra é a mesma; agora o campo avisa, e quem não tem empresa vê o e-mail com que precisa ser convidado.
- [x] **Rodar de novo um CI antigo da `main` publicava regras e funções velhas.** O trabalho `publicar` compara a versão com a ponta da `main` antes de tudo. Compara antes de entrar na fila, para uma antiga não tirar de lá a mais nova, e de novo ao começar. Se for antiga, não publica e avisa; se não conseguir perguntar, fica vermelho. Se a versão mais nova não passar nos testes, nada é publicado até ela ser corrigida.
- [x] **Nome da empresa vazio ou enorme.** As regras agora exigem texto preenchido e até 80 letras. Só invisíveis ainda passam na regra; quem recusa é o app.

**Feito também no fechamento:** datas de conclusão na tela; mudar o nome da lista e do espaço; mudar a lista de espaço; texto só com caracteres invisíveis conta como vazio em campos, opções, unidades e itens, no app e nos avisos.

**Limites de mudar a lista de espaço e os nomes:**
- Entre a gravação e o servidor refazer os acessos, quem perdeu a lista ainda a lê por alguns segundos, como já é ao tirar alguém do espaço.
- Quem diz quem ganha e quem perde é o aparelho, com o que ele sabe na hora. Se o espaço mudar ao mesmo tempo em outro celular, vale o servidor.
- Quem não lê a lista de origem continua vendo, no editor de campos e ao duplicar, o nome que ela tinha quando o campo foi criado.

**Ficam de fora, com o motivo:**
- `cancelamentos.ts` só no `localStorage`: perde só um aviso, e só numa queda logo depois do toque. A solução do item (a) não serve, porque o mesmo convite pode ser cancelado de novo.
- `conclusao.ts` com o relógio do celular errado: a data sai errada ou, se o item foi restaurado e concluído de novo num intervalo menor que o atraso, "Lista concluída…" não aparece na lista. A baixa vale do mesmo jeito. É raro, e o servidor não tem como saber a hora certa de uma baixa feita sem internet.
- Foto da entrada: trocá-la pede buscar a foto nova na conta Google, e as iniciais já resolvem quando não há foto.

**Continua adiado:**
- **Login com `authDomain` próprio.** Se um dia os arquivos de login do Firebase forem copiados para o site, rever `X-Frame-Options: DENY` em `public/_headers`: o login enquadra uma dessas páginas e deixaria de funcionar.

**Avaliadas na Tarefa 13, com prova, sem mudar o código naquela tarefa:**

| Onde | O defeito existe? | Consequência | Recomendação |
|---|---|---|---|
| `pendentes.ts` | **Sim.** Navegador morto de repente até 40 s depois da baixa: o registro do envio se perdeu em 20 de 20 vezes. Fechado direito, em nenhuma de 2 | A baixa não se perde. Mas o app não conta a pendência e, se ela for recusada, ninguém fica sabendo | **Corrigido:** item (a), acima |
| `acessos.ts`, posse de referência | **Sim.** Organizador que só mexe no campo puxado de uma lista alheia e depois é rebaixado ou sai | O pedido perde o campo de produto, mesmo que o criador possa ler a origem | **Corrigido:** item (b), acima |
| `sessao.ts`, marca `saindo` | Só se a saída falhar no meio e a marca ficar | A pessoa entra e, ao reabrir, é levada de volta à tela de entrar, uma vez | **Corrigido:** quem entra apaga a marca, se nenhuma aba estiver saindo naquele instante (trava `smartlist:saindo`). Navegador sem travas: a marca fica, como antes |
| `sessao.ts`, cópia sem dono | Só forçando: não achei caminho no app que separe a cópia do dono | Dados da pessoa anterior ficam no aparelho; não aparecem na tela | Deixar para a revisão final |
| `conclusao.ts` | Sim, raro: relógio do celular atrasado, ou desfazer e baixar antes de o servidor olhar | A data de conclusão sai errada ou não aparece na lista | Deixar; motivo acima |
| `BotaoSair` | Só com Esc e Enter ao mesmo tempo: 40 em 40 com as teclas juntas, 1 em 20 uma logo após a outra, 0 em 80 com 5 ms ou mais entre elas | A janela abre vazia; outro Esc fecha | **Corrigido:** o `onClose` só esvazia a janela se ela estiver mesmo fechada |

## O que ainda não foi verificado

- As funções publicadas, a rotina agendada pelo Google e o bloco do Cloud Shell, que só rodou com um `gcloud` de mentira (Tarefa 13).
- Login por janela dentro do PWA instalado no Android (Tarefa 3).
- Aviso com o app fechado no aparelho do dono (Tarefa 12).
- Preço do Firestore em São Paulo acima da cota: a [página de preços](https://cloud.google.com/firestore/pricing) que consegui ler mostra a tabela de Iowa. Conferir no console ao criar o projeto.
- O que o Android faz com os dados locais quando falta espaço. `storage.persist()` reduz o risco, sem garantia.
- Domínio e marca "SmartList".
