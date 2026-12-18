"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AskShadowButton } from "@/components/concierge/AskShadowButton";
import { InlineText } from "@/components/InlineText";
import { Block } from "@/components/page/Block";
import buttons from "@/components/ui/button.module.css";
import { ChevronIcon } from "@/components/ui/icons";
import type { FaqGroup } from "@/content/faq";
import { inlineToText } from "@/content/inline";
import { noBreakHyphens } from "@/content/no-break";
import { laoNumeral } from "@/content/text";
import styles from "./faq.module.css";

const groupId = (title: string) => title.toLowerCase().replace(/[^a-z]+/g, "-");

// Guests may type “wifi”, “Wi-Fi” or “wi fi”, and “cafe” without the accent.
function normalize(text: string) {
  return text.toLowerCase().normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[-‑]/g, " ")
    .replace(/\b(?:wi +fi|check +(?:in|out)|pick +up)\b/g, (word) => word.replaceAll(" ", ""));
}

export function searchFaq(groups: readonly FaqGroup[], query: string): readonly FaqGroup[] {
  const words = normalize(query).match(/[\p{L}\p{N}]+/gu);
  if (!words) return groups;
  // “What time is breakfast?” should find the answer even when it just gives the hours.
  const keywords = words.filter((word) => !/^(what|when|where|which|how|time|do|does|can|is|are|i|you|your|the|a|an)$/.test(word));
  const terms = keywords.length ? keywords : words;
  return groups.map(({ title, entries }) => ({
    title,
    entries: entries.filter(({ id, question, answer }) => {
      const text = normalize(`${id} ${question} ${inlineToText(answer)}`);
      return terms.every((term) => text.includes(term));
    }),
  })).filter(({ entries }) => entries.length);
}

export function FaqList({ groups }: { groups: readonly FaqGroup[] }) {
  const [query, setQuery] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const results = searchFaq(groups, query);
  const searching = results !== groups;
  const count = results.reduce((total, group) => total + group.entries.length, 0);

  // Open existing links such as /faq#deposit. Back/forward can also target
  // a question that was filtered out, so restore the list before jumping.
  useEffect(() => {
    const reveal = () => {
      const target = document.getElementById(window.location.hash.slice(1));
      if (target instanceof HTMLDetailsElement) target.open = true;
      return target;
    };
    reveal();
    let frame = 0;
    const onHashChange = () => {
      if (!window.location.hash || !field.current?.value) {
        reveal();
        return;
      }
      setQuery("");
      frame = requestAnimationFrame(() => reveal()?.scrollIntoView());
    };
    window.addEventListener("hashchange", onHashChange);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, []);

  return (
    <>
      <div className="container">
        <div className={styles.search} role="search" aria-label="House questions">
          <label htmlFor="faq-search">Search questions and answers</label>
          <div className={styles.field}>
            <input
              id="faq-search"
              ref={field}
              type="search"
              value={query}
              maxLength={160}
              placeholder="Try breakfast, check-in or Wi-Fi"
              onChange={(event) => setQuery(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur();
              }}
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  field.current?.focus();
                }}
              >
                Clear
              </button>
            )}
          </div>
          <p role="status" className={styles.status}>
            {searching && (count === 0
              ? "No matching questions. Try fewer words or ask us directly."
              : count === 1 ? "1 question found" : `${count} questions found`)}
          </p>
          {!count && (
            <div className={styles.help}>
              <AskShadowButton question={query.trim()} className={`${buttons.button} ${buttons.secondary}`}>
                Ask Shadow
              </AskShadowButton>
              <Link href="/book#contact">Contact the team</Link>
            </div>
          )}
        </div>

        {!searching && (
          <nav aria-label="Topics">
            <ul role="list" className={styles.topicList}>
              {groups.map((group, index) => (
                <li key={group.title}>
                  <a href={`#${groupId(group.title)}`} className={styles.tab}>
                    <span className={styles.tabNumber} aria-hidden="true">
                      {laoNumeral(index + 1)}
                    </span>
                    {group.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>

      {results.map((group) => (
        <Block key={group.title} id={groupId(group.title)} title={group.title}>
          <div className={styles.list}>
            {group.entries.map((entry) => (
              <details key={entry.id} id={entry.id} className={styles.entry} open={count === 1}>
                <summary className={styles.question}>
                  {noBreakHyphens(entry.question)}
                  <ChevronIcon />
                </summary>
                <p className={styles.answer}>
                  <InlineText parts={entry.answer} />
                </p>
              </details>
            ))}
          </div>
        </Block>
      ))}
    </>
  );
}
