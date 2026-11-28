const assert = require('node:assert/strict');
const fs = require('node:fs');

async function browserCheck({
  email,
  password,
  adminEmail,
  adminPassword,
  answers,
  uiCode,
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
    await until(`!!document.querySelector('.app-topnav')`, 'signed-in layout');
  }
  let checks = 0;
  const assertUI = async (expression, message) => {
    assert.ok(await evaluate(expression), message);
    checks++;
  };
  const select = async (selector, value) =>
    evaluate(
      `(()=>{const s=document.querySelector(${JSON.stringify(selector)});s.value=${JSON.stringify(String(value))};s.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    );
  const textArea = async (name, value) =>
    evaluate(
      `(()=>{const s=document.querySelector('textarea[name='+${JSON.stringify(name)}+']');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(s,${JSON.stringify(value)});s.dispatchEvent(new Event('input',{bubbles:true}))})()`,
    );
  async function save() {
    await click('Save');
    await until(`!document.querySelector('dialog[open]')`, 'saved editor');
  }
  async function nav(label) {
    await evaluate(
      `[...document.querySelectorAll('nav button')].find(b=>b.textContent.trim()===${JSON.stringify(label)}).click()`,
    );
  }
  async function logout() {
    await evaluate(`document.querySelector('.profile-menu').open=true`);
    await evaluate(`document.querySelector('.profile-menu button').click()`);
  }
  async function dialog() {
    await until(`!!document.querySelector('dialog[open]')`, 'editor opened');
  }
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
      `document.readyState==='complete'&&!!document.querySelector('main')`,
      'application',
    );
    await evaluate(`sessionStorage.clear();location.reload()`);
    await login(email, password);
    await until(
      `!!document.querySelector('.welcome-card')`,
      'student dashboard',
    );
    checks++;
    await assertUI(
      `!document.querySelector('.sidebar')&&document.querySelectorAll('nav button').length===4`,
      'Top navigation replaces sidebar',
    );
    await nav('My Library');
    await until(
      `document.querySelectorAll('.library-card').length===8`,
      'real enrolled library',
    );
    await until(
      `document.querySelector('.library-card')?.textContent.includes('0 of 15 lessons')`,
      'library counts loaded',
    );
    checks++;
    await assertUI(
      `[...document.querySelectorAll('.library-card')].every(c=>c.innerText.includes('0% complete')&&c.innerText.includes('0 of 15 lessons'))`,
      'Library counts are real',
    );
    await nav('Dashboard');
    await until(`!!document.querySelector('.continue-panel')`, 'dashboard');
    await evaluate(`document.querySelector('.continue-panel button').click()`);
    await until(
      `!!document.querySelector('.native-expression')`,
      'continue opens first lesson',
    );
    checks++;
    await nav('My Library');
    await until(
      `document.querySelectorAll('.library-card').length===8`,
      'select Japanese library',
    );
    await evaluate(`document.querySelector('.library-card button').click()`);
    await until(
      `document.querySelector('.native-expression')?.textContent==='\u3053\u3093\u306b\u3061\u306f'`,
      'Japanese lesson',
    );
    await click('Hide romanization');
    await assertUI(
      `!document.querySelector('.reading-guide')`,
      'Reading guide hides',
    );
    await click('Show romanization');
    await evaluate(
      `window.__playback=[];window.__NativeAudio=Audio;window.Audio=function(src){const a=new window.__NativeAudio(src);a.addEventListener('ended',()=>window.__playback.push(src));return a};document.querySelector('button[aria-label^="Listen to"]').click()`,
    );
    await until(`window.__playback.length===1`, 'Google recording playback');
    checks++;
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('All lessons')).click()`,
    );
    await until(
      `!!document.querySelector('main button[aria-expanded=true]')`,
      'unit navigation',
    );
    await assertUI(
      `[...document.querySelectorAll('main button')].filter(b=>b.disabled&&b.textContent.includes('Locked')).length===4`,
      'Only first lesson unlocked in first unit',
    );
    await evaluate(
      `[...document.querySelectorAll('main button')].find(b=>b.textContent.includes('Greetings')).click()`,
    );
    await until(
      `!!document.querySelector('.native-expression')`,
      'first dictionary',
    );
    for (let i = 0; i < 9; i++) await click('Next');
    await click('Review words');
    await click('Start quiz');
    await until(
      `document.querySelectorAll('.mini-quiz-question').length===5`,
      'quiz',
    );
    await assertUI(
      `document.querySelector('.quiz-reading').textContent.includes('Konnichiwa')`,
      'Question reading from stored vocabulary',
    );
    await assertUI(
      `!!document.querySelector('.option-copy small')`,
      'Native answer options have readings',
    );
    for (let i = 0; i < 5; i++)
      await evaluate(
        `document.querySelectorAll('.mini-quiz-question')[${i}].querySelectorAll('button')[${i < 3 ? answers[i] : (answers[i] + 1) % 4}].click()`,
      );
    await click('Submit Answers');
    await until(
      `document.querySelector('.mini-quiz-result')?.textContent.includes('60%')`,
      'failed quiz',
    );
    checks++;
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('All lessons')).click()`,
    );
    await until(
      `!!document.querySelector('main button[aria-expanded=true]')`,
      'failed state units',
    );
    await assertUI(
      `[...document.querySelectorAll('main button')].filter(b=>b.disabled&&b.textContent.includes('Locked')).length===4`,
      'Failure leaves lesson two locked',
    );
    await evaluate(
      `[...document.querySelectorAll('main button')].find(b=>b.textContent.includes('Greetings')).click()`,
    );
    await until(
      `!!document.querySelector('.native-expression')`,
      'retry dictionary',
    );
    for (let i = 0; i < 9; i++) await click('Next');
    await click('Review words');
    await click('Start quiz');
    await until(
      `document.querySelectorAll('.mini-quiz-question').length===5`,
      'retry quiz',
    );
    for (let i = 0; i < 5; i++)
      await evaluate(
        `document.querySelectorAll('.mini-quiz-question')[${i}].querySelectorAll('button')[${answers[i]}].click()`,
      );
    await click('Submit Answers');
    await until(
      `document.querySelector('.mini-quiz-result')?.textContent.includes('100%')`,
      'passed quiz',
    );
    await until(
      `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Next lesson'))`,
      'next lesson unlocked',
    );
    checks++;
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Next lesson')).click()`,
    );
    await until(
      `document.querySelector('.lesson-heading .eyebrow')?.textContent.includes('LESSON 2')`,
      'lesson two opens',
    );
    checks++;
    await nav('My Library');
    await until(
      `document.querySelector('.library-card')?.textContent.includes('1 of 15')`,
      'saved library counts',
    );
    checks++;
    await send('Page.captureScreenshot', { format: 'png' }).then((r) =>
      fs.writeFileSync(
        '.tmp/simplified-desktop.png',
        Buffer.from(r.data, 'base64'),
      ),
    );
    await send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await assertUI(
      `document.documentElement.scrollWidth<=390`,
      'Mobile library fits',
    );
    await click('Open menu');
    await assertUI(
      `document.querySelector('nav').classList.contains('is-open')`,
      'Mobile dropdown opens',
    );
    await nav('Languages');
    await until(
      `document.querySelectorAll('.course-card').length===8`,
      'mobile languages',
    );
    await assertUI(
      `!document.querySelector('nav').classList.contains('is-open')`,
      'Menu closes after navigation',
    );
    await send('Page.captureScreenshot', { format: 'png' }).then((r) =>
      fs.writeFileSync(
        '.tmp/simplified-mobile.png',
        Buffer.from(r.data, 'base64'),
      ),
    );
    await logout();
    await login(adminEmail, adminPassword);
    await until(
      `document.querySelector('h1')?.textContent==='Admin Dashboard'`,
      'admin login',
    );
    checks++;
    await send('Emulation.setDeviceMetricsOverride', {
      width: 1366,
      height: 900,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await until(
      `document.querySelector('.admin-stats')?.innerText.includes('1200')`,
      'admin statistics loaded',
    );
    await assertUI(
      `document.querySelectorAll('.admin-stats article').length===5&&document.querySelector('.admin-stats').innerText.includes('1200')`,
      'Real admin counts',
    );
    for (const label of [
      'Courses',
      'Units & Lessons',
      'Vocabulary',
      'Quizzes',
      'Dashboard',
    ]) {
      await nav(label);
      checks++;
    }
    await nav('Courses');
    await click('Add Language Course');
    await dialog();
    await input('input[name=title]', 'Topnav verification');
    await input('input[name=language]', 'Test language');
    await input('input[name=languageCode]', uiCode);
    await textArea('description', 'Temporary course for browser verification.');
    await save();
    checks++;
    await nav('Units & Lessons');
    const courseId = await evaluate(
      `[...document.querySelector('.admin-filters select').options].find(o=>o.textContent==='Topnav verification').value`,
    );
    await select('.admin-filters select', courseId);
    await click('Add unit');
    await dialog();
    await input('input[name=title]', 'Browser unit');
    await textArea('description', 'A temporary unit.');
    await save();
    await until(
      `document.querySelector('.unit-summary')?.textContent.includes('Browser unit')`,
      'created unit',
    );
    checks++;
    await click('Edit unit');
    await dialog();
    await input('input[name=title]', 'Edited browser unit');
    await input('input[name=unitOrder]', '2');
    await save();
    await until(
      `document.querySelector('.unit-summary').textContent.includes('Edited browser unit')`,
      'edited unit',
    );
    checks++;
    await click('Publish unit');
    await until(
      `document.querySelector('.unit-summary').textContent.includes('Unpublish unit')`,
      'published unit',
    );
    checks++;
    await click('View lessons');
    await click('Add lesson');
    await dialog();
    await input('input[name=title]', 'Browser lesson');
    await textArea(
      'content',
      'This lesson contains temporary browser verification content.',
    );
    await save();
    await until(
      `document.querySelector('main').innerText.includes('Browser lesson')`,
      'created lesson',
    );
    checks++;
    await nav('Vocabulary');
    await until(
      `document.querySelectorAll('.admin-filters select').length===2`,
      'vocabulary filters',
    );
    const lessonId = await evaluate(
      `[...document.querySelectorAll('.admin-filters select')[1].options].find(o=>o.textContent.includes('Browser lesson')).value`,
    );
    await evaluate(
      `(()=>{const s=document.querySelectorAll('.admin-filters select')[1];s.value=${JSON.stringify(lessonId)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    );
    await until(
      `document.querySelector('main').innerText.includes('No dictionary words')`,
      'empty vocabulary',
    );
    for (const [native, guide, meaning] of [
      ['Bonjour', 'bon-zhoor', 'Hello'],
      ['Salut', 'sa-lu', 'Hi'],
    ]) {
      await click('Add word');
      await dialog();
      await input('input[name=nativeText]', native);
      await input('input[name=romanization]', guide);
      await input('input[name=englishMeaning]', meaning);
      await save();
    }
    await until(
      `document.querySelectorAll('.attempt-row').length===2`,
      'two vocabulary entries',
    );
    checks++;
    await click('Move word 2 up');
    await until(
      `document.querySelector('.attempt-row strong').textContent.includes('Salut')`,
      'reordered vocabulary',
    );
    checks++;
    await evaluate(`document.querySelector('.attempt-row button').click()`);
    await dialog();
    await input('input[name=englishMeaning]', 'Hi (casual)');
    await save();
    await until(
      `document.querySelector('.attempt-row').textContent.includes('Hi (casual)')`,
      'edited vocabulary',
    );
    checks++;
    await evaluate(
      `window.confirm=()=>true;document.querySelector('.attempt-row .danger').click()`,
    );
    await until(
      `document.querySelectorAll('.attempt-row').length===1`,
      'safe vocabulary removal',
    );
    checks++;
    await nav('Quizzes');
    await until(
      `document.querySelector('main').innerText.includes('Add question')`,
      'quiz editor',
    );
    for (let i = 0; i < 5; i++) {
      await click('Add question');
      await dialog();
      await textArea('question', `Browser question ${i + 1}: choose Hello.`);
      for (let j = 0; j < 4; j++)
        await input(
          'input[name=option' + j + ']',
          ['Hello', 'Bye', 'Thanks', 'Please'][j],
        );
      await select('select[name=correctIndex]', 0);
      await evaluate(`document.querySelector('input[name=isActive]').click()`);
      await save();
    }
    await until(
      `[...document.querySelectorAll('main .badge')].filter(b=>b.textContent==='Active').length===5`,
      'five active questions',
    );
    checks++;
    await evaluate(
      `[...document.querySelectorAll('button')].find(b=>b.textContent==='Archive').click()`,
    );
    await until(
      `[...document.querySelectorAll('main .badge')].some(b=>b.textContent==='Archived')`,
      'question archived',
    );
    checks++;
    await send('Page.captureScreenshot', { format: 'png' }).then((r) =>
      fs.writeFileSync(
        '.tmp/simplified-admin.png',
        Buffer.from(r.data, 'base64'),
      ),
    );
    assert.deepEqual(exceptions, [], 'No browser exceptions');
    assert.deepEqual(consoleErrors, [], 'No console errors');
    checks += 2;
    fs.writeFileSync(
      '.tmp/simplified-browser-results.json',
      JSON.stringify({ passed: true, checks }, null, 2),
    );
    console.log(
      `PASS: ${checks} real browser checks: top navigation, library, pass/fail unlocks, guides, real audio, mobile, and course/unit/lesson/word/quiz management.`,
    );
    return checks;
  } finally {
    socket.close();
  }
}
module.exports = { browserCheck };
