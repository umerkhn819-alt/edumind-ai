"use client";

import { useMemo } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Brain, Compass } from "lucide-react";
import type { ApiKnowledgeTracing } from "@/types/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ConceptMasteryChartsProps {
  knowledgeTracing: ApiKnowledgeTracing;
}

const LINE_COLORS = ["#4f46e5", "#10b981", "#f59e0b", "#ec4899", "#0ea5e9"];

export function ConceptMasteryCharts({
  knowledgeTracing,
}: ConceptMasteryChartsProps) {
  const { timeline, concepts } = knowledgeTracing;

  // Pivot timestamped BKT snapshots into multi-topic line series (top 5 most active topics)
  const { pivotedData, topTopics } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pt of timeline) {
      counts.set(pt.topic, (counts.get(pt.topic) || 0) + 1);
    }
    const topics = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([topic]) => topic);

    const allowed = new Set(topics);
    const byStep: Record<string, string | number | null>[] = [];
    const latest: Record<string, number> = {};

    const sorted = [...timeline]
      .filter((pt) => allowed.has(pt.topic))
      .sort(
        (a, b) =>
          new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime()
      );

    for (const pt of sorted) {
      latest[pt.topic] = pt.mastery_percent;
      const dateLabel = new Date(pt.recorded_at).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      });
      byStep.push({
        label: dateLabel,
        ...latest,
      });
    }

    return { pivotedData: byStep, topTopics: topics };
  }, [timeline]);

  const radarData = useMemo(
    () =>
      concepts.slice(0, 7).map((c) => ({
        topic: c.topic.length > 14 ? `${c.topic.slice(0, 13)}…` : c.topic,
        fullTopic: c.topic,
        Current: c.decayed_mastery_percent,
        Peak: c.mastery_percent,
      })),
    [concepts]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Multi-Topic BKT Mastery Timeline */}
      <Card className="lg:col-span-7">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Brain className="h-4 w-4 text-purple-600" />
            Concept Mastery Evolution (Bayesian Knowledge Tracing)
          </CardTitle>
          <CardDescription>
            Tracks posterior mastery probability P(L) updated on every graded question and FSRS flashcard review.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-5 pt-0">
          {pivotedData.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 px-4 text-center text-xs text-slate-500">
              No BKT snapshots recorded yet. Take an assessment or review flashcards to track concept mastery over time.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={pivotedData}
                  margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    formatter={(v: unknown, name: unknown) => [
                      `${Number(v).toFixed(1)}%`,
                      String(name),
                    ]}
                    contentStyle={{
                      borderRadius: "10px",
                      border: "1px solid #e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  {topTopics.map((topic, i) => (
                    <Line
                      key={topic}
                      type="monotone"
                      dataKey={topic}
                      stroke={LINE_COLORS[i % LINE_COLORS.length]}
                      strokeWidth={2.2}
                      dot={{ r: 3.5 }}
                      activeDot={{ r: 5 }}
                      connectNulls
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Peak vs Decayed Competency Radar */}
      <Card className="lg:col-span-5">
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <Compass className="h-4 w-4 text-emerald-600" />
            Competency Map (Peak vs Live)
          </CardTitle>
          <CardDescription>
            Highlights concepts losing retention due to memory decay over elapsed days.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-5 pt-0">
          {radarData.length < 3 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 px-4 text-center text-xs text-slate-500">
              Track at least 3 distinct topics to render the live multi-concept radar chart.
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData} outerRadius="72%">
                  <PolarGrid stroke="#e2e8f0" />
                  <PolarAngleAxis
                    dataKey="topic"
                    tick={{ fontSize: 10, fill: "#475569" }}
                  />
                  <PolarRadiusAxis
                    angle={30}
                    domain={[0, 100]}
                    tick={{ fontSize: 10, fill: "#94a3b8" }}
                  />
                  <Radar
                    name="Peak Mastery"
                    dataKey="Peak"
                    stroke="#a855f7"
                    fill="#a855f7"
                    fillOpacity={0.14}
                  />
                  <Radar
                    name="Current (Decayed)"
                    dataKey="Current"
                    stroke="#4f46e5"
                    fill="#4f46e5"
                    fillOpacity={0.28}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Tooltip
                    formatter={(v: unknown, name: unknown) => [
                      `${Number(v).toFixed(1)}%`,
                      String(name),
                    ]}
                    contentStyle={{
                      borderRadius: "10px",
                      border: "1px solid #e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
