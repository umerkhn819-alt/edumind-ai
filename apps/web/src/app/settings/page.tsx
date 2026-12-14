"use client";

import { useState } from "react";
import { User, Sparkles, ShieldCheck, Save, Check, AlertCircle } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import type { ApiUser, TutorMode, UserPreferencesUpdatePayload } from "@/types/api";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface SettingsFormProps {
  user: ApiUser | null;
  onSaveProfile: (payload: UserPreferencesUpdatePayload) => Promise<ApiUser>;
}

function SettingsForm({ user, onSaveProfile }: SettingsFormProps) {
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [major, setMajor] = useState(user?.major || "");
  const [academicTerm, setAcademicTerm] = useState(user?.academic_term || "");
  const [dailyHours, setDailyHours] = useState<number>(
    user?.daily_study_target_hours ?? 2.0
  );
  const [tutorStyle, setTutorStyle] = useState<TutorMode>(
    user?.preferred_tutor_mode || "detailed"
  );

  const [isSaving, setIsSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSavedBanner(false);
    setError(null);
    try {
      await onSaveProfile({
        full_name: fullName.trim(),
        major: major.trim() || null,
        academic_term: academicTerm.trim() || null,
        preferred_tutor_mode: tutorStyle,
        daily_study_target_hours: dailyHours,
      });
      setSavedBanner(true);
      window.setTimeout(() => setSavedBanner(false), 3000);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save settings."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">
          Settings & Preferences
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Configure your academic profile, daily study targets, and AI Tutor defaults. Changes persist directly to your account.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        {/* Academic Profile */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <User className="h-4.5 w-4.5 text-indigo-600" />
              <CardTitle className="text-base">Academic Profile</CardTitle>
            </div>
            <CardDescription>
              Saved in PostgreSQL and used to personalize dashboard goals and study targets.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Full Name
                </label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  University Email
                </label>
                <Input type="email" value={user?.email || ""} disabled />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Major / Focus Area
                </label>
                <Input
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  placeholder="e.g., Computer Science"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Academic Term
                </label>
                <Input
                  value={academicTerm}
                  onChange={(e) => setAcademicTerm(e.target.value)}
                  placeholder="e.g., Fall 2026"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                  Daily Study Target (Hours)
                </label>
                <Input
                  type="number"
                  min={0.5}
                  max={16}
                  step={0.5}
                  value={dailyHours}
                  onChange={(e) => setDailyHours(Number(e.target.value) || 2.0)}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* AI Tutor Pedagogy Settings */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4.5 w-4.5 text-purple-600" />
                <CardTitle className="text-base">
                  Default AI Tutor Mode
                </CardTitle>
              </div>
              <Badge variant="purple" size="sm">
                Gemini + pgvector RAG
              </Badge>
            </div>
            <CardDescription>
              Select your default reasoning style when opening new AI Tutor sessions.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                {
                  id: "socratic" as TutorMode,
                  title: "Socratic Guide",
                  desc: "Guides you with probing questions to build intuition.",
                },
                {
                  id: "detailed" as TutorMode,
                  title: "Detailed Breakdown",
                  desc: "Clear step-by-step explanations with source citations.",
                },
                {
                  id: "exam" as TutorMode,
                  title: "Exam Coach",
                  desc: "Concise definitions, key distinctions, and exam traps.",
                },
              ].map((style) => (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => setTutorStyle(style.id)}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    tutorStyle === style.id
                      ? "border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500"
                      : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">
                    {style.title}
                  </div>
                  <div className="text-xs text-slate-500 mt-1">{style.desc}</div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Platform Architecture Summary */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4.5 w-4.5 text-emerald-600" />
              <CardTitle className="text-base">
                Platform Stack & Storage
              </CardTitle>
            </div>
            <CardDescription>
              Active cloud-first services powering your workspace.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">Database: Neon PostgreSQL + pgvector</Badge>
              <Badge variant="info">Object Storage: Cloudflare R2</Badge>
              <Badge variant="primary">AI Engine: Google Gemini API</Badge>
              <Badge variant="neutral">Parsers: PyMuPDF · python-docx · python-pptx</Badge>
              <Badge variant="purple">Spaced Repetition: FSRS v6</Badge>
            </div>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-3">
          {savedBanner && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600">
              <Check className="h-4 w-4" />
              Preferences saved!
            </span>
          )}
          <Button
            type="submit"
            variant="primary"
            disabled={isSaving}
            icon={<Save className="h-4 w-4" />}
          >
            {isSaving ? "Saving..." : "Save Changes"}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default function SettingsPage() {
  const { user, updateProfile } = useAuth();
  return (
    <SettingsForm
      key={`${user?.id || "anon"}-${user?.updated_at || ""}`}
      user={user}
      onSaveProfile={updateProfile}
    />
  );
}
