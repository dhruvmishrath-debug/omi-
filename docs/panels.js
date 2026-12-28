// Local demo views only. Never run shell input or request access to the visitor's files.
function workspacePanels(device){
  const surface=device.querySelector('.surface');
  const room=device.querySelector('.room');
  const phone=device.classList.contains('phone');
  const panel=document.createElement('section');
  panel.className='workspacePanel';
  panel.hidden=true;
  room.after(panel);
  const tabs=device.querySelector('.tabs');
  const status=action=>{
    for(const b of device.querySelectorAll('[data-action]'))b.setAttribute('aria-pressed',String(b.dataset.action===action));
  };
  function close(){
    room.hidden=false;panel.hidden=true;status(phone?'Home':'Chat');
  }
  function button(label,click){
    const b=document.createElement('button');
    b.type='button';b.textContent=label;b.onclick=click;return b;
  }
  function open(name){
    room.hidden=true;panel.hidden=false;panel.scrollTop=0;status(name);
    panel.innerHTML='<div class="panelTop"><strong></strong><small>Preview</small></div><div class="panelBody"></div>';
    panel.querySelector('strong').textContent=name;
    panel.firstChild.append(button('Back to chat',close));
    const body=panel.lastChild;
    const line=text=>{const p=document.createElement('p');p.textContent=text;body.append(p);};
    const link=(label,href)=>{
      const a=document.createElement('a');a.href=href;a.textContent=label;body.append(a);
    };
    const files={'README.md':'Omi launch checklist · Test voice input, check links and review installer signatures.',
      'App.tsx':'export default function App() { return <Workspace />; }',
      'companion/':'desktop.html   ·   host.py   ·   MobileApp.tsx'};
    if(name==='Browser'){
      const pages=[['Overview','index.html','One workspace. Across your screens.','Chat, plan and code with your desktop companion.'],
        ['Downloads','downloads.html','Download Omi','Check Mac, Windows and Android availability.'],
        ['Guide','guide.html','Start with Omi','Choose a model and connect your own devices.']];
      let current=0;
      function render(){
        const [label,url,title,copy]=pages[current];
        body.innerHTML='<div class="address"><span></span></div><div class="webCard"><strong></strong><p></p></div>';
        const bar=body.firstChild;
        bar.querySelector('span').textContent='omi-workspace-delta.vercel.app/'+url;
        const prev=button('←',()=>{current--;render();}),next=button('→',()=>{current++;render();});
        prev.disabled=!current;next.disabled=current===pages.length-1;
        prev.setAttribute('aria-label','Previous demo page');next.setAttribute('aria-label','Next demo page');
        bar.prepend(prev,next);
        body.querySelector('strong').textContent=title;body.querySelector('p').textContent=copy;
        link('Open '+label+' ↗',url);
      }
      render();
    }else if(name==='Terminal'){
      line('Sample terminal · Only preset commands are supported.');
      const output=document.createElement('pre');
      const commands={pwd:'/demo/omi',ls:Object.keys(files).join('   '),'cat README.md':files['README.md']};
      for(const [cmd,result] of Object.entries(commands))body.append(button(cmd,()=>{output.textContent='$ '+cmd+'\n'+result;}));
      output.textContent='$ pwd\n/demo/omi';body.append(output);
    }else if(name==='Files'||name==='Workspace'||name==='Library'){
      line('Omi project · Sample files');
      const output=document.createElement('pre');
      for(const [file,content] of Object.entries(files))body.append(button(file,()=>{output.textContent=content;}));
      body.append(output);
    }else if(name==='Activity'){
      line('Launch notes · Example task');
      for(const task of ['✓ Read the brief','✓ Draft a checklist','○ Waiting for review'])line(task);
    }else if(name==='History'||name==='Search'){
      const field=document.createElement('input');field.placeholder='Search sample chats';field.setAttribute('aria-label',field.placeholder);body.append(field);
      for(const topic of ['Launch notes','Weekend plans'])body.append(button(topic,()=>{
        close();device.querySelector('[data-action="'+topic+'"]')?.click();
        if(phone){device.querySelector('.welcome').hidden=true;const log=device.querySelector('.log');log.hidden=false;log.textContent=samples[topic];}
      }));
      field.oninput=()=>{for(const b of body.querySelectorAll('button'))b.hidden=!b.textContent.toLowerCase().includes(field.value.trim().toLowerCase());};
    }else if(name==='Settings'){
      line('Workspace appearance');body.append(button('Violet',()=>device.classList.add('violet')),button('Classic',()=>device.classList.remove('violet')));
      link('Setup & privacy ↗','guide.html');
    }else if(name==='Mode'){
      for(const mode of ['Ask','Plan','Code'])body.append(button(mode,()=>{modeButton.textContent=mode+' ⌄';close();device.querySelector('.room input').placeholder={Ask:'Ask Omi anything…',Plan:'What would you like to plan?',Code:'Describe a change to your project…'}[mode];}));
    }else if(name==='Images'||name==='Attachments'){
      line('Sample asset · Your own files stay on your device.');
      const img=document.createElement('img');img.src='scene.png';img.alt='Sunset landscape';body.append(img);
      link('See the desktop workflow ↗','mac.html');
    }else{
      line(name==='Automations'?'Example schedule · Review launch notes on Monday at 9 AM. No jobs are scheduled by this preview.':'The installed app can connect local and hosted models. This preview uses samples unless live mode is explicitly enabled.');
      link('Read the setup guide ↗','guide.html');
    }
  }
  const tools=device.querySelector('.tools');
  const modeButton=button('Ask ⌄',()=>open('Mode'));
  const add=button('＋',()=>open('Attachments'));add.setAttribute('aria-label','Preview attachments');
  tools.firstChild.replaceWith(add);tools.querySelector('span').replaceWith(modeButton);
  const model=button('Models ⌄',()=>open('Models'));model.className='local';tools.querySelector('span.local').replaceWith(model);
  if(phone){
    const switcher=device.querySelector('.switch');
    const home=button('Phone',close),mac=button('Mac',()=>{location.href='mac.html#workspace';});
    switcher.replaceChildren(home,mac);
  }else{
    status('Chat');
    tabs.setAttribute('aria-label','Workspace tools');
  }
  device.addEventListener('keydown',e=>{if(e.key==='Escape')close();});
  return {close,open};
}
