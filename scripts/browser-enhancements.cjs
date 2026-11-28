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
  const consoleErrors = [];
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const handler = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) handler?.reject(new Error(message.error.message));
      else handler?.resolve(message.result);
    } else if (
      message.method === 'Runtime.consoleAPICalled' &&
      message.params.type === 'error'
    )
      consoleErrors.push(
        message.params.args.map((a) => a.value || a.description).join(' '),
      );
    else if (message.method === 'Runtime.exceptionThrown')
      exceptions.push(message.params.exceptionDetails.text);
  });
  function send(method, params = {}) {
    const id = ++serial;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`CDP timeout: ${method}`));
      }, 60000);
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
      `(()=>{const button=[...document.querySelectorAll('button')].find(b=>(b.textContent.trim()===${JSON.stringify(text)}||b.getAttribute('aria-label')===${JSON.stringify(text)}));if(!button)throw new Error('Missing button: '+${JSON.stringify(text)});if(button.disabled)throw new Error('Disabled button');button.click()})()`,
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
  const assertUI = async (expression, message) => {
    assert.ok(await evaluate(expression), message);
    checks++;
  };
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
      'dashboard',
    );
    await assertUI(
      `document.querySelectorAll('nav button').length===3`,
      'Student navigation excludes administrator pages',
    );
    await assertUI(
      `document.querySelector('.sidebar .brand img').getAttribute('src')==='/icon-head.png'`,
      'Head logo branding',
    );
    await click('My Progress');
    await until(
      `document.body.innerText.includes('Practice history')`,
      'progress page',
    );
    checks++;
    await click('Dashboard');
    await until(`!!document.querySelector('.hero')`, 'dashboard navigation');
    checks++;
    await click('Languages');
    await until(
      `document.querySelectorAll('.course-card').length===8`,
      'eight language cards',
    );
    checks++;
    await assertUI(
      `[...document.querySelectorAll('.country-image,.language-flag')].every(i=>i.complete&&i.naturalWidth>0)`,
      'All original course images and flags load',
    );
    await evaluate(`document.querySelector('.course-card button').click()`);
    await until(
      `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Greetings'))`,
      'unit lessons',
    );
    await assertUI(
      `document.querySelectorAll('main button[aria-expanded]').length===3`,
      'Three units, no duplicate navigation',
    );
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Greetings')).click()`,
    );
    await until(`!!document.querySelector('.native-expression')`, 'dictionary');
    checks++;
    await assertUI(
      `document.querySelector('.lesson-heading .eyebrow').textContent.includes('LESSON') && document.querySelector('.lesson-heading p').textContent.length>10`,
      'Unit and lesson context visible',
    );
    await assertUI(
      `[...document.querySelectorAll('button')].find(b=>b.textContent==='Start quiz').disabled`,
      'Quiz gated before review',
    );
    await click('Hide romanization');
    await assertUI(
      `!document.querySelector('.reading-guide')`,
      'Romanization hidden',
    );
    await click('Show romanization');
    await assertUI(
      `!!document.querySelector('.reading-guide')`,
      'Romanization restored',
    );
    await evaluate(
      `window.__audios=[];window.__speechCalls=0;window.__NativeAudio=window.Audio;window.Audio=function(src){const a=new window.__NativeAudio(src);const record={src,events:[]};window.__audios.push(record);['playing','ended','error','pause'].forEach(type=>a.addEventListener(type,()=>record.events.push(type)));return a};if(window.speechSynthesis)speechSynthesis.speak=()=>window.__speechCalls++`,
    );
    await evaluate(
      `document.querySelector('button[aria-label^="Listen to"]').click()`,
    );
    await until(
      `window.__audios[0]?.events.includes('ended')`,
      'Real recorded Google audio playback',
    );
    checks++;
    await assertUI(
      `window.__audios[0].src.startsWith('/audio/google/ja/') && window.__speechCalls===0`,
      'Correct language recording, no browser speech fallback',
    );
    await evaluate(
      `document.querySelector('button[aria-label^="Listen to"]').click()`,
    );
    await until(
      `window.__audios[1]?.events.includes('playing')`,
      'second playback',
    );
    await click('Next');
    await assertUI(
      `window.__audios[1].events.includes('pause')`,
      'Navigation cancels previous recording',
    );
    await click('Previous');
    await evaluate(
      `window.Audio=function(src){const a=new window.__NativeAudio(src);setTimeout(()=>a.onerror?.(new Event('error')),20);return a}`,
    );
    await evaluate(
      `document.querySelector('button[aria-label^="Listen to"]').click()`,
    );
    await until(
      `document.querySelector('.audio-message').textContent.includes('Recording unavailable')`,
      'recording error feedback',
    );
    checks++;
    await evaluate(
      `window.Audio=window.__NativeAudio;window.__realFetch=window.fetch;window.__missingAudioOnce=true;window.fetch=async(...args)=>{const response=await window.__realFetch(...args);if(String(args[0]).match(/\\/lessons\\/\\d+\\/words$/)){const words=await response.clone().json();words[0].audioPath=null;return new Response(JSON.stringify(words),{status:200,headers:{'Content-Type':'application/json'}})}return response}`,
    );
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('All lessons')).click()`,
    );
    await until(
      `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Greetings'))`,
      'return to units',
    );
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Greetings')).click()`,
    );
    await until(
      `document.querySelector('.audio-message')?.textContent.includes('Audio unavailable')`,
      'missing recording state',
    );
    checks++;
    await evaluate(
      `document.querySelector('button[aria-label^="Listen to"]').click()`,
    );
    await assertUI(
      `document.querySelector('.audio-message').textContent.includes('Audio unavailable') && window.__speechCalls===0`,
      'Missing audio has explicit feedback without browser speech',
    );
    await evaluate(`window.fetch=window.__realFetch`);
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('All lessons')).click()`,
    );
    await until(
      `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Greetings'))`,
      'return from missing fixture',
    );
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Greetings')).click()`,
    );
    await until(
      `!!document.querySelector('.native-expression')`,
      'dictionary restored',
    );
    for (let i = 0; i < 9; i++) await click('Next');
    await until(
      `document.querySelector('.dictionary-toolbar .badge').textContent==='10/10 words reviewed'`,
      'all words reviewed',
    );
    checks++;
    await click('Review words');
    await assertUI(
      `document.querySelectorAll('.word-review-item').length===10`,
      'Review all ten words',
    );
    await click('Start quiz');
    await until(
      `document.querySelectorAll('.mini-quiz-question').length===5`,
      'five-question quiz',
    );
    checks++;
    for (let i = 0; i < 5; i++)
      await evaluate(
        `document.querySelectorAll('.mini-quiz-question')[${i}].querySelectorAll('button')[${answers[i]}].click()`,
      );
    await click('Submit Answers');
    await until(
      `!!document.querySelector('.mini-quiz-result')`,
      'saved quiz result',
    );
    await assertUI(
      `document.querySelector('.mini-quiz-result').innerText.includes('100%')`,
      'Backend grades all five answers',
    );
    await click('My Progress');
    await until(
      `document.querySelector('.attempt-row')?.innerText.includes('Passed')`,
      'saved progress',
    );
    checks++;
    const languagesPlayed = await evaluate(
      `(async()=>{const token=sessionStorage.getItem('acelingua.session');const headers={Authorization:'Bearer '+token};const courses=await (await fetch('http://localhost:3001/courses',{headers})).json();const results=[];for(const course of courses){const lessons=await(await fetch('http://localhost:3001/lessons?courseId='+course.id,{headers})).json();const words=await(await fetch('http://localhost:3001/lessons/'+lessons[0].id+'/words',{headers})).json();const word=words.find(w=>w.audioPath);if(!word)throw new Error('Missing audio for '+course.languageCode);const a=new Audio(word.audioPath);await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{a.pause();reject(new Error('Playback timeout '+course.languageCode))},15000);a.onended=()=>{clearTimeout(timeout);resolve()};a.onerror=()=>{clearTimeout(timeout);reject(new Error('Decode failed '+course.languageCode))};a.play().catch(reject)});results.push(course.languageCode)}return results})()`,
    );
    assert.equal(languagesPlayed.length, 8);
    checks += 8;
    console.log(
      'Actual HTML audio playback ended successfully: ' +
        languagesPlayed.join(', '),
    );

    await click('Sign Out');
    await login(email, password);
    await click('My Progress');
    await until(
      `document.querySelector('.attempt-row')?.innerText.includes('Passed')`,
      'progress after new login',
    );
    checks++;
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await assertUI(
      `document.documentElement.scrollWidth<=390`,
      'Mobile page has no horizontal overflow',
    );
    await click('Open navigation');
    await assertUI(
      `document.querySelector('.sidebar').classList.contains('is-open')`,
      'Mobile navigation opens',
    );
    await click('Languages');
    await assertUI(
      `!document.querySelector('.sidebar').classList.contains('is-open')`,
      'Mobile navigation closes after selection',
    );
    await until(
      `document.querySelectorAll('.course-card').length===8`,
      'mobile courses',
    );
    await assertUI(
      `document.documentElement.scrollWidth<=390`,
      'Mobile language cards fit',
    );
    await send('Page.captureScreenshot', { format: 'png' }).then((r) =>
      fs.writeFileSync(
        '.tmp/enhancements-mobile.png',
        Buffer.from(r.data, 'base64'),
      ),
    );
    await click('Open navigation');
    await click('Sign Out');
    await login(adminEmail, adminPassword);
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await until(
      `document.querySelector('h1')?.textContent==='Admin Dashboard'`,
      'admin login',
    );
    checks++;
    for (const label of [
      'Manage Languages',
      'Manage Courses',
      'Manage Units and Lessons',
      'Manage Vocabulary',
      'Manage Quiz Questions',
      'Admin Dashboard',
    ]) {
      await evaluate(
        `[...document.querySelectorAll('nav button')].find(b=>b.textContent===${JSON.stringify(label)}).click()`,
      );
      await until(
        `document.querySelector('h1')?.textContent===${JSON.stringify(label)}`,
        label,
      );
      checks++;
    }
    await click('Manage Vocabulary');
    async function select(selector, value) {
      await evaluate(
        `(()=>{const s=document.querySelector(${JSON.stringify(selector)});s.value=${JSON.stringify(String(value))};s.dispatchEvent(new Event('change',{bubbles:true}))})()`,
      );
    }
    await select('.admin-filters select', 1);
    await until(
      `document.querySelectorAll('.admin-filters select').length===2`,
      'lesson selector',
    );
    const lessonValue = await evaluate(
      `[...document.querySelectorAll('.admin-filters select')[1].options].find(o=>o.textContent.includes('Greetings')).value`,
    );
    await select('.admin-filters select:nth-of-type(1)', 1);
    await evaluate(
      `(()=>{const s=document.querySelectorAll('.admin-filters select')[1];s.value=${JSON.stringify(lessonValue)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    );
    await until(
      `document.querySelectorAll('.attempt-row').length===10`,
      'vocabulary management',
    );
    checks++;
    await click('Manage Quiz Questions');
    await until(
      `document.querySelector('main').innerText.includes('Active')`,
      'real quiz management',
    );
    checks++;
    await click('Manage Languages');
    await click('Add Language Course');
    await until(`!!document.querySelector('dialog[open]')`, 'course dialog');
    await input('input[name=title]', 'Portuguese verification course');
    await input('input[name=language]', 'Portuguese');
    await input('input[name=languageCode]', 'pt');
    await evaluate(
      `(()=>{const t=document.querySelector('textarea[name=description]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,'Learn everyday Portuguese vocabulary.');t.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    );
    await click('Save');
    await until(
      `!document.querySelector('dialog[open]') && document.querySelector('main').innerText.includes('Portuguese verification course')`,
      'Portuguese course created',
    );
    checks++;
    await assertUI(
      `[...document.querySelectorAll('main article')].find(a=>a.innerText.includes('Portuguese verification course')).innerText.includes('Draft')`,
      'New language defaults to draft',
    );
    await evaluate(
      `[...document.querySelectorAll('main article')].find(a=>a.innerText.includes('Portuguese verification course')).querySelectorAll('button')[1].click()`,
    );
    await until(
      `!!document.querySelector('dialog[open]')`,
      'edit course dialog',
    );
    await evaluate(
      `(()=>{const t=document.querySelector('textarea[name=description]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,'Updated Portuguese vocabulary and expressions.');t.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    );
    await click('Save');
    await until(
      `!document.querySelector('dialog[open]') && document.querySelector('main').innerText.includes('Updated Portuguese vocabulary and expressions.')`,
      'course details saved',
    );
    checks++;
    await assertUI(
      `[...document.querySelectorAll('main article')].find(a=>a.innerText.includes('Japanese')).querySelector('button.danger').disabled`,
      'Original content cannot be deleted from UI',
    );
    await send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: false,
    }).then((r) =>
      fs.writeFileSync(
        '.tmp/enhancements-admin.png',
        Buffer.from(r.data, 'base64'),
      ),
    );
    await assertUI(
      `![...document.images].some(i=>!i.complete||i.naturalWidth===0)`,
      'All visible assets load',
    );
    assert.deepEqual(exceptions, [], 'No uncaught browser exceptions');
    checks++;
    assert.deepEqual(consoleErrors, [], 'No browser console errors');
    checks++;
    console.log(
      `PASS: ${checks} browser enhancement checks: student/admin login, all navigation, real audio, cancellation/error, dictionary/review/quiz/progress, mobile, Portuguese draft creation, no exceptions.`,
    );
    return checks;
  } finally {
    socket.close();
  }
}
module.exports = { browserCheck };
