import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { request } from '../api/client';
import type { Course, Lesson, Question, LessonWord, Page } from '../types';
import { LanguageFlag } from '../components/common/CourseCard';

type Field = {
  key: string;
  label: string;
  kind?: 'textarea' | 'number' | 'checkbox' | 'select';
  options?: { value: number; label: string }[];
  min?: number;
  max?: number;
};
const courseFields: Field[] = [
  { key: 'title', label: 'Course title' },
  { key: 'language', label: 'Language' },
  {
    key: 'languageCode',
    label: 'Language code (for example pt or pt-br)',
  },
  { key: 'description', label: 'Description', kind: 'textarea' },
  {
    key: 'isPublished',
    label: 'Publish course (leave unchecked for Draft)',
    kind: 'checkbox',
  },
];
const lessonFields: Field[] = [
  { key: 'title', label: 'Lesson title' },
  { key: 'content', label: 'Learning content', kind: 'textarea' },
  {
    key: 'vocabulary',
    label: 'Vocabulary and English meanings (optional)',
    kind: 'textarea',
  },
  {
    key: 'pronunciation',
    label: 'Pronunciation guide (optional)',
    kind: 'textarea',
  },
  { key: 'lessonOrder', label: 'Lesson order', kind: 'number', min: 1 },
  { key: 'isPublished', label: 'Published', kind: 'checkbox' },
];

function EditorDialog({
  children,
  busy,
  onClose,
}: {
  children: ReactNode;
  busy: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="editor-dialog"
      aria-label="Content editor"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      {children}
    </dialog>
  );
}

