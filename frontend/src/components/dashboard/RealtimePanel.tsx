import DashboardSection from "./DashboardSection";
import Avatar from "../ui/Avatar";
import SeloNumerario from "../ui/SeloNumerario";
import { HorseshoeIcon } from "../icons";
import type { CaixaAbertoResumo } from "../../hooks/useCentroOperacoes";

/** Caixas abertos agora, por nível de alerta — não duplica o banner global de SOS do AdminLayout. */
export default function RealtimePanel({ caixas }: { caixas: CaixaAbertoResumo[] }) {
  return (
    <DashboardSection titulo="Caixas Abertos Agora" icone={HorseshoeIcon}>
      {caixas.length === 0 ? (
        <p className="text-sm text-leather-300">Nenhum caixa aberto no momento.</p>
      ) : (
        <ul className="space-y-3">
          {caixas.map((caixa) => (
            <li key={caixa.caixaId} className="flex items-center gap-3">
              <Avatar nome={caixa.operadorNome} fotoUrl={caixa.operadorFotoUrl} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold text-leather-200">{caixa.operadorNome}</p>
                <SeloNumerario nivel={caixa.nivelAlerta} className="mt-1" />
              </div>
            </li>
          ))}
        </ul>
      )}
    </DashboardSection>
  );
}
