import { useEffect, useState } from "react";
import OperadorCard from "../components/equipe/OperadorCard";
import FecharCaixaModal from "../components/equipe/FecharCaixaModal";
import SangriaModal from "../components/equipe/SangriaModal";
import EditarLimitesModal from "../components/equipe/EditarLimitesModal";
import ValoresHoraModal from "../components/equipe/ValoresHoraModal";
import AdicionarEquipeModal, {
  type DadosAdicionarEquipe,
} from "../components/equipe/AdicionarEquipeModal";
import {
  useGerenciamentoEquipe,
  type DadosFechamento,
  type DadosLimites,
  type Operador,
} from "../hooks/useGerenciamentoEquipe";
import { useEventos } from "../hooks/useEventos";
import { CifraoIcon, LivroCaixaIcon, SearchIcon } from "../components/icons";
import Alerta from "../components/ui/Alerta";
import Avatar from "../components/ui/Avatar";
import Botao from "../components/ui/Botao";
import Modal from "../components/ui/Modal";
import { Carregando, MaloteSangria } from "../components/ui/interacoes";
import FiltroArea from "../components/ui/FiltroArea";
import SeloNumerario from "../components/ui/SeloNumerario";
import { formatarCentavos, reaisParaCentavos } from "../lib/moeda";
import { formatarDuracao } from "../lib/tempo";
import { adicionarAEquipe, ApiError, type CaixaApi, type SangriaApi } from "../lib/api";
import { tocarErro, tocarSucesso } from "../lib/sons";

/**
 * Recolhimento Recomendado (Master Admin backlog, item 1 revisado): caixas
 * em ATENCAO/CRITICO ficam sempre visíveis no topo, independente de busca
 * ou filtro — a gerência nunca bloqueia venda, mas decide quando recolher.
 */
