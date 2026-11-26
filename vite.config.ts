import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Optional live bridge to the local Antigravity Language Server ConversationService.
 * Uses the documented ANTIGRAVITY_LS_ADDRESS and ANTIGRAVITY_CSRF_TOKEN env vars
 * when present; cleanly reports offline/demo fallback otherwise.
 */
function antigravityLiveBridge(): Plugin {
  return {
    name: "antigravity-live-bridge",
    configureServer(server) {
      server.middlewares.use("/api/antigravity/live", async (_req, res) => {
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        const addr = process.env.ANTIGRAVITY_LS_ADDRESS;
        const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;

        if (!addr || !csrf) {
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              connected: false,
              reason: "ANTIGRAVITY_LS_ADDRESS/CSRF não definidos neste terminal (rodando em modo Simulação Rica).",
              conversations: [],
              timestamp: new Date().toISOString(),
            })
          );
          return;
        }

        try {
          const upstream = await fetch(
            `http://${addr}/product.v1.ConversationService/ListConversations`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "Connect-Protocol-Version": "1",
                "x-antigravity-csrf-token": csrf,
              },
              body: JSON.stringify({ pageSize: 25, includeArchived: false }),
              signal: AbortSignal.timeout(2500),
            }
          );

          if (!upstream.ok) {
            res.statusCode = 200;
            res.end(
              JSON.stringify({
                connected: false,
                reason: `Antigravity LS retornou HTTP ${upstream.status}`,
                conversations: [],
                timestamp: new Date().toISOString(),
              })
            );
            return;
          }

          const data = (await upstream.json()) as { conversations?: unknown[] };
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              connected: true,
              conversations: data.conversations ?? [],
              timestamp: new Date().toISOString(),
            })
          );
        } catch (err) {
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              connected: false,
              reason: err instanceof Error ? err.message : "Erro ao consultar Antigravity LS",
              conversations: [],
              timestamp: new Date().toISOString(),
            })
          );
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), antigravityLiveBridge()],
  server: {
    port: 5179,
    host: "127.0.0.1",
  },
});
