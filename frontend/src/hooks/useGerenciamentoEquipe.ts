import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  aprovarPerfilEvento,
  atualizarPerfilEvento,
  fecharCaixa,
  listarCaixasAbertos,
  listarEquipeDoEvento,
  recusarPerfilEvento,
  registrarSangria,
  ApiError,
  type CaixaApi,
  type SangriaApi,
} from "../lib/api";
import { reaisParaCentavos } from "../lib/moeda";
import { getSupabase } from "../lib/supabase";
import { tocarErro, tocarSucesso } from "../lib/sons";
import type { NivelAlertaNumerario } from "../lib/numerario";

/** Vendas chegam em rajada: no máximo uma recarga ao vivo neste intervalo. */
const INTERVALO_AO_VIVO_MS = 1000;

export type StatusCaixaOperador = "ABERTO" | "FECHADO";

export interface Operador {
  /** Id do PerfilEvento (não do funcionário) — é o que as ações de equipe usam. */
  id: string;
  funcionarioId: string;
  nome: string;
  cargo: string;
  fotoUrl: string | null;
  areaTrabalho: string | null;
  /** PENDENTE aparece no grid (sem isso, "Adicionar à Equipe" não dá nenhum feedback visual). */
  statusAprovacao: "PENDENTE" | "APROVADO" | "REJEITADO";
  statusCaixa: StatusCaixaOperador;
  /** Só relevante quando statusCaixa === "ABERTO". */
  saldoAtualCentavos: number;
  /** Id do caixa aberto — necessário para chamar fechar(); null se não há turno. */
  caixaId: string | null;
  /** Regra de negócio nº 2 (revisada) — NORMAL quando não há caixa aberto. */
  nivelAlerta: NivelAlertaNumerario;
  limiteAtencaoCentavos: number;
  limiteCriticoCentavos: number;
}

export interface DadosFechamento {
  valorFinalConfirmadoCentavos: number;
  motivo: string;
}

export interface DadosLimites {
  limiteAtencaoCentavos: number;
  limiteCriticoCentavos: number;
}

export function filtrarPorBusca(operadores: Operador[], busca: string): Operador[] {
  const termo = busca.trim().toLowerCase();
  if (!termo) return operadores;
  return operadores.filter((operador) => operador.nome.toLowerCase().includes(termo));
}

export function filtrarPorArea(operadores: Operador[], area: string | null): Operador[] {
  if (!area) return operadores;
  return operadores.filter((operador) => operador.areaTrabalho === area);
}

