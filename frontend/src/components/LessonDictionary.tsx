import { useEffect, useRef, useState } from 'react';
import { Volume2, LoaderCircle } from 'lucide-react';
import { request } from '../api/client';
import type { LessonWord } from '../types';
import LessonQuiz from './LessonQuiz';

const locales: Record<string, string> = {
  ja: 'ja-JP',
  ko: 'ko-KR',
  zh: 'zh-CN',
  th: 'th-TH',
  fr: 'fr-FR',
  de: 'de-DE',
  it: 'it-IT',
  es: 'es-ES',
};
import { trustedRecording } from '../api/audio';
export default function LessonDictionary({
  lessonId,
  languageCode,
  token,
  completed,
  onCompleted,
}: {
  lessonId: number;
  languageCode: string;
  token: string;
  completed: boolean;
  onCompleted: () => Promise<void>;
}) {
  const [words, setWords] = useState<LessonWord[]>([]);
  const [index, setIndex] = useState(0);
  const [reviewed, setReviewed] = useState<Set<number>>(new Set());
  const [romanization, setRomanization] = useState(true);
  const [mode, setMode] = useState<'study' | 'review' | 'quiz'>('study');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [audioMessage, setAudioMessage] = useState('');
  const [playing, setPlaying] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const recording = useRef<HTMLAudioElement | null>(null);
  const playbackVersion = useRef(0);
  const audioTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    request<LessonWord[]>(`/lessons/${lessonId}/words`, 'GET', token)
      .then((data) => {
        if (active) {
          setWords(data);
          if (data[0]) setReviewed(new Set([data[0].id]));
        }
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
  useEffect(
    () => () => {
      playbackVersion.current++;
      recording.current?.pause();
      recording.current = null;
      if (audioTimer.current) clearTimeout(audioTimer.current);
    },
    [],
  );
  function stopAudio() {
    playbackVersion.current++;
    if (audioTimer.current) clearTimeout(audioTimer.current);
    recording.current?.pause();
    recording.current = null;
    setPlaying(false);
    setAudioLoading(false);
    setAudioMessage('');
  }
  function choose(next: number) {
    stopAudio();
    setIndex(next);
    setReviewed((previous) => new Set([...previous, words[next].id]));
  }
  async function listen() {
    const word = words[index];
    if (!word) return;
    stopAudio();
    const version = playbackVersion.current;
    const path = trustedRecording(word.audioPath);
    if (!path) {
      setAudioMessage(
        'Audio unavailable for this expression. Use the reading guide while a recording is prepared.',
      );
      return;
    }
    const audio = new Audio(path);
    recording.current = audio;
    setAudioLoading(true);
    const fail = () => {
      if (version !== playbackVersion.current) return;
      if (audioTimer.current) clearTimeout(audioTimer.current);
      audio.pause();
      setPlaying(false);
      setAudioLoading(false);
      setAudioMessage(
        'Recording unavailable. Please try again later or use the reading guide.',
      );
    };
    audio.onplaying = () => {
      if (version !== playbackVersion.current) {
        audio.pause();
        return;
      }
      if (audioTimer.current) clearTimeout(audioTimer.current);
      setAudioLoading(false);
      setPlaying(true);
    };
    audio.onended = () => {
      if (version === playbackVersion.current) {
        setPlaying(false);
        setAudioLoading(false);
      }
    };
    audio.onerror = fail;
    audioTimer.current = setTimeout(fail, 15000);
    try {
      await audio.play();
    } catch {
      fail();
    }
  }
  const word = words[index];
  const ready = words.length === 10 && reviewed.size === words.length;
  if (loading) return <p role="status">Loading vocabulary…</p>;
  if (error)
    return (
      <div className="notice" role="alert">
        {error}
        <p>Return to the unit and open the lesson to retry.</p>
      </div>
    );
  if (!word)
    return (
      <section className="panel">
        <h3>Vocabulary is being prepared</h3>
        <p>This lesson is not ready for dictionary study yet.</p>
      </section>
    );
  return (
    <section className="dictionary" aria-label="Vocabulary learning">
      <div
        className="vocabulary-progress"
        role="progressbar"
        aria-label="Vocabulary reviewed"
        aria-valuemin={0}
        aria-valuemax={words.length}
        aria-valuenow={reviewed.size}
      >
        <span style={{ width: `${(reviewed.size / words.length) * 100}%` }} />
      </div>
      <div className="dictionary-toolbar">
        <span className="badge" role="status">
          {reviewed.size}/{words.length} words reviewed
        </span>
        <div className="actions">
          <button
            className="secondary"
            aria-pressed={romanization}
            onClick={() => setRomanization(!romanization)}
          >
            {romanization ? 'Hide' : 'Show'} romanization
          </button>
          <button
            className="secondary"
            onClick={() => {
              stopAudio();
              setMode(mode === 'review' ? 'study' : 'review');
            }}
          >
            Review words
          </button>
        </div>
      </div>
      {mode === 'study' && (
        <article className="panel dictionary-card">
          <span className="eyebrow">
            WORD {index + 1} OF {words.length}
          </span>
          <h3 className="native-expression" lang={locales[languageCode]}>
            {word.nativeText}
          </h3>
          {romanization && <p className="reading-guide">{word.romanization}</p>}
          <h4>{word.englishMeaning}</h4>
          <p>{word.usageNote}</p>
          <button
            onClick={() => void listen()}
            aria-label={`Listen to ${word.nativeText}`}
          >
            {audioLoading ? (
              <LoaderCircle className="spin" size={19} aria-hidden="true" />
            ) : (
              <Volume2 size={19} aria-hidden="true" />
            )}{' '}
            {audioLoading
              ? 'Loading audio...'
              : playing
                ? 'Replay pronunciation'
                : 'Listen'}
          </button>
          <p className="audio-message" role="status">
            {audioMessage ||
              (trustedRecording(word.audioPath)
                ? playing
                  ? 'Playing recorded pronunciation.'
                  : 'Recorded pronunciation. Select Listen to play.'
                : 'Audio unavailable for this expression. Use the reading guide.')}
          </p>
          <div className="dictionary-navigation">
            <button
              className="secondary"
              disabled={index === 0}
              onClick={() => choose(index - 1)}
            >
              Previous
            </button>
            <span>
              {index + 1}/{words.length}
            </span>
            <button
              disabled={index === words.length - 1}
              onClick={() => choose(index + 1)}
            >
              Next
            </button>
          </div>
        </article>
      )}
      {mode === 'review' && (
        <section className="panel">
          <h3>Review vocabulary</h3>
          <p>Select a word to study it again.</p>
          <div className="word-review-grid">
            {words.map((item, i) => (
              <button
                className="word-review-item"
                key={item.id}
                onClick={() => {
                  choose(i);
                  setMode('study');
                }}
              >
                <span lang={locales[languageCode]}>{item.nativeText}</span>
                {romanization && <small>{item.romanization}</small>}
                <strong>{item.englishMeaning}</strong>
                <small>
                  {reviewed.has(item.id) ? 'Reviewed' : 'Not reviewed yet'}
                </small>
              </button>
            ))}
          </div>
          <button className="secondary" onClick={() => setMode('study')}>
            Back to vocabulary
          </button>
        </section>
      )}
      {mode !== 'quiz' && (
        <div className="panel quiz-gate">
          <h3>Check what you learned</h3>
          <p>
            {completed || (ready && mode === 'review')
              ? 'Answer five questions. Four correct answers pass the lesson.'
              : ready
                ? 'All ten words viewed. Review the vocabulary list before starting your quiz.'
                : 'Study all ten words, then select Review words to prepare for the quiz.'}
          </p>
          {ready && mode !== 'review' && !completed && (
            <button
              className="secondary"
              onClick={() => {
                stopAudio();
                setMode('review');
              }}
            >
              Review before quiz
            </button>
          )}
          <button
            disabled={(!ready || mode !== 'review') && !completed}
            onClick={() => {
              stopAudio();
              setMode('quiz');
            }}
          >
            Start quiz
          </button>
        </div>
      )}
      {mode === 'quiz' && (
        <>
          <button className="text-button" onClick={() => setMode('review')}>
            Return to vocabulary review
          </button>
          <LessonQuiz
            lessonId={lessonId}
            token={token}
            onCompleted={onCompleted}
          />
        </>
      )}
    </section>
  );
}
