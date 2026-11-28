# ACELINGUA development checkpoint

Updated: 2026-11-28, Asia/Manila.

Status: **Implemented and verified. No required unfinished features or failed
final checks.** The original request is preserved in
`curriculum-import/enhancements/SPECIFICATION.txt`.

## Result

- Refined authentication, dashboard, header/profile, course cards, progress,
  dictionary, review, quizzes, and administrator screens with the requested
  palette, Fredoka headings, readable body type, spacing, and responsive cards.
- Original Ace head branding, original neutral expression, short learning
  tagline, and existing original welcome/quiz expressions. No generated mascot,
  visible Mini branding, travel tagline, or Hello explorer tag.
- Role-specific Lucide navigation: three student destinations and six real
  administrator destinations. Mobile menu opens/closes and closes on selection.
- Administrator pages list actual courses, units and their lesson assignments,
  vocabulary, and quiz questions using existing APIs. Lesson editing can assign
  existing units; existing units retrieval APIs are preserved.
- Manage Languages / Add Language Course accepts new codes such as Portuguese
  `pt`. Draft is the default. Administrators can edit details, publish/unpublish,
  and delete only eligible empty courses. Students cannot manage content or see
  drafts. The existing design allows **one course per unique language code**;
  no schema migration was needed. Existing legacy codes are preserved when
  editing other course details.
- Server validation trims fields before validation, normalizes codes, rejects
  whitespace-only values, invalid codes, duplicate codes, and null updates.
  Admin course responses include deletion eligibility based on lessons, units,
  and enrollments. The deletion endpoint still checks related records and
  database constraints.
- Dictionary shows course, actual unit title, lesson, learning objective,
  vocabulary count/progress, native text, reading guide, meaning, usage note,
  Listen, navigation, review, and gated quiz. Existing passing/progress rules
  remain unchanged.
- Recorded HTML audio has loading, playing, error, missing-path, and timeout
  states, with cancellation on navigation/replay/review/quiz/unmount. There is
  no browser speech fallback. Editing a native expression clears an unchanged
  old recording, preventing stale audio from playing for the revised word.
- Fixed a discovered sign-in race: the restoration request no longer resets a
  page selected immediately after a successful login.

## Audio findings and final coverage

The reference `C:\Users\user\acelingua-v1` was read only. Relevant discoveries:
`public/audio/tutor/phrasebook`, language audio folders, shared tutor audio,
Ace guide audio, `phrasebook-audio.ts`, `phrasebook-audio-list.ts`, the local
phrasebook generation route, `practice-voice.ts`, Google voice mapping,
credential utility, and existing Google audio-generation/discovery scripts.
Only exact text/language phrasebook matches were copied. Teaching narration and
unmapped filenames were not treated as vocabulary matches.

The initial audit found 191 matching vocabulary records. The configured
reference credential file existed; an official read-only voice-list request
succeeded. The official SDK then generated the missing exact native expressions
using the existing approved language/voice mapping, without exposing or copying
credentials to React or modifying the reference project.

| Language | Reused entries | Newly recorded entries | Available / total | Missing |
| --- | ---: | ---: | ---: | ---: |
| Japanese | 32 | 118 | 150 / 150 | 0 |
| Korean | 21 | 129 | 150 / 150 | 0 |
| Mandarin | 23 | 127 | 150 / 150 | 0 |
| Thai | 1 | 149 | 150 / 150 | 0 |
| French | 29 | 121 | 150 / 150 | 0 |
| German | 28 | 122 | 150 / 150 | 0 |
| Italian | 29 | 121 | 150 / 150 | 0 |
| Spanish | 28 | 122 | 150 / 150 | 0 |
| Total | 191 | 1,009 | 1,200 / 1,200 | 0 |

Some expressions repeat across lessons, so 1,196 unique MP3 files serve the
1,200 entries: 189 reused files and 1,007 newly generated files, about 5.85 MB.
`audio-assets/coverage.json` preserves the initial source audit;
`audio-assets/verification.json` records final coverage. Generated files have
exact text/voice/SHA-256 receipts; `generated-*.json` preserves generation runs.
The production frontend build also contains all 1,196 MP3 files.

The first batch hit Google's resource quota after 214 successful new recordings
(including the probe). It was resumed with a 450 ms request scheduler and quota
backoff; all 793 remaining unique requests succeeded. **There are no unresolved
generation failures or missing files.** No quota or billing settings were changed.

See `audio-assets/README.md` for the secure, resumable server-only workflow and
official Google documentation. Dry-run mode makes no synthesis requests.

## Verification actually performed

- Backend `npm run build`: passed.
- Frontend `npm run build`: passed, including final audio assets.
- Frontend `npm run lint`: passed.
- Four focused Jest suites: **26 tests passed**, covering dictionary/security,
  course validation, and recording identity after vocabulary editing.
- `node scripts/verify-google-audio.cjs`: passed for all 1,200 database entries,
  exact language/native-expression mapping, file existence, SHA-256 integrity,
  and generation/source receipts; missing count zero.
- `node scripts/verify-dictionary.cjs --browser --enhancements`: **464 live API
  checks and 53 real Edge browser checks passed**.
