# Deploy DevKit MCP

The personal website already uses its own Astro Cloudflare Worker and build. DevKit uses a separate Worker and configuration file. PR checks use no Cloudflare credentials. This runbook requires approval before first external publication, hosted preview, production, or DNS changes.

## Public export

From the website root run `node scripts/devkit/export.mjs /tmp/devkit-export` with an unused destination. Review the allowlisted export, MIT licence and the bundled CLI's third-party licence. Use a standalone lockfile and run `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm devkit:build` and `pnpm mcp:build`. Verify the CLI, bootstrap script and `SHA256SUMS` before approving publication. Keep the website repository private and publish only the reviewed DevKit export.

Record the exact standalone commit for both preview and production. After source publication is approved, dispatch the artifact workflow on the approved tag and verify the downloaded files with `gh attestation verify <file> --repo MattBunch/devkit-mcp` and `sha256sum --check SHA256SUMS`. Include both licence files with the release assets.

## Preview qualification

1. Confirm the account is on Workers Free and has request headroom. From the approved standalone commit run `pnpm mcp:build` and record uncompressed and gzip size.
2. After preview approval run `pnpm exec wrangler deploy -c workers/mcp/wrangler.jsonc --env preview` from that commit. Run `pnpm mcp:smoke <preview-base-url> --public-paths`. Record the commit, Worker version, and read-only Codex and MCP Inspector results. Claude Code interoperability is optional.
3. Pace the 700 timed requests as seven batches of 100 covering modern discovery, legacy initialization and discovery, typical and maximum-size plans, environment diff and resource reads. Keep the whole qualification run at or below 800 Worker requests. Record first requests, timed batches and client checks separately. Filter Cloudflare analytics to the exact Worker version and wait for the full window to populate. Require representative p99 CPU strictly below 8 ms, zero runtime resource errors, memory within the 128 MB isolate limit and an uncompressed bundle below 1 MiB. Verify the website before and after.

## Public routes and edge limits

The public Streamable HTTP endpoint is `https://mcp.mattbunch.dev/devkit-mcp`. The health endpoint is `https://mcp.mattbunch.dev/devkit-mcp/health`. The website documentation remains at `https://mattbunch.dev/mcp/`. The legacy `/mcp` and `/health` paths remain available on the local and preview Worker.

The Worker limits request bodies to 32 KiB, rejects browser origins on the MCP route, and rejects query strings, cookies and authorization headers there. Health is uncached and allows browser requests from the website origin. The tools validate inputs, return read-only plans, and cap tool results at about 128 KiB. The production Worker exposes its custom domain only.

The Free zone has room for a custom WAF rule. Its sole rate-limit rule is already used by the existing Leaked credential check. Keep that rule and the default response protections. The native Workers Rate Limiting binding runs inside an invocation and uses approximate counters per Cloudflare location. It can spare tool execution during bursts, but blocked requests still consume the shared Workers request allowance. Leave it out of the initial release. Reassess if real traffic shows a need to throttle valid-looking MCP calls.

In the dashboard, select **mattbunch.dev → Security → Security rules → Create rule → Custom rules**. Name the rule **DevKit MCP public routes only**, select **Edit expression**, and paste:

```text
(http.host eq "mcp.mattbunch.dev" and not (
  (http.request.uri.path eq "/devkit-mcp" and http.request.method eq "POST")
  or
  (http.request.uri.path eq "/devkit-mcp/health" and http.request.method in {"GET" "HEAD"})
))
```

Choose **Block** with the default response. Save as a draft if the cutover has yet to be approved. Enable the rule before attaching the custom domain. This blocks all other path and method combinations on the MCP hostname. The rule leaves the main website and its `/mcp/` documentation outside its scope.

Track combined account usage in UTC. At 80,000 requests in a day, or sooner if projected MCP traffic threatens the website's remaining allowance, add a temporary custom rule named **DevKit MCP emergency stop** with action **Block** and this expression:

```text
(http.host eq "mcp.mattbunch.dev")
```

Enable the emergency rule only during an incident. Keep it disabled in normal operation. Once cutover is approved and the domain is attached, verify MCP discovery and a read-only call, GET and HEAD health, and HTTP 403 for an unsupported path or method. Check the website home and its `/mcp/` page after applying the rule.

## First production deployment

1. Get approval for the exact qualified commit and custom-domain change. Deploy the first version from that commit with `pnpm exec wrangler deploy -c workers/mcp/wrangler.jsonc --env production`. The production Worker has `workers.dev` and version URLs disabled.
2. With the edge rules in place, use **Workers & Pages → mattbunch-devkit-mcp → Settings → Domains & Routes → Add → Custom Domain** to attach `mcp.mattbunch.dev`. Cloudflare creates the DNS record and TLS certificate.
3. Run `pnpm mcp:smoke https://mcp.mattbunch.dev --public-paths`. Verify a real read-only client dry run, browser health from `https://mattbunch.dev` and the website. After verification update the website's client commands, health endpoint and release links.
4. Configure the public repository's production environment with owner review and restrictions to reviewed release refs. Set the `CLOUDFLARE_ACCOUNT_ID` variable and a scoped `CLOUDFLARE_API_TOKEN` secret. The dispatch workflow uploads and deploys the exact reviewed commit for future releases and smoke-tests the public endpoints.

If first-launch verification fails, block or detach the MCP hostname and verify the website. For future releases, roll back to the last known good production version.

## Personal-use exception

On 5 December 2026, the owner accepted continued personal use of the existing `mattbunch-devkit-mcp-preview` deployment. This exception applies to commit `822d829e20f88b635c183e2d263958d27c96d943`, Worker version `5173998f-4bbe-4f23-a141-c03dad1533d6`.

**Preview CPU benchmark result — FAIL.** Cloudflare reported 9.60 ms p99 CPU across 801 invocations in the version-filtered 30-minute view. All 700 timed requests completed. The dashboard recorded zero Worker runtime errors, 20.55 MB p99 memory and four client cancellations whose cause remains unresolved. The hosted Codex dry run and MCP Inspector checks passed.

The exception authorizes personal use of this deployed preview only. Production qualification still requires representative hosted p99 CPU strictly below 8 ms and zero observed runtime resource errors. PR #36 merge and production deployment require their own approvals.

## Limits, incidents, and rollback

Budget NZ$0 extra recurring infrastructure. The Worker uses no storage, inference, database, paid analytics or paid authentication. Workers Free currently provides 100,000 requests daily per account, 10 ms CPU per invocation, 128 MB isolate memory, 64 MiB uncompressed Worker size and one second startup. Existing website traffic and MCP can share the account request allowance. Private CI also draws from the GitHub account's included compute; use stop-on-overage settings.

Oversized messages get 413. Zone throttling can return 429. At account quota exhaustion or runtime limits Cloudflare can respond before application code runs. The website configurator and CLI resolve from bundled data. For a quota incident disable the MCP domain route and public preview until the cause is understood. Never upgrade automatically.

For a bad release use **Deployments → Rollback** or `pnpm exec wrangler rollback <VERSION_ID> -c workers/mcp/wrangler.jsonc --env production`. Keep the previous reviewed export and release artifacts for redeploy after Cloudflare's current 30-day version retention. Recheck health, discovery and a representative call after rollback.

- [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/)
- [Custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)
- [Workers metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)
- [WAF rate limiting availability](https://developers.cloudflare.com/waf/rate-limiting-rules/#availability)
