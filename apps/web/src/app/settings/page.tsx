"use client";

import { useState } from "react";
import {
  User,
  Sparkles,
  Server,
  Check,
  Save,
} from "lucide-react";
import { currentUserProfile } from "@/data/mock-academic-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function SettingsPage() {
  const [profile, setProfile] = useState(currentUserProfile);
  const [tutorStyle, setTutorStyle] = useState("socratic");
  const [dailyGoal, setDailyGoal] = useState("2.5");
  const [savedFeedback, setSavedFeedback] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSavedFeedback(true);
    setTimeout(() => setSavedFeedback(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-4xl pb-12">
      {/* Header */}
      <div>
        <h1 className="text-xl md:text-2xl font-bold tracking-tight text-slate-900">
          Settings & Academic Preferences
        </h1>
        <p className="text-xs md:text-sm text-slate-500 mt-1">
          Configure your academic profile, AI tutor interaction style, and platform parameters.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* 1. Academic Profile Section */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <User className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Academic Identity
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Full Name
              </label>
              <Input
                value={profile.name}
                onChange={(e) =>
                  setProfile({ ...profile, name: e.target.value })
                }
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                University Email
              </label>
              <Input
                value={profile.email}
                onChange={(e) =>
                  setProfile({ ...profile, email: e.target.value })
                }
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Degree / Major
              </label>
              <Input
                value={profile.major}
                onChange={(e) =>
                  setProfile({ ...profile, major: e.target.value })
                }
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Current Term
              </label>
              <Input
                value={profile.term}
                onChange={(e) =>
                  setProfile({ ...profile, term: e.target.value })
                }
              />
            </div>
          </div>
        </div>

        {/* 2. AI Tutor & Learning Parameters */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              AI Tutor & Study Preferences
            </h3>
          </div>

          <div className="space-y-4">
            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1.5">
                Default Tutoring Style
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    id: "socratic",
                    title: "Socratic Method",
                    desc: "Guides you with probing questions to discover answers yourself.",
                  },
                  {
                    id: "detailed",
                    title: "Step-by-Step",
                    desc: "Provides exhaustive mathematical proofs and conceptual walkthroughs.",
                  },
                  {
                    id: "concise",
                    title: "Exam Summary",
                    desc: "High-density flash summaries focused strictly on exam recall.",
                  },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTutorStyle(item.id)}
                    className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                      tutorStyle === item.id
                        ? "border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 leading-relaxed">
                      {item.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-700 block mb-1">
                Daily Study Target (Hours)
              </label>
              <div className="max-w-xs">
                <Input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max="12"
                  value={dailyGoal}
                  onChange={(e) => setDailyGoal(e.target.value)}
                />
              </div>
            </div>
          </div>
        </div>

        {/* 3. Architecture & Cloud Infrastructure Specification */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs space-y-3">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <Server className="h-4 w-4 text-indigo-600" />
            <h3 className="text-sm font-semibold text-slate-900">
              Cloud Architecture & Service Bindings
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-800 block mb-0.5">
                Database: Cloud PostgreSQL + pgvector
              </span>
              <span className="text-slate-500 text-[11px]">
                Vector similarity search & relational data (Supabase excluded per project rules).
              </span>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-800 block mb-0.5">
                AI Engine: Google Gemini API Free Tier
              </span>
              <span className="text-slate-500 text-[11px]">
                Grounding and query synthesis subject to quota thresholds.
              </span>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-800 block mb-0.5">
                Parser: Open-Source Docling
              </span>
              <span className="text-slate-500 text-[11px]">
                Structured PDF, slide, and table parsing without developer GPU requirements.
              </span>
            </div>

            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/70">
              <span className="font-semibold text-slate-800 block mb-0.5">
                Storage: Cloud Object Storage
              </span>
              <span className="text-slate-500 text-[11px]">
                Zero-egress cloud buckets for uploaded course documents.
              </span>
            </div>
          </div>
        </div>

        {/* Save Bar */}
        <div className="flex items-center justify-between pt-2">
          {savedFeedback ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200">
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              Preferences saved locally!
            </span>
          ) : (
            <span className="text-xs text-slate-400">
              Settings will sync to cloud user profile upon backend connection.
            </span>
          )}

          <Button
            type="submit"
            variant="primary"
            size="md"
            icon={<Save className="h-4 w-4" />}
          >
            Save Preferences
          </Button>
        </div>
      </form>
    </div>
  );
}
