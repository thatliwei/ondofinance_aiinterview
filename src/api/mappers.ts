import type { Quote } from "../domain";
import type { QuoteResponse, RiskStateResponse } from "./types";
import type { RiskState } from "../domain";

/** Map a domain Quote to the public API quote response. */
export function toQuoteResponse(quote: Quote): QuoteResponse {
  return {
    quote_id: quote.quote_id,
    symbol: quote.symbol,
    side: quote.side,
    quantity: quote.quantity,
    price: quote.price,
    expires_at: quote.expires_at,
    inventory_before_usd: quote.inventory_before_usd,
    reserved_delta_usd: quote.reserved_delta_usd,
    status: quote.status,
  };
}

/** Map a domain RiskState to the public API risk response. */
export function toRiskStateResponse(risk: RiskState): RiskStateResponse {
  return {
    symbol: risk.symbol,
    filled_inventory_usd: risk.filled_inventory_usd,
    active_reserved_inventory_usd: risk.active_reserved_inventory_usd,
    effective_inventory_usd: risk.effective_inventory_usd,
    inventory_limit_usd: risk.inventory_limit_usd,
  };
}
