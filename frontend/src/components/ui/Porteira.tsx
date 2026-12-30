import { useEffect, useState } from "react";

const VARAS = [5, 24, 43, 62, 81];
const CHAVE_PAINEL = "porteira-entrada";
const CHAVE_SITE = "porteira-dia";

function Folha({ lado }: { lado: "esq" | "dir" }) {
  return (
    <div className={`porteira-folha ${lado === "esq" ? "porteira-esq" : "porteira-dir"}`}>
      {VARAS.map((topo, indice) => (
        <span
          key={topo}
          className="porteira-vara"
          style={{ top: `${topo}%`, backgroundPosition: `${-indice * 90}px ${-indice * 143}px` }}
        />
      ))}
      <span
        className="porteira-travessa"
        style={{ transform: `rotate(${lado === "esq" ? -46 : 46}deg)` }}
      />
      <span className="porteira-mourao left-0" />
      <span className="porteira-mourao right-0" />
    </div>
  );
}

/** As duas folhas da porteira. Puramente decorativa: nunca recebe clique. */
export default function Porteira({
  abrindo = false,
  className = "",
}: {
  abrindo?: boolean;
  className?: string;
}) {
  return (
    <div aria-hidden className={`porteira ${abrindo ? "porteira-abrindo" : ""} ${className}`}>
      <Folha lado="esq" />
      <Folha lado="dir" />
    </div>
  );
}

/** Chamada no login bem-sucedido: a próxima tela do painel abre a porteira. */
export function prepararPorteira() {
  try {
    sessionStorage.setItem(CHAVE_PAINEL, "1");
  } catch {
    // armazenamento bloqueado: só perde a animação
  }
}

function lerSessao(): boolean {
  try {
    return sessionStorage.getItem(CHAVE_PAINEL) === "1";
  } catch {
    return false;
  }
}

/**
 * Transição de entrada do painel: aparece uma única vez, logo depois do
 * login. Fica por cima sem bloquear nada (pointer-events: none).
 */
export function PorteiraDoPainel() {
  const [visivel, setVisivel] = useState(lerSessao);

  useEffect(() => {
    if (!visivel) return;
    // Consome o aviso já na montagem: um F5 no meio da abertura não repete.
    try {
      sessionStorage.removeItem(CHAVE_PAINEL);
    } catch {
      // idem
    }
    const timer = setTimeout(() => setVisivel(false), 1400);
    return () => clearTimeout(timer);
  }, [visivel]);

  if (!visivel) return null;
  return <Porteira abrindo className="!fixed z-[70] [--abre:0.95s]" />;
}

/** true na primeira visita do dia ao site público (quem volta não espera). */
export function usePorteiraDoDia(): boolean {
  const [mostrar] = useState(() => {
    try {
      return localStorage.getItem(CHAVE_SITE) !== new Date().toDateString();
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_SITE, new Date().toDateString());
    } catch {
      // idem
    }
  }, []);

  return mostrar;
}
