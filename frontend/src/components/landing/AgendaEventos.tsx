import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { EventoPublico } from "../../hooks/useEventosPublicos";
import { useAoAparecer } from "../../hooks/useAoAparecer";
import { contagemDoEvento, diasDoEvento, mesDoEvento, ondeDoEvento } from "../../lib/eventoPublico";
import FiltroArea from "../ui/FiltroArea";

const VEIOS = ["", "tabua-2", "tabua-3", "tabua-4", "tabua-5"];

/** Todas as datas, uma tábua por evento, com filtro por estado. */
export default function AgendaEventos({ eventos }: { eventos: EventoPublico[] }) {
  const { ref, apareceu } = useAoAparecer<HTMLUListElement>();
  const [uf, setUf] = useState<string | null>(null);

  const estados = useMemo(
    () => [...new Set(eventos.map((e) => e.estado).filter((e): e is string => Boolean(e)))],
    [eventos],
  );
  const visiveis = uf ? eventos.filter((e) => e.estado === uf) : eventos;

  return (
    <section id="agenda" className="bg-arena-900 py-14 md:py-20">
      <div className="mx-auto max-w-[1160px] px-5 md:px-10">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <h2 className="font-display text-[31px] leading-tight text-gold-300 md:text-[42px]">Agenda</h2>
          {estados.length > 1 && (
            <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-2">
              <FiltroArea rotulo="Todos" ativo={uf === null} onClick={() => setUf(null)} />
              {estados.map((estado) => (
                <FiltroArea key={estado} rotulo={estado} ativo={uf === estado} onClick={() => setUf(estado)} />
              ))}
            </div>
          )}
        </div>

        <ul ref={ref} className="mt-8 grid gap-3.5">
          {visiveis.map((evento, indice) => (
            <li key={evento.slug}>
              <Link
                to={`/eventos/${evento.slug}`}
                className={`tabua pregos ${VEIOS[indice % VEIOS.length]} grid origin-top items-center gap-x-7 gap-y-1 px-8 py-5 transition-transform duration-200 ease-couro hover:translate-x-1.5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/50 md:grid-cols-[200px_1fr_auto] md:py-[22px] ${
                  apareceu ? "animate-tabua-cai" : ""
                }`}
                style={{ animationDelay: `${Math.min(indice, 6) * 90}ms` }}
              >
                <span className="font-display text-[23px] leading-tight text-gold-200 md:text-[27px]">
                  {diasDoEvento(evento)}
                  <span className="ml-2 font-sans text-base font-semibold text-lona-100 md:ml-0 md:block">
                    de {mesDoEvento(evento)}
                  </span>
                </span>
                <span>
                  <span className="block font-display text-[19px] leading-tight text-lona-50 md:text-[22px]">
                    {evento.nome}
                  </span>
                  <span className="mt-1 block text-lona-100">{ondeDoEvento(evento)}</span>
                </span>
                <span className="font-bold text-gold-200">{contagemDoEvento(evento)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
