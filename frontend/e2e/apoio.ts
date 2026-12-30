import { expect, type Page, type Route } from "@playwright/test";

export type Papel = "MASTER_ADMIN" | "OPERADOR";
export type StatusAprovacao = "PENDENTE" | "APROVADO" | "REJEITADO";

export interface Cenario {
  papel: Papel;
  /** Situação da pessoa em cada evento de que ela faz parte. */
  perfisEvento?: StatusAprovacao[];
  /** Eventos de que ela foi removida (ativo = false). */
  perfisEventoInativos?: StatusAprovacao[];
  /** Atraso da 1ª e da 2ª leitura do perfil, em ms. */
  atrasoPerfilMs?: [number, number];
  /** Começa com a sessão já aberta, sem passar pelo login. */
  comSessao?: boolean;
}

const USUARIO_ID = "00000000-0000-4000-8000-000000000001";

/** Colunas de cada tabela que o front lê direto do Supabase. */
const COLUNAS: Record<string, string[]> = {
  perfis_funcionarios: [
    "id", "nome_completo", "email", "pin_hash", "foto_url", "perfil_acesso", "ativo",
    "criado_em", "atualizado_em",
  ],
  perfis_evento: [
    "id", "evento_id", "funcionario_id", "cargo", "area_trabalho", "status_aprovacao",
    "limite_atencao", "limite_critico", "ativo", "criado_em", "atualizado_em",
  ],
};

type Linha = Record<string, string | boolean>;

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

/**
 * Responde como o PostgREST: coluna inexistente (no select ou num filtro) dá
 * 400 e os filtros valem de verdade. Foi uma coluna removida que derrubou o
 * login quando a aprovação passou a ser por evento.
 */
async function responderTabela(rota: Route, tabela: string, linhas: Linha[]) {
  const pedido = rota.request();
  const { searchParams } = new URL(pedido.url());
  const selecionadas = (searchParams.get("select") ?? "").split(",");
  const filtros = [...searchParams].filter(([nome]) => nome !== "select");

  const inexistente = [...selecionadas, ...filtros.map(([nome]) => nome)].find(
    (coluna) => !COLUNAS[tabela].includes(coluna),
  );
  if (inexistente) {
    return rota.fulfill({
      status: 400,
      json: { code: "42703", message: `column ${tabela}.${inexistente} does not exist` },
    });
  }
  if (filtros.some(([, valor]) => !valor.startsWith("eq."))) return recusarNaoSimulada(rota);

  const encontradas = linhas
    .filter((linha) => filtros.every(([nome, valor]) => `eq.${linha[nome]}` === valor))
    .map((linha) => Object.fromEntries(selecionadas.map((coluna) => [coluna, linha[coluna]])));

  // .single(): um objeto, ou 406 quando não há exatamente uma linha
  if (pedido.headers().accept?.includes("vnd.pgrst.object")) {
    return encontradas.length === 1
      ? rota.fulfill({ json: encontradas[0] })
      : rota.fulfill({ status: 406, json: { code: "PGRST116", message: "0 ou várias linhas" } });
  }
  return rota.fulfill({ json: encontradas });
}

/**
 * Broadcast do Realtime (realtime-js 2.x): um byte de tipo, seis de tamanhos,
 * os textos (join_ref, ref, tópico, evento, metadados) e o conteúdo em JSON.
 */
function lerBroadcast(quadro: Buffer): { topico: string; evento: string; conteudo: unknown } | null {
  const TIPO_BROADCAST = 3;
  const CABECALHO = 7;
  if (quadro[0] !== TIPO_BROADCAST) return null;

  let posicao = CABECALHO;
  const [, , topico, evento] = [1, 2, 3, 4, 5].map((indice) => {
    const texto = quadro.toString("utf8", posicao, posicao + quadro[indice]);
    posicao += quadro[indice];
    return texto;
  });
  return { topico, evento, conteudo: JSON.parse(quadro.toString("utf8", posicao)) };
}

export interface Realtime {
  /** Avisos "sos" que o front enviou. */
  broadcastsSos: unknown[];
  /** Entrega uma mudança de tabela a quem assinou, como o banco faria. */
  emitirMudanca: (tabela: string, tipo: "INSERT" | "UPDATE") => Promise<void>;
}

