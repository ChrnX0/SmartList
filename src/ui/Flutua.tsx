import { useLayoutEffect, useRef, type ReactNode } from 'react';
import estilos from './Flutua.module.css';

interface Props {
  rotulo: string;
  /** O botão que abriu: a caixa fica junto dele, e o foco volta para ele. */
  ancora: HTMLElement;
  /** Em cima do botão, no lugar dele, em vez de embaixo. */
  porCima?: boolean;
  /** `cancelou`: fechou pelo Esc. Tocar fora também fecha. */
  aoFechar: (cancelou: boolean) => void;
  children: ReactNode;
}

/**
 * Caixa pequena junto do que foi tocado, para telas largas. É o `popover` do próprio navegador: fica acima de tudo e fecha
 * com o Esc ou com um toque fora, e esse toque ainda vale para o que estiver embaixo.
 */
export function Flutua({ rotulo, ancora, porCima = false, aoFechar, children }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const cancelou = useRef(false);
  useLayoutEffect(() => {
    const c = caixa.current!;
    c.showPopover();
    function lugar() {
      const a = ancora.getBoundingClientRect();
      const [largura, altura] = [c.offsetWidth, c.offsetHeight];
      const embaixo = porCima ? a.top : a.bottom + 4;
      // Se não cabe embaixo, sobe; e nunca passa da beira da tela.
      const topo = embaixo + altura <= innerHeight - 8 ? embaixo : Math.max(8, (porCima ? a.bottom : a.top - 4) - altura);
      c.style.top = `${topo}px`;
      c.style.left = `${Math.max(8, Math.min(a.left, document.documentElement.clientWidth - largura - 8))}px`;
      c.style.setProperty('--ancora', `${a.width}px`);
    }
    lugar();
    lugar(); // de novo: a largura depende da do botão
    c.querySelector<HTMLElement>('[data-foco-inicial], input, select, [aria-pressed="true"], button')?.focus();
    const tamanho = new ResizeObserver(lugar);
    tamanho.observe(c);
    addEventListener('scroll', lugar, { capture: true, passive: true });
    addEventListener('resize', lugar);
    return () => { tamanho.disconnect(); removeEventListener('scroll', lugar, true); removeEventListener('resize', lugar); };
  }, [ancora, porCima]);
  return (
    <div ref={caixa} popover="auto" role="dialog" aria-label={rotulo} className={estilos.caixa}
      onKeyDown={(e) => { if (e.key === 'Escape') cancelou.current = true; }}
      onBeforeToggle={(e) => {
        if (e.newState !== 'closed') return;
        // Só se o foco estava aqui dentro: quem tocou em outro lugar já o levou para lá.
        if (caixa.current!.contains(document.activeElement)) ancora.focus({ preventScroll: true });
        aoFechar(cancelou.current);
      }}>
      {children}
    </div>
  );
}
