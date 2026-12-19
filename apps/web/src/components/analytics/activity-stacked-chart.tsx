"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BarChart3 } from "lucide-react";
import type { ApiStudyActivityDay } from "@/types/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ActivityStackedChartProps {
  activity: ApiStudyActivityDay[];
}

export function ActivityStackedChart({ activity }: ActivityStackedChartProps) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-indigo-600" />
          7-Day Multi-Signal Study Activity
        </CardTitle>
        <CardDescription>
          Stacked daily actions across graded exams, FSRS flashcard reviews, tasks, and AI Tutor prompts.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={activity}
              margin={{ top: 10, right: 12, left: -16, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748b" }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748b" }} />
              <Tooltip
                contentStyle={{
                  borderRadius: "10px",
                  border: "1px solid #e2e8f0",
                  fontSize: "12px",
                }}
              />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Bar
                dataKey="assessments_submitted"
                name="Assessments"
                stackId="a"
                fill="#4f46e5"
                radius={[0, 0, 0, 0]}
              />
              <Bar
                dataKey="flashcard_reviews"
                name="Flashcards"
                stackId="a"
                fill="#9333ea"
              />
              <Bar
                dataKey="tasks_completed"
                name="Tasks"
                stackId="a"
                fill="#10b981"
              />
              <Bar
                dataKey="tutor_messages"
                name="AI Tutor"
                stackId="a"
                fill="#f59e0b"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}
