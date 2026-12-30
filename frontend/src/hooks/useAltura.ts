import { useCallback, useRef, useState } from "react";

/**
 * Altura real de um elemento, acompanhando quebra de linha e redimensionamento
 * (0 enquanto ele não está na tela). Usado para abrir espaço sob o SOS fixo.
 */
export function useAltura<T extends HTMLElement>() {
  const [altura, setAltura] = useState(0);
  const observador = useRef<ResizeObserver | null>(null);

  const ref = useCallback((elemento: T | null) => {
    observador.current?.disconnect();
    if (!elemento) {
      setAltura(0);
      return;
    }
    const medir = () => setAltura(elemento.offsetHeight);
    medir();
    observador.current = new ResizeObserver(medir);
    observador.current.observe(elemento);
  }, []);

  return { ref, altura };
}
