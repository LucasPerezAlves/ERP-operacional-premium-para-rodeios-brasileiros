import { defineConfig, devices } from "@playwright/test";

const PORTA = 4173;

/**
 * Testes de navegador contra o build de produção. O endereço do Supabase é
 * fictício: todo o tráfego é interceptado em e2e/apoio.ts, então nenhum teste
 * precisa de segredo nem alcança o banco real.
 */
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${PORTA}`,
    locale: "pt-BR",
    trace: "retain-on-failure",
  },
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORTA} --strictPort`,
    url: `http://localhost:${PORTA}`,
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: "https://exemplo.supabase.co",
      VITE_SUPABASE_ANON_KEY: "chave-de-teste",
      VITE_API_URL: "http://localhost:8080",
    },
  },
});
