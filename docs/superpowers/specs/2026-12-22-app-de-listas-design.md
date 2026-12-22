# SmartList — desenho do app de listas compartilhadas

Data: 2026-12-22 · Estado: aprovado pelo dono em 2026-12-22 · Nome do produto: SmartList

Legenda: **[dono]** = decidido pelo dono do projeto. **[proposta]** = escolha de quem
escreveu este documento, ainda corrigível.

## 1. Para que serve

Uma empresa com uma fábrica e várias lojas precisa trocar listas entre pessoas:
cada loja pede produtos à fábrica, pede insumos ao responsável por compras, e há
listas de manutenção e de pedidos de clientes. Hoje as ferramentas testadas
(Microsoft Lists, TasksBoard) são ou confusas ou pobres demais.

O produto é "um Microsoft Lists que funciona e é simples de operar" **[dono]**:
listas com campos configuráveis, agrupadas em menus colapsáveis, com controle de
quantidade e baixa parcial, compartilhadas por pessoa, no Android e na web, com
atualização instantânea e funcionando sem internet.

## 2. Objetivos, não-objetivos, anti-objetivos

Objetivos
- Criar listas com os campos que o organizador quiser. **[dono]**
- Agrupar itens em níveis colapsáveis por qualquer campo. **[dono]**
- Quantidade e unidade por item, com baixa total ou parcial. **[dono]**
- Compartilhar cada lista só com quem o organizador escolher. **[dono]**
- Android e web, atualização em tempo real, bom funcionamento offline. **[dono]**
- Login com conta Google. **[dono]**
- Leve, rápido, com ótimo design e UX. **[dono]**

Não-objetivos (fora desta versão)
- Sincronizar com Google Tarefas ou Google Notas. **[dono]** (API do Keep é para
  administradores enterprise; a do Tarefas não tem quantidade nem compartilhamento.)
- Controle de estoque ligado: a baixa de um pedido não altera outra lista. **[dono]**
- Dashboard de métricas: fica para depois da primeira versão. **[dono]**
- Publicação na Play Store. **[proposta]**
- Visão kanban. **[proposta]** O dono citou kanban como possibilidade, não como requisito.

Anti-objetivos (seria fracasso mesmo funcionando)
- Tela vazia que exige muitas decisões antes de usar a primeira lista.
- Um toque errado apagar um pedido sem volta.
- Número de quantidade errado depois de duas pessoas mexerem offline.
- Alguém ver lista que não foi liberada para ele.

## 3. Conceitos

- **Empresa**: o grupo. Quem cria é o Organizador e convida colaboradores por
  e-mail Google. **[dono]**
- **Espaço**: pasta de listas (ex.: Fábrica, Compras, Manutenção, Clientes).
  Só organiza; não define permissão. Nome "Espaço" é **[proposta]**.
- **Lista**: conjunto de itens com um esquema de campos próprio.
- **Campo**: coluna definida pelo organizador. Tipos **[proposta]**: texto, número,
  escolha única, data, pessoa, marcação, quantidade (com unidade), e referência
  ("vem de outra lista").
- **Item**: uma linha da lista.
- **Baixa**: registro imutável ligado a um item: quantidade, autor, data/hora.

## 4. Comportamento

### 4.1 Listas e agrupamento
- O organizador define os campos da lista e a ordem de agrupamento (ex.: Tipo →
  Subtipo). Os itens aparecem em menus colapsáveis nesses níveis, com contagem de
  itens no cabeçalho de cada grupo. Trocar o agrupamento não altera dados.
- Campo de referência: o item aponta para um item de outra lista (ex.: a lista
  "Pedido · Loja A" puxa sabores da lista "Produtos"). Renomear na origem reflete
  em todas as listas que referenciam. **[proposta]**
- Modelos prontos para criar lista em um toque: Pedido de loja, Compras,
  Manutenção, Pedido de cliente. Tudo editável depois. **[proposta]**

