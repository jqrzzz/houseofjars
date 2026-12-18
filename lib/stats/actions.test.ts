import { expect, it } from "vitest";
import { TRIP_SUGGESTIONS } from "../trips/request";
import { tripDestination, unansweredTopic } from "./actions";

it("recognises suggested routes without reporting any free text", () => {
  for (const place of [...TRIP_SUGGESTIONS.bus, ...TRIP_SUGGESTIONS.train]) {
    expect(tripDestination(place)).toBe(place.split(",")[0]!.toLowerCase().replaceAll(" ", "-"));
  }
  expect(tripDestination("  Đà Nẵng ")).toBe("da-nang");
  expect(tripDestination("4,000 islands, then a private transfer")).toBe("4000-islands");
  expect(tripDestination("Don Det")).toBe("4000-islands");
  expect(tripDestination("Please call me +123456")).toBe("other");
  expect(tripDestination("   ")).toBeUndefined();
});

it("uses a coarse topic for a gap, never the question", () => {
  expect(unansweredTopic("Does my room have a bathtub?")).toBe("facilities");
  expect(unansweredTopic("Does the bus stop at my address?")).toBe("transport");
  expect(unansweredTopic("Do you have a gluten free menu?")).toBe("food");
  expect(unansweredTopic("Can I meet Alex at the lobby?")).toBe("other");
});
