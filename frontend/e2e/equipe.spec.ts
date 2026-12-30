import { expect, test, type Page, type Route } from "@playwright/test";
import { simularApi, simularSupabase, type StatusAprovacao } from "./apoio";

const NOME = "[TESTE] Maria Aparecida dos Santos";
const ROTA_EQUIPE = "/api/eventos/evento-1/equipe";

type Resposta = { status: number; json: object };

/** Equipe simulada com memória: a lista reflete o que a gerência decidiu. */
async function abrirEquipe(
  page: Page,
  opcoes: {
    aoDecidir?: () => Resposta;
    /** Segura a resposta da decisão até a promessa resolver. */
    antesDeDecidir?: Promise<void>;
    situacaoInicial?: StatusAprovacao;
    /** Responde GET /api/caixas/abertos; o número é a ordem da consulta. */
    caixasAbertos?: (rota: Route, consulta: number) => unknown;
  } = {},
) {
  const decisoes: string[] = [];
  let situacao: StatusAprovacao = opcoes.situacaoInicial ?? "PENDENTE";
  let consultas = 0;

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

  const decidir = (acao: string, nova: StatusAprovacao) => async (rota: Route) => {
    decisoes.push(acao);
    await opcoes.antesDeDecidir;
    const recusa = opcoes.aoDecidir?.();
    if (recusa) {
      // Outro admin decidiu antes: a próxima leitura já vem aprovada.
      situacao = "APROVADO";
      return rota.fulfill(recusa);
    }
    situacao = nova;
    return rota.fulfill({ json: perfil() });
  };

  const { emitirMudanca } = await simularSupabase(page, {
    papel: "MASTER_ADMIN",
    comSessao: true,
  });
  await simularApi(page, {
    "GET /api/eventos": (rota) =>
      rota.fulfill({ json: [{ id: "evento-1", nome: "[TESTE] Rodeio", status: "PUBLICADO" }] }),
    [`GET ${ROTA_EQUIPE}`]: (rota) => rota.fulfill({ json: [perfil()] }),
    "GET /api/caixas/abertos": (rota) => {
      consultas += 1;
      return opcoes.caixasAbertos
        ? opcoes.caixasAbertos(rota, consultas)
        : rota.fulfill({ json: [] });
    },
    "GET /api/sos/abertos": (rota) => rota.fulfill({ json: [] }),
    [`PUT ${ROTA_EQUIPE}/perfil-1/aprovar`]: decidir("aprovar", "APROVADO"),
    [`PUT ${ROTA_EQUIPE}/perfil-1/recusar`]: decidir("recusar", "REJEITADO"),
  });

  await page.goto("/admin-dashboard/equipe");
  await expect(page.getByText(NOME).first()).toBeVisible();
  return { decisoes, emitirMudanca, totalDeConsultas: () => consultas };
}

const caixaCom = (saldoEmEspecie: number) => ({
  json: [
    { id: "caixa-1", operadorId: "operador-1", saldoEmEspecie, status: "ABERTO", nivelAlerta: "NORMAL" },
  ],
});
const esperar = (ms: number) => new Promise<void>((resolver) => setTimeout(resolver, ms));

const botaoAprovar = (page: Page) => page.getByRole("button", { name: `Aprovar ${NOME}` });
const botaoRecusar = (page: Page) => page.getByRole("button", { name: `Recusar ${NOME}` });

test("aprovar libera o operador e o cartão deixa de ficar pendente", async ({ page }) => {
  const { decisoes } = await abrirEquipe(page);

  await botaoAprovar(page).click();

  await expect(page.getByRole("button", { name: "Nenhum caixa aberto" })).toBeVisible();
  await expect(botaoAprovar(page)).toHaveCount(0);
  expect(decisoes).toEqual(["aprovar"]);
});

