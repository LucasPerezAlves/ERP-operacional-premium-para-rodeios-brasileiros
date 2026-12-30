import { type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useEventoPublico } from "../hooks/useEventosPublicos";
import { Carregando } from "../components/ui/interacoes";
import Alerta from "../components/ui/Alerta";
import LandingHeader from "../components/landing/LandingHeader";
import LandingFooter from "../components/landing/LandingFooter";
import Cartaz from "../components/landing/Cartaz";
import { SetaEsquerdaIcon } from "../components/icons";
import {
  contagemDoEvento,
  linkComoChegar,
  ondeDoEvento,
  periodoDoEvento,
} from "../lib/eventoPublico";

/**
 * Detalhe público do evento: cartaz pregado na parede do galpão, na
 * proporção original, e as informações ao lado. 404/não-publicado
 * nunca vaza detalhe técnico — só uma mensagem amigável.
 */
function VoltarAoInicio() {
  return (
    <Link
      to="/"
      className="mt-6 inline-flex min-h-11 items-center gap-2 font-semibold text-gold-300 hover:text-gold-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/40"
    >
      <SetaEsquerdaIcon className="h-4 w-4" />
      Todos os eventos
    </Link>
  );
}

function Dado({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-lona-100">{rotulo}</dt>
      <dd className="mt-0.5 font-bold text-lona-50">{children}</dd>
    </div>
  );
}

export default function EventoDetalhe() {
  const { slug } = useParams<{ slug: string }>();
  const { evento, carregando, naoEncontrado, erro } = useEventoPublico(slug);
  const comoChegar = evento && linkComoChegar(evento);
  const temDados =
    evento &&
    (evento.horarioAbertura || evento.capacidade !== null || evento.endereco || evento.organizador);

  return (
    <div className="relative flex min-h-dvh flex-col overflow-x-clip bg-arena-950 font-sans text-leather-200">
      <LandingHeader />

      <main className="relative flex-1 bg-parede bg-[length:1600px_1000px] pb-16 pt-32 md:pb-24 md:pt-52">
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(#0c0906d9,#0c090680_40%,#0c0906f2)]" />

        <div className="relative mx-auto max-w-[1160px] px-5 md:px-10">
          {carregando && <Carregando rotulo="Carregando evento..." />}

          {!carregando && naoEncontrado && (
            <div className="mx-auto max-w-2xl text-center">
              <h1 className="font-display text-3xl leading-tight text-gold-300">
                Evento não encontrado ou não está mais disponível.
              </h1>
              <VoltarAoInicio />
            </div>
          )}

          {!carregando && !naoEncontrado && erro && (
            <div className="mx-auto max-w-2xl">
              <Alerta tipo="erro">{erro}</Alerta>
              <VoltarAoInicio />
            </div>
          )}

          {!carregando && evento && (
            <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-14">
              <div className="relative">
                <div
                  aria-hidden
                  className="refletor -top-24 left-1/2 h-[640px] w-[130%] -translate-x-1/2 !opacity-20"
                />
                <div className="relative mx-auto w-fit shadow-arena">
                  <Cartaz evento={evento} className="max-h-[640px]" />
                  <span
                    aria-hidden
                    className="absolute left-1/2 top-2.5 -ml-[7px] h-3.5 w-3.5 rounded-full bg-steel-200 shadow-[inset_-2px_-3px_0_#676c68,0_3px_3px_#0008]"
                  />
                </div>
              </div>

              <div>
                <p className="font-display text-xl text-lona-50">{contagemDoEvento(evento)}</p>
                <h1 className="mt-1 font-display text-[34px] leading-[1.12] text-gold-200 [text-wrap:balance] md:text-5xl">
                  {evento.nome}
                </h1>
                <p className="mt-4 text-lg leading-relaxed text-lona-100">
                  {periodoDoEvento(evento)}
                  <br />
                  {ondeDoEvento(evento)}
                </p>

                {temDados && (
                  <dl className="tabua mt-7 grid grid-cols-2 gap-x-6 gap-y-4 px-6 py-5">
                    {evento.horarioAbertura && (
                      <Dado rotulo="Portões abrem">{evento.horarioAbertura.slice(0, 5)}</Dado>
                    )}
                    {evento.capacidade !== null && (
                      <Dado rotulo="Capacidade">{evento.capacidade.toLocaleString("pt-BR")} pessoas</Dado>
                    )}
                    {evento.endereco && <Dado rotulo="Endereço">{evento.endereco}</Dado>}
                    {evento.organizador && <Dado rotulo="Organização">{evento.organizador}</Dado>}
                  </dl>
                )}

                {comoChegar && (
                  <a
                    href={comoChegar}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-skeuo mt-7 inline-flex min-h-[52px] items-center rounded-lg bg-gold-400 px-7 text-lg font-bold text-wood-950 hover:bg-gold-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/50"
                  >
                    Como chegar
                  </a>
                )}

                {(evento.descricaoCompleta || evento.descricaoCurta) && (
                  <p className="mt-7 whitespace-pre-line text-[17px] leading-relaxed text-leather-200">
                    {evento.descricaoCompleta || evento.descricaoCurta}
                  </p>
                )}
                <VoltarAoInicio />
              </div>
            </div>
          )}
        </div>
      </main>

      <LandingFooter />
    </div>
  );
}
