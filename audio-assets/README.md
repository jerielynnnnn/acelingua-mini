# Google pronunciation audio

The frontend plays local MP3 files through `HTMLAudioElement`, using each
`lesson_words.audioPath`. It never receives Google credentials and does not fall
back to browser speech synthesis. Missing paths, playback errors, and a 15-second
loading timeout produce an explicit unavailable message. Navigation, replay,
review, quiz entry, and unmount stop the previous recording.

## Reused assets and provenance

The read-only reference is `C:\Users\user\acelingua-v1` (override with
`ACELINGUA_REFERENCE`). Its `lib/ace/phrasebook-audio.ts` computes a deterministic
path from language, voice style, and NFC-normalized exact native text. Its
`app/api/dev/phrasebook-audio/route.ts` creates those files through
`lib/ace/practice-voice.ts`, using the official Google Cloud TTS SDK and
`google-practice-voices.json`. We reuse only exact language/text matches, never
approximate translations, romanizations, or similarly named recordings.

`coverage.json` preserves the initial audit: 191 matching vocabulary records;
1,009 records without matching reference audio. Every match records the source
path, destination path, byte length, and SHA-256. Female recordings are preferred;
an exact male recording is allowed if the female file is absent.

Other reference assets inspected include `public/audio/{language}`, tutor shared
clips, Ace guide audio, Google generation scripts, and the voice discovery script.
Teaching narration and files without an exact vocabulary mapping are not copied.

## Reproducible commands

Run from the project root with the existing server-side database configuration:

```powershell
node scripts/reuse-google-audio.cjs                 # audit only
node scripts/reuse-google-audio.cjs --apply         # verified backup, exact matches only
node scripts/generate-google-audio.cjs             # missing-word request/character plan
node scripts/generate-google-audio.cjs --generate --limit=1
node scripts/generate-google-audio.cjs --generate
node scripts/verify-google-audio.cjs
```

Generation is a server-only maintenance command, never a public API. It uses the
official `@google-cloud/text-to-speech` SDK, installed in the backend or reused
from the reference project's existing installation. The copied public voice map
is `voices.json`; it contains no secrets. Defaults use Google Application Default
Credentials. For this local reference setup, explicitly add
`--reference-credentials` to read the existing credential configuration in the
reference `.env.local` without changing or copying it. No credential values are
printed. Do not put credential files or credential environment variables in Vite.

Generation sends **native text**, with the mapped locale and approved Leda voice:
ja-JP, ko-KR, cmn-CN, th-TH, fr-FR, de-DE, it-IT, es-ES. Each generated file has an
integrity receipt identifying the exact text, voice, and SHA-256. Existing valid
receipts are reused; only null database paths are filled, with an exact text/ID
guard. Each run first creates a verified database backup. Partial failures remain
null and are listed in `generated-*.json`; rerun the same command to resume.

The scheduler spaces requests by 450 ms and backs off on resource exhaustion.
It does not change Google quotas, billing, credentials, or cloud project settings.
Google synthesis may incur the account's normal usage charges. A dry run does
not synthesize audio; `--generate` explicitly enables those requests.

Official references:
[Google Cloud TTS synthesis](https://docs.cloud.google.com/text-to-speech/docs/create-audio),
[quotas](https://docs.cloud.google.com/text-to-speech/quotas).

Database schema is unchanged; TypeORM remains `synchronize: false`. No curriculum
import, account/password change, or history reset is part of either workflow.
