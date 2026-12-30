import { Link } from "react-router-dom";
import { useAcessoPainel } from "../../hooks/useAcessoPainel";

const LINK =
  "flex min-h-11 items-center font-bold text-wood-800 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-leather-500/50";

/** Rodapé em esmalte claro, como a placa: a logo verde fica direto nele. */
export default function LandingFooter() {
  const acesso = useAcessoPainel();

  return (
    <footer className="border-t-[10px] border-leather-600 bg-placa py-7 text-[15px] text-wood-800">
      <div className="mx-auto flex max-w-[1160px] flex-wrap items-center gap-x-8 gap-y-3 px-5 md:px-10">
        <img src="/images/logo-1.png" alt="Velho Promoções" className="h-[62px] w-auto object-contain" />
        <p className="w-full md:mr-auto md:w-auto">
          © {new Date().getFullYear()} Velho Promoções. Todos os direitos reservados.
        </p>
        <a href="/#agenda" className={LINK}>
          Agenda
        </a>
        <a href="/#sobre" className={LINK}>
          Quem somos
        </a>
        <Link to={acesso.rota} className={LINK}>
          {acesso.rotulo}
        </Link>
      </div>
    </footer>
  );
}
