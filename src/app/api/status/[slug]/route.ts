import { getPublicStatusPage, STATUS_TTL_SECONDS } from "@/lib/queries/status-page-public";

// GET /api/status/<slug>: the same public data as /s/<slug>, as JSON.
// For embedding a status badge in another site, or scripts.
//
//   X-Cache: HIT   -> served from Redis, Postgres untouched
//   X-Cache: MISS  -> loaded from Postgres, now stored in Redis for 30s
//
// Cache-Control lets browsers and proxies (like Caddy, milestone 9) keep
// a copy for a few seconds too: a second layer of caching in front of ours.
export async function GET(_req: Request, ctx: RouteContext<"/api/status/[slug]">) {
  const { slug } = await ctx.params;
  const { value, hit } = await getPublicStatusPage(slug);

  const headers = {
    "X-Cache": hit ? "HIT" : "MISS",
    // Public data, readable from any website.
    "Access-Control-Allow-Origin": "*",
  };

  if (!value) {
    return Response.json(
      { error: "not_found" },
      { status: 404, headers: { ...headers, "Cache-Control": "public, max-age=10" } },
    );
  }
  return Response.json(value, {
    headers: { ...headers, "Cache-Control": `public, max-age=${STATUS_TTL_SECONDS}` },
  });
}
