import { Link } from "react-router-dom";
import type { EventoPublico } from "../../hooks/useEventosPublicos";
import { cidadeDoEvento, contagemDoEvento, periodoDoEvento } from "../../lib/eventoPublico";
import Porteira from "../ui/Porteira";

/** Poeira no facho: [left %, bottom px, atraso s]. */
const POEIRA: Array<[number, number, number]> = [
  [50, 90, 1],
  [57, 150, 3.2],
  [63, 80, 5],
  [70, 170, 7],
  [77, 110, 2],
  [84, 190, 4.4],
  [90, 90, 6],
];

/**
 * Abertura do site: a porteira se abre para a cancha acesa e mostra o
 * próximo evento. Texto e botão são HTML (o antigo banner era uma imagem
 * com texto embutido, ilegível no celular e com botão falso).
 */
export default function LandingHero({
  evento,
  carregando,
  abrirPorteira,
}: {
  evento: EventoPublico | null;
  /** Ainda sem resposta (ou com falha): não afirmar que não há data. */
  carregando: boolean;
  abrirPorteira: boolean;
}) {
  return (
    <section className="relative h-[720px] overflow-hidden bg-arena-950 md:h-[740px]">
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(130%_50%_at_60%_52%,#7a4a1f_0,#3a2110_40%,#120b06_80%,#0c0906_100%)] md:bg-[radial-gradient(90%_70%_at_66%_78%,#7a4a1f_0,#3a2110_38%,#120b06_72%,#0c0906_100%)]"
      />
      <div
        aria-hidden
        className="refletor refletor-acende -left-[20%] -top-10 h-[820px] w-[480px] -rotate-[14deg] md:left-[30%] md:w-[760px]"
      />
      <div
        aria-hidden
        className="refletor refletor-acende -right-1/2 -top-10 h-[820px] w-[480px] rotate-[20deg] md:-right-[14%] md:w-[760px]"
      />
      <img
        src="/images/porteira/lacador.webp"
        alt="Laçador a cavalo na cancha"
        className="absolute -right-[60px] bottom-[248px] w-[470px] max-w-none md:bottom-[18px] md:right-[max(-60px,calc(50%-640px))] md:w-[560px] lg:w-[680px]"
      />
      {POEIRA.map(([left, bottom, atraso]) => (
        <i
          key={left}
          aria-hidden
          className="poeira"
          style={{ left: `${left}%`, bottom, animationDelay: `-${atraso}s` }}
        />
      ))}
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[400px] bg-[linear-gradient(#0c090600,#0c0906cc_34%,#0c0906_70%)] md:h-[200px] md:opacity-70"
      />

      <div className="relative mx-auto h-full max-w-[1240px]">
        <div className="absolute inset-x-5 bottom-9 md:inset-x-10 md:bottom-20 md:max-w-[560px]">
          {evento ? (
            <>
              <h1 className="font-display text-[34px] leading-[1.12] text-gold-200 [text-wrap:balance] md:text-5xl lg:text-[56px]">
                <span className="block text-[0.62em] leading-snug text-lona-50">
                  {contagemDoEvento(evento)}
                </span>
                {evento.nome}
              </h1>
              <p className="mt-3 max-w-[460px] text-[17px] leading-relaxed text-lona-100 md:text-[19px]">
                {periodoDoEvento(evento)}
                {cidadeDoEvento(evento) && `, em ${cidadeDoEvento(evento)}`}.{" "}
                {evento.descricaoCurta}
              </p>
              <Link
                to={`/eventos/${evento.slug}`}
                className="btn-skeuo mt-5 inline-flex min-h-[52px] items-center rounded-lg bg-gold-400 px-7 text-lg font-bold text-wood-950 hover:bg-gold-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/50"
              >
                Ver o evento
              </Link>
            </>
          ) : (
            <>
              <h1 className="font-display text-[34px] leading-[1.12] text-gold-200 [text-wrap:balance] md:text-[56px]">
                {carregando ? "Velho Promoções" : "A cancha está sendo preparada"}
              </h1>
              <p className="mt-3 max-w-[460px] text-[17px] leading-relaxed text-lona-100 md:text-[19px]">
                {carregando
                  ? "Rodeios e eventos de tradição gaúcha."
                  : "Ainda não há data publicada. Quando sair, ela aparece aqui."}
              </p>
            </>
          )}
        </div>
      </div>

      {abrirPorteira && <Porteira abrindo className="z-20" />}
    </section>
  );
}
