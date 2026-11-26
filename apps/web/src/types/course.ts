export interface CourseTopic {
  id: string;
  name: string;
  completed: boolean;
}

export interface Course {
  id: string;
  code: string;
  title: string;
  instructor: string;
  term: string;
  color: string;
  documentCount: number;
  progressPercent: number;
  nextExamDate?: string;
  nextExamTitle?: string;
  topics: CourseTopic[];
}
