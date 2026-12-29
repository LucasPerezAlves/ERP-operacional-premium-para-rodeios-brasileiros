import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { getSupabase, isSupabaseConfigured } from "./supabase";

// ---------------------------------------------------------------------------
// RBAC: dois níveis de acesso (CLAUDE.md)
// MASTER_ADMIN — proprietário: valores reais, fechamento global, relatórios.
// OPERADOR     — apenas lançamentos da própria função.
// ---------------------------------------------------------------------------

export type PerfilAcesso = "MASTER_ADMIN" | "OPERADOR";

export interface PerfilUsuario {
  id: string;
  email: string;
  nomeCompleto: string;
  perfilAcesso: PerfilAcesso;
  statusAprovacao: "PENDENTE" | "APROVADO" | "REJEITADO";
}

/** Painel inicial de cada nível de acesso. */
export function rotaDoPerfil(perfilAcesso: PerfilAcesso): string {
  return perfilAcesso === "MASTER_ADMIN" ? "/admin-dashboard" : "/operador-dashboard";
}

type StatusAprovacaoEvento = "PENDENTE" | "APROVADO" | "REJEITADO";

/**
 * Aprovação de Gerência passa a ser por evento (Contextos Hierárquicos,
 * fatia 1): sem nenhuma tela de seleção de evento ainda no login,
 * "aprovado em pelo menos um evento" é o equivalente mais próximo do
 * antigo gate global — quem nunca foi adicionado a nenhum evento cai em
 * PENDENTE, igual ao comportamento de antes de existir qualquer evento.
 */
function agregarStatusAprovacao(
  perfisEvento: Array<{ status_aprovacao: StatusAprovacaoEvento }>,
): StatusAprovacaoEvento {
  if (perfisEvento.some((perfil) => perfil.status_aprovacao === "APROVADO")) {
    return "APROVADO";
  }
  if (perfisEvento.some((perfil) => perfil.status_aprovacao === "PENDENTE")) {
    return "PENDENTE";
  }
  return perfisEvento.length > 0 ? "REJEITADO" : "PENDENTE";
}

async function buscarPerfil(
  userId: string,
  email: string,
): Promise<PerfilUsuario | null> {
  const supabase = getSupabase();

  const [identidade, perfisEvento] = await Promise.all([
    supabase
      .from("perfis_funcionarios")
      .select("nome_completo, perfil_acesso")
      .eq("id", userId)
      .single(),
    supabase
      .from("perfis_evento")
      .select("status_aprovacao")
      .eq("funcionario_id", userId)
      // Um perfil desativado (removido daquele evento) nunca deve
      // continuar liberando acesso, mesmo com status_aprovacao=APROVADO.
      .eq("ativo", true),
  ]);

  if (identidade.error || !identidade.data) {
    return null;
  }

  const perfilAcesso = (identidade.data.perfil_acesso ?? "OPERADOR") as PerfilAcesso;

  return {
    id: userId,
    email,
    nomeCompleto: identidade.data.nome_completo ?? "",
    perfilAcesso,
    // Perfis administrativos são autorizados pelo perfil_acesso global —
    // não passam pelo gate de aprovação por evento (mesma regra do
    // back-end em SupabaseJwtAuthenticationConverter).
    statusAprovacao:
      perfilAcesso === "MASTER_ADMIN"
        ? "APROVADO"
        : agregarStatusAprovacao(perfisEvento.data ?? []),
  };
}

// ---------------------------------------------------------------------------
// Contexto: mantém a sessão do Supabase + o perfil (com nível de acesso)
// disponíveis para o guardião de rotas e os painéis.
// ---------------------------------------------------------------------------

interface AuthContextValue {
  perfil: PerfilUsuario | null;
  /** true enquanto a sessão persistida ainda está sendo restaurada. */
  carregando: boolean;
  /**
   * Lê o perfil do usuário recém-autenticado e já o publica no contexto —
   * o login usa isto em vez de uma consulta própria, para que a regra de
   * aprovação exista num lugar só.
   */
  carregarPerfil: (userId: string, email: string) => Promise<PerfilUsuario | null>;
  sair: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  perfil: null,
  carregando: true,
  carregarPerfil: async () => null,
  sair: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [perfil, setPerfil] = useState<PerfilUsuario | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setCarregando(false);
      return;
    }

    const supabase = getSupabase();
    let ativo = true;

    async function restaurarSessao() {
      const { data } = await supabase.auth.getSession();
      const user = data.session?.user;
      const carregado = user ? await buscarPerfil(user.id, user.email ?? "") : null;
      if (ativo) {
        setPerfil(carregado);
        setCarregando(false);
      }
    }

    restaurarSessao();

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      // setTimeout: o supabase-js trava se fizermos chamadas await
      // diretamente dentro deste callback (limitação documentada).
      setTimeout(async () => {
        const user = session?.user;
        const carregado = user ? await buscarPerfil(user.id, user.email ?? "") : null;
        if (ativo) {
          setPerfil(carregado);
        }
      }, 0);
    });

    return () => {
      ativo = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function carregarPerfil(userId: string, email: string) {
    const carregado = await buscarPerfil(userId, email);
    setPerfil(carregado);
    return carregado;
  }

  async function sair() {
    await getSupabase().auth.signOut();
    setPerfil(null);
  }

  return (
    <AuthContext.Provider value={{ perfil, carregando, carregarPerfil, sair }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
