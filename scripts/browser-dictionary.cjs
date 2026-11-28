const assert = require('node:assert/strict');
const fs = require('node:fs');

async function browserCheck({
  email,
  password,
  adminEmail,
  adminPassword,
  answers,
}) {
  const tabs = await (await fetch('http://127.0.0.1:9223/json/list')).json();
  const tab = tabs.find((t) => t.type === 'page');
  assert.ok(tab, 'Headless Edge page available');
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let serial = 0;
  const pending = new Map();
  const exceptions = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const handler = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) handler?.reject(new Error(message.error.message));
      else handler?.resolve(message.result);
    } else if (message.method === 'Runtime.exceptionThrown')
      exceptions.push(message.params.exceptionDetails.text);
  });
  function send(method, params = {}) {
    const id = ++serial;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 15000);
      pending.set(id, {
        resolve: (result) => {
          clearTimeout(timer);
          resolve(result);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails)
      throw new Error(
        result.exceptionDetails.exception?.description ||
          result.exceptionDetails.text,
      );
    return result.result.value;
  }
  async function until(expression, description) {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`UI timeout: ${description}`);
  }
  const click = (text) =>
    evaluate(
      `(()=>{const button=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)});if(!button)throw new Error('Missing button: '+${JSON.stringify(text)});if(button.disabled)throw new Error('Disabled button');button.click()})()`,
    );
  async function input(selector, value) {
    await evaluate(
      `(()=>{const input=document.querySelector(${JSON.stringify(selector)});if(!input)throw new Error('Missing input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    );
  }
  async function login(accountEmail, accountPassword) {
    await until(`!!document.querySelector('input[name=email]')`, 'login form');
    await input('input[name=email]', accountEmail);
    await input('input[name=password]', accountPassword);
    await evaluate(`document.querySelector('form').requestSubmit()`);
    await until(`!!document.querySelector('.sidebar')`, 'signed-in layout');
  }
  let checks = 0;
  try {
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await send('Page.navigate', { url: 'http://localhost:5173' });
    await until(
      `document.readyState==='complete' && !!document.querySelector('main')`,
      'application',
    );
    await evaluate(`sessionStorage.clear();location.reload()`);
    await login(email, password);
    checks++;
    await until(
      `!document.body.innerText.includes('Loading your lessons')`,
      'dashboard data',
    );
    await evaluate(
      `[...document.querySelectorAll('nav button')].find(b=>b.textContent.includes('Languages')).click()`,
    );
    await until(
      `document.querySelectorAll('.course-card').length===8`,
      'eight language cards',
    );
    checks++;
    await evaluate(`document.querySelector('.course-card button').click()`);
    await until(
      `document.querySelectorAll('button[aria-expanded]').length===3`,
      'three units',
    );
    assert.equal(
      await evaluate(
        `document.querySelectorAll('button[aria-expanded]').length`,
      ),
      3,
      'No duplicated unit navigation',
    );
    checks++;
    await until(
      `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Greetings'))`,
      'unit lessons',
    );
    assert.equal(
      await evaluate(
        `document.querySelectorAll('button[aria-expanded=true]').length`,
      ),
      1,
    );
    checks++;
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Greetings')).click()`,
    );
    await until(
      `document.querySelector('.native-expression')?.textContent==='こんにちは'`,
      'Japanese dictionary',
    );
    checks++;
    assert.equal(
      await evaluate(`!!document.querySelector('.mini-quiz')`),
      false,
      'Quiz hidden before review',
    );
    assert.equal(
      await evaluate(
        `[...document.querySelectorAll('button')].find(b=>b.textContent==='Start quiz').disabled`,
      ),
      true,
    );
    checks += 2;
    await click('Hide romanization');
    assert.equal(
      await evaluate(`!!document.querySelector('.reading-guide')`),
      false,
    );
    checks++;
    await click('Show romanization');
    assert.equal(
      await evaluate(`document.querySelector('.reading-guide')?.textContent`),
      'Konnichiwa',
    );
    checks++;
    // Exercise actual unavailable-voice handling, and separately instrument the supported
    // branch. Instrumentation verifies text/locale/cancellation, not audible OS output.
    const actualVoices = await evaluate(
      `'speechSynthesis' in window ? speechSynthesis.getVoices().map(v=>v.lang) : []`,
    );
    await evaluate(
      `window.__realSpeech=[];window.__engineSpeak=speechSynthesis.speak;speechSynthesis.speak=function(u){u.addEventListener('start',()=>window.__realSpeech.push('start'));u.addEventListener('end',()=>window.__realSpeech.push('end'));u.addEventListener('error',e=>window.__realSpeech.push('error:'+e.error));window.__engineSpeak.call(speechSynthesis,u)}`,
    );
    await evaluate(
      `document.querySelector('button[aria-label^="Listen to"]').click()`,
    );
    await until(
      `window.__realSpeech.some(e=>e==='end'||e.startsWith('error:')) || document.querySelector('.audio-message')?.textContent.includes('did not respond')`,
      'real Japanese speech engine response',
    );
    const realSpeech = await evaluate(`window.__realSpeech`);
    if (!realSpeech.includes('end'))
      assert.ok(
        await evaluate(
          `/could not play|did not respond/.test(document.querySelector('.audio-message').textContent)`,
        ),
        'A real speech-engine failure must be clear',
      );
    await evaluate(`speechSynthesis.speak=window.__engineSpeak`);
    checks++;
    console.log(
      `Real Japanese UI pronunciation events: ${realSpeech.join(', ') || 'no engine response; timeout message verified'}`,
    );
    await evaluate(
      `window.__originalVoices=speechSynthesis.getVoices;speechSynthesis.getVoices=()=>[]`,
    );
    await evaluate(
      `document.querySelector('button[aria-label^="Listen to"]').click()`,
    );
    await until(
      `document.querySelector('.audio-message')?.textContent.includes('No ja-JP voice')`,
      'unavailable target voice message',
    );
    checks++;
    await evaluate(
      `window.__originalUtterance=window.SpeechSynthesisUtterance;window.__originalSpeak=speechSynthesis.speak;window.__originalCancel=speechSynthesis.cancel;window.__cancels=0;window.SpeechSynthesisUtterance=class {constructor(text){this.text=text}};speechSynthesis.getVoices=()=>[{lang:'ja-JP'}];speechSynthesis.cancel=()=>window.__cancels++;speechSynthesis.speak=u=>{window.__spoken={text:u.text,lang:u.lang};u.onend?.()}`,
    );
    await evaluate(
      `document.querySelector('button[aria-label^="Listen to"]').click()`,
    );
    assert.deepEqual(await evaluate(`window.__spoken`), {
      text: 'こんにちは',
      lang: 'ja-JP',
    });
    checks++;
    await evaluate(
      `document.querySelector('button[aria-label^="Listen to"]').click()`,
    );
    assert.ok(await evaluate(`window.__cancels>=2`));
    checks++;
    for (let i = 0; i < 9; i++) await click('Next');
    await until(
      `document.querySelector('.dictionary-toolbar .badge')?.textContent==='10/10 words reviewed'`,
      'ten reviewed words',
    );
    checks++;
    await click('Previous');
    await until(
      `document.querySelector('.dictionary-navigation span')?.textContent==='9/10'`,
      'previous word',
    );
    checks++;
    await click('Review words');
    assert.equal(
      await evaluate(`document.querySelectorAll('.word-review-item').length`),
      10,
    );
    checks++;
    await evaluate(`document.querySelectorAll('.word-review-item')[2].click()`);
    await until(
      `document.querySelector('.native-expression')?.textContent==='おはよう'`,
      'review selected word',
    );
    checks++;
    await send('Emulation.setDeviceMetricsOverride', {
      width: 375,
      height: 812,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await evaluate(
      `document.querySelector('.dictionary-card').scrollIntoView()`,
    );
    fs.mkdirSync('.tmp', { recursive: true });
    fs.writeFileSync(
      '.tmp/dictionary-word-mobile.png',
      Buffer.from(
        (
          await send('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: false,
          })
        ).data,
        'base64',
      ),
    );
    assert.equal(
      await evaluate(`document.documentElement.scrollWidth<=innerWidth`),
      true,
      'Mobile word card has no horizontal overflow',
    );
    checks++;
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await click('Review words');
    await click('Start quiz');
    await until(
      `document.querySelectorAll('.mini-quiz-question').length===5`,
      'five active quiz questions',
    );
    checks++;
    assert.equal(
      await evaluate(
        `[...document.querySelectorAll('button')].find(b=>b.textContent==='Submit Answers').disabled`,
      ),
      true,
    );
    checks++;
    await evaluate(
      `(()=>{const keys=${JSON.stringify(answers)};document.querySelectorAll('.mini-quiz-question').forEach((q,i)=>q.querySelectorAll('.mini-quiz-option')[keys[i]].click())})()`,
    );
    await click('Submit Answers');
    await until(
      `document.querySelector('.mini-quiz-result')?.textContent.includes('100%')`,
      'saved full-score result',
    );
    checks++;
    await until(
      `document.querySelector('.page-intro small')?.textContent==='7% complete'`,
      'backend-derived course progress',
    );
    checks++;
    await click('Try Again');
    await until(
      `document.querySelectorAll('.mini-quiz-question').length===5 && !document.querySelector('.mini-quiz-result')`,
      'quiz retry',
    );
    checks++;
    await evaluate(
      `speechSynthesis.getVoices=window.__originalVoices;speechSynthesis.speak=window.__originalSpeak;speechSynthesis.cancel=window.__originalCancel;window.SpeechSynthesisUtterance=window.__originalUtterance`,
    );
    await send('Emulation.setDeviceMetricsOverride', {
      width: 375,
      height: 812,
      deviceScaleFactor: 1,
      mobile: true,
    });
    assert.equal(
      await evaluate(`document.documentElement.scrollWidth<=innerWidth`),
      true,
      'Mobile dictionary/quiz has no horizontal overflow',
    );
    checks++;
    fs.mkdirSync('.tmp', { recursive: true });
    fs.writeFileSync(
      '.tmp/dictionary-mobile.png',
      Buffer.from(
        (
          await send('Page.captureScreenshot', {
            format: 'png',
            captureBeyondViewport: false,
          })
        ).data,
        'base64',
      ),
    );
    await click('Sign out');
    await login(email, password);
    await until(
      `document.body.innerText.includes('7% complete')`,
      'progress after new login',
    );
    checks++;
    await click('Sign out');
    await login(adminEmail, adminPassword);
    await until(
      `document.body.innerText.includes('Total lessons') && document.body.innerText.includes('128')`,
      'admin overview',
    );
    checks++;
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent==='Manage lessons').click()`,
    );
    await until(
      `[...document.querySelectorAll('button')].some(b=>b.textContent==='Manage quiz')`,
      'admin lessons',
    );
    // The first legacy lesson is archived; choose the actual Greetings lesson panel.
    await evaluate(
      `[...document.querySelectorAll('article.panel')].find(a=>a.querySelector('h3')?.textContent.includes('Greetings')).querySelector('button').click()`,
    );
    await until(
      `document.body.innerText.includes('Dictionary vocabulary') && [...document.querySelectorAll('button')].filter(b=>b.textContent==='Edit word').length===10`,
      'admin dictionary editor',
    );
    checks++;
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent==='Edit word').click()`,
    );
    await until(
      `!!document.querySelector('dialog[open] input[name=nativeText]')`,
      'word editor dialog',
    );
    assert.equal(
      await evaluate(`document.querySelector('input[name=nativeText]').value`),
      'こんにちは',
    );
    checks++;
    await click('Save');
    await until(
      `!document.querySelector('dialog[open]') && document.body.innerText.includes('Changes saved.')`,
      'saved vocabulary edit',
    );
    checks++;
    assert.equal(
      await evaluate(`!!document.querySelector('dialog[open]')`),
      false,
    );
    checks++;
    await evaluate(
      `[...document.querySelectorAll('article.panel')].find(a=>a.querySelector('h3')?.textContent.includes('Greetings')).querySelectorAll('button')[1].click()`,
    );
    await until(
      `document.querySelector('select[name=unitId]')?.options.length===4`,
      'lesson unit selector',
    );
    assert.equal(
      await evaluate(`document.querySelector('select[name=unitId]').value`),
      '1',
    );
    checks++;
    await click('Cancel');
    assert.deepEqual(exceptions, [], 'No unhandled browser exceptions');
    const supported = [
      'ja-JP',
      'ko-KR',
      'zh-CN',
      'th-TH',
      'fr-FR',
      'de-DE',
      'it-IT',
      'es-ES',
    ].filter((locale) => actualVoices.includes(locale));
    console.log(
      `PASS: ${checks} browser UI checks. Advertised target voices: ${supported.join(', ') || 'none'}. Real-engine events reported above; unavailable-voice UI and instrumented target-language speech branch also verified.`,
    );
    return checks;
  } finally {
    socket.close();
  }
}
module.exports = { browserCheck };
