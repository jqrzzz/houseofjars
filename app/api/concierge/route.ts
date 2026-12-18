import { shadowAccount } from "@/lib/concierge/account";
import { sharedAvailabilityCache } from "@/lib/booking/cache";
import { onlineBookingConfigured } from "@/lib/booking/config";
import { sharedLookupLimiters } from "@/lib/booking/limits";
import { anthropicStreamer, conciergeModel } from "@/lib/concierge/anthropic";
import { createDailyBudget, dailyTokenBudget } from "@/lib/concierge/budget";
import { createConciergeHandler } from "@/lib/concierge/handler";
import { MAX_CONVERSATION_TURNS } from "@/lib/concierge/limits";
import { conciergeSigner } from "@/lib/concierge/signing";
import { readShadowConfig } from "@/lib/inquiry/submit";
import { createRateLimiter } from "@/lib/rate-limit";
import { siteUrl } from "@/lib/site";
import { tallyAfterResponse } from "@/lib/stats/tally";

export const runtime = "nodejs";
export const maxDuration = 60;

// Twenty messages in a burst, then one every 20 seconds, per client.
const limiter = createRateLimiter({ capacity: 20, refillMs: 20_000 });
// MAX_CONVERSATION_TURNS guest messages per conversation, then one a day.
const conversations = createRateLimiter({ capacity: MAX_CONVERSATION_TURNS, refillMs: 86_400_000, maxKeys: 5_000 });
// The hard ceiling on what this server instance spends on Claude in a day.
const budget = createDailyBudget({ limit: dailyTokenBudget() });

export const POST = createConciergeHandler({
  account: shadowAccount(),
  streamer: () => anthropicStreamer(),
  signer: () => conciergeSigner(),
  limiter,
  conversations,
  budget,
  model: () => conciergeModel(),
  siteUrl,
  onlineBooking: () => onlineBookingConfigured(),
  // The very cache and lookup limits /api/availability uses (one per server process).
  availability: { config: () => readShadowConfig(), cache: sharedAvailabilityCache(), limiters: sharedLookupLimiters() },
  // The house's numbers in Shadow, sent once the reply has streamed.
  tally: () => tallyAfterResponse(),
});
