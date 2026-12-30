import { expect, type Page, type Route } from "@playwright/test";

export type Papel = "MASTER_ADMIN" | "OPERADOR";
export type StatusAprovacao = "PENDENTE" | "APROVADO" | "REJEITADO";

export interface Cenario {
  papel: Papel;
  perfisEvento?: StatusAprovacao[];
  /** Atraso da 1ª e da 2ª leitura do perfil, em ms. */
  atrasoPerfilMs?: [number, number];
}

const USUARIO_ID = "00000000-0000-4000-8000-000000000001";

/** Colunas que existem em perfis_funcionarios (migrations 002 a 013). */
const COLUNAS_PERFIL = new Set([
  "id",
  "nome_completo",
  "email",
  "foto_url",
  "perfil_acesso",
  "ativo",
  "criado_em",
  "atualizado_em",
]);

function sessaoFalsa() {
  const expiraEm = Math.floor(Date.now() / 1000) + 36_000;
  const parte = (dados: object) => Buffer.from(JSON.stringify(dados)).toString("base64url");
  return {
    access_token: `${parte({ alg: "ES256", typ: "JWT" })}.${parte({
      sub: USUARIO_ID,
      exp: expiraEm,
      role: "authenticated",
    })}.assinatura`,
    refresh_token: "renovacao",
    token_type: "bearer",
    expires_in: 36_000,
    expires_at: expiraEm,
    user: {
      id: USUARIO_ID,
      aud: "authenticated",
      email: "teste@exemplo.test",
      app_metadata: {},
      user_metadata: {},
      created_at: "2026-01-01T00:00:00Z",
    },
  };
}

/** Uma chamada não simulada reprova o teste, em vez de passar despercebida. */
async function recusarNaoSimulada(rota: Route) {
  const pedido = rota.request();
  expect.soft(`${pedido.method()} ${pedido.url()}`, "chamada não simulada").toBe("");
  await rota.fulfill({ status: 500, json: { mensagem: "não simulado" } });
}

/** Intercepta todo o tráfego do Supabase, HTTP e WebSocket. */
export async function simularSupabase(page: Page, cenario: Cenario): Promise<void> {
  const { papel, perfisEvento = [], atrasoPerfilMs = [0, 0] } = cenario;
  let leiturasDoPerfil = 0;

  await page.routeWebSocket(/exemplo\.supabase\.co/, () => {
    // Aceita a conexão e fica em silêncio: o login não depende do Realtime.
  });

  await page.route("https://exemplo.supabase.co/**", async (rota) => {
    const url = new URL(rota.request().url());

    if (url.pathname === "/auth/v1/token") return rota.fulfill({ json: sessaoFalsa() });
    if (url.pathname === "/auth/v1/logout") return rota.fulfill({ status: 204 });

    if (url.pathname === "/rest/v1/perfis_funcionarios") {
      const atraso = atrasoPerfilMs[leiturasDoPerfil++] ?? 0;
      await new Promise((resolver) => setTimeout(resolver, atraso));

      // Mesma resposta do PostgREST para coluna inexistente: foi ela que
      // derrubou o login quando a aprovação passou a ser por evento.
      const inexistente = (url.searchParams.get("select") ?? "")
        .split(",")
        .find((coluna) => !COLUNAS_PERFIL.has(coluna));
      if (inexistente) {
        return rota.fulfill({
          status: 400,
          json: {
            code: "42703",
            message: `column perfis_funcionarios.${inexistente} does not exist`,
          },
        });
      }
      return rota.fulfill({ json: { nome_completo: "[TESTE] Pessoa", perfil_acesso: papel } });
    }

    if (url.pathname === "/rest/v1/perfis_evento") {
      return rota.fulfill({
        json: perfisEvento.map((status) => ({ status_aprovacao: status })),
      });
    }

    return recusarNaoSimulada(rota);
  });
}

/** Responde às rotas da API, com chaves no formato "GET /api/caixas/meu". */
export async function simularApi(
  page: Page,
  rotas: Record<string, (rota: Route) => unknown>,
): Promise<void> {
  await page.route("http://localhost:8080/**", async (rota) => {
    const pedido = rota.request();
    const responder = rotas[`${pedido.method()} ${new URL(pedido.url()).pathname}`];
    await (responder ? responder(rota) : recusarNaoSimulada(rota));
  });
}

export async function entrar(page: Page): Promise<void> {
  await page.goto("/auth");
  await page.locator("#login-email").fill("teste@exemplo.test");
  await page.locator("#login-password").fill("senha-de-teste");
  await page.getByRole("button", { name: "Entrar na Arena" }).click();
}
