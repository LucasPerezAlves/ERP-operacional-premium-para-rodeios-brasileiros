import { Link } from "react-router-dom";
import { useAcessoPainel } from "../../hooks/useAcessoPainel";
import PlacaMarca from "../ui/PlacaMarca";

const LINK =
  "hidden min-h-11 items-center font-semibold text-lona-100 [text-shadow:0_1px_6px_#000] transition-colors duration-200 hover:text-gold-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/40 md:flex";

/** Topo do site: a placa da marca pendurada por cima da cena, menu à direita. */
export default function LandingHeader({ balanca = false }: { balanca?: boolean }) {
  const acesso = useAcessoPainel();

  return (
    <header className="absolute inset-x-0 top-0 z-40">
      <div className="flex items-start justify-between px-5 md:px-10">
        <Link
          to="/"
          className="mt-[22px] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/50 md:mt-[34px]"
        >
          <PlacaMarca
            pendurada
            balanca={balanca}
            alturaLogo="h-[50px] md:h-[84px]"
            className="px-4 py-3 md:px-7 md:py-5"
          />
        </Link>
        <nav aria-label="Principal" className="flex items-center gap-7 pt-5 md:pt-7">
          <a href="/#eventos" className={LINK}>
            Eventos
          </a>
          <a href="/#agenda" className={LINK}>
            Agenda
          </a>
          <a href="/#sobre" className={LINK}>
            Quem somos
          </a>
          <Link
            to={acesso.rota}
            className="flex min-h-11 items-center whitespace-nowrap border-2 border-gold-400 bg-arena-950 px-5 font-semibold text-gold-200 transition-colors duration-200 hover:bg-gold-400 hover:text-wood-950 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-gold-400/40"
          >
            {acesso.rotulo}
          </Link>
        </nav>
      </div>
    </header>
  );
}
