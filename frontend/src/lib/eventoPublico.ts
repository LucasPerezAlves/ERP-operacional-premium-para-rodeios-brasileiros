import type { EventoPublico } from "../hooks/useEventosPublicos";

/** Formatação dos eventos no site público — só leitura, nada de regra aqui. */

const DIA_MS = 86_400_000;

function data(iso: string): Date {
  return new Date(`${iso}T00:00:00`);
}

function mes(d: Date): string {
  return d.toLocaleDateString("pt-BR", { month: "long" });
}

/** "22 a 24" · "30 de abril a 2" (virada de mês) · "22" (um dia só). */
export function diasDoEvento(evento: EventoPublico): string {
  const inicio = data(evento.dataInicio);
  const fim = data(evento.dataFim);
  if (evento.dataInicio === evento.dataFim) return String(inicio.getDate());
  if (inicio.getMonth() !== fim.getMonth()) {
    return `${inicio.getDate()} de ${mes(inicio)} a ${fim.getDate()}`;
  }
  return `${inicio.getDate()} a ${fim.getDate()}`;
}

export function mesDoEvento(evento: EventoPublico): string {
  return mes(data(evento.dataFim));
}

/** "22 a 24 de janeiro" */
export function periodoDoEvento(evento: EventoPublico): string {
  return `${diasDoEvento(evento)} de ${mesDoEvento(evento)}`;
}

/** "Coxilha Alta/SC" — vazio quando o evento não tem cidade cadastrada. */
export function cidadeDoEvento(evento: EventoPublico): string {
  if (!evento.cidade) return "";
  return evento.estado ? `${evento.cidade}/${evento.estado}` : evento.cidade;
}

/** "Parque da Coxilha, Coxilha Alta/SC" */
export function ondeDoEvento(evento: EventoPublico): string {
  return [evento.local, cidadeDoEvento(evento)].filter(Boolean).join(", ");
}

export function cartazDoEvento(evento: EventoPublico): string | null {
  return evento.imagemDestaqueUrl || evento.bannerUrl || null;
}

/** "Faltam 24 dias" · "É amanhã" · "É hoje" · "Acontecendo agora" · "Já aconteceu". */
export function contagemDoEvento(evento: EventoPublico, agora = new Date()): string {
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const faltam = Math.round((data(evento.dataInicio).getTime() - hoje.getTime()) / DIA_MS);
  if (faltam > 1) return `Faltam ${faltam} dias`;
  if (faltam === 1) return "É amanhã";
  if (faltam === 0) return "É hoje";
  return data(evento.dataFim) >= hoje ? "Acontecendo agora" : "Já aconteceu";
}

/** Primeiro evento que ainda não terminou; se todos passaram, o primeiro da lista. */
export function proximoEvento(eventos: EventoPublico[]): EventoPublico | null {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  return eventos.find((evento) => data(evento.dataFim) >= hoje) ?? eventos[0] ?? null;
}

/** Busca no Google Maps pelo endereço cadastrado; null se não há o que buscar. */
export function linkComoChegar(evento: EventoPublico): string | null {
  const destino = [evento.local, evento.endereco, evento.cidade, evento.estado]
    .filter(Boolean)
    .join(", ");
  if (!destino) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destino)}`;
}
