import Link from "next/link";
import { ArrowRight, Clock, Calendar } from "lucide-react";
import { WelcomeBanner } from "@/components/dashboard/welcome-banner";
import { StatCard } from "@/components/dashboard/stat-card";
import { CourseCard } from "@/components/dashboard/course-card";
import { TutorLauncherCard } from "@/components/dashboard/tutor-card";
import { ProgressVisualizer } from "@/components/dashboard/progress-chart";
import { RecentActivityList } from "@/components/dashboard/recent-activity";
import { UpcomingTasksList } from "@/components/dashboard/upcoming-tasks";
import {
  currentUserProfile,
  sampleCourses,
  sampleDashboardStats,
  sampleRecentActivities,
  sampleUpcomingTasks,
  sampleWeeklyMetrics,
} from "@/data/mock-academic-data";

export default function DashboardPage() {
  return (
    <div className="space-y-8 pb-10">
      {/* 1. Welcome Section */}
      <WelcomeBanner
        studentName={currentUserProfile.name.split(" ")[0]}
        term={currentUserProfile.term}
        nextMilestone="Next: MATH 302 Midterm in 3 days"
      />

      {/* 2. Learning Overview (KPI Stat Cards) */}
      <section aria-label="Learning Overview Metrics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {sampleDashboardStats.map((stat) => (
            <StatCard key={stat.id} stat={stat} />
          ))}
        </div>
      </section>

      {/* 3. AI Tutor Entry Point */}
      <section aria-label="AI Academic Tutor Access">
        <TutorLauncherCard />
      </section>

      {/* 4. Course Overview Grid */}
      <section aria-label="Course Overview" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold tracking-tight text-slate-900">
              Active Enrolled Courses
            </h3>
            <p className="text-xs text-slate-500">
              Fall 2026 academic term • 4 courses in progress
            </p>
          </div>

          <Link
            href="/courses"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 transition-colors"
          >
            <span>View All Courses</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {sampleCourses.map((course) => (
            <CourseCard key={course.id} course={course} />
          ))}
        </div>
      </section>

      {/* 5. Progress Visualization & Analytics */}
      <section aria-label="Study Progress Visualization" className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold tracking-tight text-slate-900">
              Study Rhythm & Retention
            </h3>
            <p className="text-xs text-slate-500">
              Tracking consistent daily focus and syllabus mastery
            </p>
          </div>

          <Link
            href="/progress"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 transition-colors"
          >
            <span>Full Analytics</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <ProgressVisualizer
          dailyMetrics={sampleWeeklyMetrics}
          courses={sampleCourses}
        />
      </section>

      {/* 6. Recent Study Activity & Upcoming Tasks */}
      <section
        aria-label="Recent Activity and Upcoming Tasks"
        className="grid grid-cols-1 lg:grid-cols-3 gap-6"
      >
        {/* Recent Study Activity (2 cols) */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-500" />
              <h4 className="text-sm font-semibold text-slate-900">
                Recent Study Activity
              </h4>
            </div>
            <span className="text-xs text-slate-400">
              Last 48 hours
            </span>
          </div>

          <RecentActivityList activities={sampleRecentActivities} />
        </div>

        {/* Upcoming Tasks & Milestones (1 col) */}
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-amber-600" />
              <h4 className="text-sm font-semibold text-slate-900">
                Upcoming Deadlines
              </h4>
            </div>
            <Link
              href="/exams"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              View Schedule
            </Link>
          </div>

          <UpcomingTasksList tasks={sampleUpcomingTasks} />
        </div>
      </section>
    </div>
  );
}
