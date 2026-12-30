import { type ComponentType } from "react";
import { NavLink } from "react-router-dom";
import SidebarTooltip from "./SidebarTooltip";

export interface ItemNavegacao {
  rotulo: string;
  icone: ComponentType<{ className?: string }>;
  /** Ausente = módulo "no curral": visível na porteira, mas ainda sem rota. */
  rota?: string;
  /** true = ativo só na rota exata (evita o Dashboard aceso nas filhas). */
  fimDaRota?: boolean;
}

/**
 * Item da porteira: a página atual é uma tábua pregada na coluna, com o
 * ícone saindo da brasa para o latão ao ativar; tooltip no estado recolhido e variante apagada (aço, sem clique) para os
 * módulos "no curral". Alvo de toque mínimo de 48px (min-h-12).
 */
export default function SidebarItem({
  item,
  recolhida,
  aoNavegar,
}: {
  item: ItemNavegacao;
  recolhida: boolean;
  aoNavegar?: () => void;
}) {
  const Icone = item.icone;
  const rotulo = recolhida ? (
    <span className="sr-only">{item.rotulo}</span>
  ) : (
    <span className="truncate text-sm font-semibold">{item.rotulo}</span>
  );

  if (!item.rota) {
    return (
      <li>
        <span
          aria-disabled="true"
          className={`group relative flex min-h-12 cursor-default items-center gap-3 rounded-lg px-3 text-steel-400 ${
            recolhida ? "justify-center" : ""
          }`}
        >
          <Icone className="h-5 w-5 shrink-0" />
          {rotulo}
          <SidebarTooltip
            rotulo={`${item.rotulo} — no curral, em breve`}
            visivel={recolhida}
          />
        </span>
      </li>
    );
  }

  return (
    <li>
      <NavLink
        to={item.rota}
        end={item.fimDaRota}
        onClick={aoNavegar}
        className={({ isActive }) =>
          `group relative flex min-h-12 touch-manipulation items-center gap-3 rounded-lg px-3 transition-colors duration-200 ease-couro focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/30 ${
            recolhida ? "justify-center" : ""
          } ${
            isActive
              ? "tabua text-lona-50"
              : "text-leather-200 hover:bg-wood-700/60 hover:text-lona-50"
          }`
        }
      >
        {({ isActive }) => (
          <>
            <Icone
              className={`h-5 w-5 shrink-0 ${isActive ? "text-gold-400 animate-ferro-esfria" : ""}`}
            />
            {rotulo}
            <SidebarTooltip rotulo={item.rotulo} visivel={recolhida} />
          </>
        )}
      </NavLink>
    </li>
  );
}
