import { useState } from "react";
import Modal from "../ui/Modal";
import Botao from "../ui/Botao";
import { AREAS_TRABALHO } from "../../constants/areasTrabalho";
import type { CargoFuncionario } from "../../lib/api";

const CAMPO_TEXTO =
  "w-full rounded-lg border border-leather-500/50 bg-wood-900 p-2.5 text-[14px] text-leather-200 outline-none transition-colors duration-200 placeholder:text-leather-400/60 focus:border-gold-400 focus:ring-4 focus:ring-gold-400/20";
const RUBRICA = "mb-1.5 block text-[13px] font-medium text-leather-200";

const CARGOS: CargoFuncionario[] = ["ADMIN", "SUPERVISOR", "CAIXA", "GARCOM", "PORTARIA"];

export interface DadosAdicionarEquipe {
  email: string;
  cargo: CargoFuncionario;
  areaTrabalho: string | null;
  limiteAtencaoCentavos: number;
  limiteCriticoCentavos: number;
}

/**
 * Busca uma identidade JÁ CADASTRADA por e-mail e a adiciona à equipe do
 * evento selecionado — nasce PENDENTE (Contextos Hierárquicos, fatia 1).
 * Não cria conta nova: a pessoa precisa ter se cadastrado antes em /auth.
 */
export default function AdicionarEquipeModal({
  enviando,
  onConfirmar,
  onCancelar,
}: {
  enviando: boolean;
  onConfirmar: (dados: DadosAdicionarEquipe) => void;
  onCancelar: () => void;
}) {
  const [email, setEmail] = useState("");
  const [cargo, setCargo] = useState<CargoFuncionario>("GARCOM");
  const [areaTrabalho, setAreaTrabalho] = useState("");
  const [limiteAtencao, setLimiteAtencao] = useState("5000");
  const [limiteCritico, setLimiteCritico] = useState("10000");

  const podeConfirmar =
    email.trim().length > 0 &&
    areaTrabalho.length > 0 &&
    Number(limiteAtencao) > 0 &&
    Number(limiteCritico) > Number(limiteAtencao) &&
    !enviando;

  function confirmar() {
    if (!podeConfirmar) return;
    onConfirmar({
      email: email.trim(),
      cargo,
      areaTrabalho,
      limiteAtencaoCentavos: Math.round(Number(limiteAtencao) * 100),
      limiteCriticoCentavos: Math.round(Number(limiteCritico) * 100),
    });
  }

  return (
    <Modal titulo="Adicionar à equipe" onFechar={onCancelar}>
      <div className="mt-4 space-y-4">
        <div>
          <label className={RUBRICA} htmlFor="equipe-email">E-mail já cadastrado</label>
          <input
            id="equipe-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="peao@arena.com"
            className={CAMPO_TEXTO}
          />
          <p className="mt-1 text-xs text-steel-400">
            A pessoa precisa já ter se cadastrado em /auth — isto não cria conta nova.
          </p>
        </div>

        <div>
          <label className={RUBRICA} htmlFor="equipe-cargo">Cargo</label>
          <select
            id="equipe-cargo"
            value={cargo}
            onChange={(e) => setCargo(e.target.value as CargoFuncionario)}
            className={`${CAMPO_TEXTO} [color-scheme:dark]`}
          >
            {CARGOS.map((opcao) => (
              <option key={opcao} value={opcao}>
                {opcao}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={RUBRICA} htmlFor="equipe-area">Área de trabalho</label>
          <select
            id="equipe-area"
            value={areaTrabalho}
            onChange={(e) => setAreaTrabalho(e.target.value)}
            className={`${CAMPO_TEXTO} [color-scheme:dark]`}
          >
            <option value="" disabled>Selecione...</option>
            {AREAS_TRABALHO.map((area) => (
              <option key={area} value={area}>
                {area}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={RUBRICA} htmlFor="equipe-limite-atencao">Limite de atenção (R$)</label>
            <input
              id="equipe-limite-atencao"
              type="number"
              min={0}
              step="0.01"
              value={limiteAtencao}
              onChange={(e) => setLimiteAtencao(e.target.value)}
              className={CAMPO_TEXTO}
            />
          </div>
          <div>
            <label className={RUBRICA} htmlFor="equipe-limite-critico">Limite crítico (R$)</label>
            <input
              id="equipe-limite-critico"
              type="number"
              min={0}
              step="0.01"
              value={limiteCritico}
              onChange={(e) => setLimiteCritico(e.target.value)}
              className={CAMPO_TEXTO}
            />
          </div>
        </div>
        {Number(limiteCritico) > 0 && Number(limiteCritico) <= Number(limiteAtencao) && (
          <p role="alert" className="text-sm text-rust-300">
            O limite crítico precisa ser maior que o de atenção.
          </p>
        )}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-4">
        <Botao variante="couro" tamanho="lg" onClick={onCancelar}>
          Cancelar
        </Botao>
        <Botao
          variante="latao"
          tamanho="lg"
          disabled={!podeConfirmar}
          carregando={enviando}
          rotuloCarregando="Adicionando..."
          onClick={confirmar}
        >
          Adicionar
        </Botao>
      </div>
    </Modal>
  );
}
