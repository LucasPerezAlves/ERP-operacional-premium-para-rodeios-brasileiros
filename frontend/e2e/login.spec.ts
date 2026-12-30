import { expect, test, type Route } from "@playwright/test";
import { entrar, simularApi, simularSupabase, type Cenario } from "./apoio";

const listaVazia = (rota: Route) => rota.fulfill({ json: [] });

/** O que cada painel inicial consulta ao abrir. */
const ROTAS_DOS_PAINEIS = {
  "GET /api/caixas/abertos": listaVazia,
  "GET /api/caixas/fechados": listaVazia,
  "GET /api/caixas/sangrias": listaVazia,
  "GET /api/equipe": listaVazia,
  "GET /api/sos/abertos": listaVazia,
  "GET /api/caixas/meu": (rota: Route) => rota.fulfill({ status: 204 }),
};

const ENTRAM: Array<[string, Cenario, string]> = [
  ["admin sem perfil de evento", { papel: "MASTER_ADMIN" }, "/admin-dashboard"],
  [
    "admin com a primeira leitura lenta",
    { papel: "MASTER_ADMIN", atrasoPerfilMs: [1500, 0] },
    "/admin-dashboard",
  ],
  [
    "admin com a segunda leitura lenta",
    { papel: "MASTER_ADMIN", atrasoPerfilMs: [0, 1500] },
    "/admin-dashboard",
  ],
  [
    "operador aprovado",
    { papel: "OPERADOR", perfisEvento: ["APROVADO"] },
    "/operador-dashboard",
  ],
];

for (const [nome, cenario, rota] of ENTRAM) {
  test(`${nome} entra e permanece no painel`, async ({ page }) => {
    await simularSupabase(page, cenario);
    await simularApi(page, ROTAS_DOS_PAINEIS);

    await entrar(page);
    await expect(page).toHaveURL(rota);

    // O defeito do PR #10 mostrava o painel por um instante e voltava ao
    // início: conferir a URL uma vez só não o pegaria.
    await page.waitForTimeout(2000);
    await expect(page).toHaveURL(rota);
    await expect(page.getByRole("button", { name: "Sair" })).toBeVisible();
    // Painel aberto com a sessão já encerrada mostra "Sessão expirada".
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}

const FICAM: Array<[string, Cenario, string]> = [
  [
    "operador pendente",
    { papel: "OPERADOR", perfisEvento: ["PENDENTE"] },
    "Sua entrada ainda não foi autorizada pela gerência.",
  ],
  [
    "operador recusado",
    { papel: "OPERADOR", perfisEvento: ["REJEITADO"] },
    "Seu cadastro foi recusado pela gerência.",
  ],
  [
    "operador aprovado e depois removido da equipe",
    { papel: "OPERADOR", perfisEventoInativos: ["APROVADO"] },
    "Sua entrada ainda não foi autorizada pela gerência.",
  ],
];

for (const [nome, cenario, mensagem] of FICAM) {
  test(`${nome} não entra`, async ({ page }) => {
    await simularSupabase(page, cenario);
    await simularApi(page, {});

    await entrar(page);
    await expect(page.getByText(mensagem)).toBeVisible();
    await expect(page).toHaveURL("/auth");
  });
}