/** Aceita qualquer lista com areaTrabalho (reaproveitado pelo Histórico de Turnos). */
export function extrairAreasDisponiveis(operadores: Array<{ areaTrabalho: string | null }>): string[] {
  const areas = new Set<string>();
  for (const operador of operadores) {
    if (operador.areaTrabalho) areas.add(operador.areaTrabalho);
  }
  return Array.from(areas).sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/**
 * Carrega a equipe (PerfilEvento) do evento selecionado + caixas abertos e
 * expõe busca/filtro/fechamento/sangria/edição de limites. `eventoId` null
 * (nenhum evento escolhido ainda) mantém a lista vazia sem chamar a API.
 */
export function useGerenciamentoEquipe(eventoId: string | null) {
  const [operadores, setOperadores] = useState<Operador[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [areaSelecionada, setAreaSelecionada] = useState<string | null>(null);
  const [fechandoId, setFechandoId] = useState<string | null>(null);
  const [registrandoSangriaId, setRegistrandoSangriaId] = useState<string | null>(null);
  const [salvandoLimitesId, setSalvandoLimitesId] = useState<string | null>(null);
  const [decidindoId, setDecidindoId] = useState<string | null>(null);

  // Consultas podem se sobrepor: só vale resposta do evento em tela e mais
  // nova que a última exibida, senão um saldo antigo voltaria para a tela.
  const eventoAtualRef = useRef(eventoId);
  eventoAtualRef.current = eventoId;
  const ultimaConsultaRef = useRef(0);
  const ultimaExibidaRef = useRef(0);

  const consultar = useCallback(async (evento: string) => {
    const consulta = ++ultimaConsultaRef.current;
    const [equipe, caixasAbertos] = await Promise.all([
      listarEquipeDoEvento(evento),
      listarCaixasAbertos(),
    ]);
    if (eventoAtualRef.current !== evento || consulta < ultimaExibidaRef.current) return;
    ultimaExibidaRef.current = consulta;

    const caixaPorOperador = new Map(
      caixasAbertos.map((caixa) => [caixa.operadorId, caixa]),
    );

    setOperadores(
      equipe
        // PENDENTE também aparece (só sem ações de caixa, que exigem
        // aprovação prévia) — senão "Adicionar à Equipe" não dá retorno
        // visual nenhum de que a pessoa realmente entrou no sistema.
        .filter(
          (p) =>
            p.perfilAcesso === "OPERADOR" &&
            p.ativo &&
            (p.statusAprovacao === "APROVADO" || p.statusAprovacao === "PENDENTE"),
        )
        .map((p): Operador => {
          const caixa = caixaPorOperador.get(p.funcionarioId);
          return {
            id: p.id,
            funcionarioId: p.funcionarioId,
            nome: p.nomeCompleto || p.email,
            cargo: p.cargo,
            fotoUrl: p.fotoUrl,
            areaTrabalho: p.areaTrabalho,
            statusAprovacao: p.statusAprovacao,
            statusCaixa: caixa ? "ABERTO" : "FECHADO",
            saldoAtualCentavos: caixa ? reaisParaCentavos(caixa.saldoEmEspecie) : 0,
            caixaId: caixa?.id ?? null,
            nivelAlerta: caixa?.nivelAlerta ?? "NORMAL",
            limiteAtencaoCentavos: reaisParaCentavos(p.limiteAtencao),
            limiteCriticoCentavos: reaisParaCentavos(p.limiteCritico),
          };
        }),
    );
  }, []);

  /** Carga pedida por uma ação da gerência: mostra o carregamento e o erro. */
  const carregar = useCallback(async () => {
    if (!eventoId) {
      setOperadores([]);
      setCarregando(false);
      return;
    }

    setCarregando(true);
    setErro(null);
    try {
      await consultar(eventoId);
    } catch (excecao) {
      if (eventoAtualRef.current !== eventoId) return;
      setErro(excecao instanceof ApiError ? excecao.message : "Falha ao carregar a equipe.");
    } finally {
      if (eventoAtualRef.current === eventoId) setCarregando(false);
    }
  }, [eventoId, consultar]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // Realtime em "vendas" (008.sql): qualquer venda em qualquer caixa pode
  // mudar o nível de alerta de numerário — revalida via API (nunca confia
  // no payload bruto, mesmo padrão de useCaixa.ts). A recarga é silenciosa:
  // com a casa cheia, esconder a lista a cada venda impediria a gerência de
  // clicar em qualquer coisa.
  useEffect(() => {
    if (!eventoId) return;
    let agendada: number | null = null;

    const canal = getSupabase()
      .channel("gerenciamento-equipe-vendas")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "vendas" },
        () => {
          if (agendada !== null) return;
          agendada = window.setTimeout(() => {
            agendada = null;
            // Falha silenciosa: a próxima venda tenta de novo
            consultar(eventoId).catch(() => {});
          }, INTERVALO_AO_VIVO_MS);
        },
      )
      .subscribe();

    return () => {
      if (agendada !== null) window.clearTimeout(agendada);
      void getSupabase().removeChannel(canal);
    };
  }, [eventoId, consultar]);

  const operadoresFiltrados = useMemo(
    () => filtrarPorArea(filtrarPorBusca(operadores, busca), areaSelecionada),
    [operadores, busca, areaSelecionada],
  );

  const areasDisponiveis = useMemo(() => extrairAreasDisponiveis(operadores), [operadores]);

  /**
   * Recolhimento Recomendado (Master Admin backlog, item 1 revisado):
   * caixas abertos em ATENCAO/CRITICO, sempre visível independente da busca
   * ou filtro de área — críticos primeiro.
   */
  const operadoresParaRecolhimento = useMemo(
    () =>
      operadores
        .filter(
          (operador) =>
            operador.statusCaixa === "ABERTO" && operador.nivelAlerta !== "NORMAL",
        )
        .sort((a, b) => (a.nivelAlerta === b.nivelAlerta ? 0 : a.nivelAlerta === "CRITICO" ? -1 : 1)),
    [operadores],
  );

  /**
   * Dispara o fechamento no back-end (regra inegociável nº 7: exclusivo do
   * Admin). Retorna o caixa fechado — a resposta carrega valorFinalConfirmado,
   * saldoEmEspecie e divergencia, exibidos no Comprovante de Fechamento.
   */
  const handleFecharCaixa = useCallback(
    async (perfilEventoId: string, dados: DadosFechamento): Promise<CaixaApi | null> => {
      const operador = operadores.find((o) => o.id === perfilEventoId);
      if (!operador?.caixaId) return null;

      setFechandoId(perfilEventoId);
      setErro(null);
      try {
        const fechado = await fecharCaixa(
          operador.caixaId,
          dados.valorFinalConfirmadoCentavos,
          dados.motivo,
        );
        tocarSucesso();
        await carregar();
        return fechado;
      } catch (excecao) {
        tocarErro();
        setErro(excecao instanceof ApiError ? excecao.message : "Falha ao fechar o caixa.");
        return null;
      } finally {
        setFechandoId(null);
      }
    },
    [operadores, carregar],
  );

  /**
   * Recolhimento de espécie (regra de negócio nº 2), exclusivo do Admin.
   * Retorna a resposta da sangria — o saldo restante alimenta o comprovante
   * (MaloteSangria "registrada") exibido pela tela.
   */
  const handleRegistrarSangria = useCallback(
    async (perfilEventoId: string, valorCentavos: number): Promise<SangriaApi | null> => {
      const operador = operadores.find((o) => o.id === perfilEventoId);
      if (!operador?.caixaId) return null;

      setRegistrandoSangriaId(perfilEventoId);
      setErro(null);
      try {
        const sangria = await registrarSangria(operador.caixaId, valorCentavos);
        tocarSucesso();
        await carregar();
        return sangria;
      } catch (excecao) {
        tocarErro();
        setErro(excecao instanceof ApiError ? excecao.message : "Falha ao registrar a sangria.");
        return null;
      } finally {
        setRegistrandoSangriaId(null);
      }
    },
    [operadores, carregar],
  );

  /**
   * Editar Limites (regra de negócio nº 2, revisada): admin ajusta os
   * limiares de numerário por operador NESTE evento. O PUT substitui o
   * registro inteiro, então cargo/área viajam junto sem mudar — só os
   * limites mudam.
   */
  const handleAtualizarLimites = useCallback(
    async (perfilEventoId: string, dados: DadosLimites): Promise<boolean> => {
      const operador = operadores.find((o) => o.id === perfilEventoId);
      if (!operador || !eventoId) return false;

      setSalvandoLimitesId(perfilEventoId);
      setErro(null);
      try {
        await atualizarPerfilEvento(eventoId, perfilEventoId, {
          cargo: operador.cargo,
          areaTrabalho: operador.areaTrabalho,
          limiteAtencaoCentavos: dados.limiteAtencaoCentavos,
          limiteCriticoCentavos: dados.limiteCriticoCentavos,
        });
        tocarSucesso();
        await carregar();
        return true;
      } catch (excecao) {
        tocarErro();
        setErro(excecao instanceof ApiError ? excecao.message : "Falha ao atualizar os limites.");
        return false;
      } finally {
        setSalvandoLimitesId(null);
      }
    },
    [operadores, eventoId, carregar],
  );

  /**
   * Aprovação de Gerência pela tela (regra inegociável nº 5). Se o servidor
   * recusar (ex.: outro admin decidiu antes), recarrega a lista e mantém o
   * motivo visível — carregar() limpa o erro, por isso ele vem depois.
   */
  const decidir = useCallback(
    async (
      acao: typeof aprovarPerfilEvento,
      perfilEventoId: string,
      mensagemPadrao: string,
    ): Promise<boolean> => {
      if (!eventoId) return false;

      setDecidindoId(perfilEventoId);
      setErro(null);
      try {
        await acao(eventoId, perfilEventoId);
        tocarSucesso();
        await carregar();
        return true;
      } catch (excecao) {
        tocarErro();
        await carregar();
        setErro(excecao instanceof ApiError ? excecao.message : mensagemPadrao);
        return false;
      } finally {
        setDecidindoId(null);
      }
    },
    [eventoId, carregar],
  );

  const handleAprovar = useCallback(
    (id: string) => decidir(aprovarPerfilEvento, id, "Falha ao aprovar o operador."),
    [decidir],
  );
  const handleRecusar = useCallback(
    (id: string) => decidir(recusarPerfilEvento, id, "Falha ao recusar o operador."),
    [decidir],
  );

  return {
    operadores: operadoresFiltrados,
    totalOperadores: operadores.length,
    operadoresParaRecolhimento,
    areasDisponiveis,
    carregando,
    erro,
    limparErro: () => setErro(null),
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
    recarregar: carregar,
  };
}
