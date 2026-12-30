import { rotaDoPerfil, useAuth } from "../lib/auth";

/** Link de acesso do site: "Entrar" ou, com sessão ativa, direto ao painel. */
export function useAcessoPainel(): { rota: string; rotulo: string } {
  const { perfil } = useAuth();
  return perfil?.statusAprovacao === "APROVADO"
    ? { rota: rotaDoPerfil(perfil.perfilAcesso), rotulo: "Ir ao painel" }
    : { rota: "/auth", rotulo: "Entrar" };
}
