import { serve } from "@hono/node-server";
import { APP_CONFIG } from "../config";
import { QuoteService } from "../domain";
import { MemoryStore } from "../storage";
import { createApp } from "./app";

/**
 * Process entrypoint: wire config → MemoryStore → QuoteService → HTTP server.
 * Listens on `PORT` or 3000.
 */
const port = Number(process.env.PORT ?? 3000);

const store = new MemoryStore(APP_CONFIG.initial_inventory_usd);
const service = new QuoteService({
  config: APP_CONFIG,
  store,
});
const app = createApp(service);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Quote service listening on http://localhost:${info.port}`);
});
