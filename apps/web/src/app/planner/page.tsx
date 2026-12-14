"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  Loader2,
  Plus,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { coursesApi, plannerApi } from "@/lib/api-client";
import type {
  ApiAdaptiveRecommendation,
  ApiCourse,
  ApiPlannerOverview,
  ApiStudyPlan,
  ApiStudyTask,
  TaskPriority,
  TaskStatus,
} from "@/types/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressBar } from "@/components/ui/progress-bar";

export default function PlannerPage() {
  const [overview, setOverview] = useState<ApiPlannerOverview | null>(null);
  const [courses, setCourses] = useState<ApiCourse[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create/Edit plan form
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [editingPlan, setEditingPlan] = useState<ApiStudyPlan | null>(null);
  const [planTitle, setPlanTitle] = useState("");
  const [planCourseId, setPlanCourseId] = useState("");
  const [planGoal, setPlanGoal] = useState("");
  const [planTargetDate, setPlanTargetDate] = useState("");
  const [dailyMinutes, setDailyMinutes] = useState(60);
  const [weeklyHours, setWeeklyHours] = useState(6);
  const [isSavingPlan, setIsSavingPlan] = useState(false);

  // Add task form per plan
  const [taskPlanId, setTaskPlanId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskTopic, setTaskTopic] = useState("");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskMinutes, setTaskMinutes] = useState(30);
  const [taskPriority, setTaskPriority] = useState<TaskPriority>("medium");
  const [isSavingTask, setIsSavingTask] = useState(false);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [plannerData, courseList] = await Promise.all([
        plannerApi.overview(),
        coursesApi.list(),
      ]);
      setOverview(plannerData);
      setCourses(courseList);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load study planner."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([plannerApi.overview(), coursesApi.list()])
      .then(([plannerData, courseList]) => {
        if (!active) return;
        setOverview(plannerData);
        setCourses(courseList);
        setError(null);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error ? err.message : "Failed to load study planner."
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const openCreatePlan = () => {
    setEditingPlan(null);
    setPlanTitle("");
    setPlanCourseId("");
    setPlanGoal("");
    setPlanTargetDate("");
    setDailyMinutes(60);
    setWeeklyHours(6);
    setShowPlanForm(true);
  };

  const openEditPlan = (plan: ApiStudyPlan) => {
    setEditingPlan(plan);
    setPlanTitle(plan.title);
    setPlanCourseId(plan.course_id || "");
    setPlanGoal(plan.goal_summary || "");
    setPlanTargetDate(plan.target_date || "");
    setDailyMinutes(plan.daily_target_minutes);
    setWeeklyHours(plan.weekly_target_hours);
    setShowPlanForm(true);
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingPlan(true);
    setError(null);
    try {
      const payload = {
        title: planTitle.trim(),
        course_id: planCourseId || null,
        goal_summary: planGoal.trim() || null,
        target_date: planTargetDate || null,
        daily_target_minutes: dailyMinutes,
        weekly_target_hours: weeklyHours,
      };
      if (editingPlan) {
        await plannerApi.updatePlan(editingPlan.id, payload);
      } else {
        await plannerApi.createPlan(payload);
      }
      setShowPlanForm(false);
      setEditingPlan(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save study plan."
      );
    } finally {
      setIsSavingPlan(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    setError(null);
    try {
      await plannerApi.deletePlan(planId);
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete study plan."
      );
    }
  };

  const handleCreateTask = async (e: React.FormEvent, planId: string) => {
    e.preventDefault();
    setIsSavingTask(true);
    setError(null);
    try {
      await plannerApi.createTask(planId, {
        title: taskTitle.trim(),
        topic: taskTopic.trim() || null,
        due_date: taskDueDate || null,
        estimated_minutes: taskMinutes,
        priority: taskPriority,
      });
      setTaskPlanId(null);
      setTaskTitle("");
      setTaskTopic("");
      setTaskDueDate("");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add task.");
    } finally {
      setIsSavingTask(false);
    }
  };

  const handleUpdateTaskStatus = async (
    task: ApiStudyTask,
    nextStatus: TaskStatus
  ) => {
    setError(null);
    try {
      await plannerApi.updateTask(task.id, { status: nextStatus });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update task.");
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setError(null);
    try {
      await plannerApi.deleteTask(taskId);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete task.");
    }
  };

  const handleAddRecommendedTask = async (rec: ApiAdaptiveRecommendation) => {
    const firstPlan = overview?.plans[0];
    if (!firstPlan) {
      openCreatePlan();
      setPlanTitle(rec.suggested_task_title || rec.title);
      setPlanCourseId(rec.course_id || "");
      return;
    }
    setError(null);
    try {
      await plannerApi.createTask(firstPlan.id, {
        title: rec.suggested_task_title || rec.title,
        topic: rec.suggested_topic || null,
        course_id: rec.course_id || firstPlan.course_id || null,
        estimated_minutes: 30,
        priority: rec.priority,
      });
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to schedule recommended task."
      );
    }
  };

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Study Planner</h1>
          <p className="text-sm text-slate-500 mt-1">
            Set daily and weekly study targets, manage course schedules, and act on adaptive revision recommendations.
          </p>
        </div>

        <Button onClick={openCreatePlan} icon={<Plus className="h-4 w-4" />}>
          New Study Plan
        </Button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Cards */}
      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardContent className="p-4">
              <div className="text-xs font-semibold text-slate-500">Study Plans</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {overview.plans.length}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs font-semibold text-slate-500">Total Tasks</div>
              <div className="text-2xl font-bold text-slate-900 mt-1">
                {overview.total_tasks}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs font-semibold text-slate-500">Completed</div>
              <div className="text-2xl font-bold text-emerald-600 mt-1">
                {overview.completed_tasks}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <div className="text-xs font-semibold text-slate-500">Overdue</div>
              <div
                className={`text-2xl font-bold mt-1 ${
                  overview.overdue_tasks > 0 ? "text-rose-600" : "text-slate-900"
                }`}
              >
                {overview.overdue_tasks}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Plan Form */}
      {showPlanForm && (
        <Card className="border-indigo-200">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {editingPlan ? "Edit Study Plan" : "Create Study Plan"}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0">
            <form onSubmit={handleSavePlan} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Plan Title
                  </label>
                  <input
                    required
                    type="text"
                    value={planTitle}
                    onChange={(e) => setPlanTitle(e.target.value)}
                    placeholder="e.g., Midterm Exam Sprint"
                    className="w-full h-9.5 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Linked Course (Optional)
                  </label>
                  <select
                    value={planCourseId}
                    onChange={(e) => setPlanCourseId(e.target.value)}
                    className="w-full h-9.5 rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">General / Multi-Course</option>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Target Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={planTargetDate}
                    onChange={(e) => setPlanTargetDate(e.target.value)}
                    className="w-full h-9.5 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Daily Goal (Minutes)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={720}
                    value={dailyMinutes}
                    onChange={(e) => setDailyMinutes(Number(e.target.value) || 60)}
                    className="w-full h-9.5 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Weekly Goal (Hours)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={80}
                    step={0.5}
                    value={weeklyHours}
                    onChange={(e) => setWeeklyHours(Number(e.target.value) || 5)}
                    className="w-full h-9.5 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Goal Summary (Optional)
                  </label>
                  <input
                    type="text"
                    value={planGoal}
                    onChange={(e) => setPlanGoal(e.target.value)}
                    placeholder="Master chapters 1-4 and score >= 85%"
                    className="w-full h-9.5 rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setShowPlanForm(false);
                    setEditingPlan(null);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSavingPlan}>
                  {isSavingPlan ? "Saving..." : editingPlan ? "Save Plan" : "Create Plan"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Adaptive Recommendations */}
      {overview && overview.recommendations.length > 0 && (
        <Card className="border-indigo-100 bg-indigo-50/30">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Adaptive Recommendations
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5 pt-0 grid grid-cols-1 md:grid-cols-2 gap-3">
            {overview.recommendations.map((rec, idx) => (
              <div
                key={`${rec.category}-${idx}`}
                className="rounded-xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        rec.priority === "high"
                          ? "warning"
                          : rec.priority === "medium"
                          ? "info"
                          : "neutral"
                      }
                      size="sm"
                    >
                      {rec.priority} priority
                    </Badge>
                    {rec.course_code && (
                      <Badge variant="primary" size="sm">
                        {rec.course_code}
                      </Badge>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-slate-900">
                    {rec.title}
                  </div>
                  <p className="text-xs text-slate-600">{rec.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link href={rec.action_href}>
                    <Button size="sm" variant="outline">
                      {rec.action_label}
                    </Button>
                  </Link>
                  {rec.suggested_task_title && (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => void handleAddRecommendedTask(rec)}
                      icon={<Plus className="h-3.5 w-3.5" />}
                    >
                      Schedule Task
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Study Plans & Tasks */}
      {isLoading ? (
        <div className="flex items-center justify-center py-16 text-slate-500 gap-2 text-sm">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading your study plans...
        </div>
      ) : !overview || overview.plans.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="No study plans created yet"
          description="Create a course-aligned study plan with daily targets and track your exam preparation milestones."
          action={
            <Button onClick={openCreatePlan} icon={<Plus className="h-4 w-4" />}>
              Create Your First Study Plan
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {overview.plans.map((plan) => (
            <Card key={plan.id}>
              <CardHeader className="border-b border-slate-100">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {plan.course_code && (
                        <Badge variant="primary" size="sm">
                          {plan.course_code}
                        </Badge>
                      )}
                      <Badge variant="neutral" size="sm">
                        <Target className="h-3 w-3" />
                        {plan.daily_target_minutes}m/day · {plan.weekly_target_hours}h/week
                      </Badge>
                      {plan.target_date && (
                        <Badge variant="info" size="sm">
                          Target: {plan.target_date}
                        </Badge>
                      )}
                    </div>
                    <CardTitle>{plan.title}</CardTitle>
                    {plan.goal_summary && (
                      <p className="text-xs text-slate-500">{plan.goal_summary}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setTaskPlanId(taskPlanId === plan.id ? null : plan.id);
                        setTaskTitle("");
                      }}
                      icon={<Plus className="h-3.5 w-3.5" />}
                    >
                      Add Task
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => openEditPlan(plan)}
                      aria-label={`Edit plan ${plan.title}`}
                      icon={<Edit3 className="h-3.5 w-3.5" />}
                    >
                      <span className="sr-only">Edit</span>
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => void handleDeletePlan(plan.id)}
                      aria-label={`Delete plan ${plan.title}`}
                      icon={<Trash2 className="h-3.5 w-3.5 text-rose-500" />}
                    >
                      <span className="sr-only">Delete</span>
                    </Button>
                  </div>
                </div>

                {plan.tasks_total > 0 && (
                  <div className="pt-3">
                    <ProgressBar
                      value={plan.tasks_completed}
                      max={plan.tasks_total}
                      label={`Progress (${plan.tasks_completed}/${plan.tasks_total} tasks)`}
                      variant="emerald"
                      size="sm"
                    />
                  </div>
                )}
              </CardHeader>

              <CardContent className="p-5 space-y-3">
                {taskPlanId === plan.id && (
                  <form
                    onSubmit={(e) => void handleCreateTask(e, plan.id)}
                    className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 grid grid-cols-1 md:grid-cols-5 gap-2.5 items-end"
                  >
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Task Title
                      </label>
                      <input
                        required
                        type="text"
                        value={taskTitle}
                        onChange={(e) => setTaskTitle(e.target.value)}
                        placeholder="e.g., Practice chapter 3 problems"
                        className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Due Date
                      </label>
                      <input
                        type="date"
                        value={taskDueDate}
                        onChange={(e) => setTaskDueDate(e.target.value)}
                        className="w-full h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Minutes / Priority
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          min={5}
                          max={480}
                          value={taskMinutes}
                          onChange={(e) =>
                            setTaskMinutes(Number(e.target.value) || 30)
                          }
                          className="w-16 h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm"
                        />
                        <select
                          value={taskPriority}
                          onChange={(e) =>
                            setTaskPriority(e.target.value as TaskPriority)
                          }
                          className="flex-1 h-9 rounded-lg border border-slate-300 bg-white px-2 text-xs"
                        >
                          <option value="low">Low</option>
                          <option value="medium">Medium</option>
                          <option value="high">High</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <Button type="submit" size="sm" disabled={isSavingTask}>
                        {isSavingTask ? "Adding..." : "Save"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setTaskPlanId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </form>
                )}

                {plan.tasks.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">
                    No tasks added to this plan yet. Click &ldquo;Add Task&rdquo; above to break this goal into study sessions.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {plan.tasks.map((task) => {
                      const isDone = task.status === "COMPLETED";
                      const isOverdue =
                        !isDone && Boolean(task.due_date && task.due_date < todayIso);

                      return (
                        <div
                          key={task.id}
                          className="py-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex items-start gap-3 min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateTaskStatus(
                                  task,
                                  isDone ? "PENDING" : "COMPLETED"
                                )
                              }
                              aria-label={`Toggle completion for ${task.title}`}
                              className="mt-0.5 text-slate-400 hover:text-indigo-600 cursor-pointer shrink-0"
                            >
                              {isDone ? (
                                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                              ) : (
                                <Circle className="h-5 w-5" />
                              )}
                            </button>

                            <div className="min-w-0">
                              <div
                                className={`text-sm font-medium ${
                                  isDone
                                    ? "line-through text-slate-400"
                                    : "text-slate-900"
                                }`}
                              >
                                {task.title}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-500">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3" />
                                  {task.estimated_minutes}m
                                </span>
                                {task.due_date && (
                                  <span
                                    className={
                                      isOverdue
                                        ? "text-rose-600 font-semibold"
                                        : ""
                                    }
                                  >
                                    Due {task.due_date}
                                    {isOverdue ? " (Overdue)" : ""}
                                  </span>
                                )}
                                <Badge
                                  variant={
                                    task.priority === "high"
                                      ? "warning"
                                      : task.priority === "low"
                                      ? "neutral"
                                      : "info"
                                  }
                                  size="sm"
                                >
                                  {task.priority}
                                </Badge>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <select
                              aria-label={`Status for ${task.title}`}
                              value={task.status}
                              onChange={(e) =>
                                void handleUpdateTaskStatus(
                                  task,
                                  e.target.value as TaskStatus
                                )
                              }
                              className="h-8 rounded-lg border border-slate-200 bg-slate-50 px-2 text-xs text-slate-700"
                            >
                              <option value="PENDING">Pending</option>
                              <option value="IN_PROGRESS">In Progress</option>
                              <option value="COMPLETED">Completed</option>
                            </select>

                            <button
                              type="button"
                              onClick={() => void handleDeleteTask(task.id)}
                              aria-label={`Delete task ${task.title}`}
                              className="p-1.5 rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
