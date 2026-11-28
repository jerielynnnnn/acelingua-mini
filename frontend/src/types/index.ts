export type User = {
  id: number;
  username: string;
  email: string;
  role: string;
};
export type Course = {
  canDelete?: boolean;
  id: number;
  title: string;
  language: string;
  languageCode: string;
  description: string;
  isPublished: boolean;
};
export type Lesson = {
  isUnlocked?: boolean;
  isCompleted?: boolean;
  lockedReason?: string | null;
  id: number;
  courseId: number;
  unitId?: number | null;
  learningObjective?: string | null;
  unit?: { title: string; unitOrder: number } | null;
  title: string;
  content: string;
  vocabulary: string | null;
  pronunciation: string | null;
  lessonOrder: number;
  isPublished: boolean;
};
export type Enrollment = {
  id: number;
  courseId: number;
  progress: number;
  status: string;
  course: Course;
};
export type Attempt = {
  id: number;
  lessonId: number;
  lesson: Lesson;
  score: number;
  totalQuestions: number;
  percentage: number;
  passed: boolean;
  completedAt: string;
};
export type Question = {
  pronunciation?: { nativeText: string; romanization: string }[];
  optionPronunciations?: { nativeText: string; romanization: string }[][];
  id: number;
  lessonId: number;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string | null;
  isActive: boolean;
};

export type LessonWord = {
  id: number;
  lessonId: number;
  wordOrder: number;
  nativeText: string;
  romanization: string;
  englishMeaning: string;
  usageNote: string | null;
  audioPath: string | null;
};

export type Page =
  | 'dashboard'
  | 'languages'
  | 'library'
  | 'progress'
  | 'admin'
  | 'admin-languages'
  | 'admin-courses'
  | 'admin-lessons'
  | 'admin-vocabulary'
  | 'admin-quizzes';
