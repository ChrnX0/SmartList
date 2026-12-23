// IndexedDB de mentira para os testes: só o que copia-pendentes.ts usa, com o disco que demora ou falha quando o teste pede.
// O de verdade é testado no navegador, em tests/e2e/queda.spec.ts.
type Linha = { id: string };
/** A conexão aberta, com os avisos que o navegador dá: `onclose` (fechou por conta própria) e `onversionchange` (alguém quer apagar o banco). */
type Conexao = { fechada: boolean; onclose?: () => void; onversionchange?: () => void };
type Pedido = { result?: unknown; error?: unknown; onsuccess?: () => void; onerror?: (e: Event) => void };

export function criarBancoFalso() {
  const dados = new Map<string, Linha>();
  /** `cheio`: não cabe mais nada, mas apagar ainda dá. `gravar`: nem apagar dá. */
  const falhas = { abrir: false, gravar: false, cheio: false, /** O banco cai depois da primeira transação de cada abertura. */ cair: false };
  const transacoes: { opcoes?: IDBTransactionOptions; commit: boolean }[] = [];
  const conexoes: Conexao[] = [];
  let livre: Promise<void> = Promise.resolve();
  let fila: Promise<unknown> = Promise.resolve(); // uma transação por vez, na ordem em que foram criadas

  function transacao(opcoes?: IDBTransactionOptions) {
    const registro = { opcoes, commit: false };
    transacoes.push(registro);
    let cresce = false;
    const passos: (() => void)[] = [];
    let mudancas: (() => void)[] = [];
    const t = { error: null as unknown, oncomplete: undefined as (() => void) | undefined, onabort: undefined as (() => void) | undefined, commit() { registro.commit = true; }, objectStore: () => tabela };
    const ver = (id: string) => novo.has(id) ? novo.get(id) ?? undefined : dados.get(id);
    const novo = new Map<string, Linha | null>();
    const pedir = (fazer: () => unknown) => {
      const pedido: Pedido = {};
      passos.push(() => {
        try { pedido.result = structuredClone(fazer()); } catch (erro) { t.error = erro; return; }
        pedido.onsuccess?.();
      });
      return pedido;
    };
    const por = (linha: Linha) => { const copia = structuredClone(linha); cresce = true; novo.set(copia.id, copia); mudancas.push(() => dados.set(copia.id, copia)); };
    const tabela = {
      transaction: t,
      get: (id: string) => pedir(() => ver(id)),
      count: () => pedir(() => dados.size),
      getAll: () => pedir(() => [...dados.values()]),
      put: (linha: Linha) => { const copia = structuredClone(linha); return pedir(() => por(copia)); },
      add: (linha: Linha) => { const copia = structuredClone(linha); return pedir(() => { if (ver(copia.id)) throw new DOMException('já existe', 'ConstraintError'); por(copia); }); },
      delete: (id: string) => pedir(() => { novo.set(id, null); mudancas.push(() => dados.delete(id)); }),
    };
    fila = fila.then(async () => {
      await Promise.resolve();
      while (passos.length > 0 && !t.error) { await livre; passos.shift()!(); }
      await livre;
      if ((falhas.gravar && mudancas.length > 0) || (falhas.cheio && cresce)) t.error ??= new DOMException('cheio', 'QuotaExceededError');
      if (t.error) { mudancas = []; return t.onabort?.(); }
      mudancas.forEach((mudar) => mudar());
      t.oncomplete?.();
    });
    return t;
  }

  return {
    /** O que está no disco. */
    dados,
    falhas,
    /** O que foi pedido em cada transação. */
    transacoes,
    /** Uma por abertura do banco. */
    conexoes,
    /** O disco para de responder até o teste chamar o que isto devolve. */
    travar(): () => void {
      let soltar!: () => void;
      livre = new Promise((sim) => { soltar = sim; });
      return soltar;
    },
    /** Termina quando tudo o que já foi pedido terminou. */
    async sossegar() { for (let antes; antes !== fila;) { antes = fila; await antes; await new Promise((r) => setTimeout(r, 0)); } },
    indexedDB: {
      open() {
        const pedido: Pedido & { onupgradeneeded?: () => void } = {};
        void livre.then(() => {
          if (falhas.abrir) { pedido.error = new DOMException('negado', 'UnknownError'); return pedido.onerror?.(new Event('error')); }
          const conexao = {
            fechada: false,
            createObjectStore() {},
            close() { conexao.fechada = true; },
            transaction(_tabela: string, _modo: string, opcoes?: IDBTransactionOptions) {
              if (conexao.fechada) throw new DOMException('fechado', 'InvalidStateError');
              conexao.fechada = falhas.cair;
              return transacao(opcoes);
            },
          };
          conexoes.push(conexao);
          pedido.result = conexao;
          pedido.onsuccess?.();
        });
        return pedido;
      },
    },
  };
}
