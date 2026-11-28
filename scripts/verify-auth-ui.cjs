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
  let checks=0;
  let bootstrapId;
  const assertUI=async(expression,message)=>{assert.ok(await evaluate(expression),message);checks++;};
  try {
    await send('Runtime.enable');await send('Page.enable');
    const installed=await send('Page.addScriptToEvaluateOnNewDocument',{source:`
      window.__uiCalls=[];
      const role=sessionStorage.getItem('__visibilityTestRole');
      if(role){const payload=btoa(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600}));sessionStorage.setItem('acelingua.session','e30.'+payload+'.ui-only')}
      else sessionStorage.removeItem('acelingua.session');
      const nativeFetch=window.fetch.bind(window);
      window.fetch=async(input,options)=>{
        if(String(input).startsWith('http://localhost:3001')){
          window.__uiCalls.push({url:String(input),method:options?.method||'GET'});
          if(!role) throw new Error('Visibility control must not submit the form');
          const data=String(input).endsWith('/auth/profile')?{id:1,username:'UI preview',email:'ui@example.invalid',role}:String(input).endsWith('/courses/admin/stats')?{courses:0,units:0,lessons:0,words:0,questions:0,activeQuestions:0}:[];
          return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
        }
        return nativeFetch(input,options);
      };
    `});bootstrapId=installed.identifier;
    await send('Emulation.setDeviceMetricsOverride',{width:1366,height:900,deviceScaleFactor:1,mobile:false});
    await send('Page.navigate',{url:'http://localhost:5173'});
    await until(`!!document.querySelector('input[name=password]')`,'login form');
    await assertUI(`document.querySelector('input[name=password]').type==='password'`,'Login password starts hidden');
    await input('input[name=password]','Dummy visibility test');await click('Show password');
    await assertUI(`document.querySelector('input[name=password]').type==='text'&&document.querySelector('input[name=password]').value==='Dummy visibility test'`,'Eye reveals without changing the password');
    await assertUI(`document.querySelector('button[aria-label="Hide password"]').getAttribute('aria-pressed')==='true'`,'Accessible pressed state');
    await click('Hide password');await assertUI(`document.querySelector('input[name=password]').type==='password'&&document.querySelector('input[name=password]').value==='Dummy visibility test'`,'Eye hides and preserves input');
    await click('Show password');await click('Create an account');
    await assertUI(`document.querySelector('input[name=password]').type==='password'&&document.querySelector('input[name=password]').autocomplete==='new-password'`,'Registration resets visibility and retains new-password autocomplete');
    await input('input[name=password]','Another dummy password');await click('Show password');await assertUI(`document.querySelector('input[name=password]').type==='text'`,'Registration eye shows');await click('Hide password');await assertUI(`document.querySelector('input[name=password]').type==='password'`,'Registration eye hides');
    await assertUI(`window.__uiCalls.length===0`,'Visibility buttons never submit authentication requests');
    await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
    await assertUI(`document.documentElement.scrollWidth<=390`,'Mobile authentication fits');
    await assertUI(`(()=>{const a=document.querySelector('.password-toggle').getBoundingClientRect(),b=document.querySelector('input[name=password]').getBoundingClientRect();return a.left>=b.left&&a.right<=b.right})()`,'Eye stays inside the password field');
    for(const role of ['admin','student']){
      await evaluate(`sessionStorage.setItem('__visibilityTestRole',${JSON.stringify(role)});location.reload()`);
      await until(`!!document.querySelector('.app-topnav')`,'mocked '+role+' layout');
      await assertUI(`![...document.querySelectorAll('nav button')].some(b=>b.textContent.trim()==='Logout')`,role+' has no duplicate navigation logout');
      await assertUI(`!document.querySelector('.profile-menu').open`,role+' profile dropdown starts closed');
      await evaluate(`document.querySelector('.profile-menu .avatar').click()`);
      await until(`document.querySelector('.profile-menu').open`,'avatar opens dropdown');checks++;
      await assertUI(`document.querySelector('.profile-menu button').textContent.includes('Logout')&&document.querySelector('.profile-menu button').getBoundingClientRect().height>0`,role+' logout is inside avatar dropdown');
      if(role==='admin')await send('Page.captureScreenshot',{format:'png'}).then(r=>fs.writeFileSync('.tmp/admin-avatar-menu.png',Buffer.from(r.data,'base64')));
      await evaluate(`document.querySelector('.profile-menu button').click()`);
      await until(`!!document.querySelector('input[name=password]')&&!document.querySelector('.app-topnav')`,'logout returns to sign in');
      await assertUI(`sessionStorage.getItem('acelingua.session')===null`,role+' logout clears session');
    }
    assert.deepEqual(exceptions,[],'No uncaught browser exceptions');assert.deepEqual(consoleErrors,[],'No console errors');checks+=2;
    fs.writeFileSync('.tmp/auth-ui-results.json',JSON.stringify({passed:true,checks,backend:'mocked; no database requests'},null,2));
    console.log(`PASS: ${checks} browser checks for login/register visibility and student/admin avatar logout. Backend responses mocked; no database requests.`);
  } finally {
    if(bootstrapId)await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:bootstrapId});
    await evaluate(`sessionStorage.removeItem('__visibilityTestRole');sessionStorage.removeItem('acelingua.session')`).catch(()=>{});
    socket.close();
  }
}
browserCheck({}).catch(error=>{console.error(error.stack);process.exitCode=1;});
