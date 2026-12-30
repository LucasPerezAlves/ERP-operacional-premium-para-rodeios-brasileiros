import { expect, test, type Page, type Route } from "@playwright/test";
import { simularApi, simularSupabase, type StatusAprovacao } from "./apoio";

const NOME = "[TESTE] Maria Aparecida dos Santos";
const ROTA_EQUIPE = "/api/eventos/evento-1/equipe";

type Resposta = { status: number; json: object };

/** Equipe simulada com memória: a lista reflete o que a gerência decidiu. */
async function abrirEquipe(page: Page, aoDecidir?: () => Resposta) {
  const decisoes: string[] = [];
  let situacao: StatusAprovacao = "PENDENTE";

  const perfil = () => ({
    id: "perfil-1",
    eventoId: "evento-1",
    funcionarioId: "operador-1",
    nomeCompleto: NOME,
    email: "operador@exemplo.test",
    fotoUrl: null,
    perfilAcesso: "OPERADOR",
    cargo: "CAIXA",
    areaTrabalho: "Bilheteria",
    statusAprovacao: situacao,
    limiteAtencao: 500,
    limiteCritico: 1000,
    ativo: true,
  });

  const decidir = (acao: string, nova: StatusAprovacao) => (rota: Route) => {
    decisoes.push(acao);
    const recusa = aoDecidir?.();
    if (recusa) {
      // Outro admin decidiu antes: a próxima leitura já vem aprovada.
      situacao = "APROVADO";
      return rota.fulfill(recusa);
    }
    situacao = nova;
    return rota.fulfill({ json: perfil() });
  };

  await simularSupabase(page, { papel: "MASTER_ADMIN", comSessao: true });
  await simularApi(page, {
    "GET /api/eventos": (rota) =>
      rota.fulfill({ json: [{ id: "evento-1", nome: "[TESTE] Rodeio", status: "PUBLICADO" }] }),
    [`GET ${ROTA_EQUIPE}`]: (rota) => rota.fulfill({ json: [perfil()] }),
    "GET /api/caixas/abertos": (rota) => rota.fulfill({ json: [] }),
    "GET /api/sos/abertos": (rota) => rota.fulfill({ json: [] }),
    [`PUT ${ROTA_EQUIPE}/perfil-1/aprovar`]: decidir("aprovar", "APROVADO"),
    [`PUT ${ROTA_EQUIPE}/perfil-1/recusar`]: decidir("recusar", "REJEITADO"),
  });

  await page.goto("/admin-dashboard/equipe");
  await expect(page.getByText(NOME)).toBeVisible();
  return decisoes;
}

const botaoAprovar = (page: Page) => page.getByRole("button", { name: `Aprovar ${NOME}` });
const botaoRecusar = (page: Page) => page.getByRole("button", { name: `Recusar ${NOME}` });

test("aprovar libera o operador e o cartão deixa de ficar pendente", async ({ page }) => {
  const decisoes = await abrirEquipe(page);

  await botaoAprovar(page).click();

  await expect(page.getByRole("button", { name: "Nenhum caixa aberto" })).toBeVisible();
  await expect(botaoAprovar(page)).toHaveCount(0);
  expect(decisoes).toEqual(["aprovar"]);
});

test("recusar pede confirmação e tira o operador da lista", async ({ page }) => {
  const decisoes = await abrirEquipe(page);
  const modal = page.getByRole("dialog", { name: "Recusar operador" });

  await botaoRecusar(page).click();
  await expect(modal).toContainText(
    `${NOME} não terá acesso a este evento. Você pode adicionar a pessoa de novo depois.`,
  );
  await modal.getByRole("button", { name: "Voltar" }).click();
  await expect(modal).toHaveCount(0);
  expect(decisoes).toEqual([]);

  await botaoRecusar(page).click();
  await modal.getByRole("button", { name: "Recusar operador" }).click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByText(NOME)).toHaveCount(0);
  expect(decisoes).toEqual(["recusar"]);
});

test("se outro admin já decidiu, mostra o motivo e atualiza a lista", async ({ page }) => {
  const mensagem = "Este operador já foi aprovado. Atualize a página.";
  await abrirEquipe(page, () => ({ status: 409, json: { mensagem } }));

  await botaoRecusar(page).click();
  await page.getByRole("button", { name: "Recusar operador" }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText(mensagem);
  await expect(page.getByRole("button", { name: "Nenhum caixa aberto" })).toBeVisible();
});

test.describe("no celular", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("os dois botões cabem na tela", async ({ page }) => {
    await abrirEquipe(page);

    for (const botao of [botaoAprovar(page), botaoRecusar(page)]) {
      await botao.scrollIntoViewIfNeeded();
      const caixa = await botao.boundingBox();
      expect(caixa).not.toBeNull();
      expect(caixa!.x).toBeGreaterThanOrEqual(0);
      expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(390);
    }
  });
});
