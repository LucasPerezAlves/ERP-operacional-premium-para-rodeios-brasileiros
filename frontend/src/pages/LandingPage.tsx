import { useEffect } from "react";
import LandingHeader from "../components/landing/LandingHeader";
import LandingHero from "../components/landing/LandingHero";
import FaixaMarcas from "../components/landing/FaixaMarcas";
import CarrosselEventos from "../components/landing/CarrosselEventos";
import AgendaEventos from "../components/landing/AgendaEventos";
import SecaoInstitucional from "../components/landing/SecaoInstitucional";
import LandingFooter from "../components/landing/LandingFooter";
import { useEventosPublicos } from "../hooks/useEventosPublicos";
import { usePorteiraDoDia } from "../components/ui/Porteira";
import { Carregando } from "../components/ui/interacoes";
import Alerta from "../components/ui/Alerta";
import { linkComoChegar, proximoEvento } from "../lib/eventoPublico";

/**
 * Landing Page pública (Módulo 4), na direção visual Porteira. Sem lógica
 * própria de eventos — consome só os publicados pelo Admin. A porteira abre
 * uma vez por dia; quem volta no mesmo dia já encontra a cancha aberta.
 */
export default function LandingPage() {
  const { eventos, carregando, erro } = useEventosPublicos();
  const abrirPorteira = usePorteiraDoDia();
  const proximo = proximoEvento(eventos);
  const temEventos = eventos.length > 0;

  // Quem chega por "/#agenda" vindo de outra página: a seção só existe
  // depois que os eventos carregam, então a rolagem espera por eles.
  useEffect(() => {
    if (carregando || !window.location.hash) return;
    const alvo = document.getElementById(window.location.hash.slice(1));
    if (!alvo) return;
    alvo.scrollIntoView();

    // As fontes chegam depois e mudam a altura da página: realinha uma vez,
    // a não ser que a pessoa já tenha começado a rolar.
    const cancelamento = new AbortController();
    const cancelar = () => cancelamento.abort();
    for (const gesto of ["wheel", "touchstart", "pointerdown", "keydown"]) {
      window.addEventListener(gesto, cancelar, { passive: true, signal: cancelamento.signal });
    }
    document.fonts.ready.then(() => {
      if (!cancelamento.signal.aborted) alvo.scrollIntoView();
      cancelar();
    });
    return cancelar;
  }, [carregando]);

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-arena-950 font-sans text-leather-200">
      <LandingHeader balanca={abrirPorteira} />
      <main>
        <LandingHero evento={proximo} carregando={carregando || Boolean(erro)} abrirPorteira={abrirPorteira} />
        <FaixaMarcas temEventos={temEventos} comoChegar={proximo && linkComoChegar(proximo)} />

        <section
          id="eventos"
          className="relative overflow-hidden bg-parede bg-[length:1600px_1000px] py-14 md:pb-20 md:pt-[76px]"
        >
          <div
            aria-hidden
            className="absolute inset-0 bg-[linear-gradient(#0c0906e6,#0c090666_30%,#0c0906f2)]"
          />
          {temEventos && (
            <div
              aria-hidden
              className="refletor -top-8 left-1/2 h-[620px] w-[520px] -translate-x-1/2 !opacity-[0.17] md:h-[860px] md:w-[980px]"
            />
          )}
          {/* Sem agenda na página, "/#agenda" ainda precisa de um destino */}
          {!temEventos && <span id="agenda" aria-hidden className="absolute top-0" />}
          <h2 className="relative text-center font-display text-[31px] leading-tight text-gold-300 md:text-[42px]">
            Próximos eventos
          </h2>
          {erro ? (
            <div className="relative mx-auto mt-6 max-w-2xl px-5">
              <Alerta tipo="erro">{erro}</Alerta>
            </div>
          ) : carregando ? (
            <div className="relative">
              <Carregando rotulo="Carregando eventos..." />
            </div>
          ) : temEventos ? (
            <CarrosselEventos eventos={eventos} />
          ) : (
            <p className="relative mx-auto mt-4 max-w-[520px] px-5 text-center text-lg leading-relaxed text-lona-100">
              Nenhuma data marcada agora. A porteira abre de novo quando o próximo evento for publicado.
            </p>
          )}
        </section>

        {temEventos && <AgendaEventos eventos={eventos} />}
        <SecaoInstitucional />
      </main>
      <LandingFooter />
    </div>
  );
}
