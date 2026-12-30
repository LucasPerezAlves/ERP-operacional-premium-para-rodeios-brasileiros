import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { EventoPublico } from "../../hooks/useEventosPublicos";
import { ondeDoEvento, periodoDoEvento } from "../../lib/eventoPublico";
import { SetaDireitaIcon, SetaEsquerdaIcon } from "../icons";
import Cartaz from "./Cartaz";

const TROCA_MS = 7000;
const ARRASTE_MIN_PX = 40;

const CONTROLE =
  "grid h-12 w-12 touch-manipulation place-items-center border-2 border-leather-500 text-gold-200 transition-colors duration-200 hover:border-gold-400 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/40";

/** Distância até o centro; com 3+ cartazes dá a volta pelo lado mais curto. */
function deslocamento(indice: number, atual: number, total: number): number {
  let d = indice - atual;
  if (total > 2) {
    if (d > total / 2) d -= total;
    if (d < -total / 2) d += total;
  }
  return d;
}

function posicao(d: number) {
  const distancia = Math.abs(d);
  const lado = Math.sign(d);
  if (distancia === 0) return { transform: "translate3d(0,0,0) rotateY(0deg)", sombra: 0, opacity: 1 };
  return {
    transform: `translate3d(${lado * (distancia === 1 ? 62 : 104)}%,0,${
      distancia === 1 ? -240 : -420
    }px) rotateY(${-lado * 26}deg)`,
    sombra: distancia === 1 ? 0.55 : 0.78,
    opacity: distancia > 2 ? 0 : 1,
  };
}

/**
 * Cartazes pregados na parede do galpão, com o refletor só no central.
 * Troca sozinho a cada 7s até a pessoa mexer (ou pausar); arrasta no toque;
 * setas no teclado. Com 1 evento não há controles; com 2 não dá a volta.
 */