function Editor({
  fields,
  initial,
  onSave,
  onCancel,
  busy,
}: {
  fields: Field[];
  initial: Record<string, unknown>;
  onSave: (value: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
  busy: boolean;
}) {
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values: Record<string, unknown> = {};
    fields.forEach((field) => {
      values[field.key] =
        field.kind === 'checkbox'
          ? form.has(field.key)
          : field.kind === 'number' || field.kind === 'select'
            ? form.get(field.key)
              ? Number(form.get(field.key))
              : null
            : String(form.get(field.key) || '').trim();
    });
    await onSave(values);
  }
  return (
    <form className="panel editor" onSubmit={submit}>
      <h3>
        {initial.id
          ? 'Edit content'
          : fields.some((f) => f.key === 'languageCode')
            ? 'Add Language Course'
            : 'Create content'}
      </h3>
      {fields.some((field) => field.key === 'nativeText') && (
        <p>
          Changing the native expression clears its existing recording unless
          you provide a new matching audio path.
        </p>
      )}
      {fields.map((field) => (
        <label key={field.key}>
          {field.label}
          {field.kind === 'textarea' ? (
            <textarea
              name={field.key}
              defaultValue={String(initial[field.key] ?? '')}
              required={
                ![
                  'vocabulary',
                  'pronunciation',
                  'explanation',
                  'usageNote',
                  'audioPath',
                ].includes(field.key)
              }
            />
          ) : field.kind === 'select' ? (
            <select
              name={field.key}
              defaultValue={String(initial[field.key] ?? '')}
            >
              <option value="">
                {field.key === 'unitId'
                  ? 'No unit (legacy or draft)'
                  : 'Select an option'}
              </option>
              {field.options?.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : field.kind === 'checkbox' ? (
            <input
              type="checkbox"
              name={field.key}
              defaultChecked={Boolean(initial[field.key])}
            />
          ) : (
            <input
              type={field.kind || 'text'}
              name={field.key}
              defaultValue={String(initial[field.key] ?? '')}
              min={field.min}
              max={field.max}
              required={!['audioPath', 'usageNote'].includes(field.key)}
            />
          )}
        </label>
      ))}
      <div className="actions">
        <button disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function AdminDashboard({
  token,
  courses,
  onRefresh,
  section,
  navigate,
}: {
  section: Page;
  navigate: (page: Page) => void;
  token: string;
  courses: Course[];
  onRefresh: () => Promise<void>;
}) {
  const [stats, setStats] = useState<Record<string, number>>({});
  const [unitId, setUnitId] = useState<number | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [courseId, setCourseId] = useState<number | null>(null);
  const [units, setUnits] = useState<
    {
      id: number;
      title: string;
      unitOrder: number;
      description?: string;
      isPublished: boolean;
    }[]
  >([]);
  const [lessonId, setLessonId] = useState<number | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [words, setWords] = useState<LessonWord[]>([]);
  const [edit, setEdit] = useState<{
    kind: 'courses' | 'units' | 'lessons' | 'questions' | 'words';
    value: Record<string, unknown>;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    request<Record<string, number>>('/courses/admin/stats', 'GET', token)
      .then((data) => {
        if (active) setStats(data);
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      });
    request<Lesson[]>('/lessons', 'GET', token)
      .then((data) => {
        if (active) setLessons(data);
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);
  useEffect(() => {
    let active = true;
    if (lessonId !== null)
      Promise.all([
        request<Question[]>(`/quizzes/admin/lesson/${lessonId}`, 'GET', token),
        request<LessonWord[]>(`/lessons/${lessonId}/words`, 'GET', token),
      ])
        .then(([q, w]) => {
          if (active) {
            setQuestions(q);
            setWords(w);
          }
        })
        .catch((error) => {
          if (active) setMessage(error.message);
        });
    return () => {
      active = false;
    };
  }, [lessonId, token]);
  useEffect(() => {
    let active = true;
    if (courseId)
      request<
        {
          id: number;
          title: string;
          unitOrder: number;
          description?: string;
          isPublished: boolean;
        }[]
      >(`/units?courseId=${courseId}`, 'GET', token)
        .then((data) => {
          if (active) setUnits(data);
        })
        .catch((error) => {
          if (active) setMessage(error.message);
        });
    return () => {
      active = false;
    };
  }, [courseId, token]);
  async function refresh() {
    await onRefresh();
    setStats(
      await request<Record<string, number>>(
        '/courses/admin/stats',
        'GET',
        token,
      ),
    );
    if (courseId)
      setUnits(await request(`/units?courseId=${courseId}`, 'GET', token));
    setLessons(await request<Lesson[]>('/lessons', 'GET', token));
    if (lessonId)
      setWords(
        await request<LessonWord[]>(`/lessons/${lessonId}/words`, 'GET', token),
      );
    if (lessonId)
      setQuestions(
        await request<Question[]>(
          `/quizzes/admin/lesson/${lessonId}`,
          'GET',
          token,
        ),
      );
  }
  async function action(path: string, method: string, body?: unknown) {
    setBusy(true);
    setMessage('');
    try {
      await request(path, method, token, body);
      await refresh();
      setEdit(null);
      setMessage('Changes saved.');
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(values: Record<string, unknown>) {
    if (!edit) return;
    const id = edit.value.id;
    // Preserve legacy codes when editing other details; validate changed codes.
    if (
      edit.kind === 'courses' &&
      id &&
      String(values.languageCode).toLowerCase() ===
        String(edit.value.languageCode).toLowerCase()
    )
      delete values.languageCode;
    const body = ['lessons', 'units'].includes(edit.kind)
      ? { ...values, courseId }
      : edit.kind === 'questions'
        ? {
            lessonId,
            question: values.question,
            options: [
              values.option0,
              values.option1,
              values.option2,
              values.option3,
            ],
            correctIndex: values.correctIndex,
            explanation: values.explanation,
            isActive: values.isActive,
          }
        : values;
    if (edit.kind === 'words') {
      await action(
        `/lessons/${lessonId}/words${id ? `/${id}` : ''}`,
        id ? 'PATCH' : 'POST',
        values,
      );
      return;
    }
    await action(
      `/${edit.kind === 'questions' ? 'quizzes/questions' : edit.kind}${id ? `/${id}` : ''}`,
      id ? 'PATCH' : 'POST',
      body,
    );
  }
  function remove(kind: string, id: number, title: string) {
    if (
      window.confirm(
        `Delete “${title}”? This cannot be undone. Content with saved learning records may be protected; unpublish it instead.`,
      )
    )
      void action(`/${kind}/${id}`, 'DELETE');
  }
  const questionFields: Field[] = [
    { key: 'question', label: 'Question', kind: 'textarea' },
    ...[0, 1, 2, 3].map((i) => ({
      key: `option${i}`,
      label: `Answer ${i + 1}`,
    })),
    {
      key: 'correctIndex',
      label: 'Correct answer',
      kind: 'select',
      options: [0, 1, 2, 3].map((value) => ({
        value,
        label: `${String.fromCharCode(65 + value)} - Answer ${value + 1}`,
      })),
    },
    { key: 'explanation', label: 'Explanation (optional)', kind: 'textarea' },
    {
      key: 'isActive',
      label: 'Active question (exactly five per ready lesson)',
      kind: 'checkbox',
    },
  ];
  return (
    <>
      <div className="page-intro">
        <span className="eyebrow">CONTENT STUDIO</span>
        <h1>
          {
            (
              {
                admin: 'Admin Dashboard',
                'admin-languages': 'Manage Languages',
                'admin-courses': 'Manage Courses',
                'admin-lessons': 'Manage Units and Lessons',
                'admin-vocabulary': 'Manage Vocabulary',
                'admin-quizzes': 'Manage Quiz Questions',
              } as Record<string, string>
            )[section]
          }
        </h1>
        <p>Manage languages, lessons, and practice questions.</p>
      </div>
      <div className="admin-stats">
        {[
          ['courses', 'Language courses'],
          ['units', 'Units'],
          ['lessons', 'Lessons'],
          ['words', 'Vocabulary entries'],
          ['questions', 'Quiz questions'],
        ].map(([key, label]) => (
          <article className="panel" key={key}>
            <strong>{stats[key] ?? '...'}</strong>
            <span>{label}</span>
            {key === 'questions' && (
              <small>{stats.activeQuestions ?? '...'} active</small>
            )}
          </article>
        ))}
      </div>
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      {section === 'admin' && (
        <section className="panel">
          <h2>Your content workspace</h2>
          <p>Choose an area to manage your real course content.</p>
          <div className="admin-shortcuts">
            {(
              [
                'admin-courses',
                'admin-lessons',
                'admin-vocabulary',
                'admin-quizzes',
              ] as Page[]
            ).map((destination) => (
              <button
                className="secondary"
                key={destination}
                onClick={() => navigate(destination)}
              >
                {destination.replace('admin-', 'Manage ')}
              </button>
            ))}
          </div>
        </section>
      )}
      {['admin-languages', 'admin-courses'].includes(section) && (
        <>
          <div className="section-heading">
            <h2>
              {section === 'admin-languages' ? 'Language courses' : 'Courses'}
            </h2>
            <button
              disabled={busy}
              onClick={() =>
                setEdit({ kind: 'courses', value: { isPublished: false } })
              }
            >
              Add Language Course
            </button>
          </div>
          {courses.map((course) => (
            <article className="panel" key={course.id}>
              <div className="row">
                <LanguageFlag code={course.languageCode} />
                <h3>{course.title}</h3>
                <span className="badge">
                  {course.isPublished ? 'Published' : 'Draft'}
                </span>
              </div>
              <p>{course.description}</p>
              <div className="actions">
                <button
                  disabled={busy}
                  onClick={() => {
                    navigate('admin-lessons');
                    setCourseId(course.id);
                    setLessonId(null);
                    setQuestions([]);
                    setEdit(null);
                  }}
                >
                  Manage lessons
                </button>
                <button
                  disabled={busy}
                  className="secondary"
                  onClick={() =>
                    setEdit({ kind: 'courses', value: { ...course } })
                  }
                >
                  Edit
                </button>
                <button
                  disabled={busy}
                  className="secondary"
                  onClick={() =>
                    void action(`/courses/${course.id}`, 'PATCH', {
                      isPublished: !course.isPublished,
                    })
                  }
                >
                  {course.isPublished ? 'Unpublish' : 'Publish'}
                </button>
                <button
                  disabled={busy || course.canDelete !== true}
                  title={
                    lessons.some((l) => l.courseId === course.id)
                      ? 'This course contains learning content. Unpublish it instead.'
                      : 'Related enrollments and units are checked before deletion.'
                  }
                  className="danger"
                  onClick={() => remove('courses', course.id, course.title)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))}
        </>
      )}
      {['admin-lessons', 'admin-vocabulary', 'admin-quizzes'].includes(
        section,
      ) && (
        <section className="panel admin-filters">
          <label>
            Language course
            <select
              value={courseId || ''}
              onChange={(event) => {
                setCourseId(Number(event.target.value) || null);
                setUnitId(null);
                setUnits([]);
                setLessonId(null);
                setWords([]);
                setQuestions([]);
              }}
            >
              <option value="">Select a course</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          {courseId && section === 'admin-lessons' && (
            <label>
              Learning unit
              <select
                value={unitId || ''}
                onChange={(event) =>
                  setUnitId(Number(event.target.value) || null)
                }
              >
                <option value="">All units</option>
                {units.map((unit) => (
                  <option value={unit.id} key={unit.id}>
                    {unit.unitOrder}. {unit.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {courseId && section !== 'admin-lessons' && (
            <label>
              Lesson
              <select
                value={lessonId || ''}
                onChange={(event) => {
                  setLessonId(Number(event.target.value) || null);
                  setWords([]);
                  setQuestions([]);
                }}
              >
                <option value="">Select a lesson</option>
                {lessons
                  .filter((l) => l.courseId === courseId)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.lessonOrder}. {l.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {!courseId && <p>Select a course to manage its content.</p>}
        </section>
      )}
      {section === 'admin-lessons' && courseId && (
        <section>
          <div className="section-heading">
            <h2>Lessons · {courses.find((c) => c.id === courseId)?.title}</h2>
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                setEdit({
                  kind: 'units',
                  value: {
                    unitOrder:
                      Math.max(0, ...units.map((unit) => unit.unitOrder)) + 1,
                    isPublished: false,
                  },
                })
              }
            >
              Add unit
            </button>
            <button
              disabled={busy}
              onClick={() =>
                setEdit({
                  kind: 'lessons',
                  value: {
                    unitId,
                    lessonOrder:
                      lessons.filter((l) => l.courseId === courseId).length + 1,
                    isPublished: false,
                  },
                })
              }
            >
              Add lesson
            </button>
          </div>
          <div className="unit-summary">
            {units.map((unit) => (
              <article className="panel" key={unit.id}>
                <span className="eyebrow">UNIT {unit.unitOrder}</span>
                <h3>{unit.title}</h3>
                <span className="badge">
                  {unit.isPublished ? 'Published' : 'Draft'}
                </span>
                <div className="actions">
                  <button
                    className="secondary"
                    onClick={() => setUnitId(unit.id)}
                  >
                    View lessons
                  </button>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      setEdit({ kind: 'units', value: { ...unit } })
                    }
                  >
                    Edit unit
                  </button>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      void action(`/units/${unit.id}`, 'PATCH', {
                        isPublished: !unit.isPublished,
                      })
                    }
                  >
                    {unit.isPublished ? 'Unpublish unit' : 'Publish unit'}
                  </button>
                </div>
                <p>
                  {lessons.filter((l) => l.unitId === unit.id).length} lessons
                </p>
              </article>
            ))}
          </div>
          {lessons
            .filter(
              (l) =>
                l.courseId === courseId && (!unitId || l.unitId === unitId),
            )
            .map((lesson) => (
              <article className="panel" key={lesson.id}>
                <h3>
                  {lesson.lessonOrder}. {lesson.title}{' '}
                  <span className="badge">
                    {lesson.isPublished ? 'Published' : 'Draft'}
                  </span>
                </h3>
                <div className="actions">
                  <button
                    disabled={busy}
                    onClick={() => {
                      navigate('admin-quizzes');
                      setLessonId(lesson.id);
                      setQuestions([]);
                      setEdit(null);
                    }}
                  >
                    Manage quiz
                  </button>
                  <button
                    disabled={busy}
                    className="secondary"
                    onClick={() =>
                      setEdit({ kind: 'lessons', value: { ...lesson } })
                    }
                  >
                    Edit
                  </button>
                  <button
                    disabled={busy}
                    className="secondary"
                    onClick={() =>
                      void action(`/lessons/${lesson.id}`, 'PATCH', {
                        isPublished: !lesson.isPublished,
                      })
                    }
                  >
                    {lesson.isPublished ? 'Unpublish' : 'Publish'}
                  </button>
                  <button
                    disabled={busy}
                    className="danger"
                    onClick={() => remove('lessons', lesson.id, lesson.title)}
                  >
                    Delete
                  </button>
                </div>
              </article>
            ))}
          {!lessons.some((l) => l.courseId === courseId) && (
            <p className="empty-state">
              No lessons yet. Add learning content before publishing.
            </p>
          )}
        </section>
      )}
      {section === 'admin-quizzes' && lessonId && (
        <section>
          <div className="section-heading">
            <h2>Quiz · {lessons.find((l) => l.id === lessonId)?.title}</h2>
            <button
              disabled={busy}
              onClick={() =>
                setEdit({
                  kind: 'questions',
                  value: { correctIndex: 0, isActive: false },
                })
              }
            >
              Add question
            </button>
          </div>
          {questions.map((question) => (
            <article className="panel" key={question.id}>
              <h3>
                {question.question}{' '}
                <span className="badge">
                  {question.isActive ? 'Active' : 'Archived'}
                </span>
              </h3>
              <ol>
                {question.options.map((option, i) => (
                  <li key={i}>
                    {option}
                    {question.correctIndex === i ? ' — correct answer' : ''}
                  </li>
                ))}
              </ol>
              <p>{question.explanation}</p>
              <div className="actions">
                <button
                  disabled={busy}
                  onClick={() =>
                    setEdit({
                      kind: 'questions',
                      value: {
                        ...question,
                        ...Object.fromEntries(
                          question.options.map((option, i) => [
                            `option${i}`,
                            option,
                          ]),
                        ),
                      },
                    })
                  }
                >
                  Edit
                </button>
                <button
                  disabled={busy}
                  className="danger"
                  onClick={() =>
                    remove('quizzes/questions', question.id, question.question)
                  }
                >
                  Archive
                </button>
              </div>
            </article>
          ))}
          {!questions.length && <p>No questions loaded for this lesson.</p>}
        </section>
      )}
      {section === 'admin-vocabulary' && lessonId && (
        <section className="panel">
          <div className="section-heading">
            <h2>Dictionary vocabulary</h2>
            <button
              disabled={busy || words.length >= 10}
              onClick={() =>
                setEdit({
                  kind: 'words',
                  value: {
                    wordOrder:
                      Math.max(0, ...words.map((w) => w.wordOrder)) + 1,
                  },
                })
              }
            >
              Add word
            </button>
          </div>
          <p>
            Edit native expressions, reading guides, meanings, notes, and
            trusted local audio paths. Word order and lesson identity are
            preserved.
          </p>
          {words.map((word, index) => (
            <article className="attempt-row" key={word.id}>
              <div>
                <strong>
                  {word.wordOrder}. {word.nativeText}
                </strong>
                <small>
                  {word.romanization} | {word.englishMeaning}
                </small>
              </div>
              <button
                disabled={busy}
                onClick={() => setEdit({ kind: 'words', value: { ...word } })}
              >
                Edit word
              </button>
              <div className="actions">
                <button
                  className="secondary"
                  disabled={busy || index === 0}
                  aria-label={`Move word ${word.wordOrder} up`}
                  onClick={() => {
                    const ids = words.map((w) => w.id);
                    [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]];
                    void action(`/lessons/${lessonId}/words/order`, 'PATCH', {
                      wordIds: ids,
                    });
                  }}
                >
                  Up
                </button>
                <button
                  className="secondary"
                  disabled={busy || index === words.length - 1}
                  aria-label={`Move word ${word.wordOrder} down`}
                  onClick={() => {
                    const ids = words.map((w) => w.id);
                    [ids[index], ids[index + 1]] = [ids[index + 1], ids[index]];
                    void action(`/lessons/${lessonId}/words/order`, 'PATCH', {
                      wordIds: ids,
                    });
                  }}
                >
                  Down
                </button>
                <button
                  className="danger"
                  disabled={
                    busy || lessons.find((l) => l.id === lessonId)?.isPublished
                  }
                  onClick={() => {
                    if (
                      window.confirm(
                        'Remove this word? Only draft lessons without quiz history allow removal.',
                      )
                    )
                      void action(
                        `/lessons/${lessonId}/words/${word.id}`,
                        'DELETE',
                      );
                  }}
                >
                  Remove
                </button>
              </div>
            </article>
          ))}
          {!words.length && <p>No dictionary words in this lesson.</p>}
        </section>
      )}
      {edit && (
        <EditorDialog busy={busy} onClose={() => setEdit(null)}>
          <Editor
            key={`${edit.kind}-${edit.value.id || 'new'}`}
            fields={
              edit.kind === 'courses'
                ? courseFields
                : edit.kind === 'units'
                  ? [
                      { key: 'title', label: 'Unit title' },
                      {
                        key: 'description',
                        label: 'Description',
                        kind: 'textarea',
                      },
                      {
                        key: 'unitOrder',
                        label: 'Unit order',
                        kind: 'number',
                        min: 1,
                      },
                      {
                        key: 'isPublished',
                        label: 'Published',
                        kind: 'checkbox',
                      },
                    ]
                  : edit.kind === 'lessons'
                    ? [
                        ...lessonFields,
                        {
                          key: 'unitId',
                          label: 'Learning unit',
                          kind: 'select',
                          options: units.map((unit) => ({
                            value: unit.id,
                            label: `Unit ${unit.unitOrder}: ${unit.title}`,
                          })),
                        },
                      ]
                    : edit.kind === 'words'
                      ? [
                          ...(!edit.value.id
                            ? [
                                {
                                  key: 'wordOrder',
                                  label: 'Word order',
                                  kind: 'number' as const,
                                  min: 1,
                                },
                              ]
                            : []),
                          { key: 'nativeText', label: 'Native expression' },
                          {
                            key: 'romanization',
                            label: 'Romanization or IPA guide',
                          },
                          { key: 'englishMeaning', label: 'English meaning' },
                          {
                            key: 'usageNote',
                            label: 'Usage note (optional)',
                            kind: 'textarea',
                          },
                          {
                            key: 'audioPath',
                            label: 'Local /audio/ recording path (optional)',
                          },
                        ]
                      : questionFields
            }
            initial={edit.value}
            onSave={save}
            busy={busy}
            onCancel={() => setEdit(null)}
          />
          {message && (
            <p className="notice" role="alert">
              {message}
            </p>
          )}
        </EditorDialog>
      )}
    </>
  );
}
