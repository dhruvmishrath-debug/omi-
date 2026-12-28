const test = require('node:test');
const assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {PassThrough} = require('node:stream');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

test('Windows package includes the workspace agent and C Loop icon',()=>{
  const {build}=require('./package.json');
  assert.ok(build.extraResources.some(r=>r.to==='agent/myagent.py'));
  for (const file of [build.win.icon,...build.extraResources.map(r=>r.from)]) {
    assert.ok(fs.existsSync(path.resolve(__dirname,file)));
  }
});

test('Windows host uses allocated local port, waits for complete key and clears launch fragment', async()=>{
  const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stderr:new PassThrough()});
  let url;
  class BrowserWindow extends EventEmitter {
    webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler(){}});
    async loadURL(value){url=new URL(value);}
  }
  const app=Object.assign(new EventEmitter(),{whenReady:async()=>{}});
  const electron={app,BrowserWindow,dialog:{showMessageBox:async()=>({response:1})}};
  const spawn=(_,args)=>{assert.equal(args[args.indexOf('--port')+1],'0');return child;};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,'main.cjs'),'utf8'),{
    __dirname,URL,setTimeout,process:{env:{}},
    require:id=>id==='electron'?electron:id==='node:child_process'?{spawn}:require(id),
  });
  await new Promise(resolve=>setImmediate(resolve));
  child.stdout.write('Omi host: http://127.0.0.1:54234\r\nPairing key: '+ 'a'.repeat(10));
  assert.equal(url,undefined);
  child.stdout.write('a'.repeat(22)+'\r\n');
  assert.equal(url.origin,'http://127.0.0.1:54234');
  assert.equal(url.search,'');
  const html=fs.readFileSync(path.join(__dirname,'../../companion/desktop.html'),'utf8');
  const fields={};
  const document={getElementById:id=>fields[id]??={replaceChildren(){},requestSubmit(){this.onsubmit({preventDefault(){}});}}};
  let cleared=false;
  vm.runInNewContext(html.split('<script>')[1].split('</script>')[0],{
    document,location:url,URLSearchParams,queueMicrotask,
    window:{history:{replaceState:()=>{cleared=true;}}},
    fetch:async(route,opts)=>{
      assert.equal(route,'/api/history');
      assert.equal(opts.headers.Authorization,'Bearer '+'a'.repeat(32));
      return {ok:true,json:async()=>({tasks:[],conversations:{}})};
    },
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(cleared);
  assert.equal(fields.status.textContent,'Connected');
});
