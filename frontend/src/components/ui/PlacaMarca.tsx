/**
 * A logo verde da Velho Promoções na placa de esmalte clara — a ÚNICA forma
 * de usar a logo sobre fundo escuro (contraste ~7:1; direto no preto seria
 * 2,4:1). Nunca recolorir nem recortar a logo.
 */
export default function PlacaMarca({
  className = "",
  alturaLogo = "h-14",
  pendurada = false,
  balanca = false,
}: {
  className?: string;
  /** Classe de altura da imagem (a largura acompanha a proporção). */
  alturaLogo?: string;
  /** Mostra as duas tiras de couro acima da placa. */
  pendurada?: boolean;
  /** Balanço curto ao montar (só em telas de entrada). */
  balanca?: boolean;
}) {
  return (
    <span
      className={`placa-marca w-fit ${pendurada ? "placa-tiras" : ""} ${
        balanca ? "placa-balanca" : ""
      } ${className}`}
    >
      <img
        src="/images/logo-1.png"
        alt="Velho Promoções"
        className={`w-auto object-contain ${alturaLogo}`}
      />
    </span>
  );
}
