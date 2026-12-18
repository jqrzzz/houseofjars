import { describe, expect, it } from "vitest";
import { allPages } from "../pages";
import { starterQuestions } from "./starters";
import { houseAnswer, unknownAnswer } from "./house-answer";

const answer = (question: string) => houseAnswer(question, "https://www.houseofjars.la", false);

describe("page-specific suggestions", () => {
  it("always offers distinct questions covered by the offline FAQ", () => {
    for (const page of allPages) {
      const questions = starterQuestions(page.path);
      expect(new Set(questions).size).toBe(questions.length);
      for (const q of questions) expect(answer(q), q).not.toBe(unknownAnswer);
    }
  });

  it.each([
    ["/", /mixed dorms/i], ["/book", /JUU/], ["/the-house", /lower bunk/i],
    ["/arrival", /21:00/], ["/trips", /Vang Vieng/], ["/menu", /fruit and salad/], ["/vientiane", /5\.9 km/],
  ] as const)("has a relevant first answer on %s", (path, expected) => {
    expect(answer(starterQuestions(path)[0]!)).toMatch(expected);
  });
});
