import { useState } from "react";
import type { EventoPublico } from "../../hooks/useEventosPublicos";
import { cartazDoEvento, ondeDoEvento, periodoDoEvento } from "../../lib/eventoPublico";

/**
 * Cartaz do evento na proporção em que foi enviado (nunca cortado). Sem
 * imagem cadastrada, ou com URL quebrada, vira um cartaz tipográfico em
 * madeira com os dados do próprio evento.
 */
export default function Cartaz({
  evento,
  className = "",
}: {
  evento: EventoPublico;
  className?: string;
}) {
  const url = cartazDoEvento(evento);
  const [quebrou, setQuebrou] = useState(false);

  if (url && !quebrou) {
    return (
      <img
        src={url}
        alt={`Cartaz: ${evento.nome}`}
        draggable={false}
        onError={() => setQuebrou(true)}
        className={`block w-auto max-w-full select-none ${className}`}
      />
    );
  }

  return (
    <span
      className={`flex aspect-[3/4] flex-col justify-between bg-madeira bg-[length:1600px_1000px] p-[8%] pt-[14%] text-left ${className}`}
    >
      <span className="block font-display text-[26px] leading-[1.1] text-gold-200 [text-wrap:balance] md:text-[34px]">
        {evento.nome}
      </span>
      <span className="block text-base font-semibold leading-snug text-lona-50 md:text-lg">
        {periodoDoEvento(evento)}
        <span className="block font-medium text-lona-100">{ondeDoEvento(evento)}</span>
      </span>
    </span>
  );
}
