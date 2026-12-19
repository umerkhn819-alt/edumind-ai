"use client";

import Link from "next/link";
import { ArrowUpRight, Route, Sparkles } from "lucide-react";
import type { ApiAdaptivePathItem } from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AdaptivePathPanelProps {
  items: ApiAdaptivePathItem[];
}

export function AdaptivePathPanel({ items }: AdaptivePathPanelProps) {
  return (
    <Card className="border-indigo-100">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Route className="h-4 w-4 text-indigo-600" />
          ML-Ranked Adaptive Learning Path
        </CardTitle>
        <CardDescription>
          Prioritized by expected mastery gain, forgetting-decay risk, and Zone of Proximal Development (ZPD) difficulty.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-5 pt-0">
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-6 text-center text-xs text-slate-500">
            Upload course documents and complete a diagnostic quiz to unlock ranked adaptive recommendations.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {items.map((item) => (
              <div
                key={`${item.rank}-${item.title}`}
                className="rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white hover:border-indigo-200 transition-colors p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                        {item.rank}
                      </span>
                      <Badge
                        variant={
                          item.priority === "high"
                            ? "warning"
                            : item.priority === "medium"
                            ? "info"
                            : "neutral"
                        }
                        size="sm"
                      >
                        {item.priority}
                      </Badge>
                      {item.course_code && (
                        <Badge variant="primary" size="sm">
                          {item.course_code}
                        </Badge>
                      )}
                      {item.recommended_difficulty && (
                        <Badge variant="purple" size="sm">
                          ZPD: {item.recommended_difficulty}
                        </Badge>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <Sparkles className="h-3 w-3" />+{item.expected_gain_points.toFixed(1)} pts est.
                    </span>
                  </div>

                  <div className="text-sm font-semibold text-slate-900">
                    {item.title}
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {item.rationale}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-400">
                    Urgency score: {Math.round(item.urgency_score * 100)}/100
                  </span>
                  <Link href={item.action_href}>
                    <Button size="sm" variant="outline">
                      {item.action_label}
                      <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
