import { useEffect, useState } from 'react';
import { request } from '../api/client';

type Question = {
  usageContext?: string;
  pronunciation?: { nativeText: string; romanization: string }[];
  optionPronunciations?: { nativeText: string; romanization: string }[][];
  id: number;
  lessonId: number;
  question: string;
  options: string[];
};

type QuizResult = {
  score: number;
  totalQuestions: number;
  percentage: number;
  passed: boolean;
  message: string;
  results: {
    questionId: number;
    selectedIndex: number;
    correctIndex: number;
    correct: boolean;
    explanation: string | null;
  }[];
};

type Props = {
  lessonId: number;
  token: string;
  onCompleted: () => void | Promise<void>;
};

export default function LessonQuiz({ lessonId, token, onCompleted }: Props) {
  const [questions, setQuestions] = useState<Question[]>([]);

  const [answers, setAnswers] = useState<Record<number, number>>({});

  const [result, setResult] = useState<QuizResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function loadQuestions() {
    setLoading(true);
    setError('');
    setResult(null);
    setAnswers({});

    try {
      const data = await request<Question[]>(
        `/quizzes/lesson/${lessonId}`,
        'GET',
        token,
      );
      setQuestions(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    request<Question[]>(`/quizzes/lesson/${lessonId}`, 'GET', token)
      .then((data) => {
        if (active) setQuestions(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [lessonId, token]);

  const allAnswered =
    questions.length > 0 &&
    questions.every((question) => answers[question.id] !== undefined);

  async function submitQuiz() {
    if (!allAnswered || submitting) return;

    setSubmitting(true);
    setError('');

    try {
      const data = await request<QuizResult>(
        `/quizzes/lesson/${lessonId}/submit`,
        'POST',
        token,
        {
          answers: questions.map((question) => ({
            questionId: question.id,
            selectedIndex: answers[question.id],
          })),
        },
      );
      setResult(data);
      await onCompleted();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="mini-quiz">Loading lesson quiz...</div>;
  }

  return (
    <section className="mini-quiz">
      <div className="mini-quiz-header">
        <span>✦ PRACTICE TIME</span>
        <h3>Check Your Knowledge</h3>
        <p>Answer the questions to complete this lesson.</p>
      </div>

      {error && (
        <p className="mini-quiz-error" role="alert">
          {error}
        </p>
      )}

      {error && (
        <button
          className="secondary"
          disabled={submitting}
          onClick={() => void loadQuestions()}
        >
          Reload quiz
        </button>
      )}
      {questions.length === 0 ? (
        <p>No quiz questions are available for this lesson yet.</p>
      ) : (
        <>
          {questions.map((question, index) => {
            const feedback = result?.results.find(
              (item) => item.questionId === question.id,
            );

            return (
              <div className="mini-quiz-question" key={question.id}>
                <span className="mini-quiz-number">QUESTION {index + 1}</span>

                <h4>{question.question}</h4>
                {question.usageContext &&
                  !question.question.includes(question.usageContext) && (
                    <p className="quiz-context">
                      Context: {question.usageContext}
                    </p>
                  )}
                {!!question.pronunciation?.length && (
                  <p className="quiz-reading">
                    {question.pronunciation
                      .map(
                        (guide) =>
                          `${guide.nativeText} (${guide.romanization})`,
                      )
                      .join(' · ')}
                  </p>
                )}

                <div className="mini-quiz-options">
                  {question.options.map((option, optionIndex) => {
                    const selected = answers[question.id] === optionIndex;

                    const isCorrect = feedback?.correctIndex === optionIndex;

                    return (
                      <button
                        type="button"
                        key={optionIndex}
                        disabled={!!result || submitting}
                        aria-pressed={selected}
                        className={[
                          'mini-quiz-option',
                          selected ? 'active' : '',
                          result && isCorrect ? 'correct' : '',
                          result && selected && !isCorrect ? 'incorrect' : '',
                        ].join(' ')}
                        onClick={() => {
                          setAnswers((previous) => ({
                            ...previous,
                            [question.id]: optionIndex,
                          }));
                        }}
                      >
                        <span>{String.fromCharCode(65 + optionIndex)}</span>

                        <span className="option-copy">
                          {option}
                          {!!question.optionPronunciations?.[optionIndex]
                            ?.length && (
                            <small>
                              {question.optionPronunciations[optionIndex]
                                .map((guide) => guide.romanization)
                                .join(' · ')}
                            </small>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {feedback && (
                  <p role="status">
                    {feedback.correct
                      ? 'Correct!'
                      : `Keep practicing. Correct answer: ${question.options[feedback.correctIndex]}`}
                  </p>
                )}
                {feedback?.explanation && (
                  <p className="mini-quiz-explanation">
                    {feedback.explanation}
                  </p>
                )}
              </div>
            );
          })}

          {result ? (
            <div className="mini-quiz-result">
              <img
                className="result-mascot"
                src={
                  result.passed
                    ? '/mascot/ace-happy-correct.png'
                    : '/mascot/ace-keep-going.png'
                }
                alt={
                  result.passed
                    ? 'Ace celebrates your progress'
                    : 'Ace encourages you to keep practicing'
                }
              />
              <h3>
                {result.passed ? '🎉 Lesson Passed!' : 'Keep Practicing!'}
              </h3>

              <strong>
                {result.score}/{result.totalQuestions}
              </strong>

              <p>Score: {result.percentage}%</p>

              <p>{result.message}</p>

              <button
                type="button"
                className="primary-button"
                onClick={() => void loadQuestions()}
              >
                Try Again
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="primary-button"
              disabled={!allAnswered || submitting}
              onClick={() => void submitQuiz()}
            >
              {submitting ? 'Submitting...' : 'Submit Answers'}
            </button>
          )}
        </>
      )}
    </section>
  );
}
