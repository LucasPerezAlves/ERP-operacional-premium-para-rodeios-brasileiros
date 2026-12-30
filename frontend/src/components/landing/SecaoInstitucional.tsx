/** "Sobre a Velho Promoções" — texto institucional do site público. */
export default function SecaoInstitucional() {
  return (
    <section id="sobre" className="bg-arena-950 py-14 md:py-24">
      <div className="mx-auto grid max-w-[1160px] gap-x-16 gap-y-4 px-5 md:grid-cols-[1fr_1.25fr] md:px-10">
        <h2 className="font-display text-[31px] leading-tight text-gold-300 [text-wrap:balance] md:text-[42px]">
          Sobre a Velho Promoções
        </h2>
        <div>
          <p className="text-[17px] leading-relaxed md:text-lg text-leather-200">
            A Velho Promoções organiza rodeios e eventos de tradição gaúcha. É
            festa para quem vive a lida, para quem cresceu perto da cancha e
            para quem vai levar a família pela primeira vez.
          </p>
          <p className="mt-4 text-[17px] leading-relaxed md:text-lg text-leather-200">
            Aqui você encontra as datas, o local e como chegar em cada evento.
            Escolha o seu, junte a família e venha. A gente te espera na cancha.
          </p>
        </div>
      </div>
    </section>
  );
}
