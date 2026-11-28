# ACELINGUA dictionary learning system — verified checkpoint

Updated: **2026-11-28, Asia/Manila**.
Project: `C:\Users\user\acelingua-mini`.
Status: **Implementation complete; final checks passed. No required implementation tasks remain.**

The full request is preserved in `curriculum-import/dictionary/SPECIFICATION.txt`.
Work was performed in this project. `C:\Users\user\acelingua-v1` was not modified.

## Verified curriculum and preserved records

| Item | Final database result |
| --- | ---: |
| Language courses | 8 |
| Learning units | 24, three per language |
| Published dictionary lessons | 120, five per unit |
| Vocabulary entries | 1,200, ten per dictionary lesson |
| Active quiz questions | 600, five per dictionary lesson |
| Archived legacy lessons | 8, preserved with their original IDs |
| Archived legacy quiz questions | 368, preserved |
| Original historical quiz attempts | 1, preserved unchanged |
| Temporary verification accounts remaining | 0 |

The initial dictionary contained ten Japanese greetings in lesson 17. Those ten
records, including their IDs, contents, audio paths, and creation dates, were
preserved. **1,190 new words** were imported. Six subsequently reviewed authored
readings/expressions were corrected with an explicit backed-up revision; none
of the original ten Japanese words was changed.

All 120 imported lesson IDs, source keys, course IDs, and unit IDs were retained.
Titles were changed to the requested category names. No course, unit, or lesson
was recreated. Eight older lessons without units were unpublished, not deleted.
Their existing attempts remain visible in history. Only currently published
lessons contribute to current completion counts.

## Features completed and actually verified

- Existing registration, student/admin login, JWT profile validation, enrollment,
  duplicate-enrollment protection, and admin authorization: live API checks.
- Eight languages, three units each, five categories each: API traversal of every
  course, every unit, and every published lesson; browser checked that unit
  navigation is displayed only once.
- Dictionary content: every API word was compared against its authored source,
  including native text, reading guide, meaning, usage note, and order. Missing
  fields, duplicate native expressions within a lesson, duplicate word slots,
  mismatched lesson/category relationships, and wrong counts are rejected.
- Word navigation, Previous/Next, revisiting words from the review list, ten-word
  review count, romanization visibility, explicit review before the quiz, quiz
  gating, retry, results, and course progress: real Edge browser interaction.
- Pronunciation: the real speech engine emitted start/end events for **ja-JP,
  ko-KR, zh-CN, th-TH, fr-FR, de-DE, it-IT, es-ES**. The actual Japanese Listen
  button also emitted start/end events. The test instrumented the speech branch
  separately to assert native text and locale, rather than English/romanization.
- Missing target voices: browser test forced an empty voice list and verified the
  explicit unavailable-voice message. The implementation never chooses an
  unrelated English voice. Playback cancellation, unmount cleanup, voice-list
  updates, errors, and a nonresponding-engine timeout are implemented.
- Trusted local audio paths are restricted to same-origin `/audio/` files. A
  failed recording falls back to the target voice. No pronunciation recordings
  were fabricated; the curriculum currently uses null recording paths.
- All 120 five-question quizzes were submitted to the real backend and graded
  at 100%. Additional tests verified **3/5 = 60%, fail** and **4/5 = 80%, pass**.
  Empty, duplicate, and inactive legacy question submissions were rejected.
- Student GET responses for all dictionary quizzes were checked for the absence
  of answer keys, explanations, source keys, and active/admin fields.
- Saved attempts, distinct passed-lesson progress, 100% completion of all eight
  courses, persistence after a new login, and retention of passed completion
  after a later failed retry: real MySQL-backed checks.
- Administrator course/lesson/quiz CRUD, publication visibility, question
  archiving/reactivation, five-active-question cap, vocabulary editing, trusted
  audio validation, and wrong-course unit rejection: live API checks. Browser
  checked the admin word editor, a successful unchanged save, and the unit selector.
- Original accounts, attempts, and dictionary contents were hashed before and
  after temporary verification; all were preserved after fixture cleanup.
- Mobile word and quiz views were checked at 375px for horizontal overflow, and
  a word-card screenshot was inspected. Existing ACELINGUA styling was retained.

## Final verification results

| Command/check | Result |
| --- | --- |
| Root `npm.cmd run build` | PASS |
| Root `npm.cmd run lint` | PASS |
| Root `npm.cmd test -- --runInBand src/security.spec.ts src/dictionary.spec.ts` | PASS: 18 focused tests |
| Frontend `npx.cmd tsc --noEmit` | PASS |
| Frontend `npm.cmd run build` | PASS, including `tsc -b` |
| Frontend `npm.cmd run lint` | PASS |
| `node scripts/verify-dictionary.cjs --browser` | PASS: 448 API assertions and 31 browser UI assertions |
| `node scripts/verify-learning.cjs` | PASS: 62 existing API/asset regression assertions |
| `node scripts/verify-speech.cjs` | PASS: real start/end for all eight target locales |
| Repeated `node scripts/import-dictionary.cjs` | PASS: zero inserted words, zero revisions, unchanged target totals |
| Nest startup/metadata | PASS: serving the real API without metadata errors |

