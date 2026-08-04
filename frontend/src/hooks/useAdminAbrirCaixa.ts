import { useCallback, useEffect, useState } from "react";
import {
  abrirCaixaParaOperador,
  listarCaixasAbertos,
  listarEquipeDoEvento,
  ApiError,
  type PerfilEventoApi,
} from "../lib/api";
import { reaisParaCentavos } from "../lib/moeda";
import { tocarErro, tocarSucesso } from "../lib/sons";

export interface OperadorParaAbertura {
  id: string;
  nomeCompleto: string;
  email: string;
  areaTrabalho: string | null;
  fotoUrl: string | null;
  /** Espécie do caixa já aberto (centavos) — null quando não há turno ativo. */
  caixaAbertoCentavos: number | null;
}

/**
 * Fluxo "Abrir Caixa" do Admin: lista operadores aprovados (com foto, área
 * e o status do caixa — quem já tem turno aberto aparece sinalizado e não
 * é selecionável, em vez de descobrir no erro 409) e abre o caixa PARA o
 * escolhido (regra inegociável nº 7).
 */
export function useAdminAbrirCaixa(eventoId: string | null) {
  const [operadores, setOperadores] = useState<OperadorParaAbertura[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregarOperadores = useCallback(async () => {
    if (!eventoId) {
      setOperadores([]);
      setCarregando(false);
      return;
    }

    setCarregando(true);
    setErro(null);
    try {
      const [equipe, caixasAbertos] = await Promise.all([
        listarEquipeDoEvento(eventoId),
        listarCaixasAbertos(),
      ]);

      const caixaPorOperador = new Map(
        caixasAbertos.map((caixa) => [caixa.operadorId, caixa]),
      );

      setOperadores(
        equipe
          .filter(
            (p: PerfilEventoApi) =>
              p.perfilAcesso === "OPERADOR" && p.statusAprovacao === "APROVADO" && p.ativo,
          )
          .map((p) => {
            const caixa = caixaPorOperador.get(p.funcionarioId);
            return {
              id: p.funcionarioId,
              nomeCompleto: p.nomeCompleto,
              email: p.email,
              areaTrabalho: p.areaTrabalho,
              fotoUrl: p.fotoUrl,
              caixaAbertoCentavos: caixa ? reaisParaCentavos(caixa.saldoEmEspecie) : null,
            };
          }),
      );
    } catch (excecao) {
      setErro(excecao instanceof ApiError ? excecao.message : "Falha ao carregar a equipe.");
    } finally {
      setCarregando(false);
    }
  }, [eventoId]);

  useEffect(() => {
    carregarOperadores();
  }, [carregarOperadores]);

  const abrirCaixa = useCallback(
    async (operadorId: string, saldoInicialCentavos: number): Promise<boolean> => {
      if (!eventoId) return false;

      setEnviando(true);
      setErro(null);
      try {
        await abrirCaixaParaOperador(eventoId, operadorId, saldoInicialCentavos);
        tocarSucesso();
        return true;
      } catch (excecao) {
        tocarErro();
        setErro(excecao instanceof ApiError ? excecao.message : "Falha ao abrir o caixa.");
        return false;
      } finally {
        setEnviando(false);
      }
    },
    [eventoId],
  );

  return {
    operadores,
    carregando,
    enviando,
    erro,
    limparErro: () => setErro(null),
    recarregar: carregarOperadores,
    abrirCaixa,
  };
}