function PainelRecolhimento({
  operadores,
  registrandoSangriaId,
  onRegistrarSangria,
}: {
  operadores: Operador[];
  registrandoSangriaId: string | null;
  onRegistrarSangria: (operador: Operador) => void;
}) {
  if (operadores.length === 0) return null;

  return (
    <section className="mt-6 quadro rounded-xl border-gold-500/40 p-5">
      <h3 className="font-display text-xl text-gold-300">Recolhimento recomendado</h3>
      <p className="mt-1 text-sm text-leather-300">
        Numerário elevado ou crítico nestes caixas — a venda continua liberada normalmente.
      </p>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {operadores.map((operador) => (
          <div
            key={operador.id}
            className="flex flex-col gap-3 rounded-lg border border-leather-600/40 bg-arena-800 p-4"
          >
            <div className="flex items-center gap-3">
              <Avatar nome={operador.nome} fotoUrl={operador.fotoUrl} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-leather-200">{operador.nome}</p>
                <p className="truncate text-xs text-steel-400">
                  {operador.areaTrabalho || "Área não informada"}
                </p>
              </div>
            </div>
            <p className="num-tabular text-2xl font-bold text-gold-200">
              {formatarCentavos(operador.saldoAtualCentavos)}
            </p>
            <SeloNumerario nivel={operador.nivelAlerta} />
            <Botao
              variante="couro"
              tamanho="sm"
              className="w-full"
              carregando={registrandoSangriaId === operador.id}
              rotuloCarregando="Recolhendo..."
              onClick={() => onRegistrarSangria(operador)}
            >
              Registrar Sangria
            </Botao>
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Comprovante de Fechamento — primeira peça da linguagem de relatório:
 * moldura de rótulo de whisky, livro-caixa e a DIVERGÊNCIA (sobra/falta)
 * que a contagem física revelou contra o saldo derivado dos lançamentos.
 */
function ComprovanteFechamento({
  operador,
  caixa,
  onConcluir,
}: {
  operador: Operador;
  caixa: CaixaApi;
  onConcluir: () => void;
}) {
  const esperadoCentavos = reaisParaCentavos(caixa.saldoEmEspecie);
  const contadoCentavos = reaisParaCentavos(caixa.valorFinalConfirmado ?? 0);
  const divergenciaCentavos = reaisParaCentavos(caixa.divergencia ?? 0);

  return (
    <Modal titulo="Comprovante de fechamento" onFechar={onConcluir}>
      <div className="material-rotulo mt-4 rounded-xl bg-arena-900 p-6">
        <div className="flex items-center gap-3 border-b border-leather-600/30 pb-4">
          <LivroCaixaIcon className="h-6 w-6 text-gold-400" />
          <div>
            <p className="font-bold text-leather-200">{operador.nome}</p>
            <p className="text-xs text-steel-400">
              {operador.areaTrabalho || "Área não informada"}
            </p>
          </div>
        </div>

        <dl className="mt-4 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <dt className="text-sm text-leather-300">Esperado em espécie</dt>
            <dd className="num-tabular text-lg font-semibold text-leather-200">
              {formatarCentavos(esperadoCentavos)}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4">
            <dt className="text-sm text-leather-300">Contado pela gerência</dt>
            <dd className="num-tabular text-lg font-semibold text-leather-200">
              {formatarCentavos(contadoCentavos)}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-4 border-t-2 border-gold-500/40 pt-3">
            <dt className="text-sm font-semibold text-leather-200">Divergência</dt>
            {divergenciaCentavos === 0 ? (
              <dd className="text-lg font-bold text-gold-300">Conferido</dd>
            ) : divergenciaCentavos > 0 ? (
              <dd className="num-tabular text-lg font-bold text-campo-300">
                +{formatarCentavos(divergenciaCentavos)} de sobra
              </dd>
            ) : (
              <dd className="num-tabular text-lg font-bold text-rust-300">
                −{formatarCentavos(Math.abs(divergenciaCentavos))} de falta
              </dd>
            )}
          </div>

          {caixa.motivoFechamento && (
            <div className="border-t border-leather-600/30 pt-3">
              <dt className="text-xs text-steel-400">Motivo</dt>
              <dd className="mt-1 text-sm text-leather-300">{caixa.motivoFechamento}</dd>
            </div>
          )}
        </dl>
      </div>

      {caixa.dataFechamento && (
        <div className="material-rotulo mt-4 rounded-xl bg-arena-900 p-6">
          <p className="font-display text-lg text-gold-300">Resumo Operacional</p>
          <dl className="mt-3 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-sm text-leather-300">Entrada</dt>
              <dd className="num-tabular text-sm font-semibold text-leather-200">
                {new Date(caixa.dataAbertura).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-sm text-leather-300">Saída</dt>
              <dd className="num-tabular text-sm font-semibold text-leather-200">
                {new Date(caixa.dataFechamento).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
              </dd>
            </div>
            {caixa.minutosTrabalhados !== null && (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-sm text-leather-300">Horas</dt>
                <dd className="num-tabular text-sm font-semibold text-leather-200">
                  {formatarDuracao(caixa.minutosTrabalhados)}
                </dd>
              </div>
            )}

            <div className="flex items-center justify-between gap-4 border-t-2 border-gold-500/40 pt-3">
              <dt className="text-sm font-semibold text-leather-200">Valor devido</dt>
              {caixa.valorTotalCalculado === null ? (
                <dd className="text-sm text-steel-400">Valor/hora não configurado para esta área</dd>
              ) : (
                <dd className="num-tabular text-lg font-bold text-gold-300">
                  {formatarCentavos(reaisParaCentavos(caixa.valorTotalCalculado))}
                  <span className="ml-2 text-xs font-normal text-steel-400">
                    ({formatarCentavos(reaisParaCentavos(caixa.valorHoraAplicado ?? 0))}/h)
                  </span>
                </dd>
              )}
            </div>
          </dl>
        </div>
      )}

      <Botao variante="latao" tamanho="lg" className="mt-6 w-full" onClick={onConcluir}>
        Concluir
      </Botao>
    </Modal>
  );
}

/** Recibo de sangria: malote assentando + valor recolhido + saldo restante. */
function ComprovanteSangria({
  operador,
  sangria,
  onConcluir,
}: {
  operador: Operador;
  sangria: SangriaApi;
  onConcluir: () => void;
}) {
  return (
    <Modal titulo="Sangria registrada" onFechar={onConcluir}>
      <div className="mt-4 flex flex-col items-center gap-4 text-center">
        <p className="text-leather-300">
          Recolhido do caixa de <span className="font-bold text-leather-200">{operador.nome}</span>
        </p>
        <MaloteSangria valorCentavos={reaisParaCentavos(sangria.valor)} registrada />
        <p className="text-sm text-steel-400">
          Saldo restante em espécie: {formatarCentavos(reaisParaCentavos(sangria.saldoEmEspecie))}
        </p>
      </div>

      <Botao variante="latao" tamanho="lg" className="mt-6 w-full" onClick={onConcluir}>
        Concluir
      </Botao>
    </Modal>
  );
}

/**
 * Gerenciamento de Equipe (Admin): busca + filtro por área, grid de
 * operadores com ferradura de status, fechamento com conferência e
 * comprovante de divergência (regra inegociável nº 7).
 */
export default function GerenciamentoEquipe() {
  const { eventos, carregando: carregandoEventos } = useEventos();
  const [eventoId, setEventoId] = useState<string | null>(null);

  useEffect(() => {
    if (!eventoId && eventos.length > 0) {
      setEventoId(eventos[0].id);
    }
  }, [eventos, eventoId]);

  const {
    operadores,
    totalOperadores,
    operadoresParaRecolhimento,
    areasDisponiveis,
    carregando,
    erro,
    limparErro,
    busca,
    setBusca,
    areaSelecionada,
    setAreaSelecionada,
    fechandoId,
    handleFecharCaixa,
    registrandoSangriaId,
    handleRegistrarSangria,
    salvandoLimitesId,
    handleAtualizarLimites,
    decidindoId,
    handleAprovar,
    handleRecusar,
    recarregar,
  } = useGerenciamentoEquipe(eventoId);

  const [operadorParaFechar, setOperadorParaFechar] = useState<Operador | null>(null);
  const [comprovante, setComprovante] = useState<{ operador: Operador; caixa: CaixaApi } | null>(
    null,
  );
  const [operadorParaSangria, setOperadorParaSangria] = useState<Operador | null>(null);
  const [comprovanteSangria, setComprovanteSangria] = useState<{
    operador: Operador;
    sangria: SangriaApi;
  } | null>(null);
  const [operadorParaLimites, setOperadorParaLimites] = useState<Operador | null>(null);
  const [operadorParaRecusar, setOperadorParaRecusar] = useState<Operador | null>(null);
  const [mostrarValoresHora, setMostrarValoresHora] = useState(false);
  const [mostrarAdicionarEquipe, setMostrarAdicionarEquipe] = useState(false);
  const [adicionandoEquipe, setAdicionandoEquipe] = useState(false);
  const [erroAdicionarEquipe, setErroAdicionarEquipe] = useState<string | null>(null);

  async function confirmarFechamento(dados: DadosFechamento) {
    if (!operadorParaFechar) return;
    const caixaFechado = await handleFecharCaixa(operadorParaFechar.id, dados);
    if (caixaFechado) {
      setComprovante({ operador: operadorParaFechar, caixa: caixaFechado });
      setOperadorParaFechar(null);
    }
  }

  async function confirmarSangria(valorCentavos: number) {
    if (!operadorParaSangria) return;
    const sangria = await handleRegistrarSangria(operadorParaSangria.id, valorCentavos);
    if (sangria) {
      setComprovanteSangria({ operador: operadorParaSangria, sangria });
      setOperadorParaSangria(null);
    }
  }

  async function confirmarLimites(dados: DadosLimites) {
    if (!operadorParaLimites) return;
    const sucesso = await handleAtualizarLimites(operadorParaLimites.id, dados);
    if (sucesso) {
      setOperadorParaLimites(null);
    }
  }

  async function confirmarRecusa() {
    if (!operadorParaRecusar) return;
    await handleRecusar(operadorParaRecusar.id);
    // Fecha também quando falha: o motivo aparece no alerta da página.
    setOperadorParaRecusar(null);
  }

  async function confirmarAdicionarEquipe(dados: DadosAdicionarEquipe) {
    if (!eventoId) return;
    setAdicionandoEquipe(true);
    setErroAdicionarEquipe(null);
    try {
      await adicionarAEquipe(eventoId, dados);
      tocarSucesso();
      setMostrarAdicionarEquipe(false);
      await recarregar();
    } catch (excecao) {
      tocarErro();
      setErroAdicionarEquipe(
        excecao instanceof ApiError ? excecao.message : "Falha ao adicionar à equipe.",
      );
    } finally {
      setAdicionandoEquipe(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl text-gold-300 md:text-3xl">Equipe do evento</h1>
        <div className="flex flex-wrap items-center gap-3">
          {!carregando && (
            <p className="num-tabular text-sm text-steel-400">
              {operadores.length} de {totalOperadores} operador(es)
            </p>
          )}
          <select
            value={eventoId ?? ""}
            onChange={(e) => setEventoId(e.target.value || null)}
            disabled={carregandoEventos || eventos.length === 0}
            className="rounded-lg border border-leather-500/50 bg-wood-900 px-3 py-2 text-sm text-leather-200 outline-none [color-scheme:dark]"
          >
            {eventos.length === 0 && <option value="">Nenhum evento cadastrado</option>}
            {eventos.map((evento) => (
              <option key={evento.id} value={evento.id}>
                {evento.nome}
              </option>
            ))}
          </select>
          <Botao
            variante="latao"
            tamanho="sm"
            disabled={!eventoId}
            onClick={() => setMostrarAdicionarEquipe(true)}
          >
            Adicionar à Equipe
          </Botao>
          <Botao variante="couro" tamanho="sm" onClick={() => setMostrarValoresHora(true)}>
            <CifraoIcon className="h-4 w-4" />
            Valores
          </Botao>
        </div>
      </div>

      {erro && (
        <Alerta tipo="erro" className="mt-4" onDispensar={limparErro}>
          {erro}
        </Alerta>
      )}

      {erroAdicionarEquipe && (
        <Alerta tipo="erro" className="mt-4" onDispensar={() => setErroAdicionarEquipe(null)}>
          {erroAdicionarEquipe}
        </Alerta>
      )}

      <PainelRecolhimento
        operadores={operadoresParaRecolhimento}
        registrandoSangriaId={registrandoSangriaId}
        onRegistrarSangria={setOperadorParaSangria}
      />

      {/* Barra de ferramentas: busca + filtro de área */}
      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex flex-1 items-center gap-3 rounded-lg border border-leather-500/50 bg-wood-900 px-4 py-3 transition-colors duration-200 focus-within:border-gold-400 focus-within:ring-4 focus-within:ring-gold-400/20">
          <span className="text-steel-500">
            <SearchIcon />
          </span>
          <input
            type="text"
            value={busca}
            onChange={(evento) => setBusca(evento.target.value)}
            placeholder="Buscar operador pelo nome..."
            className="w-full bg-transparent text-[15px] text-leather-200 outline-none placeholder:text-leather-400/60"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          <FiltroArea rotulo="Todos" ativo={areaSelecionada === null} onClick={() => setAreaSelecionada(null)} />
          {areasDisponiveis.map((area) => (
            <FiltroArea
              key={area}
              rotulo={area}
              ativo={areaSelecionada === area}
              onClick={() => setAreaSelecionada(area)}
            />
          ))}
        </div>
      </div>

      {/* Grid de operadores */}
      {carregando ? (
        <Carregando rotulo="Carregando equipe..." />
      ) : operadores.length === 0 ? (
        <div className="mt-8 quadro rounded-xl p-8 text-center text-leather-300">
          Nenhum operador encontrado com esses filtros.
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {operadores.map((operador) => (
            <OperadorCard
              key={operador.id}
              operador={operador}
              fechando={fechandoId === operador.id}
              registrandoSangria={registrandoSangriaId === operador.id}
              onFecharCaixa={setOperadorParaFechar}
              onRegistrarSangria={setOperadorParaSangria}
              onEditarLimites={setOperadorParaLimites}
              decidindo={decidindoId === operador.id}
              onAprovar={(escolhido) => void handleAprovar(escolhido.id)}
              onRecusar={setOperadorParaRecusar}
            />
          ))}
        </div>
      )}

      {operadorParaFechar && (
        <FecharCaixaModal
          operador={operadorParaFechar}
          enviando={fechandoId === operadorParaFechar.id}
          onConfirmar={confirmarFechamento}
          onCancelar={() => setOperadorParaFechar(null)}
        />
      )}

      {comprovante && (
        <ComprovanteFechamento
          operador={comprovante.operador}
          caixa={comprovante.caixa}
          onConcluir={() => setComprovante(null)}
        />
      )}

      {operadorParaSangria && (
        <SangriaModal
          operador={operadorParaSangria}
          saldoAtualCentavos={operadorParaSangria.saldoAtualCentavos}
          enviando={registrandoSangriaId === operadorParaSangria.id}
          onConfirmar={confirmarSangria}
          onCancelar={() => setOperadorParaSangria(null)}
        />
      )}

      {comprovanteSangria && (
        <ComprovanteSangria
          operador={comprovanteSangria.operador}
          sangria={comprovanteSangria.sangria}
          onConcluir={() => setComprovanteSangria(null)}
        />
      )}

      {operadorParaLimites && (
        <EditarLimitesModal
          operador={operadorParaLimites}
          salvando={salvandoLimitesId === operadorParaLimites.id}
          onConfirmar={confirmarLimites}
          onCancelar={() => setOperadorParaLimites(null)}
        />
      )}

      {operadorParaRecusar && (
        <Modal
          titulo="Recusar operador"
          onFechar={() => {
            // Com a recusa em andamento, fechar pareceria um cancelamento
            if (decidindoId === null) setOperadorParaRecusar(null);
          }}
        >
          <p className="mt-4 text-[15px] text-leather-300">
            <span className="font-semibold text-leather-200">{operadorParaRecusar.nome}</span> não
            terá acesso a este evento. Você pode adicionar a pessoa de novo depois.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-4">
            <Botao
              variante="couro"
              tamanho="lg"
              disabled={decidindoId !== null}
              onClick={() => setOperadorParaRecusar(null)}
            >
              Voltar
            </Botao>
            <Botao
              variante="lampiao"
              tamanho="lg"
              carregando={decidindoId === operadorParaRecusar.id}
              rotuloCarregando="Recusando..."
              onClick={confirmarRecusa}
            >
              Recusar operador
            </Botao>
          </div>
        </Modal>
      )}

      {mostrarValoresHora && (
        <ValoresHoraModal onFechar={() => setMostrarValoresHora(false)} />
      )}

      {mostrarAdicionarEquipe && (
        <AdicionarEquipeModal
          enviando={adicionandoEquipe}
          onConfirmar={confirmarAdicionarEquipe}
          onCancelar={() => setMostrarAdicionarEquipe(false)}
        />
      )}
    </>
  );
}
