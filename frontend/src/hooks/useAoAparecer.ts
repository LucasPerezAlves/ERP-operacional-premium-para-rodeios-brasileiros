import { useEffect, useRef, useState } from "react";

/** true a partir do momento em que o elemento entra na tela (dispara 1x). */
export function useAoAparecer<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [apareceu, setApareceu] = useState(false);

  useEffect(() => {
    const elemento = ref.current;
    if (!elemento || !("IntersectionObserver" in window)) return;
    const observador = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((entrada) => entrada.isIntersecting)) {
          setApareceu(true);
          observador.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    observador.observe(elemento);
    return () => observador.disconnect();
  }, []);

  return { ref, apareceu };
}
