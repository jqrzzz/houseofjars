import type { AvailabilityDeps } from "../booking/handler";
import { json, readJsonBody, rejectCrossSite } from "../http";
import { clientKey, type RateLimitDecision } from "../rate-limit";
import { unansweredTopic } from "../stats/actions";
import type { Tally } from "../stats/lines";
import { asksNotToBeCounted } from "../stats/visitor";
import { availabilityChecker, type CheckAvailability } from "./availability";
import { worstCaseCost, type SpendBudget } from "./budget";
import type { shadowAccount } from "./account";
import { houseAnswer, unknownAnswer } from "./house-answer";
import { trustedHistory } from "./history";
import { bookingPriceLine } from "./guard";
import { bookingPageLinks } from "./knowledge";
import { buildSystemPrompt } from "./prompt";
import { encodeEvent, type ConciergeEvent } from "./protocol";
import { MAX_REQUEST_BYTES } from "./limits";
import { conciergeRequestSchema } from "./request";
import { buildParams, classifyError, describeFailure, runConcierge, type StreamMessages } from "./run";
import type { Signer } from "./signing";

export interface ConciergeHandlerDeps {
  readonly account?: ReturnType<typeof shadowAccount>;
  /** Returns a streaming function, or null when ANTHROPIC_API_KEY is not set. */
  readonly streamer: () => StreamMessages | null;
  /** Signs Shadow's replies; null when ANTHROPIC_API_KEY is not set. */
  readonly signer: () => Signer | null;
  /** Per client (IPv4 address or IPv6 /64). */
  readonly limiter: { take(key: string): RateLimitDecision };
  /** Per conversation (session id): at most MAX_CONVERSATION_TURNS guest messages. */
  readonly conversations: { take(key: string): RateLimitDecision };
  /** Today's spending ceiling for this server instance. */
  readonly budget: SpendBudget;
  readonly model: () => string;
  readonly siteUrl: string;
  /** Whether the site takes booking requests on /book: Shadow then points guests there and can check free beds. */
  readonly onlineBooking?: () => boolean;
  /** /api/availability's own lookup (its cache and limits), which check_availability goes through. */
  readonly availability: AvailabilityDeps;
  /** Counts each talk for the house's numbers in Shadow, never what was said (lib/stats/tally.ts). */
  readonly tally?: () => Tally;
  readonly now?: () => Date;
  readonly log?: (message: string) => void;
}

/** POST /api/concierge: validates the chat, then streams NDJSON events. */
export function createConciergeHandler(deps: ConciergeHandlerDeps) {
  let systemPrompt: string | null = null;
  let priceLine: string | undefined;
  let onlineBooking = false;
  const log = deps.log ?? ((message: string) => console.error(message));

  return async function handleConcierge(request: Request): Promise<Response> {
    const refused = rejectCrossSite(request, deps.siteUrl);
    if (refused) return refused;

    const stream = deps.streamer();
    const signer = deps.signer();

    const body = await readJsonBody(request, MAX_REQUEST_BYTES);
    if (!body.ok) {
      return json({ error: body.status === 413 ? "payload_too_large" : "invalid_request" }, body.status);
    }
    const parsed = conciergeRequestSchema.safeParse(body.value);
    if (!parsed.success) return json({ error: "invalid_request" }, 400);
    const sessionId = parsed.data.session_id;

    // Both answer paths share the same client and conversation limits.
    const client = clientKey(request.headers);
    const decision = deps.limiter.take(client);
    if (!decision.allowed) {
      return json({ error: "rate_limited" }, 429, { "retry-after": String(decision.retryAfterSeconds) });
    }

    if (deps.account || !stream || !signer) {
      if (!deps.conversations.take(sessionId).allowed) return json({ error: "conversation_limit" }, 429);
      const tally = asksNotToBeCounted(request.headers) ? undefined : deps.tally?.();
      if (parsed.data.messages.length === 1) tally?.add("chat");
      tally?.add("question");
      const reply = await deps.account?.(parsed.data, request.signal);
      if (reply?.checked) tally?.add("check");
      const question = parsed.data.messages.at(-1)!.content;
      const text = reply?.text ?? houseAnswer(question, deps.siteUrl, deps.onlineBooking?.() ?? false);
      if (reply ? reply.needsTeam && !reply.checked : text === unknownAnswer) tally?.unanswered?.(unansweredTopic(question));
      return new Response(encodeEvent({ type: "text", text }) + encodeEvent({ type: "done", sig: reply?.sig }), {
        headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" },
      });
    }

    // Read once, like the static pages: the prompt, the price line and the tools always agree.
    if (systemPrompt === null) {
      onlineBooking = deps.onlineBooking?.() ?? false;
      systemPrompt = buildSystemPrompt(deps.siteUrl, { onlineBooking });
      priceLine = onlineBooking ? bookingPriceLine(bookingPageLinks(deps.siteUrl).page) : undefined;
    }
    const prompt = systemPrompt;
    const model = deps.model();
    const now = deps.now?.() ?? new Date();
    const history = trustedHistory(parsed.data, signer);
    // Free beds through the booking form's own lookup, counted against this guest's address.
    const checkAvailability = onlineBooking ? availabilityChecker(deps.availability, client) : undefined;

    // Answer plainly now if today's budget can't cover even the first call.
    if (deps.budget.remaining() < worstCaseCost(buildParams({ model, systemPrompt: prompt, now, checkAvailability }, history))) {
      return json({ error: "resting" }, 503, { "retry-after": String(deps.budget.secondsUntilReset()) });
    }
    const turn = deps.conversations.take(sessionId);
    if (!turn.allowed) return json({ error: "conversation_limit" }, 429);

    // The house's numbers: a question, the first one a talk begun, and each look at free beds
    // (not for a browser that asks not to be followed).
    const tally = asksNotToBeCounted(request.headers) ? undefined : deps.tally?.();
    if (parsed.data.messages.length === 1) tally?.add("chat");
    tally?.add("question");
    const lookUp: CheckAvailability | undefined =
      checkAvailability && tally
        ? (input) => {
            tally.add("check");
            return checkAvailability(input);
          }
        : checkAvailability;

    const encoder = new TextEncoder();

    const events = new ReadableStream<Uint8Array>({
      async start(controller) {
        const emit = (event: ConciergeEvent) => {
          try {
            controller.enqueue(encoder.encode(encodeEvent(event)));
          } catch {
            // The guest closed the window; nothing to deliver to.
          }
        };
        try {
          const reply = await runConcierge({
            messages: history,
            stream,
            signDraft: (draft) => signer.signDraft(sessionId, draft),
            budget: deps.budget,
            emit,
            model,
            systemPrompt: prompt,
            priceLine,
            checkAvailability: lookUp,
            now,
            signal: request.signal,
          });
          // The browser sends the reply back with this signature; without it, it never reaches Claude again.
          emit({ type: "done", ...(reply.trim() ? { sig: signer.signReply(sessionId, reply) } : {}) });
        } catch (error) {
          const code = classifyError(error);
          if (code) {
            log(describeFailure(error));
            emit({ type: "error", code });
          }
        } finally {
          try {
            controller.close();
          } catch {
            // Already closed by a disconnect.
          }
        }
      },
    });

    return new Response(events, {
      headers: {
        "content-type": "application/x-ndjson; charset=utf-8",
        "cache-control": "no-store",
        "x-accel-buffering": "no",
      },
    });
  };
}
