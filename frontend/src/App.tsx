import { useCallback, useEffect, useRef, useState } from 'react';

import TopNav from './components/layout/TopNav';

import { ApiError, request, SESSION_KEY } from './api/client';

import type { Attempt, Course, Enrollment, Lesson, User, Page } from './types';

import Auth from './pages/Auth';
import AdminDashboard from './pages/AdminDashboard';
import StudentPages from './pages/StudentPages';
import CourseLessons from './pages/CourseLessons';

import './App.css';

export default function App() {
  const [token, setToken] = useState(
    () => sessionStorage.getItem(SESSION_KEY) || '',
  );

  const [user, setUser] = useState<User | null>(null);

  const [restoring, setRestoring] = useState(Boolean(token));

  const [restoreError, setRestoreError] = useState('');

  const [page, setPage] = useState<Page>('dashboard');

  const [courses, setCourses] = useState<Course[]>([]);

  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);

  const [attempts, setAttempts] = useState<Attempt[]>([]);

  const [course, setCourse] = useState<Course | null>(null);

  const [lessons, setLessons] = useState<Lesson[]>([]);

  const [lesson, setLesson] = useState<Lesson | null>(null);

  const [loading, setLoading] = useState(true);

  const [loadingLessons, setLoadingLessons] = useState(false);

  const [busy, setBusy] = useState(false);

  const [message, setMessage] = useState('');

  const [notice, setNotice] = useState('');

  const courseRequest = useRef(0);

  const enrollmentLock = useRef(false);
  const authenticatedToken = useRef('');

  // SIGN OUT / SESSION EXPIRED
  const logout = useCallback((expired = false) => {
    authenticatedToken.current = '';
    sessionStorage.removeItem(SESSION_KEY);

    setToken('');
    setUser(null);
    setRestoring(false);
    setRestoreError('');

    setCourses([]);
    setEnrollments([]);
    setAttempts([]);

    setCourse(null);
    setLesson(null);
    setLessons([]);

    setLoading(false);
    setLoadingLessons(false);
    setBusy(false);

    setMessage('');
    setPage('dashboard');

    courseRequest.current += 1;
    enrollmentLock.current = false;

    setNotice(expired ? 'Your session expired. Please sign in again.' : '');
  }, []);

  // LISTEN FOR SESSION EXPIRATION
  useEffect(() => {
    const expired = () => logout(true);

    window.addEventListener('session-expired', expired);

    return () => {
      window.removeEventListener('session-expired', expired);
    };
  }, [logout]);

  // RESTORE EXISTING LOGIN
  useEffect(() => {
    if (!token || authenticatedToken.current === token) return;

    let active = true;

    request<User>('/auth/profile', 'GET', token)
      .then((profile) => {
        if (!active) return;

        authenticatedToken.current = token;
        setUser(profile);
        setRestoreError('');

        setPage(profile.role === 'admin' ? 'admin' : 'dashboard');
      })
      .catch((error: unknown) => {
        if (!active) return;

        if (error instanceof ApiError && error.status === 401) {
          logout(true);
          return;
        }

        setRestoreError(
          error instanceof Error
            ? error.message
            : 'Unable to restore your session.',
        );
      })
      .finally(() => {
        if (active) setRestoring(false);
      });

    return () => {
      active = false;
    };
  }, [token, logout]);

  // HANDLE JWT EXPIRATION
  useEffect(() => {
    if (!token) return;

    try {
      const encodedPayload = token.split('.')[1];

      if (!encodedPayload) {
        throw new Error('Invalid token');
      }

      const base64 = encodedPayload.replace(/-/g, '+').replace(/_/g, '/');

      const payload = JSON.parse(atob(base64));

      if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
        throw new Error('Invalid token expiration');
      }

      const remaining = payload.exp * 1000 - Date.now();

      const timer = window.setTimeout(
        () => logout(true),
        Math.max(0, remaining),
      );

      return () => clearTimeout(timer);
    } catch {
      const timer = window.setTimeout(() => logout(true), 0);

      return () => clearTimeout(timer);
    }
  }, [token, logout]);

  // REFRESH COURSES, ENROLLMENTS, AND QUIZ SCORES
  const refresh = useCallback(async () => {
    if (!token) return;

    const [courseData, enrollmentData, attemptData] = await Promise.all([
      request<Course[]>('/courses', 'GET', token),

      request<Enrollment[]>('/enrollments', 'GET', token),

      request<Attempt[]>('/quizzes/my-attempts', 'GET', token),
    ]);

    if (sessionStorage.getItem(SESSION_KEY) === token) {
      setCourses(courseData);
      setEnrollments(enrollmentData);
      setAttempts(attemptData);
      if (course)
        setLessons(
          await request<Lesson[]>(
            `/lessons?courseId=${course.id}`,
            'GET',
            token,
          ),
        );
    }
  }, [token, course]);

  // LOAD DASHBOARD DATA AFTER LOGIN
  useEffect(() => {
    if (!user || !token) return;

    let active = true;

    Promise.all([
      request<Course[]>('/courses', 'GET', token),

      request<Enrollment[]>('/enrollments', 'GET', token),

      request<Attempt[]>('/quizzes/my-attempts', 'GET', token),
    ])
      .then(([courseData, enrollmentData, attemptData]) => {
        if (!active) return;

        setCourses(courseData);
        setEnrollments(enrollmentData);
        setAttempts(attemptData);
        setMessage('');
      })
      .catch((error: unknown) => {
        if (!active) return;

        setMessage(
          error instanceof Error
            ? error.message
            : 'Failed to load dashboard data.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, token]);

  // NAVIGATION
  function navigate(destination: Page) {
    if (destination.startsWith('admin') && user?.role !== 'admin') return;
    courseRequest.current += 1;

    setLoadingLessons(false);

    setPage(destination);
    setCourse(null);
    setLesson(null);
    setLessons([]);
    setMessage('');
  }

  // OPEN COURSE AND RETRIEVE LESSONS
  async function openCourse(selected: Course, resume = false) {
    const version = ++courseRequest.current;

    setCourse(selected);
    setLesson(null);
    setLessons([]);
    setLoadingLessons(true);
    setMessage('');

    try {
      // FIXED:
      // Old URL: /lessons...courseId=1
      // New URL: /lessons?courseId=1

      const data = await request<Lesson[]>(
        `/lessons?courseId=${encodeURIComponent(String(selected.id))}`,
        'GET',
        token,
      );

      if (version !== courseRequest.current) {
        return;
      }

      const sortedLessons = [...data].sort(
        (a, b) =>
          (a.unit?.unitOrder ?? 999999) - (b.unit?.unitOrder ?? 999999) ||
          a.lessonOrder - b.lessonOrder ||
          a.id - b.id,
      );

      setLessons(sortedLessons);
      if (resume)
        setLesson(
          sortedLessons.find((l) => l.isUnlocked && !l.isCompleted) ||
            sortedLessons.find((l) => l.isCompleted) ||
            null,
        );
    } catch (error: unknown) {
      if (version !== courseRequest.current) {
        return;
      }

      setMessage(
        error instanceof Error ? error.message : 'Unable to load lessons.',
      );
    } finally {
      if (version === courseRequest.current) {
        setLoadingLessons(false);
      }
    }
  }

  // ENROLL IN LANGUAGE COURSE
  async function enroll(selected: Course) {
    if (enrollmentLock.current) return;

    const alreadyEnrolled = enrollments.some(
      (item) => item.courseId === selected.id,
    );

    if (alreadyEnrolled) {
      await openCourse(selected);
      return;
    }

    enrollmentLock.current = true;

    setBusy(true);
    setMessage('');

    try {
      await request('/enrollments', 'POST', token, {
        courseId: selected.id,
      });

      await refresh();

      await openCourse(selected);
    } catch (error: unknown) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Unable to enroll in this course.',
      );
    } finally {
      enrollmentLock.current = false;
      setBusy(false);
    }
  }

  // SUCCESSFUL LOGIN
  function login(authToken: string, profile: User) {
    authenticatedToken.current = authToken;
    sessionStorage.setItem(SESSION_KEY, authToken);

    setLoading(true);
    setRestoring(false);
    setRestoreError('');

    setToken(authToken);
    setUser(profile);

    setNotice('');
    setMessage('');

    setCourse(null);
    setLesson(null);
    setLessons([]);

    setPage(profile.role === 'admin' ? 'admin' : 'dashboard');
  }

  // SESSION RESTORATION SCREEN
  if (restoring) {
    return (
      <main className="session-screen" role="status">
        <img src="/mascot/ace-thinking.png" alt="" />

        <h1>Getting your lessons ready...</h1>
      </main>
    );
  }

  // CONNECTION ERROR SCREEN
  if (restoreError) {
    return (
      <main className="session-screen">
        <h1>Let's reconnect</h1>

        <p role="alert">{restoreError}</p>

        <button onClick={() => window.location.reload()}>
          Retry connection
        </button>

        <button className="secondary" onClick={() => logout()}>
          Return to sign in
        </button>
      </main>
    );
  }

  // SHOW AUTHENTICATION PAGE
  if (!user) {
    return <Auth onLogin={login} notice={notice} />;
  }

  // COMPLETED LESSONS BASED ON PASSED QUIZZES
  const completed = new Set(
    attempts
      .filter(
        (attempt) => attempt.passed && attempt.lesson?.isPublished !== false,
      )
      .map((attempt) => attempt.lessonId),
  );

  // CURRENT COURSE ENROLLMENT
  const currentEnrollment =
    course && enrollments.find((item) => item.courseId === course.id);

  // MAIN APPLICATION
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <TopNav user={user} page={page} navigate={navigate} logout={logout} />

      <div className="workspace">
        <main id="main-content" tabIndex={-1}>
          {message && (
            <div className="notice" role="alert">
              {message}{' '}
              <button
                className="text-button"
                onClick={() => {
                  setMessage('');

                  if (course) {
                    void openCourse(course);
                    return;
                  }

                  setLoading(true);

                  void refresh()
                    .catch((error: unknown) => {
                      setMessage(
                        error instanceof Error
                          ? error.message
                          : 'Unable to refresh data.',
                      );
                    })
                    .finally(() => {
                      setLoading(false);
                    });
                }}
              >
                Retry data
              </button>
            </div>
          )}

          {course ? (
            <>
              <CourseLessons
                course={course}
                currentEnrollment={currentEnrollment}
                lessons={lessons}
                lesson={lesson}
                setLesson={setLesson}
                completed={completed}
                token={token}
                loading={loadingLessons}
                busy={busy}
                enroll={enroll}
                refresh={refresh}
                onBack={() => navigate('languages')}
              />
            </>
          ) : page.startsWith('admin') && user.role === 'admin' ? (
            <AdminDashboard
              section={page}
              navigate={navigate}
              token={token}
              courses={courses}
              onRefresh={refresh}
            />
          ) : (
            <StudentPages
              token={token}
              resumeCourse={(selected) => openCourse(selected, true)}
              user={user}
              page={page}
              courses={courses}
              enrollments={enrollments}
              attempts={attempts}
              completed={completed}
              loading={loading}
              busy={busy}
              openCourse={openCourse}
              enroll={enroll}
              navigate={navigate}
            />
          )}

          <footer>Made for curious minds | ACELINGUA</footer>
        </main>
      </div>
    </div>
  );
}
