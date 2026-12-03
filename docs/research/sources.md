# Sources consulted (all accessed 2026-11-26)

Access method: `curl`/GitHub REST API from the research box, or a web fetch tool. "200" = page retrieved. npm website pages returned 403 to automated fetches; npm registry JSON endpoints were used instead.

## Project verification
REA = https://github.com/morluto/rea (confirmed by the owner, Matthew Marinelli, 2026-11-26). Verification record for the URL in the original mandate, which was corrected: `github.com/anthropics/rea` returned 404 on the web and API, and the `anthropics` org lists no `rea` repo.
- https://github.com/morluto/rea — 200 (full clone; audited at tag `rea-agents-6.10.1`, commit `8bb01b514ac766c0c3ecc8f362bd38186eaec9c2`)
- https://api.github.com/repos/morluto/rea/releases
- https://github.com/advisories/GHSA-g3hv-75wg-m249
- Published package `rea-agents@6.10.1` (installed with `--ignore-scripts`; MCP catalog enumerated over stdio)
- https://api.github.com/users/morluto — account type User
- https://rea.tools — 200
- https://registry.npmjs.org/rea-agents — maintainer `morluto`, latest 6.10.1
- https://github.com/HKUDS/CLI-Anything — 200 (shallow clone reviewed)
- https://api.github.com/orgs/HKUDS — "Data Intelligence Lab@HKU"
- https://arxiv.org/abs/2606.03854 — "CLI-Anything: Towards Agent-Native Computer Use"
- https://clianything.cc — 200

## MCP
- https://modelcontextprotocol.io/specification/2026-07-28 — 200
- https://modelcontextprotocol.io/specification/2026-07-28/server/tools — 200
- https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization — 200
- https://github.com/modelcontextprotocol/modelcontextprotocol (changelog, docs.json, LICENSE)
- https://github.com/modelcontextprotocol/typescript-sdk ; https://registry.npmjs.org/@modelcontextprotocol/server ; https://registry.npmjs.org/@modelcontextprotocol/client ; https://registry.npmjs.org/@modelcontextprotocol/sdk
- https://github.com/modelcontextprotocol/registry ; https://registry.modelcontextprotocol.io/v0/servers — 200
- https://aaif.io — 200

## Landscape
smithery.ai · composio.dev · github.com/ComposioHQ/composio · zapier.com/mcp · mcp.pipedream.com · glama.ai/mcp/servers · pulsemcp.com · hub.docker.com/mcp · github.com/docker/mcp-gateway · github.com/IBM/mcp-context-forge · github.com/microsoft/mcp-gateway · github.com/punkpeye/awesome-mcp-servers · github.com/modelcontextprotocol/servers · gofastmcp.com/integrations/openapi · github.com/PrefectHQ/fastmcp · speakeasy.com · stainless.com · openapi-generator.tech · github.com/alufers/mitmproxy2swagger · getpostman.com · github.com/Kong/insomnia · akto.io · github.com/NationalSecurityAgency/ghidra · ghidra-sre.org · github.com/radareorg/radare2 · rizin.re · github.com/rizinorg/rizin · github.com/skylot/jadx · github.com/frida/frida · github.com/LaurieWired/GhidraMCP · github.com/microsoft/playwright-mcp · github.com/langchain-ai/langgraph · github.com/crewAIInc/crewAI · github.com/microsoft/autogen · github.com/mcp-use/mcp-use · n8n.io · github.com/activepieces/activepieces

## Funding
- https://nlnet.nl/propose/ ; https://nlnet.nl/funding.html
- https://www.sovereign.tech/programs/fund
- https://resources.github.com/github-secure-open-source-fund/
- https://floss.fund ; https://floss.fund/faq/
- https://aws.amazon.com/startups/credits
- https://cloud.google.com/startup
- https://www.microsoft.com/en-us/startups
- https://www.ycombinator.com/apply ; https://www.ycombinator.com/deal
- https://seedfund.nsf.gov/ ; https://seedfund.nsf.gov/project-pitch/ ; https://seedfund.nsf.gov/solicitations/ ; https://seedfund.nsf.gov/topics/artificial-intelligence/
- https://www.nsf.gov/funding/opportunities/small-business-innovation-research-small-business-technology/nsf26-510/solicitation
- https://www.congress.gov/crs-product/IN12705 (via search summary) ; https://www.sbir.gov/
- https://www.nsf.gov/funding/opportunities/pesose-pathways-enable-secure-open-source-ecosystems/nsf26-506/solicitation ; https://www.grants.gov/search-results-detail/361333 (via search summary)
- https://openai.com/form/cybersecurity-grant-program/
- https://alpha-omega.dev/grants/
- https://www.nvidia.com/en-us/startups/ ; https://www.cloudflare.com/forstartups/ ; https://www.digitalocean.com/hatch ; https://www.techstars.com/accelerators
- https://github.com/sponsors ; https://opencollective.com ; https://thanks.dev ; https://opensourcepledge.com
