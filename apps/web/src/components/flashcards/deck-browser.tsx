"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Pencil, RotateCw, Search, Trash2, X } from "lucide-react";
import type { ApiFlashcard } from "@/types/api";

type DeckProps = {
  cards: ApiFlashcard[];
  onEdit: (card: ApiFlashcard) => void;
  onDelete: (id: string) => void;
};

export function DeckBrowser({ cards, onEdit, onDelete }: DeckProps) {
  const [selected, setSelected] = useState(cards[0]?.id);
  const [query, setQuery] = useState("");
  const [revealed, setRevealed] = useState(false);
  const term = query.trim().toLowerCase();
  const matches = cards.filter(card =>
    [card.course_code, card.topic, card.front_question].some(value => value?.toLowerCase().includes(term))
  );
  const index = Math.max(0, matches.findIndex(card => card.id === selected));
  const active = matches[index];
  const topics = new Map<string, number>();
  for (const card of matches) topics.set(card.topic, (topics.get(card.topic) ?? 0) + 1);

  function select(id: string) {
    setSelected(id);
    setRevealed(false);
  }

  function step(delta: number) {
    const next = (index + delta + matches.length) % matches.length;
    select(matches[next].id);
    document.getElementById("index-" + matches[next].id)?.scrollIntoView?.({ block: "nearest" });
  }

  return (
    <div className="deck-layout">
      {active ? (
        <section className="deck-stage" aria-label="Card preview">
          <div className="paper-stack">
            <button
              className="study-sheet"
              aria-pressed={revealed}
              onClick={() => setRevealed(!revealed)}
              onKeyDown={event => {
                if (event.key === "ArrowRight") step(1);
                if (event.key === "ArrowLeft") step(-1);
              }}
            >
              <span className="sheet-top">
                <span>{active.course_code} &nbsp; / &nbsp; {active.topic}</span>
                <span>{revealed ? "Answer" : "Question"}</span>
              </span>
              <span className="sheet-copy" key={active.id + String(revealed)} aria-live="polite">
                {revealed ? active.back_answer : active.front_question}
              </span>
              <span className="flip-hint"><RotateCw size={16} /> {revealed ? "Show question" : "Show answer"}</span>
            </button>
          </div>
          <div className="deck-controls">
            <button type="button" disabled={matches.length < 2} aria-label="Previous card" onClick={() => step(-1)}><ArrowLeft size={19} /></button>
            <span>{index + 1} <span>of</span> {matches.length}</span>
            <button type="button" disabled={matches.length < 2} aria-label="Next card" onClick={() => step(1)}><ArrowRight size={19} /></button>
          </div>
          <div className="card-record">
            <div>
              <strong>{active.is_due ? "Due now" : active.state_label}</strong>
              {" · "}{active.review_count} {active.review_count === 1 ? "review" : "reviews"} · Next {new Date(active.due_at).toLocaleDateString()}
              {active.source_reference && <p>{active.source_reference}</p>}
            </div>
            <button aria-label={`Edit card ${active.topic}`} onClick={() => onEdit(active)}><Pencil size={16} /></button>
            <button aria-label={`Delete card ${active.topic}`} onClick={() => onDelete(active.id)}><Trash2 size={16} /></button>
          </div>
        </section>
      ) : (
        <div className="deck-miss">
          <h2>No cards match your search</h2>
          <button onClick={() => setQuery("")}>Clear search</button>
        </div>
      )}
      <section className="deck-index" aria-label="Card index">
        <h2>Card index <span>{matches.length}</span></h2>
        <div className="deck-find">
          <Search size={17} />
          <input aria-label="Search cards" value={query} placeholder="Find a topic or question"
            onChange={e => { setQuery(e.target.value); setRevealed(false); }} />
          {query && <button aria-label="Clear search" onClick={() => setQuery("")}><X size={16}/></button>}
        </div>
        <div className="deck-list">
          {matches.map((card, i) => (
            <button key={card.id} id={"index-" + card.id} aria-current={card.id === active?.id}
              aria-label={`Card ${i + 1}, ${card.topic}`}
              onClick={() => {
                select(card.id);
                if (window.innerWidth <= 1050) {
                  document.querySelector<HTMLButtonElement>(".study-sheet")?.focus();
                }
              }}>
              <span>{String(i + 1).padStart(2,"0")}</span>
              <span>
                <strong>{topics.get(card.topic) === 1 && card.topic ? card.topic : card.front_question}</strong>
                <small>{card.course_code} &nbsp; {card.is_due ? "• Due now" : card.state_label}</small>
              </span>
              {card.id === active?.id && <ArrowRight size={16} />}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
