"""Offline Chromium smoke tests with synthetic chat data and an isolated profile."""
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[2]
html = (root / 'companion/desktop.html').read_text()
fixture = """
<script>
window.onerror=(m)=>parent.postMessage('error '+m,'*');window.onunhandledrejection=e=>parent.postMessage('error '+e.reason,'*');let saved={},stopped=false;
const turns={Legacy:[{role:'user',text:'a secret garden'}],Phone:[{role:'user',text:'hi',origin:'phone'}]};
window.omiDesktop={connect:cb=>cb('fixture'),read:async()=>saved,save:async p=>saved=p,launch:async()=>null};
window.fetch=async(path,init)=>{
  const value=path==='/api/status'?{model:'test',modes:['Ask','Plan']}:
    path==='/api/history'?{tasks:Object.keys(turns),conversations:turns}:{title:'Test'};
  if(path==='/api/chat')turns.Test=[{role:'user',origin:'computer',text:JSON.parse(init.body).prompt}];
  return {ok:true,json:async()=>value};
};
</script>
"""
checks = """
<script>
setTimeout(async()=>{
  const expect=(value,msg)=>{if(!value)throw Error(msg);};
  expect(!$('layout').hidden,'startup');
  expect(!$('home').hidden&&$('landscape').offsetWidth>200&&getComputedStyle($('landscape')).backgroundImage.includes('scene.png'),'illustrated home');
  expect($('pet').parentElement===$('landscape')&&$('pet').offsetHeight>30,'selected companion');
  expect($('mode').options.length===2,'mode permission');
  $('query').value='garden';$('query').oninput();
  expect($('chats').querySelectorAll('button').length===1,'search');
  $('query').value='';$('folderName').value='Work';$('create').requestSubmit();
  $('prompt').value='Test';$('composer').requestSubmit();
  await new Promise(r=>setTimeout(r,60));
  expect(saved.members[0].join('/')==='Test/Work','folder');
  expect($('chats').textContent.includes('Computer Chats · 1'),'computer');
  $('filter').value='';$('filter').onchange();
  expect($('chats').textContent.includes('Phone Chats · 1'),'phone');
  $('prompt').value='draft';select('Legacy');select('Test');
  expect($('prompt').value==='draft','draft');
  for(const theme of $('theme').options){
    $('theme').value=theme.value;$('theme').onchange();
    expect(saved.theme===theme.value,'theme');
  }
  expect($('avatar').length===13,'pets');
  expect(document.body.scrollWidth<=innerWidth,'width '+[...document.querySelectorAll('*')].filter(x=>x.getBoundingClientRect().right>innerWidth).map(x=>x.id||x.tagName));
  parent.postMessage('ok-'+innerWidth,'*');
},100);
</script>
"""
with tempfile.TemporaryDirectory() as d:
    page = Path(d)/'renderer.html'
    page.write_text(html.replace('<script>',fixture+'<script>',1).replace('</body>',checks+'</body>'))
    for width in (420, 1180):
        wrapper = Path(d)/'index.html'
        wrapper.write_text(f"""<body><script>
          onmessage=e=>{{if(e.data.startsWith('error'))document.body.dataset.result=e.data;if(e.data==='ok-{width}')document.body.dataset.pass='ok'}};
          </script><iframe width="{width}" height="720" src="renderer.html"></iframe>""")
        result = subprocess.run([sys.argv[1], '--headless', '--disable-background-networking',
            '--no-first-run', '--no-default-browser-check', '--disable-sync', '--user-data-dir='+d+'/profile',
            '--window-size='+str(width)+',780','--virtual-time-budget=1600', '--dump-dom',wrapper.as_uri()],
            capture_output=True,text=True,timeout=25)
        assert result.returncode==0 and '<body data-pass="ok"' in result.stdout, result.stdout[-400:]
        print('Windows renderer smoke passed',width)
