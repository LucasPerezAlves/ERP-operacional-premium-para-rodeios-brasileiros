import { type ReactNode } from "react";
import { useAoAparecer } from "../../hooks/useAoAparecer";

/** Marcas de ferro: traço único, como as usadas no gado. */
const MARCAS = {
  porteira: "M28 34v150M172 34v150M28 66h144M28 102h144M28 138h144M36 146 164 58",
  ferradura:
    "M54 178C26 134 24 36 100 32C176 36 174 134 146 178M40 178h28M132 178h28M52 100h.1M148 100h.1M68 62h.1M132 62h.1",
  araucaria:
    "M100 188V44M34 40C54 72 146 72 166 40M20 76C48 112 152 112 180 76M44 116C66 142 134 142 156 116M76 188h48",
  cuia: "M56 74h88M66 76C16 108 32 184 100 184C168 184 184 108 134 76M112 72 142 22l28-6",
};

function Marca({
  desenho,
  href,
  externo = false,
  atraso,
  children,
}: {
  desenho: keyof typeof MARCAS;
  href: string;
  externo?: boolean;
  atraso: number;
  children: ReactNode;
}) {
  return (
    <li>
      <a
        href={href}
        {...(externo ? { target: "_blank", rel: "noreferrer" } : {})}
        className="marca-ferro flex touch-manipulation flex-col items-center gap-3 px-1 py-5 text-center font-display text-[17px] leading-tight text-ferro focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-wood-950 md:px-2 md:py-7 md:text-xl"
      >
        <svg
          viewBox="0 0 200 200"
          aria-hidden
          className="h-[104px] w-[104px] md:h-[138px] md:w-[138px]"
          style={{ animationDelay: `${atraso}s` }}
        >
          <path d={MARCAS[desenho]} />
        </svg>
        {children}
      </a>
    </li>
  );
}

/**
 * Atalhos do site queimados numa tábua clara. "Como chegar" só entra quando
 * o próximo evento tem endereço ou cidade cadastrados.
 */
export default function FaixaMarcas({
  temEventos,
  comoChegar,
}: {
  temEventos: boolean;
  comoChegar: string | null;
}) {
  const { ref, apareceu } = useAoAparecer<HTMLElement>();

  return (
    <nav
      ref={ref}
      aria-label="Atalhos"
      className="relative z-10 border-y-[6px] border-wood-800 bg-tabua bg-[length:1600px_420px] bg-center"
    >
      <ul
        className={`mx-auto grid max-w-[1160px] grid-cols-2 px-2 md:px-10 ${
          comoChegar ? "md:grid-cols-4" : "md:grid-cols-3"
        } ${apareceu ? "marca-queima" : ""}`}
      >
        <Marca desenho="porteira" href="#eventos" atraso={0}>
          Próximos eventos
        </Marca>
        <Marca desenho="ferradura" href={temEventos ? "#agenda" : "#eventos"} atraso={0.18}>
          Agenda completa
        </Marca>
        {comoChegar && (
          <Marca desenho="araucaria" href={comoChegar} externo atraso={0.36}>
            Como chegar
          </Marca>
        )}
        <Marca desenho="cuia" href="#sobre" atraso={0.54}>
          Quem somos
        </Marca>
      </ul>
    </nav>
  );
}
