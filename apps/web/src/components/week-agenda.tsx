import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ApiPlannerOverview } from "@/types/api";

export function dayKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

export function WeekAgenda({ overview }: { overview: ApiPlannerOverview }) {
  const [offset, setOffset] = useState(0);
  const [focus, setFocus] = useState("");
  const today = new Date();
  const start = today.getDate() - (today.getDay() + 6) % 7 + offset * 7;
  const days = Array.from({ length: 7 }, (_, i) =>
    new Date(today.getFullYear(), today.getMonth(), start + i)
  );
  const tasks = overview.plans.flatMap(plan => plan.tasks);
  const selected = focus || dayKey(offset ? days[0] : today);
  const agenda = tasks.filter(task => task.due_date === selected);
  const label = (date: Date) => date.toLocaleDateString("en-US", { month:"short", day:"numeric" });
  function move(week: number) {
    setOffset(week);
    setFocus("");
  }

  return (
    <section className="week" aria-label="Weekly agenda">
      <div className="week-heading">
        <h2>{label(days[0])} – {label(days[6])}, {days[6].getFullYear()}</h2>
        <div>
          <button onClick={() => move(offset - 1)} aria-label="Previous week"><ChevronLeft size={18} /></button>
          <button onClick={() => move(0)}>Today</button>
          <button onClick={() => move(offset + 1)} aria-label="Next week"><ChevronRight size={18} /></button>
        </div>
      </div>
      <div className="week-days">
        {days.map(day => {
          const key = dayKey(day);
          const count = tasks.filter(task => task.due_date === key).length;
          return (
            <button key={key} aria-pressed={selected === key} onClick={() => setFocus(key)}
              aria-label={`${label(day)}, ${count} tasks`}>
              {day.toLocaleDateString("en-US", { weekday:"short" })}
              <span>{day.getDate()}</span>
              <i data-busy={count > 0} />
            </button>
          );
        })}
      </div>
      <div className="agenda-list" aria-live="polite">
        {agenda.length ? agenda.map(task => (
          <a href={`#task-${task.id}`} key={task.id}>
            <span>{task.title}</span>
            {task.status === "COMPLETED" ? "Done" : `${task.estimated_minutes} min`}
          </a>
        )) : <p>No tasks scheduled for this day.</p>}
      </div>
      <p className="week-totals">
        <span>{overview.plans.length} {overview.plans.length === 1 ? "plan" : "plans"}</span>
        <span>{overview.completed_tasks} of {overview.total_tasks} tasks completed</span>
        <span>{overview.overdue_tasks} overdue</span>
      </p>
    </section>
  );
}
