import type { Course, Enrollment } from '../../types';
import { languages } from '../../types/languages';
import { Languages } from 'lucide-react';
export function LanguageFlag({ code }: { code: string }) {
  const item = languages[code];
  return item ? (
    <img
      className="language-flag"
      src={`/flags/${item.flag}.png`}
      alt={`${item.name} flag`}
    />
  ) : (
    <span className="neutral-language" aria-label="Language course">
      <Languages size={22} />
    </span>
  );
}
export function ProgressBar({ value }: { value: number }) {
  return (
    <div
      className="progress-track"
      role="progressbar"
      aria-label="Course completion"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}
export default function CourseCard({
  course,
  enrollment,
  busy,
  onOpen,
  onEnroll,
}: {
  course: Course;
  enrollment?: Enrollment;
  busy: boolean;
  onOpen: () => void;
  onEnroll: () => void;
}) {
  return (
    <article className="course-card">
      <div className="course-body">
        <div className="row">
          <LanguageFlag code={course.languageCode} />
          <span className="badge">
            {enrollment ? 'My language' : 'Beginner'}
          </span>
        </div>
        <h3>{course.title}</h3>
        <p>{course.description}</p>
        {enrollment && (
          <>
            <small>{enrollment.progress}% complete</small>
            <ProgressBar value={enrollment.progress} />
          </>
        )}
        <button disabled={busy} onClick={enrollment ? onOpen : onEnroll}>
          {enrollment ? 'Continue learning →' : 'Enroll & learn →'}
        </button>
      </div>
    </article>
  );
}

export function CourseGrid({
  items,
  enrollments,
  busy,
  onOpen,
  onEnroll,
}: {
  items: Course[];
  enrollments: Enrollment[];
  busy: boolean;
  onOpen: (course: Course) => void;
  onEnroll: (course: Course) => void;
}) {
  return (
    <div className="course-grid">
      {items.map((item) => (
        <CourseCard
          key={item.id}
          course={item}
          enrollment={enrollments.find((e) => e.courseId === item.id)}
          busy={busy}
          onOpen={() => onOpen(item)}
          onEnroll={() => onEnroll(item)}
        />
      ))}
    </div>
  );
}
