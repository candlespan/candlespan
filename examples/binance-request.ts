const REST = 'https://data-api.binance.vision/api/v3';

/** Asks Binance's public API. Nobody has checked the answer yet. */
export function binanceRequest(fetch: typeof globalThis.fetch) {
  return async (path: string, params: Record<string, string>, signal: AbortSignal, badRequest?: string) => {
    let response: Response;
    try {
      response = await fetch(`${REST}/${path}?${new URLSearchParams(params)}`, { signal });
    } catch (cause) {
      if (signal.aborted) {
        throw cause;
      }
      throw new Error('Cannot read Binance: no network, or a refusal (such as a rate limit) that the browser hides', {
        cause,
      });
    }
    const { status } = response;
    if (status === 429 || status === 418) {
      throw new Error(`Binance rate limit (HTTP ${status}): too many requests from this address`);
    }
    if (status === 400 && badRequest) {
      throw new Error(badRequest);
    }
    if (!response.ok) {
      throw new Error(`Binance request failed (HTTP ${status})`);
    }
    return response.json() as Promise<unknown>;
  };
}