**Failed final checks: none.** Only the two named focused Jest suites were run;
this is not a claim that every pre-existing scaffold test was executed.

Speech verification observed real browser engine events, not a human listening
assessment. This Edge session used online target-language voices. Availability
and network requirements differ by device; unavailable/error states are visible.

## Migrations and backups

`synchronize: false` is unchanged in `src/app.module.ts`. The nullable
`LessonWord.audioPath` still explicitly uses TypeORM `varchar`.

Applied explicit, repeatable migrations recorded in `dictionary_migrations`:

1. `002-active-dictionary-quizzes`: adds `quiz_questions.isActive` and its
   `(lessonId,isActive)` index, plus the migration ledger. This is additive DDL.
2. `003-dictionary-curriculum-v1`: transactional data import, category renaming,
   active question replacement through archiving, publication changes, and
   recalculation of saved enrollment progress from distinct eligible passed
   lessons. Existing question and attempt rows are not deleted.

Before migration/import, `scripts/dictionary-db.cjs` created compressed JSON
backups containing table schemas and rows from a consistent MySQL snapshot.
Each backup was read back and SHA-256 checksummed. The first pre-schema backup is:

`.backups/dictionary-2026-11-27T17-34-27-152Z.json.gz`

The pre-import backup is:

`.backups/dictionary-2026-11-27T17-41-38-760Z.json.gz`

Further backups precede repeat imports and reviewed corrections. UTC timestamps
in filenames fall on November 28 in Asia/Manila. Backups are git-ignored and
contain private account data; keep them local. A restore must first be validated
in a separate database using the captured schemas/rows, not by overwriting a
database containing subsequent student activity. No destructive restore was run.

## Significant files created

All paths below are relative to `C:\Users\user\acelingua-mini`.

- `frontend/src/components/LessonDictionary.tsx`: actual dictionary/review/quiz
  state flow and pronunciation lifecycle.
- `frontend/src/api/audio.ts`: trusted local recording-path validation.
- `src/lessons/dto/update-lesson-word.dto.ts`: validated admin vocabulary payload.
- `src/dictionary.spec.ts`: focused access, active-quiz, grading, and progress tests.
- `scripts/dictionary-db.cjs`: shared private connection and backup procedure.
- `scripts/migrate-dictionary.cjs`: explicit additive schema migration.
- `scripts/compile-dictionary.cjs`: deterministic dataset/question generation and
  validation before importing.
- `scripts/import-dictionary.cjs`: transactional idempotent importer, preservation
  checks, controlled authored revisions, legacy archiving, progress recalculation.
- `scripts/verify-dictionary.cjs`: comprehensive temporary-fixture API verification.
- `scripts/browser-dictionary.cjs`: actual UI checks through an isolated Edge CDP
  session using Node's built-in WebSocket; no browser package was added.
- `scripts/verify-speech.cjs`: actual speech-engine verification for all languages.
- `curriculum-import/dictionary/catalog.cjs`: category meanings and usage notes.
- `curriculum-import/dictionary/ja.txt`, `ko.txt`, `zh.txt`, `th.txt`, `fr.txt`,
  `de.txt`, `it.txt`, `es.txt`: authored native expressions and reading guides.
- `curriculum-import/dictionary/existing-japanese.json`: exact original vocabulary
  baseline for lesson 17.
- `curriculum-import/dictionary/curriculum.json`: generated reproducible full
  120-lesson/1,200-word/600-question dataset.
- `curriculum-import/dictionary/SPECIFICATION.txt`: saved original specification.
- `DEVELOPMENT_PROGRESS.md`: this verified checkpoint.

## Significant files modified

- `.gitignore`: ignores private `.backups/`.
- `frontend/src/App.tsx`: removes duplicate unit navigation and excludes archived
  lessons from current completed-lesson counts.
- `frontend/src/App.css`: responsive dictionary/review styles.
- `frontend/src/types/index.ts`: unit relationships, dictionary words, active flags.
- `frontend/src/components/CourseUnitNavigation.tsx`: integrated single unit list,
  completed counts, percentages, expansion, existing API loading.
- `frontend/src/pages/CourseLessons.tsx`: unit selection and focused dictionary flow.
- `frontend/src/pages/AdminDashboard.tsx`: vocabulary editing, active/archive quiz
  state, and lesson-unit selection, preserving existing CRUD.
- `frontend/src/pages/StudentPages.tsx`: clarifies archived historical results.
- `src/lessons/lessons.controller.ts`: authenticated/enrollment-aware words endpoint,
  admin-only word update, unit/course publication restrictions.
- `src/lessons/lessons.service.ts`: access checks, vocabulary updates, validation of
  lesson-unit/course membership, explicit unit assignment.
