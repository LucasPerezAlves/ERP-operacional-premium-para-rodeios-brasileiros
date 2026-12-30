import { type ComponentType } from "react";

export interface KpiItem {
  rotulo: string;
  valor: string;
  icone: ComponentType<{ className?: string }>;
}

/**
 * Linha de 4 indicadores derivados — nunca persistidos, sempre calculados na
 * hora. Uma tábua só, dividida por sulcos: lê-se como um quadro de avisos da
 * cancha, não como quatro cards soltos.
 */
export default function DashboardKPIRow({ itens }: { itens: KpiItem[] }) {
  return (
    <dl className="tabua mt-8 grid grid-cols-2 lg:grid-cols-4">
      {itens.map((item, indice) => {
        const Icone = item.icone;
        return (
          <div
            key={item.rotulo}
            className={`flex flex-col gap-1 border-arena-950/80 px-4 py-4 sm:px-5 sm:py-5 ${
              indice % 2 === 1 ? "border-l-2" : ""
            } ${indice >= 2 ? "border-t-2 lg:border-t-0" : ""} ${indice === 2 ? "lg:border-l-2" : ""}`}
          >
            <dt className="flex items-start gap-2 text-sm font-medium leading-snug text-lona-100">
              <Icone className="mt-px h-[18px] w-[18px] shrink-0 text-gold-300" />
              {item.rotulo}
            </dt>
            <dd className="num-tabular mt-auto truncate text-xl font-bold text-lona-50 sm:text-3xl">
              {item.valor}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
