"use client";

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TrendingUp } from "lucide-react";
import type { ApiScoreTrajectoryPoint } from "@/types/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ScoreTrajectoryChartProps {
  points: ApiScoreTrajectoryPoint[];
  compact?: boolean;
}

export function ScoreTrajectoryChart({
  points,
  compact = false,
}: ScoreTrajectoryChartProps) {
  const chartData = points.map((p) => ({
    ...p,
    bandRange:
      p.lower_bound !== null && p.upper_bound !== null
        ? [p.lower_bound, p.upper_bound]
        : null,
  }));

  return (
    <Card>
      <CardHeader className={compact ? "pb-2" : "pb-3"}>
        <CardTitle className="text-base flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-indigo-600" />
          Score History & ML Forecast Trajectory
        </CardTitle>
        <CardDescription>
          Actual graded scores linked to the predicted next assessment with 95% confidence interval.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        {chartData.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 py-10 px-4 text-center text-xs text-slate-500">
            No graded assessments yet. Complete a quiz in Exams & Quizzes to plot your score trajectory and ML forecast.
          </div>
        ) : (
          <div className={compact ? "h-52 w-full" : "h-72 w-full"}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 12, right: 16, left: -12, bottom: 4 }}
              >
                <defs>
                  <linearGradient id="scoreFillGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={{ stroke: "#cbd5e1" }}
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: "#64748b" }}
                  axisLine={{ stroke: "#cbd5e1" }}
                  tickFormatter={(v) => `${v}%`}
                />
                <ReferenceLine
                  y={70}
                  stroke="#94a3b8"
                  strokeDasharray="4 4"
                  label={{
                    value: "Pass 70%",
                    position: "insideTopRight",
                    fill: "#64748b",
                    fontSize: 10,
                  }}
                />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => {
                    if (name === "Confidence Band" && Array.isArray(value)) {
                      return [`${Number(value[0]).toFixed(1)}% – ${Number(value[1]).toFixed(1)}%`, "95% CI"];
                    }
                    if (typeof value === "number") {
                      return [`${value.toFixed(1)}%`, String(name)];
                    }
                    return ["—", String(name)];
                  }}
                  contentStyle={{
                    borderRadius: "10px",
                    border: "1px solid #e2e8f0",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="actual_score"
                  name="Actual Score"
                  stroke="#4f46e5"
                  strokeWidth={2.5}
                  fill="url(#scoreFillGrad)"
                  dot={{ r: 4, fill: "#4f46e5", stroke: "#ffffff", strokeWidth: 2 }}
                  activeDot={{ r: 6 }}
                  connectNulls={false}
                />
                <Area
                  type="monotone"
                  dataKey="bandRange"
                  name="Confidence Band"
                  fill="#a855f7"
                  fillOpacity={0.14}
                  stroke="none"
                  connectNulls={false}
                />
                <Line
                  type="monotone"
                  dataKey="predicted_score"
                  name="ML Forecast"
                  stroke="#9333ea"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  dot={{ r: 5, fill: "#9333ea", stroke: "#ffffff", strokeWidth: 2 }}
                  connectNulls
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