```
Espaço: Fábrica            Lista: Pedido · Loja A
▾ Picolé
   ▾ Tradicionais
       Morango     caixa A    [−] 6 [+]    (foto de quem mexeu por último)
       Chocolate   caixa B    [−] 2 [+]
   ▸ Skimos (3)
▸ Sorvete de massa (5)
▸ Concluídos (12)
```

### 4.2 Quantidade e baixa
- O item tem quantidade pedida e unidade (unidade, caixa A, caixa B…; as opções
  são definidas por lista). **[dono]**
- Baixa total: um toque; o item vai para "Concluídos". **[dono]**
- Baixa parcial: informa-se a quantidade; restante = pedido − soma das baixas; o
  item continua na lista enquanto restante > 0. **[dono]**
- Excedente: se a soma das baixas passar do pedido, o item conclui com etiqueta
  "+N a mais". O app não bloqueia nem pergunta. O histórico guarda o valor real. **[dono]**
- Concluídos ficam numa seção recolhida e podem ser restaurados. **[proposta]**
- Cada baixa é um registro separado, nunca uma edição do número. Assim duas baixas
  feitas offline por pessoas diferentes se somam em vez de uma sobrescrever a outra.
- Na linha do item aparece a foto de quem mexeu por último; ao tocar, abre o
  histórico (quem, quanto, quando). **[dono]**

- Baixa errada: "desfazer" cria um registro de estorno (a baixa original não é
  apagada). Quem deu a baixa pode desfazer a própria; Editor e Organizador podem
  desfazer qualquer uma. Restaurar um item concluído mantém o histórico. **[proposta]**
- Uma lista tem zero ou um campo de quantidade. Em lista sem quantidade (ex.:
  Manutenção), concluir é marcar o item como feito; "Só dá baixa" vira "só marca
  como feito". **[proposta]**
- Agrupar e exibir funcionam também com campos da lista referenciada (ex.: Tipo e
  Subtipo vêm de "Produtos"). Quem tem acesso a uma lista lê, sem poder editar, os
  itens que ela referencia. **[proposta]**

### 4.3 Datas
- Data do pedido: preenchida na criação do item, editável. **[dono]**
- Data de conclusão do item: preenchida quando o restante chega a zero ou há baixa
  total. **[dono]**
- Data de conclusão da lista: quando o último item conclui; é apagada se um item
  for restaurado. **[proposta]**

### 4.4 Pessoas e permissões
Permissão é por lista. Existe o atalho "liberar o espaço inteiro para esta pessoa". **[dono]**

| Papel | Pode |
|---|---|
| Organizador | Tudo: espaços, listas, campos, convites, compartilhamento |
| Editor | Adicionar e editar itens, dar baixa, restaurar |
| Só dá baixa | Dar baixa e ver; não altera o que foi pedido |
| Leitor | Só ver |

O organizador vê todas as listas da empresa. Pode haver mais de um organizador. **[dono]**

### 4.5 Ciclo de vida das listas
- Os dois usos valem **[dono]**: lista permanente (itens entram e saem) e lista por
  pedido/período (uma nova a cada vez).
- Para o segundo uso: "duplicar lista" (copia campos, agrupamento e compartilhamento;
  itens opcionais) e "arquivar lista" (sai da tela, continua consultável). **[proposta]**
- O organizador pode dar a uma pessoa a permissão "criar listas neste espaço", para
  a loja abrir o próprio pedido sem depender dele. **[proposta]**
- "Fábrica", "Loja A" etc. são pessoas com acesso às listas, não um tipo especial
  de conta. **[dono]**
- Visão somada dos pedidos de todas as lojas: não entra na fase 1; a fábrica abre
  a lista de cada loja. A soma vem com o dashboard (fase 2). **[proposta — o dono
  não respondeu diretamente]**

### 4.6 Avisos
- Notificação no celular, mesmo com o app fechado, quando alguém adiciona item ou
  dá baixa numa lista que a pessoa acompanha. **[dono]**
- Cada pessoa liga/desliga avisos por lista. **[proposta]**

