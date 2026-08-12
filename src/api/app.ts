import { Hono } from "hono";
import type { QuoteService } from "../domain";
import { handleRouteError, toErrorResponse } from "./errors";
import { toQuoteResponse, toRiskStateResponse } from "./mappers";
import { parseCreateQuoteRequest } from "./validation";

/**
 * Build the Hono HTTP app wired to a {@link QuoteService}.
 *
 * Routes:
 * - `POST /quotes`
 * - `POST /quotes/:quote_id/accept`
 * - `GET /risk/:symbol`
 */
export function createApp(service: QuoteService) {
  const app = new Hono();

  app.post("/quotes", async (c) => {
    try {
      let raw: unknown;
      try {
        raw = await c.req.json();
      } catch {
        return c.json(
          toErrorResponse("VALIDATION_ERROR", "Invalid JSON body"),
          400,
        );
      }

      const body = parseCreateQuoteRequest(raw);
      const quote = await service.createQuote(body);
      return c.json(toQuoteResponse(quote), 201);
    } catch (error) {
      return handleRouteError(error, c);
    }
  });

  app.post("/quotes/:quote_id/accept", async (c) => {
    try {
      const quoteId = c.req.param("quote_id");
      const quote = await service.acceptQuote(quoteId);
      return c.json(toQuoteResponse(quote), 200);
    } catch (error) {
      return handleRouteError(error, c);
    }
  });

  app.get("/risk/:symbol", (c) => {
    try {
      const symbol = c.req.param("symbol");
      const risk = service.getRiskState(symbol);
      return c.json(toRiskStateResponse(risk), 200);
    } catch (error) {
      return handleRouteError(error, c);
    }
  });

  return app;
}

/** Hono app type returned by {@link createApp}. */
export type App = ReturnType<typeof createApp>;
