// IndexedDB de mentira para os testes: só o que copia-pendentes.ts usa, com o disco que demora ou falha quando o teste pede.
// O de verdade é testado no navegador, em tests/e2e/queda.spec.ts.
type Linha = { id: string };
type Pedido = { result?: unknown; error?: unknown; onsuccess?: () => void; onerror?: (e: Event) => void };

export function criarBancoFalso() {
  const dados = new Map<string, Linha>();
  const falhas = { abrir: false, gravar: false };
  let livre: Promise<void> = Promise.resolve();
  let fila: Promise<unknown> = Promise.resolve(); // uma transação por vez, na ordem em que foram criadas

  function transacao() {
    const passos: (() => void)[] = [];
    let mudancas: (() => void)[] = [];
    const t = { error: null as unknown, oncomplete: undefined as (() => void) | undefined, onabort: undefined as (() => void) | undefined, commit() {}, objectStore: () => tabela };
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
    const por = (linha: Linha) => { const copia = structuredClone(linha); novo.set(copia.id, copia); mudancas.push(() => dados.set(copia.id, copia)); };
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
      if (falhas.gravar && mudancas.length > 0) t.error ??= new DOMException('cheio', 'QuotaExceededError');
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
          pedido.result = { createObjectStore() {}, transaction: transacao, close() {} };
          pedido.onsuccess?.();
        });
        return pedido;
      },
    },
  };
}