test("recusar pede confirmação e tira o operador da lista", async ({ page }) => {
  const { decisoes } = await abrirEquipe(page);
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
  await abrirEquipe(page, { aoDecidir: () => ({ status: 409, json: { mensagem } }) });

  await botaoRecusar(page).click();
  await page.getByRole("button", { name: "Recusar operador" }).click();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("alert")).toContainText(mensagem);
  await expect(page.getByRole("button", { name: "Nenhum caixa aberto" })).toBeVisible();
});

test("durante a recusa não dá para fechar o modal como se tivesse cancelado", async ({ page }) => {
  let liberar = () => {};
  await abrirEquipe(page, { antesDeDecidir: new Promise((resolver) => (liberar = resolver)) });
  const modal = page.getByRole("dialog", { name: "Recusar operador" });

  await botaoRecusar(page).click();
  await modal.getByRole("button", { name: "Recusar operador" }).click();
  await expect(modal.getByRole("button", { name: "Voltar" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(modal).toBeVisible();

  liberar();
  await expect(modal).toHaveCount(0);
});

test("venda ao vivo atualiza o saldo sem esconder a equipe nem apagar o aviso", async ({ page }) => {
  const mensagem = "Este operador já foi aprovado. Atualize a página.";
  let saldo = 100;
  const { emitirMudanca } = await abrirEquipe(page, {
    aoDecidir: () => ({ status: 409, json: { mensagem } }),
    caixasAbertos: async (rota) => {
      await esperar(300);
      return rota.fulfill(caixaCom(saldo));
    },
  });
  await botaoRecusar(page).click();
  await page.getByRole("button", { name: "Recusar operador" }).click();
  await expect(page.getByRole("alert")).toContainText(mensagem);
  await expect(page.getByText(NOME)).toBeVisible();

  // Vigia a página inteira: basta o cartão sumir um instante para reprovar
  await page.evaluate((nome) => {
    const vigia = window as unknown as { sumiu: boolean };
    vigia.sumiu = false;
    new MutationObserver(() => {
      if (!document.body.innerText.includes(nome)) vigia.sumiu = true;
    }).observe(document.body, { childList: true, subtree: true });
  }, NOME);

  saldo = 350;
  await emitirMudanca("vendas", "INSERT");

  await expect(page.getByText("350,00")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { sumiu: boolean }).sumiu)).toBe(false);
  await expect(page.getByRole("alert")).toContainText(mensagem);
});

test("muitas vendas seguidas viram poucas consultas, sem deixar de atualizar", async ({ page }) => {
  let saldo = 100;
  const { emitirMudanca, totalDeConsultas } = await abrirEquipe(page, {
    situacaoInicial: "APROVADO",
    caixasAbertos: (rota) => rota.fulfill(caixaCom(saldo)),
  });
  const antes = totalDeConsultas();

  for (let venda = 1; venda <= 20; venda++) {
    saldo = 100 + venda * 10;
    await emitirMudanca("vendas", "INSERT");
    await esperar(100);
  }

  await expect(page.getByText("300,00")).toBeVisible();
  expect(totalDeConsultas() - antes).toBeLessThanOrEqual(5);
});

test("resposta atrasada não devolve um saldo antigo à tela", async ({ page }) => {
  let aoVivo = 0;
  let contando = false;
  const { emitirMudanca } = await abrirEquipe(page, {
    situacaoInicial: "APROVADO",
    caixasAbertos: async (rota) => {
      if (!contando) return rota.fulfill(caixaCom(100));
      aoVivo += 1;
      if (aoVivo > 1) return rota.fulfill(caixaCom(300));
      await esperar(3000);
      return rota.fulfill(caixaCom(200));
    },
  });
  await expect(page.getByText("100,00")).toBeVisible();
  contando = true;

  await emitirMudanca("vendas", "INSERT");
  await expect.poll(() => aoVivo).toBe(1);
  await emitirMudanca("vendas", "INSERT");
  await expect(page.getByText("300,00")).toBeVisible();

  await esperar(3000);
  await expect(page.getByText("300,00")).toBeVisible();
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
