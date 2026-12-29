const el=id=>document.getElementById(id);
const pet=el('mini'),menu=el('petMenu'),motion=matchMedia('(prefers-reduced-motion: reduce)');
let pose=0,frame=0,paused=motion.matches,drag,release;
const limits={0:[6,7],1:[8,14],2:[8,14],4:[5,5],6:[6,5],7:[6,8]};
function animate(row){
  clearTimeout(frame);pose=row;
  const [count,fps]=limits[row];
  let col=0;
  function tick(){
    pet.style.backgroundPosition=paused?'0 0':(col*100/7)+'% '+row*10+'%';
    col=(col+1)%count;
    if(!paused&&!pet.hidden&&!document.hidden)frame=setTimeout(tick,1000/fps);
  }
  tick();
}
function react(row){
  clearTimeout(release);
  if(drag)return;
  animate(row);
  release=setTimeout(()=>animate(0),1300);
}
const clamp=(x,max)=>Math.max(0,Math.min(x,max));
function move(x,y){
  pet.style.left=clamp(x,innerWidth-pet.offsetWidth)+'px';
  pet.style.top=clamp(y,innerHeight-pet.offsetHeight)+'px';
}
function openMenu(open){
  menu.hidden=!open;pet.setAttribute('aria-expanded',String(open));
  if(open){
    const r=pet.getBoundingClientRect();
    menu.style.left=clamp(r.left-48,innerWidth-menu.offsetWidth)+'px';
    menu.style.top=clamp(r.top>menu.offsetHeight?r.top-menu.offsetHeight:r.bottom,innerHeight-menu.offsetHeight)+'px';
  }
}
let dragged=false;
pet.onpointerdown=e=>{
  if(e.button!==0||!e.isPrimary)return;
  const r=pet.getBoundingClientRect();dragged=false;
  drag={x:e.clientX,y:e.clientY,left:r.left,top:r.top,last:e.clientX};
  pet.setPointerCapture(e.pointerId);clearTimeout(release);
};
pet.onpointermove=e=>{
  if(!drag||!e.isPrimary)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!dragged&&Math.hypot(dx,dy)<5)return;
  dragged=true;openMenu(false);
  if(Math.abs(e.clientX-drag.last)>3){
    const row=e.clientX>drag.last?1:2;
    if(row!==pose)animate(row);
    drag.last=e.clientX;
  }
  move(drag.left+dx,drag.top+dy);
};
pet.onpointerup=pet.onpointercancel=pet.onlostpointercapture=()=>{
  if(drag){drag=null;animate(0);}
};
pet.onclick=e=>{if(e.detail&&dragged)return;react(4);openMenu(menu.hidden);};
pet.onkeydown=e=>{
  if(!e.key.startsWith('Arrow'))return;
  e.preventDefault();const r=pet.getBoundingClientRect();
  move(r.left+(e.key==='ArrowRight'?18:e.key==='ArrowLeft'?-18:0),r.top+(e.key==='ArrowDown'?18:e.key==='ArrowUp'?-18:0));
  openMenu(false);
};
document.addEventListener('pointerdown',e=>{if(e.target!==pet&&!menu.contains(e.target))openMenu(false);});
document.addEventListener('keydown',e=>{if(e.key==='Escape')openMenu(false);});
window.addEventListener('resize',()=>{const r=pet.getBoundingClientRect();if(pet.style.left)move(r.left,r.top);openMenu(false);});
function pause(value){paused=value;el('pause').textContent=value?'Resume motion':'Pause motion';animate(0);}
pause(paused);
motion.onchange=()=>pause(motion.matches);
document.onvisibilitychange=()=>animate(0);
el('pause').onclick=()=>pause(!paused);
el('hide').onclick=()=>{openMenu(false);pet.hidden=true;animate(0);};
function show(){
  pet.hidden=false;pet.style.left='';pet.style.top='';react(4);
}
el('showMini').onclick=show;
if(el('find'))el('find').onclick=e=>{show();const r=e.target.getBoundingClientRect();move(r.right+8,r.top-45);};
const samples={
 'Plan a task':'First define the outcome. Then list the steps, choose one small test and review the result.',
 'Write':'Draft a note with three parts — the decision, the reason and the next step.',
 'Explore code':'Start with the README and the app entry point. In the desktop app, choose a workspace for project-specific help.',
 'Create image':'On Mac, connect an image provider in Settings. Check provider pricing before generating an image.',
 'Learn something':'Pick a topic, explain it in one sentence and try a small example.',
 'Add photo':'In the phone app, select a photo to add it to a request. This preview does not access your files.',
 'Launch notes':'Sample project · Review the Mac build, test the Windows installer and check the Android companion.',
 'Weekend plans':'Sample phone chat · Saturday morning at the lake, then coffee on the way home.',
 'Search':'Try Launch notes or Weekend plans in this sample. The app can search saved conversations.',
 'History':'Two sample chats · Launch notes and Weekend plans.',
 'Files':'Sample workspace · README.md, App.tsx, companion/',
 'Settings':'Choose your theme, layout and model inside the app. Click Khushi to adjust motion on this page.',
 'Activity':'This demo has no active tasks. In Omi, check here for task progress.',
 'Workspace':'Pick a project folder in the installed app to work with your own files.',
 'Browser':'Browser controls require the installed desktop app.',
 'Terminal':'No shell runs on this page. Use the desktop terminal inside a trusted project.',
 'Plugins':'Explore model connections from the desktop settings.',
 'Images':'The images view keeps generated work together.',
 'Automations':'Review scheduled work from the desktop app.',
 'Library':'Your saved work appears in the app library.'
};
function reset(device){
  device.panels.close();
  device.querySelector('.welcome').hidden=false;
  device.querySelector('.log').hidden=true;
  device.querySelector('input').value='';
}
for(const device of document.querySelectorAll('.device')){
  device.panels=workspacePanels(device);
  const input=device.querySelector('.room input'),log=device.querySelector('.log');
  function send(value,typed=false){
    const text=value.trim();if(!text)return;
    device.querySelector('.welcome').hidden=true;log.hidden=false;
    const question=document.createElement('p'),answer=document.createElement('p');
    question.textContent=text;
    const hint=/plan|launch/i.test(text)?'Plan a task':/write|draft/i.test(text)?'Write':/code|project/i.test(text)?'Explore code':null;
    answer.textContent=(Object.hasOwn(samples,text)?samples[text]:samples[hint]||'Try “Plan a task” or “Write” for a sample reply. To ask your own question, download Omi and connect a model.');
    log.replaceChildren(question,answer);input.value='';react(6);
    if(typed && typeof askLive==='function')askLive(text,answer);
  }
  device.querySelector('form').onsubmit=e=>{e.preventDefault();if(!input.value.trim()){input.focus({preventScroll:true});return;}send(input.value,true);};
  input.oninput=()=>react(7);
  for(const button of device.querySelectorAll('[data-action]'))button.onclick=()=>{
    const value=button.dataset.action;
    if(['Home','New chat','Chat'].includes(value)){reset(device);input.focus();}
    else if(['Browser','Terminal','Files','Workspace','Search','History','Activity','Settings','Library','Plugins','Images','Automations'].includes(value))device.panels.open(value);
    else {device.panels.close();send(value);}
  };
}
function tryChat(){
  openMenu(false);
  const device=[...document.querySelectorAll('.device')].find(d=>d.offsetWidth);
  if(!device){location.href='/home#demo';return;}
  device.panels.close();
  device.scrollIntoView({block:'center'});const input=device.querySelector('input');
  if(!input.value)input.value='Help me plan a launch';
  input.focus({preventScroll:true});react(7);
}
el('tryChat').onclick=tryChat;
if(el('try'))el('try').onclick=tryChat;
if(el('reset'))el('reset').onclick=()=>document.querySelectorAll('.device').forEach(reset);