- `src/lessons/lessons.module.ts`: registers existing enrollment/unit repositories.
- `src/lessons/dto/create-lesson.dto.ts`: optional validated unit assignment.
- `src/quizzes/quiz-question.entity.ts`: explicit boolean `isActive`.
- `src/quizzes/dto/create-quiz-question.dto.ts`: validated admin active flag.
- `src/quizzes/quizzes.service.ts`: consistent active-only retrieval/grading,
  five-question readiness, archive instead of delete, active cap, published-unit
  eligibility for progress.
- `scripts/verify-learning.cjs`: existing regression verifier now selects only
  active grading keys, preserving its checks after the migration.

## API changes

- `GET /lessons/:id/words`: existing route reused; students must be enrolled and
  the lesson, unit, and course must be published. Admins may inspect drafts.
- `PATCH /lessons/:id/words/:wordId`: new admin-only vocabulary editing route;
  word must belong to the indicated lesson.
- Lesson create/update: optional `unitId`, validated against the selected course.
- Student lesson reads also respect unit publication.
- Quiz GET and submission use identical active-question filtering. Dictionary
  lessons require exactly five active questions to assess students.
- Admin quiz create/update accepts `isActive`; delete archives the question.
- Existing routes, JWT guards, admin guards, auth/enrollment/history interfaces remain.

## Content conventions and review scope

Content was authored and self-reviewed for meanings, category fit, register,
reading conventions, and grammatical variants. Programmatic checks prove coverage,
ordering, encoding, duplicates, mappings, and answer construction; they are not a
claim of independent native-speaker certification.

- Japanese uses Hepburn-style guides with macrons and retains the original ten
  greetings exactly. Own-family terms and polite phrases are distinguished.
- Korean uses Revised Romanization; Sino-Korean numbers and gender-dependent
  older-sibling terms are explained in notes. Convention reference:
  https://m.korean.go.kr/front_eng/roman/roman_01.do
- Mandarin uses Pinyin with tone marks and native simplified writing.
- Thai uses a learner-oriented tonal transcription: accents indicate tones,
  repeated vowels indicate length, `ɛ/ɔ/ə` distinguish vowels, and `ue` represents
  the unrounded high back vowel. Politeness is explained in usage notes. Targeted
  review included the CMKL Thai guidebook and the apple loanword pronunciation:
  https://www.cmkl.ac.th/documents/app-guide/897ce747_66e41a2c74e94271aa47c580_Thai-Guidebook.pdf
  and https://en.wiktionary.org/wiki/แอปเปิล
- French, German, Italian, Spanish use marked broad IPA, not ordinary Latin
  spelling presented as phonetics. Regional and gender-dependent forms are noted;
  Spanish guides use seseo, while a device's es-ES voice may use distinción.

Independent teacher/native-speaker review can improve teaching quality further;
it has not been represented as completed or required for the verified software
and structural data checks above.

## Reproduction and preservation precautions

The application remains at backend `http://localhost:3001` and frontend
`http://localhost:5173`. The existing backend was reloaded, not duplicated. No
packages were added. Existing login branding was not redesigned.

For future development:

1. Keep `synchronize: false`; do not recreate courses, units, lessons, or history.
2. Use `node scripts/migrate-dictionary.cjs` only when preparing a database that
   needs the additive migration. It backs up before changing schema.
3. Use `node scripts/import-dictionary.cjs` for the dictionary dataset, **not** the
   older `scripts/import-curriculum.cjs`, which imports the superseded three-question
   curriculum and old lesson titles.
4. Ordinary imports reject differing existing vocabulary instead of overwriting
   administrator edits. `--update-authored` permits reviewed source revisions only
   when the existing word matches the previous generated snapshot; original
   Japanese lesson-17 words stay protected. Do not regenerate `curriculum.json`
   before checking a source revision, because it is the previous-snapshot baseline.
5. The importer owns the generated quiz set and reactivates its five authored
   questions per lesson. Review intended admin quiz customizations before reimporting.
6. Verification scripts create isolated accounts/content and remove only their
   own fixtures. They compare original account/attempt/word contents after cleanup.
   Run mutation-based verifiers sequentially, not concurrently.
7. Browser checks require a dedicated Edge instance with CDP on loopback port
   9223 and a temporary profile at `.tmp/dictionary-edge`. The verification browser
   is closed at task completion; start an isolated instance again before rerunning
   `node scripts/verify-dictionary.cjs --browser` or speech verification.
8. Backups, screenshots, browser profiles, runtime logs, and speech results are
   ignored artifacts. Mobile screenshot: `.tmp/dictionary-word-mobile.png`.
   Real speech result: `.tmp/speech-verification.json`.

## Remaining work and exact next step

Required unfinished features: **none**.
Known blocking bugs: **none observed in the final checks**.
Failed final tests: **none**.
Pending required tasks: **none**.

Next action is the demonstration: sign in, select a language, enroll if necessary,
open a unit/category, study ten words, select Review words, start the five-question
quiz, submit, and view saved results/progress. A continuation prompt is not needed
for this completed implementation. Do not restart or reimport the project merely
to demonstrate it.
