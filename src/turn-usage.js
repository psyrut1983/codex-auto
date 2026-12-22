export const TOKEN_FIELDS = ["totalTokens", "inputTokens", "cachedInputTokens", "cacheWriteInputTokens", "outputTokens", "reasoningOutputTokens"]         ;
                                                                             

export function tokenCounts(value         )                     {
  if (!value || typeof value !== "object") return null;
  const source = value                           ;
  const result = Object.fromEntries(TOKEN_FIELDS.map(key => {
    const number = source[key];
    return [key, typeof number === "number" && Number.isSafeInteger(number) && number >= 0 ? number : null];
  }))               ;
  return TOKEN_FIELDS.some(key => result[key] !== null) ? result : null;
}

export const zeroTokens = ()              => Object.fromEntries(TOKEN_FIELDS.map(key => [key, 0]))               ;

export function turnUsage(baseline                    , total                    , last                    ) {
  const reset = baseline && total && TOKEN_FIELDS.some(key => baseline[key] !== null && total[key] !== null && total[key]  < baseline[key] );
  const counts = baseline && total && !reset ? Object.fromEntries(TOKEN_FIELDS.map(key =>
    [key, baseline[key] === null || total[key] === null ? null : total[key]  - baseline[key] ]))                : null;
  return {
    source: "codex-thread-token-usage", method: "cumulative-difference",
    availability: reset ? "counter-reset" : !total ? "not-reported" : !baseline ? "baseline-unavailable" : "reported",
    counts, threadTotal: total, lastModelResponse: last,
  };
}