- API traversal checked all eight published languages, 24 units, 120 dictionary
  lessons, 1,200 word contents, and 600 active quiz relationships. Every lesson's
  five-question quiz was submitted and graded. Boundary checks verified 60%
  failure and 80% passing; successful progress survived later failed retries and
  a new login. Student responses did not expose quiz answer keys.
- Browser checks exercised student/admin login, all sidebar links, eight cards
  and original images, unit navigation, romanization, Previous/Next, ten-word
  review, quiz gating, quiz submission, results, and saved progress after login.
- Real HTML audio emitted successful playback/end events for **all eight
  languages**. The Japanese dictionary Listen button played its actual recording.
  Cancellation and error handling were checked; a controlled missing-path
  response fixture checked the unavailable state without changing real words.
- Browser admin created and edited a temporary Portuguese draft. Live API checks
  confirmed draft hiding, direct-read rejection, publication visibility,
  duplicate-code rejection, student authorization failures, no automatic fake
  units/lessons, and deletion protection after enrollment.
- Mobile checks at 390 x 844 verified no horizontal overflow, menu behavior, and
  language cards. Desktop was checked at 1366 x 900. Screenshots were inspected:
  `.tmp/enhancements-mobile.png` and `.tmp/enhancements-admin.png`.
- No uncaught browser exceptions or browser console errors in the final run.
  The backend verification error log was empty.
- Temporary verification users, attempts, enrollments, Portuguese course, and
  other fixtures were removed. Before/after snapshots confirmed existing users,
  historical attempts, and vocabulary contents remained unchanged by testing.

Earlier verification failures were resolved: the missing-audio fixture initially
intercepted only the first React Strict Mode request; the menu test initially
looked for visible text instead of its accessible label; the sign-in page-reset
race was an application bug and was fixed in `App.tsx`. These are not outstanding
failures. The sandboxed package download and voice-list request were retried with
approved network access and succeeded.

## Data and migration status

- New migrations: **none**. TypeORM remains `synchronize: false`.
- Curriculum records imported in this enhancement: **zero**; old imports were
  not rerun. Existing 1,200 words and 600 active questions remain.
- Only the requested `lesson_words.audioPath` fields were populated for real
  curriculum data. Existing native text, romanization, meanings, notes, word IDs,
  lesson IDs, course IDs, enrollment data, and historical records were retained.
- Backups were verified before audio updates. No password, JWT secret, or
  credential configuration was changed.
- Final application data includes the original eight published languages and
  the existing `ITEC 116 CRUD Demonstration` draft. Five existing accounts and
  nine historical attempts were preserved. The draft is not a fake language
  added by this enhancement, and was not removed.

## Files created

- `scripts/reuse-google-audio.cjs`
- `scripts/generate-google-audio.cjs`
- `scripts/verify-google-audio.cjs`
- `scripts/browser-enhancements.cjs`
- `src/courses/dto/course-validation.spec.ts`
- `src/lessons/word-recording.spec.ts`
- `audio-assets/README.md`, `voices.json`, `coverage.json`, `verification.json`,
  and three `generated-*.json` run reports.
- `frontend/public/ace-express/ace-normal.png` and the required MP3/receipt files
  in `frontend/public/audio/google/{ja,ko,zh,th,fr,de,it,es}`.
- `curriculum-import/enhancements/SPECIFICATION.txt`
- `ENHANCEMENT_REPORT.md` and `DEVELOPMENT_PROGRESS_DICTIONARY.md` (prior checkpoint).

## Files modified

- `frontend/package.json`, `frontend/package-lock.json` (Lucide React).
- `frontend/src/App.tsx`, `App.css`, `index.css`, `types/index.ts`.
- `frontend/src/components/layout/Sidebar.tsx`.
- `frontend/src/components/common/CourseCard.tsx`.
- `frontend/src/components/CourseUnitNavigation.tsx`, `LessonDictionary.tsx`.
- `frontend/src/pages/Auth.tsx`, `StudentPages.tsx`, `CourseLessons.tsx`,
  `AdminDashboard.tsx`.
- `src/courses/courses.controller.ts`, `courses.service.ts`,
  `dto/create-course.dto.ts`, `dto/update-course.dto.ts`.
- `src/lessons/lessons.service.ts`.
- `scripts/verify-dictionary.cjs`, `scripts/verify-learning.cjs` (valid isolated
  fixture codes; no curriculum import behavior changed).
- `DEVELOPMENT_PROGRESS.md`.

## Remaining work and precautions

Required unfinished features: **none**. Failed final checks: **none**.
Next step: demonstrate the application at `http://localhost:5173` using existing
accounts. No continuation prompt is needed for this verified implementation.

Keep the reference read only, preserve backups, do not rerun old imports, and
keep `synchronize: false`. Do not run mutation-based verification scripts in
parallel. The browser verifier uses an isolated Edge profile and loopback CDP
port 9223; start that isolated browser before rerunning browser checks.
Google credentials remain server-side. Newly added languages need their own
reviewed content and approved voice mapping; creating a course does not fabricate
lessons or recordings.


The preceding dictionary checkpoint is preserved in `DEVELOPMENT_PROGRESS_DICTIONARY.md`. Its browser-speech notes are historical; the current implementation uses verified Google recordings.
