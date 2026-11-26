export interface DashboardStat {
  id: string;
  label: string;
  value: string;
  subValue: string;
  trend: "up" | "down" | "neutral";
  changeText: string;
  iconName: "clock" | "book" | "fileText" | "target";
}

export interface RecentActivity {
  id: string;
  title: string;
  description: string;
  courseCode: string;
  timestamp: string;
  type: "document" | "tutor" | "quiz" | "exam";
}

export interface UpcomingTask {
  id: string;
  title: string;
  courseCode: string;
  dueDate: string;
  daysRemaining: number;
  type: "exam" | "quiz" | "assignment" | "reading";
  priority: "high" | "medium" | "low";
}

export interface StudyDayMetric {
  day: string;
  hours: number;
  target: number;
}
