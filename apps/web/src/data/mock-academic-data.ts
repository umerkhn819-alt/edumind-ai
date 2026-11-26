import type { Course } from "@/types/course";
import type {
  DashboardStat,
  RecentActivity,
  UpcomingTask,
  StudyDayMetric,
} from "@/types/dashboard";
import type { UserProfile } from "@/types/navigation";

export const currentUserProfile: UserProfile = {
  name: "Alex Morgan",
  email: "alex.morgan@university.edu",
  major: "Computer Science & Artificial Intelligence",
  institution: "Faculty of Engineering & Computer Science",
  term: "Fall 2026 Term",
  avatarUrl: "",
};

export const sampleCourses: Course[] = [
  {
    id: "cs-480",
    code: "CS 480",
    title: "Machine Learning & Intelligent Systems",
    instructor: "Prof. Sarah Jenkins",
    term: "Fall 2026",
    color: "indigo",
    documentCount: 12,
    progressPercent: 88,
    nextExamDate: "Nov 24, 2026",
    nextExamTitle: "Midterm: Deep Architectures & Optimization",
    topics: [
      { id: "t1", name: "Supervised Learning Fundamentals", completed: true },
      { id: "t2", name: "Loss Functions & Gradient Descent", completed: true },
      { id: "t3", name: "Neural Network Architectures", completed: true },
      { id: "t4", name: "Transformer Attention Mechanisms", completed: false },
    ],
  },
  {
    id: "math-302",
    code: "MATH 302",
    title: "Linear Algebra & Matrix Computing",
    instructor: "Dr. Robert Vance",
    term: "Fall 2026",
    color: "sky",
    documentCount: 8,
    progressPercent: 76,
    nextExamDate: "Nov 20, 2026",
    nextExamTitle: "Exam 2: Eigenvalues, SVD & Projections",
    topics: [
      { id: "m1", name: "Vector Spaces & Subspaces", completed: true },
      { id: "m2", name: "Orthogonality & Gram-Schmidt", completed: true },
      { id: "m3", name: "Eigenvalues & Diagonalization", completed: false },
      { id: "m4", name: "Singular Value Decomposition (SVD)", completed: false },
    ],
  },
  {
    id: "bio-210",
    code: "BIO 210",
    title: "Molecular Genetics & Genomics",
    instructor: "Dr. Elena Rostova",
    term: "Fall 2026",
    color: "emerald",
    documentCount: 7,
    progressPercent: 92,
    nextExamDate: "Dec 02, 2026",
    nextExamTitle: "Quiz 4: CRISPR & Gene Editing Protocols",
    topics: [
      { id: "b1", name: "DNA Replication & Repair", completed: true },
      { id: "b2", name: "Transcription & Translation", completed: true },
      { id: "b3", name: "Recombinant DNA Technology", completed: true },
      { id: "b4", name: "Epigenetic Regulation", completed: false },
    ],
  },
  {
    id: "cs-350",
    code: "CS 350",
    title: "Operating Systems & Concurrency",
    instructor: "Prof. David Thorne",
    term: "Fall 2026",
    color: "purple",
    documentCount: 5,
    progressPercent: 70,
    nextExamDate: "Dec 08, 2026",
    nextExamTitle: "Final Prep: Virtual Memory & Page Tables",
    topics: [
      { id: "o1", name: "Process Scheduling & Context Switching", completed: true },
      { id: "o2", name: "Synchronization Primitives & Deadlocks", completed: true },
      { id: "o3", name: "Virtual Memory & Paging", completed: false },
      { id: "o4", name: "File System Implementation", completed: false },
    ],
  },
];

export const sampleDashboardStats: DashboardStat[] = [
  {
    id: "stat-1",
    label: "Study Time This Week",
    value: "18.5 hrs",
    subValue: "Daily avg: 2.6h",
    trend: "up",
    changeText: "+2.4 hrs vs last week",
    iconName: "clock",
  },
  {
    id: "stat-2",
    label: "Active Courses",
    value: "4 Enrolled",
    subValue: "All materials indexed",
    trend: "neutral",
    changeText: "Active in Fall 2026",
    iconName: "book",
  },
  {
    id: "stat-3",
    label: "Indexed Documents",
    value: "32 Files",
    subValue: "Docling pipeline ready",
    trend: "up",
    changeText: "+6 added this week",
    iconName: "fileText",
  },
  {
    id: "stat-4",
    label: "Exam Readiness Score",
    value: "84%",
    subValue: "Target: 90%",
    trend: "up",
    changeText: "+5% across all topics",
    iconName: "target",
  },
];

export const sampleRecentActivities: RecentActivity[] = [
  {
    id: "act-1",
    title: "AI Tutor Session Completed",
    description: "Discussed Eigenvalues and Spectral Decomposition nuances for 25 min",
    courseCode: "MATH 302",
    timestamp: "2 hours ago",
    type: "tutor",
  },
  {
    id: "act-2",
    title: "Document Ingested & Indexed",
    description: "Lecture 8: Transformer Attention & Positional Encoding (PDF, 42 pages)",
    courseCode: "CS 480",
    timestamp: "5 hours ago",
    type: "document",
  },
  {
    id: "act-3",
    title: "Practice Quiz Finished",
    description: "Scored 92% on DNA Repair Pathways (12 of 13 correct)",
    courseCode: "BIO 210",
    timestamp: "Yesterday",
    type: "quiz",
  },
  {
    id: "act-4",
    title: "Exam Study Guide Generated",
    description: "Created comprehensive concept outline for Operating Systems Midterm",
    courseCode: "CS 350",
    timestamp: "2 days ago",
    type: "exam",
  },
];

export const sampleUpcomingTasks: UpcomingTask[] = [
  {
    id: "task-1",
    title: "Linear Algebra Midterm Practice Test",
    courseCode: "MATH 302",
    dueDate: "Nov 20, 2026",
    daysRemaining: 3,
    type: "exam",
    priority: "high",
  },
  {
    id: "task-2",
    title: "Review Transformer Notes with AI Tutor",
    courseCode: "CS 480",
    dueDate: "Nov 22, 2026",
    daysRemaining: 5,
    type: "reading",
    priority: "medium",
  },
  {
    id: "task-3",
    title: "Molecular Genetics Quiz 4 Prep",
    courseCode: "BIO 210",
    dueDate: "Dec 02, 2026",
    daysRemaining: 15,
    type: "quiz",
    priority: "low",
  },
];

export const sampleWeeklyMetrics: StudyDayMetric[] = [
  { day: "Mon", hours: 2.5, target: 2.5 },
  { day: "Tue", hours: 3.2, target: 2.5 },
  { day: "Wed", hours: 2.8, target: 2.5 },
  { day: "Thu", hours: 4.1, target: 2.5 },
  { day: "Fri", hours: 1.9, target: 2.5 },
  { day: "Sat", hours: 3.0, target: 2.5 },
  { day: "Sun", hours: 1.0, target: 2.5 },
];
