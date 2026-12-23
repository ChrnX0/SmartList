// Buscas que se mantêm ligadas ao banco: insistem quando o servidor recusa ou não responde.
import type { FirestoreError, SnapshotMetadata, Unsubscribe } from 'firebase/firestore';

export interface Fonte { confirmado: boolean; falhou: boolean; parar: () => void; insistir: () => void }

const RESPOSTA = 10_000;
/** As que estão ligadas agora, de todas as telas. */
const vivas = new Set<Fonte>();

/** Sem internet ou com o app guardado, ninguém pergunta; ao voltar, quem ainda não teve resposta pergunta na hora. */
const aoVoltar = () => { if (document.visibilityState === 'visible') [...vivas].forEach((f) => f.insistir()); };
function porVivas(f: Fonte) {
  if (vivas.size === 0) {
    window.addEventListener('online', aoVoltar);
    document.addEventListener('visibilitychange', aoVoltar);
  }
  vivas.add(f);
}
function tirarDasVivas(f: Fonte) {
  vivas.delete(f);
  if (vivas.size > 0) return;
  window.removeEventListener('online', aoVoltar);
  document.removeEventListener('visibilitychange', aoVoltar);
}

/**
 * Depois que a pessoa é removida e volta, a busca pode ficar muda, sem resposta nem erro (ver empresa.ts). Medido no
 * emulador, com duas abas: desligar e pedir de novo basta para ela responder.
 */
export function acompanhar<S extends { metadata: SnapshotMetadata }>(
  escutar: (dados: (s: S) => void, falhou: (erro: FirestoreError) => void) => Unsubscribe,
  guardar: (s: S | null) => void, // null: recusado
  aoMudar: () => void, // depois de `guardar` e sempre que `confirmado` ou `falhou` mudar
  desconfiar = false, // só aceita resposta do servidor, desde o começo
): Fonte {
  let tentativas = 0;
  let marcada: ReturnType<typeof setTimeout> | undefined;
  let desligar = () => {};
  const fonte: Fonte = {
    confirmado: false,
    falhou: false,
    parar: () => { clearTimeout(marcada); desligar(); tirarDasVivas(fonte); },
    insistir: () => { if (!fonte.confirmado) deNovo(); },
  };

  /** Espera o dobro a cada vez, até 5 minutos: a recusa pode ser definitiva. */
  function marcar() {
    clearTimeout(marcada);
    if (!vivas.has(fonte)) return; // `guardar` pode ter desligado esta busca ao receber a recusa
    marcada = setTimeout(() => {
      // Sem internet ou com o app guardado não há o que perguntar; `aoVoltar` pergunta depois.
      if (navigator.onLine && document.visibilityState === 'visible') deNovo();
    }, Math.min(RESPOSTA * 2 ** tentativas, 5 * 60_000));
  }

  function deNovo() {
    tentativas++;
    desligar();
    ligar();
  }

  function ligar() {
    marcar();
    desligar = escutar((s) => {
      if (!s.metadata.fromCache) {
        fonte.confirmado = true;
        fonte.falhou = desconfiar = false;
        tentativas = 0;
        clearTimeout(marcada);
      }
      // Depois de uma recusa, a cópia do aparelho ainda tem o que a pessoa não pode mais ver.
      if (desconfiar) return;
      guardar(s);
      aoMudar();
    }, (erro) => {
      console.error(erro);
      fonte.confirmado = false;
      fonte.falhou = desconfiar = true;
      if (erro.code === 'permission-denied') guardar(null);
      marcar();
      aoMudar();
    });
  }
  porVivas(fonte);
  ligar();
  return fonte;
}
