// Server-only, resumable Google Cloud TTS workflow. Default: plan, no paid requests.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const { connect, backup } = require('./dictionary-db.cjs');
const reference = path.resolve(
  process.env.ACELINGUA_REFERENCE || '../acelingua-v1',
);
const voices = JSON.parse(
  fs.readFileSync(path.resolve('audio-assets/voices.json'), 'utf8'),
);
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
async function main() {
  const db = await connect();
  let client;
  try {
    const [rows] = await db.query(
      'SELECT w.id, w.nativeText, c.languageCode FROM lesson_words w JOIN lessons l ON l.id=w.lessonId JOIN courses c ON c.id=l.courseId WHERE w.audioPath IS NULL ORDER BY w.id',
    );
    const groups = new Map();
    for (const word of rows) {
      const voice =
        voices.languages?.[word.languageCode]?.female ||
        voices.voices?.[word.languageCode]?.female ||
        voices[word.languageCode]?.female;
      if (!voice)
        throw new Error(`No approved voice mapping for ${word.languageCode}`);
      const selected =
        typeof voice === 'string'
          ? {
              name: voice,
              languageCode: (voices.voices || voices.languages || voices)[
                word.languageCode
              ].languageCode,
            }
          : voice;
      const key = hash(
        JSON.stringify([word.languageCode, selected, word.nativeText]),
      );
      if (!groups.has(key))
        groups.set(key, {
          key,
          languageCode: word.languageCode,
          voice: selected,
          text: word.nativeText,
          wordIds: [],
          audioPath: `/audio/google/${word.languageCode}/${key}.mp3`,
        });
      groups.get(key).wordIds.push(word.id);
    }
    const limitArg = process.argv.find((a) => a.startsWith('--limit='));
    const jobs = [...groups.values()].slice(
      0,
      limitArg ? Number(limitArg.split('=')[1]) : undefined,
    );
    console.log(
      JSON.stringify({
        missingWords: rows.length,
        uniqueRequests: groups.size,
        plannedRequests: jobs.length,
        characters: jobs.reduce((n, j) => n + [...j.text].length, 0),
        mode: process.argv.includes('--generate') ? 'generate' : 'dry-run',
      }),
    );
    if (!process.argv.includes('--generate')) return;
    // Reuse the already-installed official SDK from the read-only reference.
    let sdk;
    try {
      sdk = require('@google-cloud/text-to-speech');
    } catch {
      sdk = createRequire(path.join(reference, 'package.json'))(
        '@google-cloud/text-to-speech',
      );
    }
    const { TextToSpeechClient } = sdk;
    let options = { fallback: true };
    if (process.argv.includes('--reference-credentials')) {
      const env = require('dotenv').parse(
        fs.readFileSync(path.join(reference, '.env.local')),
      );
      const credential = env.GOOGLE_CREDENTIALS_JSON_BASE64
        ? JSON.parse(
            Buffer.from(env.GOOGLE_CREDENTIALS_JSON_BASE64, 'base64').toString(
              'utf8',
            ),
          )
        : JSON.parse(
            fs.readFileSync(
              path.resolve(reference, env.GOOGLE_APPLICATION_CREDENTIALS),
            ),
          );
      options = {
        ...options,
        credentials: {
          client_email: credential.client_email,
          private_key: credential.private_key,
        },
        projectId: credential.project_id,
      };
    }
    client = new TextToSpeechClient(options);
    await backup(db);
    const results = [];
    let cursor = 0;
    let nextRequestAt = Date.now();
    async function synthesize(job) {
      for (let attempt = 0; attempt < 4; attempt++) {
        const scheduledAt = Math.max(Date.now(), nextRequestAt);
        nextRequestAt = scheduledAt + 450;
        await new Promise((resolve) =>
          setTimeout(resolve, scheduledAt - Date.now()),
        );
        try {
          return await client.synthesizeSpeech(
            {
              input: { text: job.text },
              voice: job.voice,
              audioConfig: { audioEncoding: 'MP3' },
            },
            { timeout: 30000 },
          );
        } catch (error) {
          if (error.code !== 8 || attempt === 3) throw error;
          // Respect project/model quotas; do not change cloud quota or billing.
          nextRequestAt = Math.max(nextRequestAt, Date.now() + 61000);
        }
      }
    }
    async function worker() {
      while (cursor < jobs.length) {
        const job = jobs[cursor++];
        try {
          const destination = path.resolve(
            'frontend/public',
            `.${job.audioPath}`,
          );
          const receipt = `${destination}.json`;
          let bytes;
          if (fs.existsSync(destination) && fs.existsSync(receipt)) {
            bytes = fs.readFileSync(destination);
            const previous = JSON.parse(fs.readFileSync(receipt));
            if (previous.key !== job.key || previous.sha256 !== hash(bytes))
              throw new Error('Cached audio failed integrity verification');
          } else {
            const [response] = await synthesize(job);
            bytes = Buffer.from(response.audioContent || []);
            if (bytes.length < 100)
              throw new Error('Google returned empty audio');
            fs.mkdirSync(path.dirname(destination), { recursive: true });
            fs.writeFileSync(destination, bytes, { flag: 'wx' });
            fs.writeFileSync(
              receipt,
              JSON.stringify(
                {
                  ...job,
                  sha256: hash(bytes),
                  provider: 'Google Cloud Text-to-Speech',
                  generatedAt: new Date().toISOString(),
                },
                null,
                2,
              ),
            );
          }
          for (const id of job.wordIds)
            await db.execute(
              'UPDATE lesson_words SET audioPath=? WHERE id=? AND nativeText=? AND audioPath IS NULL',
              [job.audioPath, id, job.text],
            );
          results.push({
            ...job,
            available: true,
            bytes: bytes.length,
            sha256: hash(bytes),
          });
        } catch (error) {
          // Never print provider errors that might include credential/project details.
          results.push({
            ...job,
            available: false,
            errorCode:
              typeof error.code === 'number' ? error.code : 'generation-failed',
          });
        }
        if (results.length % 25 === 0)
          console.log(`Processed ${results.length}/${jobs.length}`);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    fs.mkdirSync('audio-assets', { recursive: true });
    fs.writeFileSync(
      `audio-assets/generated-${Date.now()}.json`,
      JSON.stringify(results, null, 2),
    );
    console.log(
      JSON.stringify({
        succeeded: results.filter((r) => r.available).length,
        failed: results.filter((r) => !r.available).length,
      }),
    );
    if (results.some((r) => !r.available)) process.exitCode = 1;
  } finally {
    await client?.close();
    await db.end();
  }
}
main().catch(() => {
  console.error(
    'Audio generation stopped. Check server-side credentials, approved voice mapping, and database configuration. No credentials were printed.',
  );
  process.exitCode = 1;
});
