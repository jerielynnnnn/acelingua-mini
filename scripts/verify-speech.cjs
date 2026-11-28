// Use the isolated Edge profile created for local dictionary verification.
const { connect } = require('./dictionary-db.cjs');
async function main() {
  const tabs = await (await fetch('http://127.0.0.1:9223/json/list')).json();
  const ws = new WebSocket(
    tabs.find((t) => t.type === 'page').webSocketDebuggerUrl,
  );
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const m = JSON.parse(event.data);
    if (m.id) {
      const handler = pending.get(m.id);
      pending.delete(m.id);
      m.error
        ? handler.reject(new Error(m.error.message))
        : handler.resolve(m.result);
    }
  });
  const send = (method, params) =>
    new Promise((resolve, reject) => {
      const key = ++id;
      pending.set(key, { resolve, reject });
      ws.send(JSON.stringify({ id: key, method, params }));
    });
  const db = await connect();
  const results = [];
  try {
    const [words] = await db.query(
      'SELECT c.languageCode,w.nativeText FROM lesson_words w JOIN lessons l ON l.id=w.lessonId JOIN courses c ON c.id=l.courseId WHERE l.lessonOrder=1 AND l.sourceKey IS NOT NULL AND w.wordOrder=1 ORDER BY c.id',
    );
    for (const word of words) {
      const locale = {
        ja: 'ja-JP',
        ko: 'ko-KR',
        zh: 'zh-CN',
        th: 'th-TH',
        fr: 'fr-FR',
        de: 'de-DE',
        it: 'it-IT',
        es: 'es-ES',
      }[word.languageCode];
      const response = await send('Runtime.evaluate', {
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
        expression: `new Promise(resolve=>{const locale=${JSON.stringify(locale)};const voice=speechSynthesis.getVoices().find(v=>v.lang===locale&&v.localService)||speechSynthesis.getVoices().find(v=>v.lang===locale);if(!voice){resolve({locale,status:'unavailable'});return;}speechSynthesis.cancel();const events=[];const u=new SpeechSynthesisUtterance(${JSON.stringify(word.nativeText)});u.voice=voice;u.lang=locale;let done=false;let timer;function finish(status){if(done)return;done=true;clearTimeout(timer);resolve({locale,status,events,local:voice.localService});}u.onstart=()=>events.push('start');u.onend=()=>finish('ended');u.onerror=e=>finish('error:'+e.error);timer=setTimeout(()=>{finish('timeout');speechSynthesis.cancel();},14000);speechSynthesis.speak(u);})`,
      });
      if (response.exceptionDetails)
        throw new Error(response.exceptionDetails.text);
      results.push(response.result.value);
      console.log(JSON.stringify(response.result.value));
    }
    require('node:fs').writeFileSync(
      '.tmp/speech-verification.json',
      JSON.stringify(results, null, 2) + '\n',
    );
  } finally {
    await db.end();
    ws.close();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