for(const button of document.querySelectorAll('.use'))button.onclick=()=>{
  const prompt=button.closest('article').querySelector('p').textContent;
  try{sessionStorage.setItem('omi-example',prompt);location.href='/home#demo';}
  catch{button.textContent='Copy the example above to try it.';}
};
if(el('demo')&&location.hash==='#demo'){
  try{
    const example=sessionStorage.getItem('omi-example');
    if(example){
      sessionStorage.removeItem('omi-example');
      for(const input of document.querySelectorAll('.device input'))input.value=example;
    }
  }catch{}
}
if(!motion.matches && 'IntersectionObserver' in window){
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      entry.target.classList.add('arrive');
      observer.unobserve(entry.target);
    }
  },{threshold:.08});
  document.querySelectorAll('.story,.collection article,#devices article,#setup li').forEach(item=>observer.observe(item));
}

if(el('desktopDemo')){
  function switchDevice(desktop){
    el('demo').classList.toggle('showDesktop',desktop);
    el('desktopDemo').setAttribute('aria-pressed',String(desktop));
    el('mobileDemo').setAttribute('aria-pressed',String(!desktop));
  }
  el('desktopDemo').onclick=()=>switchDevice(true);
  el('mobileDemo').onclick=()=>switchDevice(false);
}
for(const b of document.querySelectorAll('.winChoices button')){
 b.onclick=()=>{
  for(const choice of b.parentElement.children)choice.setAttribute('aria-pressed',String(choice===b))
  const shot=document.querySelector('#windows-shots img')
  shot.src=b.dataset.image
  shot.alt='Omi on Windows · '+b.textContent
  el('winNote').textContent=b.textContent+' · Captured on Windows'
 }
}

const windowsView=document.querySelector('#windows-preview .desktop')
if(windowsView)windowsView.addEventListener('keydown',event=>{
 if(!event.ctrlKey||event.altKey||event.isComposing)return
 const name={n:'New chat',k:'Search'}[event.key.toLowerCase()]
 if(!name)return
 event.preventDefault()
 windowsView.querySelector('[data-action="'+name+'"]').click()
 windowsView.querySelector('.workspacePanel:not([hidden]) input')?.focus()
})