/** Realtime simulado: aceita assinaturas, guarda os SOS e entrega mudanças. */
async function simularRealtime(page: Page): Promise<Realtime> {
  const broadcastsSos: unknown[] = [];
  type Ouvinte = { tabela: string; entregar: (tipo: string) => void };
  // Por tópico: quem sai e assina de novo o mesmo canal não recebe em dobro
  const ouvintesPorTopico = new Map<string, Ouvinte[]>();

  await page.routeWebSocket(/exemplo\.supabase\.co/, (conexao) => {
    conexao.onMessage((mensagem) => {
      if (typeof mensagem !== "string") {
        const aviso = lerBroadcast(mensagem);
        if (aviso?.topico === "realtime:arena-sos" && aviso.evento === "sos") {
          broadcastsSos.push(aviso.conteudo);
        }
        return;
      }

      const [joinRef, ref, topico, evento, conteudo] = JSON.parse(mensagem);
      if (!["phx_join", "phx_leave", "heartbeat"].includes(evento)) return;
      // Ids a partir de 1: o realtime-js descarta mudanças com id 0
      const assinaturas = ((conteudo?.config?.postgres_changes ?? []) as Array<{ table: string }>).map(
        (item, indice) => ({ ...item, id: indice + 1 }),
      );
      conexao.send(
        JSON.stringify([
          joinRef,
          ref,
          topico,
          "phx_reply",
          { status: "ok", response: { postgres_changes: assinaturas } },
        ]),
      );
      if (evento === "phx_leave") ouvintesPorTopico.delete(topico);
      if (evento !== "phx_join") return;
      ouvintesPorTopico.set(
        topico,
        assinaturas.map(({ id, table }) => ({
          tabela: table,
          entregar: (tipo) =>
            conexao.send(
              JSON.stringify([
                null,
                null,
                topico,
                "postgres_changes",
                {
                  ids: [id],
                  data: {
                    schema: "public",
                    table,
                    type: tipo,
                    commit_timestamp: "2027-01-22T20:00:00Z",
                    columns: [],
                    record: {},
                    old_record: {},
                    errors: null,
                  },
                },
              ]),
            ),
        })),
      );
    });
  });

  return {
    broadcastsSos,
    emitirMudanca: async (tabela, tipo) => {
      const interessados = () =>
        [...ouvintesPorTopico.values()].flat().filter((ouvinte) => ouvinte.tabela === tabela);
      await expect.poll(() => interessados().length, "assinatura do Realtime").toBeGreaterThan(0);
      interessados().forEach((ouvinte) => ouvinte.entregar(tipo));
    },
  };
}

/** Intercepta todo o tráfego do Supabase (HTTP e WebSocket) e as fontes externas. */
export async function simularSupabase(page: Page, cenario: Cenario): Promise<Realtime> {
  const { papel, perfisEvento = [], perfisEventoInativos = [], atrasoPerfilMs = [0, 0] } = cenario;
  let leiturasDoPerfil = 0;

  if (cenario.comSessao) {
    await page.addInitScript((sessao) => {
      localStorage.setItem("sb-exemplo-auth-token", JSON.stringify(sessao));
    }, sessaoFalsa());
  }

  const perfis: Linha[] = [
    { id: USUARIO_ID, nome_completo: "[TESTE] Pessoa", perfil_acesso: papel, ativo: true },
  ];
  const equipe: Linha[] = [
    ...perfisEvento.map((status) => ({ status_aprovacao: status, ativo: true })),
    ...perfisEventoInativos.map((status) => ({ status_aprovacao: status, ativo: false })),
  ].map((linha) => ({ ...linha, funcionario_id: USUARIO_ID }));

  // Um CDN lento não pode reprovar o teste: a página usa a fonte reserva.
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (rota) => rota.abort());

  const realtime = await simularRealtime(page);

  await page.route("https://exemplo.supabase.co/**", async (rota) => {
    const { pathname } = new URL(rota.request().url());

    if (pathname === "/auth/v1/token") return rota.fulfill({ json: sessaoFalsa() });
    if (pathname === "/auth/v1/logout") return rota.fulfill({ status: 204 });

    if (pathname === "/rest/v1/perfis_funcionarios") {
      const atraso = atrasoPerfilMs[leiturasDoPerfil++] ?? 0;
      await new Promise((resolver) => setTimeout(resolver, atraso));
      return responderTabela(rota, "perfis_funcionarios", perfis);
    }
    if (pathname === "/rest/v1/perfis_evento") {
      return responderTabela(rota, "perfis_evento", equipe);
    }
    return recusarNaoSimulada(rota);
  });

  return realtime;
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
