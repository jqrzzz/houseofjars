import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

/*
 * Search and AI assistants are welcome to read the site; crawlers stay out of
 * the APIs. `{ userAgent: "*", allow: "/" }` already lets everyone read the
 * pages: the named groups are there to be explicit and to open the agent
 * paths to assistants fetching for a traveller. Every name below is the one
 * its operator documents (docs/SEO.md, "Who the named robots are", lists the
 * page each was checked on); a name only third parties report is left out.
 */
const CRAWLERS = [
  "Googlebot",
  "Bingbot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "GPTBot",
  "Claude-SearchBot",
  "Claude-User",
  "ClaudeBot",
  "PerplexityBot",
  "Perplexity-User",
  "Google-Extended",
  "Applebot",
  // A control token, not a crawler: how Apple may use what Applebot reads (support.apple.com/en-us/119829).
  "Applebot-Extended",
  // developers.facebook.com/docs/sharing/webmasters/web-crawlers/: Meta's AI search.
  "meta-webindexer",
  "meta-externalfetcher",
  // docs.mistral.ai/robots: the search index of Mistral's assistant, and the assistant fetching for a user.
  "MistralAI-Index",
  "MistralAI-User",
  // duckduckgo.com/duckduckgo-help-pages/results/duckassistbot: DuckDuckGo's AI-assisted answers.
  "DuckAssistBot",
  // developer.amazon.com/amazonbot: Amazon's crawler, Alexa's search, and Alexa fetching live.
  "Amazonbot",
  "Amzn-SearchBot",
  "Amzn-User",
  // you.com/docs/youbot: You.com's search.
  "YouBot",
  // developers.google.com/crawling/docs/crawlers-fetchers/google-user-triggered-fetchers.
  "Google-Agent",
];

/*
 * Assistants fetching for a traveller, there and then, as their operators
 * describe them: they may also use the read-only doors for agents
 * (lib/agents/mcp.ts, /api/trips). Most say they may not follow robots.txt
 * for a user's request; naming them still says plainly that they are welcome.
 */
const FETCHERS = [
  "ChatGPT-User",
  "Claude-User",
  "Perplexity-User",
  "Google-Agent",
  "meta-externalfetcher",
  "MistralAI-User",
  "Amzn-User",
];
const AGENT_PATHS = ["/api/mcp", "/api/availability", "/api/trips"];
// "/api/trips" would also open the guest's own trip bookings below it; the longer rule keeps those closed.
const CLOSED_BELOW = ["/api/trips/"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: FETCHERS, allow: ["/", ...AGENT_PATHS], disallow: ["/api/", ...CLOSED_BELOW] },
      { userAgent: CRAWLERS.filter((agent) => !FETCHERS.includes(agent)), allow: "/", disallow: "/api/" },
      { userAgent: "*", allow: "/", disallow: "/api/" },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  };
}
