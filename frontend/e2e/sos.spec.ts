import { expect, test, type Page, type Route } from "@playwright/test";
import { simularApi, simularSupabase } from "./apoio";

const CAIXA = {
  id: "caixa-1",
  operadorId: "operador-1",
  saldoInicial: 200,
  saldoEmEspecie: 270,
  status: "ABERTO",
  dataAbertura: "2027-01-22T18:00:00Z",
  nivelAlerta: "NORMAL",
};

/** Abre o PDV com caixa aberto e aciona o SOS; a API responde o que o teste pedir. */
async function acionarSos(
  page: Page,
  responder: (rota: Route) => unknown,
  { fechaOCaixa = false } = {},
) {
  let caixaAberto = true;
  const { broadcastsSos } = await simularSupabase(page, {
    papel: "OPERADOR",
    perfisEvento: ["APROVADO"],
    comSessao: true,
  });
  await simularApi(page, {
    "GET /api/caixas/meu": (rota) =>
      caixaAberto ? rota.fulfill({ json: CAIXA }) : rota.fulfill({ status: 204 }),
    "POST /api/sos": (rota) => {
      if (fechaOCaixa) caixaAberto = false;
      return responder(rota);
    },
  });

  await page.goto("/operador-dashboard/venda");
  await page.getByRole("button", { name: "SOS Gerência" }).click();
  await page.getByRole("button", { name: "Preciso de troco" }).click();
  return broadcastsSos;
}

test("SOS registrado avisa a gerência com o número do registro", async ({ page }) => {
  const avisos = await acionarSos(page, (rota) =>
    rota.fulfill({ status: 201, json: { id: "sos-1", criadoEm: "2027-01-22T20:00:00Z" } }),
  );

  await expect(page.getByText("Gerência acionada", { exact: true })).toBeVisible();
  expect(avisos).toHaveLength(1);
  expect(avisos[0]).toMatchObject({ id: "sos-1", caixaId: "caixa-1", categoria: "TROCO" });
});

test("caixa de outro operador: mostra o motivo e não avisa a gerência", async ({ page }) => {
  const mensagem = "Este caixa pertence a outro operador. Acione o SOS pelo seu próprio caixa.";
  const avisos = await acionarSos(page, (rota) => rota.fulfill({ status: 403, json: { mensagem } }));

  await expect(page.getByRole("alert")).toContainText(mensagem);
  await expect(page.getByRole("button", { name: "SOS Gerência" })).toBeEnabled();
  expect(avisos).toEqual([]);
});

test("caixa já fechado: volta ao início com o motivo e não avisa a gerência", async ({ page }) => {
  const mensagem = "Este caixa já foi fechado. Nenhum lançamento é permitido.";
  const avisos = await acionarSos(
    page,
    (rota) => rota.fulfill({ status: 409, json: { mensagem } }),
    { fechaOCaixa: true },
  );

  await expect(page).toHaveURL("/operador-dashboard");
  await expect(page.getByText("Aguardando gerência abrir caixa")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText(mensagem);
  expect(avisos).toEqual([]);
});

const API_FORA_DO_AR: Array<[string, (rota: Route) => unknown]> = [
  ["sem conexão", (rota) => rota.abort("connectionrefused")],
  ["erro interno", (rota) => rota.fulfill({ status: 500, json: {} })],
];

for (const [situacao, responder] of API_FORA_DO_AR) {
  test(`API fora do ar (${situacao}): o aviso sai mesmo assim`, async ({ page }) => {
    const avisos = await acionarSos(page, responder);

    await expect(page.getByText("Gerência acionada", { exact: true })).toBeVisible();
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({ id: null, caixaId: "caixa-1" });
  });
}
