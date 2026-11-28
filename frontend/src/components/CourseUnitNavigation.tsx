import { useEffect, useMemo, useState } from 'react';
import { request } from '../api/client';

type Unit = {
  id: number;
  courseId: number;
  unitOrder: number;
  title: string;
  description: string | null;
  isPublished: boolean;
};

type LessonItem = {
  isUnlocked?: boolean;
  lockedReason?: string | null;
  id: number;
  title: string;
  unitId?: number | null;
  lessonOrder: number;
};

type Props = {
  courseId: number;
  token: string;
  lessons: LessonItem[];
  completed: Set<number>;
  onChooseLesson: (lessonId: number) => void;
};

export default function CourseUnitNavigation({
  courseId,
  token,
  lessons,
  completed,
  onChooseLesson,
}: Props) {
  const [units, setUnits] = useState<Unit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expandedUnit, setExpandedUnit] = useState<number | null>(null);

  useEffect(() => {
    let active = true;

    request<Unit[]>(`/units?courseId=${courseId}`, 'GET', token)
      .then((data) => {
        if (!active) return;

        const sorted = [...data].sort((a, b) => a.unitOrder - b.unitOrder);

        setUnits(sorted);
        setExpandedUnit(sorted[0]?.id ?? null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load units.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [courseId, token]);

  const groupedLessons = useMemo(() => {
    const groups = new Map<number, LessonItem[]>();

    for (const lesson of lessons) {
      if (lesson.unitId == null) continue;

      const group = groups.get(lesson.unitId) ?? [];
      group.push(lesson);
      groups.set(lesson.unitId, group);
    }

    for (const group of groups.values()) {
      group.sort((a, b) => a.lessonOrder - b.lessonOrder);
    }

    return groups;
  }, [lessons]);

  if (loading) {
    return (
      <section className="panel">
        <p role="status">Loading learning units...</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="panel">
        <p role="alert">{error}</p>
      </section>
    );
  }

  if (!units.length) {
    return (
      <section className="panel">
        <h2>Lessons are being prepared</h2>
        <p>
          This course does not have published learning units yet. Please check
          back later.
        </p>
      </section>
    );
  }

  return (
    <section className="panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">YOUR LEARNING UNITS</span>
          <h2>Learning units</h2>
          <p>
            Pass each quiz to unlock the next lesson. You can review passed
            lessons.
          </p>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gap: 16,
          marginTop: 20,
        }}
      >
        {units.map((unit) => {
          const items = groupedLessons.get(unit.id) ?? [];

          const finished = items.filter((item) =>
            completed.has(item.id),
          ).length;

          const expanded = expandedUnit === unit.id;

          const percent = items.length
            ? Math.round((finished / items.length) * 100)
            : 0;

          return (
            <article
              key={unit.id}
              style={{
                border: '1px solid #e9dcf6',
                borderRadius: 20,
                padding: 18,
                background: '#fffaff',
              }}
            >
              <button
                type="button"
                onClick={() => setExpandedUnit(expanded ? null : unit.id)}
                aria-expanded={expanded}
                style={{
                  width: '100%',
                  border: 0,
                  background: 'transparent',
                  textAlign: 'left',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  color: '#2a255c',
                }}
              >
                <span>
                  <strong>
                    Unit {unit.unitOrder}: {unit.title}
                  </strong>

                  <span
                    style={{
                      display: 'block',
                      marginTop: 6,
                      fontSize: 13,
                      opacity: 0.7,
                    }}
                  >
                    {percent}% · {finished} of {items.length} lessons completed
                  </span>
                </span>

                <span aria-hidden="true">{expanded ? '−' : '+'}</span>
              </button>

              <div
                style={{
                  height: 8,
                  marginTop: 16,
                  borderRadius: 20,
                  background: '#eee7f5',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${percent}%`,
                    height: '100%',
                    borderRadius: 20,
                    background: '#b64074',
                  }}
                />
              </div>

              {expanded && (
                <div
                  style={{
                    display: 'grid',
                    gap: 10,
                    marginTop: 18,
                  }}
                >
                  {unit.description && <p>{unit.description}</p>}

                  {items.map((item, index) => {
                    const passed = completed.has(item.id);

                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={item.isUnlocked === false}
                        title={item.lockedReason || undefined}
                        onClick={() => onChooseLesson(item.id)}
                        style={{
                          width: '100%',
                          border: '1px solid #e6ddef',
                          borderRadius: 14,
                          background: passed ? '#f0fbf3' : '#ffffff',
                          padding: '12px 14px',
                          textAlign: 'left',
                          cursor: 'pointer',
                          color: '#2a255c',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 12,
                        }}
                      >
                        <span>
                          <strong>Lesson {index + 1}</strong>

                          <span
                            style={{
                              display: 'block',
                              marginTop: 4,
                            }}
                          >
                            {item.title}
                          </span>
                        </span>

                        <span>
                          {passed
                            ? '✓ Passed'
                            : item.isUnlocked === false
                              ? 'Locked'
                              : 'Study →'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