### 4.7 Offline
- Tudo que o usuário já abriu fica disponível sem internet; criar, editar e dar
  baixa funcionam offline e sincronizam ao reconectar. **[dono]**
- Indicador visível "sem conexão · N alterações pendentes". **[proposta]**
- Conflito em campos comuns (texto, data): vale a última escrita, e o histórico
  mostra quem alterou. **[dono]** Quantidade nunca conflita (ver 4.2).

## 5. Abordagens consideradas

1. **App web instalável (PWA) + Firebase (Auth, Firestore).** Um código para web e
   Android; Firestore dá cache local, escrita offline e tempo real; login Google
   do mesmo fornecedor. Contra: preso ao Google; banco menos flexível para
   relatórios; fora da Play Store. **Escolhida.** **[dono, por recomendação]**
2. **PWA + Supabase.** Banco relacional melhor para relatórios, mas offline exige
   uma peça de sincronização de terceiros. Descartada quando offline virou requisito.
3. **Expo (React Native) + backend.** App nativo e Play Store; cerca de 1,5× o
   trabalho (estimativa não medida) e web de segunda classe. Descartada.
4. **Dois apps separados.** Dobro de trabalho sem ganho. Descartada.

Hospedagem e domínio: Cloudflare (registro, DNS, Pages). **[dono, por recomendação]**

## 6. Restrições e fatos verificados

- Firestore: cache offline com leitura/escrita em web e mobile; na web precisa ser
  ativado; alterações concorrentes no mesmo documento = última escrita vence.
  Fonte: https://firebase.google.com/docs/firestore/manage-data/enable-offline
- Firebase, plano gratuito (Spark): Firestore 50 mil leituras/dia, 20 mil
  escritas/dia, 1 GiB; login até 50 mil usuários ativos/mês; Cloud Messaging
  (avisos) sem custo. Fonte: https://firebase.google.com/pricing
- Avisos com app fechado precisam de Cloud Functions, que exige o plano Blaze
  (pago por uso, cartão cadastrado). No Blaze as mesmas cotas gratuitas valem e
  Functions tem 2 milhões de chamadas/mês sem custo.
  Fontes: https://firebase.google.com/docs/functions/get-started e /pricing
- Acima da cota: US$ 0,03 por 100 mil leituras e US$ 0,09 por 100 mil escritas
  (tabela padrão da página; preço de São Paulo não confirmado).
  Fonte: https://cloud.google.com/firestore/pricing
- Listener reconectando após mais de 30 min offline é cobrado como consulta nova
  (relê a lista inteira). Fonte: https://firebase.google.com/docs/firestore/pricing
- Cloudflare Pages gratuito: 500 builds/mês, 20 mil arquivos, 100 domínios por
  projeto. Workers gratuito: 100 mil requisições/dia; arquivos estáticos não contam.
  Fontes: https://developers.cloudflare.com/pages/platform/limits/ e
  https://developers.cloudflare.com/workers/platform/pricing/
- Não verificado: se o Blaze permite teto rígido de gasto (a documentação fala em
  orçamento e alertas); web push em PWA no Android; comportamento do armazenamento local do PWA no Android quando o aparelho fica
  sem espaço; domínio `.com.br` e registro de marca do nome.

## 7. Deixado para quem constrói

- Framework de interface e biblioteca de componentes.
- Modelo exato de coleções/documentos e regras de segurança do Firestore, desde
  que: baixa seja documento próprio e imutável; permissão seja verificada no
  servidor, não só na tela.
- Como calcular e exibir o restante (soma no cliente ou valor agregado).
- Direção visual; precisa ser leve e rápida em celular modesto.
- Fluxo de convite (link, e-mail ou ambos).

## 8. Fases

1. Empresa, login, espaços, listas com campos, agrupamento, itens, quantidade,
   baixa, estorno, histórico, datas, permissões, offline, modelos, duplicar e
   arquivar lista, avisos.
2. Dashboard de métricas para o organizador (pedido × enviado, itens em aberto,
   tempo até conclusão, excedentes).
