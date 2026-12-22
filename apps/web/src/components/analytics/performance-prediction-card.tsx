"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, AlertTriangle, BrainCircuit, CheckCircle2, Info, RefreshCw } from "lucide-react";
import type { ApiPerformancePrediction } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface PerformancePredictionCardProps {
  prediction: ApiPerformancePrediction;
  onRetrain?: () => void;
  isRetraining?: boolean;
}

const RISK_META = {
  on_track: {
    label: "On Track",
    variant: "success" as const,
    icon: CheckCircle2,
    ringClass: "text-emerald-600",
    bgClass: "bg-emerald-50 border-emerald-200",
  },
  borderline: {
    label: "Needs Focus",
    variant: "warning" as const,
    icon: AlertTriangle,
    ringClass: "text-amber-600",
    bgClass: "bg-amber-50 border-amber-200",
  },
  at_risk: {
    label: "At Risk",
    variant: "warning" as const,
    icon: AlertTriangle,
    ringClass: "text-rose-600",
    bgClass: "bg-rose-50 border-rose-200",
  },
  insufficient_data: {
    label: "Cold Start",
    variant: "neutral" as const,
    icon: Info,
    ringClass: "text-slate-600",
    bgClass: "bg-slate-50 border-slate-200",
  },
};

const MODEL_BADGE_LABELS: Record<string, string> = {
  sklearn_hybrid: "Smart Forecast",
  personal_trajectory: "Early Trend Estimate",
  cold_start: "Getting Started",
};

export function PerformancePredictionCard({
  prediction,
  onRetrain,
  isRetraining = false,
}: PerformancePredictionCardProps) {
  const risk = RISK_META[prediction.risk_level];
  const RiskIcon = risk.icon;
  const { diagnostics } = prediction;

  const attributionChartData = prediction.feature_attributions
    .slice(0, 6)
    .map((item) => ({
      name: item.label.length > 20 ? `${item.label.slice(0, 19)}…` : item.label,
      fullName: item.label,
      impact: Number(item.impact_points.toFixed(2)),
      displayValue: item.display_value,
    }));

  return (
    <Card className="border-indigo-200/80 shadow-sm">
      <CardHeader className="border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant="primary" size="sm">
                <BrainCircuit className="h-3 w-3" />
                {MODEL_BADGE_LABELS[diagnostics.model_mode] || diagnostics.model_name}
              </Badge>
              <Badge variant={risk.variant} size="sm">
                <RiskIcon className="h-3 w-3" />
                {risk.label}
              </Badge>
            </div>
            <CardTitle className="text-lg">Performance Forecast</CardTitle>
            <CardDescription className="mt-0.5">
              {prediction.predicted_score_percent !== null
                ? "Estimate of how you may score on your next assessment based on your recent study activity."
                : "Complete a practice quiz to unlock your personalized score forecast."}
            </CardDescription>
          </div>

          {onRetrain && (
            <Button
              size="sm"
              variant="outline"
              onClick={onRetrain}
              disabled={isRetraining}
              icon={<RefreshCw className={`h-3.5 w-3.5 ${isRetraining ? "animate-spin" : ""}`} />}
            >
              {isRetraining ? "Updating..." : "Update Forecast"}
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* Predicted Score & Diagnostics */}
        <div className="lg:col-span-5 space-y-4">
          <div className={`rounded-2xl border p-5 ${risk.bgClass}`}>
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              {prediction.predicted_score_percent !== null
                ? "Predicted Next Assessment Score"
                : "Study Readiness Baseline"}
            </div>
            <div className="mt-2 flex items-baseline gap-2.5">
              <span className={`text-4xl font-bold tracking-tight ${risk.ringClass}`}>
                {prediction.predicted_score_percent !== null
                  ? `${prediction.predicted_score_percent.toFixed(1)}%`
                  : `${prediction.readiness_baseline_percent.toFixed(1)}%`}
              </span>
              {prediction.score_velocity !== 0 && (
                <span
                  className={`text-xs font-semibold ${prediction.score_velocity > 0 ? "text-emerald-700" : "text-rose-700"
                    }`}
                >
                  {prediction.score_velocity > 0 ? "+" : ""}
                  {prediction.score_velocity.toFixed(1)} pts/quiz trend
                </span>
              )}
            </div>

            {prediction.lower_bound_percent !== null &&
              prediction.upper_bound_percent !== null && (
                <div className="mt-2 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                  <span>
                    Estimated Score Range:{" "}
                    <strong>
                      {prediction.lower_bound_percent.toFixed(0)}% –{" "}
                      {prediction.upper_bound_percent.toFixed(0)}%
                    </strong>
                  </span>
                  {prediction.pass_probability_percent !== null && (
                    <span>
                      Chance of 70%+ score:{" "}
                      <strong>{prediction.pass_probability_percent.toFixed(0)}%</strong>
                    </span>
                  )}
                </div>
              )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-slate-500">Quizzes Completed</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {diagnostics.student_attempts_count}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <div className="text-slate-500">Typical Margin</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {diagnostics.validation_mae !== null
                  ? `±${diagnostics.validation_mae.toFixed(1)} pts`
                  : "Building"}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 col-span-2 sm:col-span-1">
              <div className="text-slate-500">Track Record</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {diagnostics.classification_accuracy !== null
                  ? `${diagnostics.classification_accuracy.toFixed(0)}%`
                  : "Building"}
              </div>
            </div>
          </div>
        </div>

        {/* Study Habit Impact BarChart */}
        <div className="lg:col-span-7">
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5 text-indigo-600" />
              What&apos;s Helping or Holding Back Your Score
            </div>
          </div>

          {attributionChartData.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center text-xs text-slate-500">
              Complete your first quiz to see which study habits affect your forecast most.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={attributionChartData}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fontSize: 11, fill: "#64748b" }}
                    axisLine={{ stroke: "#cbd5e1" }}
                    tickFormatter={(v) => `${v > 0 ? "+" : ""}${v}`}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={130}
                    tick={{ fontSize: 11, fill: "#334155" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine x={0} stroke="#64748b" strokeWidth={1.2} />
                  <Tooltip
                    formatter={(value: unknown, _name, item) => {
                      const num = Number(value);
                      const disp = (item?.payload as { displayValue?: string })?.displayValue || "";
                      return [`${num > 0 ? "+" : ""}${num.toFixed(2)} pts (${disp})`, "Impact"];
                    }}
                    labelFormatter={(_lbl, payload) =>
                      (payload?.[0]?.payload as { fullName?: string })?.fullName || ""
                    }
                    contentStyle={{
                      borderRadius: "10px",
                      border: "1px solid #e2e8f0",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="impact" radius={[0, 4, 4, 0]} maxBarSize={20}>
                    {attributionChartData.map((entry, idx) => (
                      <Cell
                        key={`attr-${idx}`}
                        fill={entry.impact >= 0 ? "#10b981" : "#f43f5e"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
