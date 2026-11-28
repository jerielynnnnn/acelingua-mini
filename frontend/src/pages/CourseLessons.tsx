import type { Course, Enrollment, Lesson } from '../types';
import { LanguageFlag, ProgressBar } from '../components/common/CourseCard';
import LessonDictionary from '../components/LessonDictionary';
import CourseUnitNavigation from '../components/CourseUnitNavigation';
type Props = {
  course: Course;
  currentEnrollment: Enrollment | null | undefined;
  lessons: Lesson[];
  lesson: Lesson | null;
  setLesson: (lesson: Lesson | null) => void;
  completed: Set<number>;
  token: string;
  loading: boolean;
  busy: boolean;
  enroll: (course: Course) => Promise<void>;
  refresh: () => Promise<void>;
  onBack: () => void;
};
export default function CourseLessons({
  course,
  currentEnrollment,
  lessons,
  lesson,
  setLesson,
  completed,
  token,
  loading,
  busy,
  enroll,
  refresh,
  onBack,
}: Props) {
  return (
    <>
      <button
        className="text-button back-link"
        onClick={() => (lesson ? setLesson(null) : onBack())}
      >
        &larr; {lesson ? 'All lessons' : 'Back to languages'}
      </button>
      <div className="page-intro">
        <div className="row">
          <LanguageFlag code={course.languageCode} />
          <span className="eyebrow">{course.language} | BEGINNER</span>
        </div>
        <h1>{course.title}</h1>
        <p>{course.description}</p>
        {currentEnrollment && (
          <>
            <small>{currentEnrollment.progress}% complete</small>
            <ProgressBar value={currentEnrollment.progress} />
          </>
        )}
      </div>
      {!currentEnrollment ? (
        <section className="panel">
          <h2>Ready to begin?</h2>
          <p>Enroll to study the lessons and save your quiz progress.</p>
          <button disabled={busy} onClick={() => void enroll(course)}>
            Enroll in {course.language}
          </button>
        </section>
      ) : loading ? (
        <p role="status">Finding your lessons...</p>
      ) : lesson ? (
        <>
          <section className="lesson-heading">
            <span className="eyebrow">
              {lesson.unit?.title ||
                (lesson.unitId
                  ? `Unit ${Math.ceil(lesson.lessonOrder / 5)}`
                  : course.language)}{' '}
              · LESSON {lesson.lessonOrder}
            </span>
            <h2>{lesson.title}</h2>
            <p>
              {lesson.learningObjective ||
                'Study the vocabulary, review the words, then complete your quiz.'}
            </p>
          </section>
          <LessonDictionary
            key={lesson.id}
            lessonId={lesson.id}
            languageCode={course.languageCode}
            token={token}
            completed={completed.has(lesson.id)}
            onCompleted={refresh}
          />
          <div className="actions">
            <button className="secondary" onClick={() => setLesson(null)}>
              Return to lessons
            </button>
            {completed.has(lesson.id) &&
              lessons[lessons.findIndex((l) => l.id === lesson.id) + 1]
                ?.isUnlocked && (
                <button
                  onClick={() => {
                    setLesson(
                      lessons[lessons.findIndex((l) => l.id === lesson.id) + 1],
                    );
                    window.scrollTo({ top: 0 });
                  }}
                >
                  Next lesson &rarr;
                </button>
              )}
          </div>
        </>
      ) : (
        <CourseUnitNavigation
          key={course.id}
          courseId={course.id}
          token={token}
          lessons={lessons}
          completed={completed}
          onChooseLesson={(id) => {
            const selected = lessons.find((item) => item.id === id);
            if (selected) {
              setLesson(selected);
              window.scrollTo({ top: 0 });
            }
          }}
        />
      )}
    </>
  );
}
