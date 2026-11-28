import { useEffect, useState } from 'react';
import type { Attempt, Course, Enrollment, User, Page, Lesson } from '../types';
import {
  CourseGrid,
  LanguageFlag,
  ProgressBar,
} from '../components/common/CourseCard';
import { request } from '../api/client';
import { BookOpen, CheckCircle2, ArrowRight } from 'lucide-react';
type Props = {
  user: User;
  page: Page;
  token: string;
  courses: Course[];
  enrollments: Enrollment[];
  attempts: Attempt[];
  completed: Set<number>;
  loading: boolean;
  busy: boolean;
  openCourse: (course: Course) => Promise<void>;
  resumeCourse: (course: Course) => Promise<void>;
  enroll: (course: Course) => Promise<void>;
  navigate: (page: Page) => void;
};
export default function StudentPages({
  user,
  page,
  token,
  courses,
  enrollments,
  attempts,
  completed,
  loading,
  busy,
  openCourse,
  resumeCourse,
  enroll,
  navigate,
}: Props) {
  const [search, setSearch] = useState('');
  const [catalog, setCatalog] = useState<Lesson[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    request<Lesson[]>('/lessons', 'GET', token)
      .then((data) => {
        if (active) {
          setCatalog(data);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, attempts]);
  const enrolled = enrollments.filter((e) =>
    courses.some((c) => c.id === e.courseId),
  );
  const myCourses = courses.filter((c) =>
    enrolled.some((e) => e.courseId === c.id),
  );
  const total = catalog.filter((l) =>
    myCourses.some((c) => c.id === l.courseId),
  ).length;
  const finished = catalog.filter(
    (l) => myCourses.some((c) => c.id === l.courseId) && completed.has(l.id),
  ).length;
  const average = total ? Math.round((finished / total) * 100) : 0;
  const recentCourseId = attempts.find((a) =>
    myCourses.some((c) => c.id === a.lesson?.courseId),
  )?.lesson.courseId;
  const next =
    enrolled.find((e) => e.courseId === recentCourseId && e.progress < 100) ||
    enrolled.find((e) => e.progress < 100) ||
    enrolled[0];
  const nextCourse = courses.find((c) => c.id === next?.courseId);
  const recent = attempts
    .filter((a) => a.passed && a.lesson?.isPublished !== false)
    .filter(
      (a, i, list) =>
        list.findIndex((other) => other.lessonId === a.lessonId) === i,
    )
    .slice(0, 4);
  function libraryCards() {
    return myCourses.length ? (
      <div className="library-grid">
        {myCourses.map((course) => {
          const enrollment = enrolled.find((e) => e.courseId === course.id)!;
          const lessons = catalog.filter((l) => l.courseId === course.id);
          return (
            <article className="panel library-card" key={course.id}>
              <div className="row">
                <LanguageFlag code={course.languageCode} />
                <span className="badge">{course.language}</span>
              </div>
              <h3>{course.title}</h3>
              <strong>{enrollment.progress}% complete</strong>
              <ProgressBar value={enrollment.progress} />
              <p>
                {catalogLoading
                  ? 'Loading lesson counts...'
                  : `${lessons.filter((l) => completed.has(l.id)).length} of ${lessons.length} lessons completed`}
              </p>
              <button disabled={busy} onClick={() => void resumeCourse(course)}>
                Continue Learning <ArrowRight size={16} />
              </button>
              <button
                className="text-button"
                onClick={() => void openCourse(course)}
              >
                View all lessons
              </button>
            </article>
          );
        })}
      </div>
    ) : (
      <section className="panel empty-state">
        <BookOpen size={30} />
        <h3>Your library starts here</h3>
        <p>Enroll in a language to keep your courses and progress together.</p>
        <button onClick={() => navigate('languages')}>Browse Languages</button>
      </section>
    );
  }
  return (
    <>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {page === 'dashboard' && (
        <>
          <section className="welcome-card panel">
            <div>
              <span className="eyebrow">LEARN WITH ACE</span>
              <h1>Welcome back, {user.username}!</h1>
              <p>A little practice, every day.</p>
              <button
                className="secondary"
                onClick={() => navigate('languages')}
              >
                Browse Languages <ArrowRight size={16} />
              </button>
            </div>
            <img
              src="/mascot/ace-hello-welcome.png"
              alt="Ace welcomes you back"
            />
          </section>
          <div className="dashboard-summary">
            <article className="panel">
              <BookOpen size={23} />
              <div>
                <strong>{loading ? '...' : enrolled.length}</strong>
                <span>Enrolled courses</span>
              </div>
            </article>
            <article className="panel">
              <CheckCircle2 size={23} />
              <div>
                <strong>{catalogLoading ? '...' : finished}</strong>
                <span>Lessons completed</span>
              </div>
            </article>
            <article className="panel">
              <div>
                <strong>{catalogLoading ? '...' : `${average}%`}</strong>
                <span>Overall learning progress</span>
              </div>
              <ProgressBar value={average} />
            </article>
          </div>
          <section className="panel continue-panel">
            <div>
              <span className="eyebrow">YOUR NEXT STEP</span>
              <h2>Continue Learning</h2>
              <p>
                {nextCourse
                  ? nextCourse.title
                  : 'Choose a language and start your first lesson.'}
              </p>
            </div>
            <button
              disabled={busy || loading}
              onClick={() =>
                nextCourse
                  ? void resumeCourse(nextCourse)
                  : navigate('languages')
              }
            >
              {nextCourse ? 'Continue lesson' : 'Browse Languages'}{' '}
              <ArrowRight size={17} />
            </button>
          </section>
          <div className="section-heading">
            <h2>My courses</h2>
            <button className="text-button" onClick={() => navigate('library')}>
              My Library
            </button>
          </div>
          {loading ? (
            <p role="status">Loading your courses...</p>
          ) : (
            libraryCards()
          )}
          <section className="panel recent-lessons">
            <h2>Recently completed lessons</h2>
            {recent.length ? (
              recent.map((a) => (
                <div className="attempt-row" key={a.id}>
                  <CheckCircle2 size={19} />
                  <strong>{a.lesson.title}</strong>
                  <small>{new Date(a.completedAt).toLocaleDateString()}</small>
                  <span className="badge passed">{a.percentage}%</span>
                </div>
              ))
            ) : (
              <p>Your passed lessons will appear here.</p>
            )}
          </section>
        </>
      )}
      {page === 'library' && (
        <>
          <div className="page-intro">
            <span className="eyebrow">YOUR LEARNING, TOGETHER</span>
            <h1>My Library</h1>
            <p>Your enrolled courses, lesson counts, and saved progress.</p>
          </div>
          {loading ? (
            <p role="status">Loading your library...</p>
          ) : (
            libraryCards()
          )}
        </>
      )}
      {page === 'languages' && (
        <>
          <div className="page-intro">
            <span className="eyebrow">LANGUAGE LEARNING</span>
            <h1>Choose a language</h1>
            <p>Build your skills, one lesson at a time.</p>
            <label className="search-label">
              Find a language
              <input
                type="search"
                value={search}
                placeholder="Search languages..."
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
          {loading ? (
            <p role="status">Loading languages...</p>
          ) : (
            <CourseGrid
              items={courses.filter((c) =>
                `${c.title} ${c.language}`
                  .toLowerCase()
                  .includes(search.toLowerCase()),
              )}
              enrollments={enrollments}
              busy={busy}
              onOpen={openCourse}
              onEnroll={enroll}
            />
          )}
        </>
      )}
      {page === 'progress' && (
        <>
          <div className="page-intro">
            <span className="eyebrow">KEEP MAKING PROGRESS</span>
            <h1>My Progress</h1>
            <p>
              {finished} of {total} enrolled lessons completed.
            </p>
            <ProgressBar value={average} />
          </div>
          {libraryCards()}
          <section className="panel">
            <h2>Practice history</h2>
            <p>
              Pass with at least 70% to unlock the next lesson. Passed lessons
              stay completed, including after a failed retry.
            </p>
            {!attempts.length && <p>Your quiz attempts will appear here.</p>}
            {attempts.map((a) => (
              <article className="attempt-row" key={a.id}>
                <div>
                  <strong>{a.lesson?.title || `Lesson ${a.lessonId}`}</strong>
                  <small>{new Date(a.completedAt).toLocaleString()}</small>
                </div>
                <span>
                  {a.score}/{a.totalQuestions} | {a.percentage}%
                </span>
                <span className={`badge ${a.passed ? 'passed' : ''}`}>
                  {a.passed ? 'Passed' : 'Keep practicing'}
                </span>
              </article>
            ))}
          </section>
        </>
      )}
    </>
  );
}