export default function CarrosselEventos({ eventos }: { eventos: EventoPublico[] }) {
  const navigate = useNavigate();
  const total = eventos.length;
  const [atual, setAtual] = useState(0);
  const [trocas, setTrocas] = useState(0);
  const [automatico, setAutomatico] = useState(true);
  const mouseEmCima = useRef(false);
  const inicioArraste = useRef<number | null>(null);
  const arrastou = useRef(false);

  const irPara = useCallback(
    (indice: number) => {
      setAtual(((indice % total) + total) % total);
      setTrocas((n) => n + 1);
    },
    [total],
  );

  function irComAMao(indice: number) {
    setAutomatico(false);
    irPara(indice);
  }

  useEffect(() => {
    if (!automatico || total < 2) return;
    const calmo = window.matchMedia("(prefers-reduced-motion: reduce)");
    const timer = setInterval(() => {
      if (calmo.matches || document.hidden || mouseEmCima.current) return;
      irPara(atual + 1);
    }, TROCA_MS);
    return () => clearInterval(timer);
  }, [automatico, total, atual, irPara]);

  const evento = eventos[Math.min(atual, total - 1)];

  function aoTeclar(e: KeyboardEvent) {
    if (total < 2) return;
    if (e.key === "ArrowRight") irComAMao(atual + 1);
    if (e.key === "ArrowLeft") irComAMao(atual - 1);
  }

  function soltar(x: number) {
    if (inicioArraste.current === null || total < 2) return;
    const andou = x - inicioArraste.current;
    inicioArraste.current = null;
    if (Math.abs(andou) < ARRASTE_MIN_PX) return;
    arrastou.current = true;
    setTimeout(() => (arrastou.current = false), 60);
    irComAMao(atual + (andou < 0 ? 1 : -1));
  }

  return (
    <div>
      <div
        role="group"
        aria-roledescription="carrossel"
        aria-label="Cartazes dos próximos eventos"
        className="relative mt-7 h-[400px] cursor-grab touch-pan-y select-none [perspective:1300px] md:h-[540px]"
        onKeyDown={aoTeclar}
        onPointerEnter={(e) => (mouseEmCima.current = e.pointerType === "mouse")}
        onPointerLeave={() => (mouseEmCima.current = false)}
        onPointerDown={(e) => {
          inicioArraste.current = e.clientX;
          arrastou.current = false;
        }}
        onPointerUp={(e) => soltar(e.clientX)}
        onPointerCancel={() => (inicioArraste.current = null)}
      >
        {eventos.map((item, indice) => {
          const d = deslocamento(indice, atual, total);
          const p = posicao(d);
          const central = d === 0;
          return (
            <button
              key={item.slug}
              type="button"
              tabIndex={Math.abs(d) > 1 ? -1 : 0}
              aria-label={central ? `Ver ${item.nome}` : `Trazer para o centro: ${item.nome}`}
              onClick={() => {
                if (arrastou.current) return;
                if (central) navigate(`/eventos/${item.slug}`);
                else irComAMao(indice);
              }}
              className="pointer-events-none absolute left-1/2 top-0 -ml-[145px] flex h-[386px] w-[290px] items-start justify-center transition-[transform,opacity] duration-[600ms] ease-couro focus-visible:outline-none motion-reduce:transition-none md:-ml-[310px] md:h-[520px] md:w-[620px] [&:focus-visible>span]:ring-4 [&:focus-visible>span]:ring-gold-400"
              style={{ transform: p.transform, opacity: p.opacity, zIndex: 20 - Math.abs(d) * 2 }}
            >
              <span className={`relative block max-w-full shadow-arena ${p.opacity ? "pointer-events-auto" : ""}`}>
                <Cartaz evento={item} className="max-h-[386px] md:max-h-[520px]" />
                {/* prego */}
                <span
                  aria-hidden
                  className="absolute left-1/2 top-2.5 -ml-[7px] h-3.5 w-3.5 rounded-full bg-steel-200 shadow-[inset_-2px_-3px_0_#676c68,0_3px_3px_#0008]"
                />
                <span
                  aria-hidden
                  className={`absolute inset-0 bg-arena-950 transition-opacity duration-500 motion-reduce:transition-none ${
                    central && trocas > 0
                      ? trocas % 2
                        ? "cartaz-acende-a"
                        : "cartaz-acende-b"
                      : ""
                  }`}
                  style={{ opacity: p.sombra }}
                />
              </span>
            </button>
          );
        })}
      </div>

      <div className="relative mx-auto mt-5 max-w-[820px] px-5 text-center">
        <h3 className="font-display text-2xl leading-tight text-gold-300 [text-wrap:balance] md:text-[31px]">
          {evento.nome}
        </h3>
        <p className="mt-2 text-[17px] leading-relaxed text-lona-100 md:text-lg">
          {periodoDoEvento(evento)}
          <br />
          {ondeDoEvento(evento)}
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-5">
          <Link
            to={`/eventos/${evento.slug}`}
            className="btn-skeuo inline-flex min-h-[52px] items-center rounded-lg bg-gold-400 px-7 text-lg font-bold text-wood-950 hover:bg-gold-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/50"
          >
            Ver o evento
          </Link>
          {total > 1 && (
            <div className="flex items-center gap-2.5">
              <button type="button" aria-label="Cartaz anterior" className={CONTROLE} onClick={() => irComAMao(atual - 1)}>
                <SetaEsquerdaIcon className="h-5 w-5" />
              </button>
              <span className="num-tabular min-w-[58px] text-lona-100" aria-live={automatico ? "off" : "polite"}>
                {atual + 1} de {total}
              </span>
              <button type="button" aria-label="Próximo cartaz" className={CONTROLE} onClick={() => irComAMao(atual + 1)}>
                <SetaDireitaIcon className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label={automatico ? "Pausar a troca automática" : "Ligar a troca automática"}
                className={CONTROLE}
                onClick={() => setAutomatico((ligado) => !ligado)}
              >
                <svg viewBox="0 0 24 24" aria-hidden className="h-5 w-5 fill-none stroke-current stroke-[2.6]">
                  <path d={automatico ? "M8 5v14M16 5v14" : "M8 5l11 7-11 7z"} />
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
