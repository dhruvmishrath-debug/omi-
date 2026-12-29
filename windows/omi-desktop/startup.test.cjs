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

test('Windows host uses allocated local port, waits for complete key and keeps credentials out of navigation', async()=>{
  const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stderr:new PassThrough()});
  let url,windowInstance,handshake;
  class BrowserWindow extends EventEmitter {
    constructor(){super();windowInstance=this;}
    webContents=Object.assign(new EventEmitter(),{setWindowOpenHandler(){},
      getURL:()=>url.href,send:(channel,key)=>{handshake=[channel,key];}});
    async loadURL(value){url=new URL(value);}
  }
  const app=Object.assign(new EventEmitter(),{whenReady:async()=>{},getPath:()=>__dirname});
  const electron={app,ipcMain:{handle(){}},BrowserWindow,dialog:{showMessageBox:async()=>({response:1})}};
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
  assert.equal(url.hash,'');
  windowInstance.webContents.emit('did-finish-load');
  assert.deepEqual(handshake,['omi:connect','a'.repeat(32)]);
});

const {preferences,plan}=require('./desktop.cjs');
test('known browser routes only and no partial actions',()=>{
  assert.deepEqual(plan('open YouTube then open Gmail'),['https://www.youtube.com/','https://mail.google.com/']);
  for(const text of ['open gmail then send mail','open youtube.com','open file:///tmp/a','open youtube and delete files'])assert.deepEqual(plan(text),[]);
});
test('folders and appearance survive a new port',()=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'omi-test-'));
  try{
    const data={members:[['test','Work']],folders:['Work'],theme:'Pink'};
    preferences(dir).write(data);
    assert.deepEqual(preferences(dir).read(),data);
    fs.writeFileSync(path.join(dir,'desktop-preferences.json'),'{');
    assert.throws(()=>preferences(dir).read());
  }finally{fs.rmSync(dir,{recursive:true});}
});
test('download center only accepts stable platform assets from this repository',()=>{
  const installers=require('../../docs/downloads.js');
  const files=['Omi-macOS-arm64.dmg','Omi-Setup-1.0.0.exe','Omi-Android.apk'];
  const release={tag_name:'v1.0.0',assets:files.map(name=>({name,size:1,state:'uploaded',
    browser_download_url:'https://github.com/dhruvmishrath-debug/omi-/releases/download/v1.0.0/'+name}))};
  assert.deepEqual(installers([release]).map(x=>x.id),['mac','win','android']);
  for(const invalid of [{draft:true},{prerelease:true},{tag_name:'preview'}])assert.deepEqual(installers([{...release,...invalid}]),[]);
  release.assets[0].browser_download_url='https://example.org/other';
  release.assets[1].state='starter';
  release.assets[2].size=0;
  assert.deepEqual(installers([release]),[]);
});

test('only the current main frame may request actions and declining opens nothing',async()=>{
  let invoke;
  const opened=[];
  const mainFrame={url:'http://127.0.0.1:50345/'};
  const win={webContents:{mainFrame}};
  const event={sender:win.webContents,senderFrame:mainFrame};
  const dialog={showMessageBox:async()=>({response:0})};
  require('./desktop.cjs').register({
    ipcMain:{handle:(_,callback)=>{invoke=callback;}},
    shell:{openExternal:async url=>opened.push(url)},dialog,app:{getPath:()=>__dirname}
  },()=>win,()=>new URL(mainFrame.url).origin);
  await assert.rejects(invoke({...event,senderFrame:{...mainFrame}},'launch','open Gmail'));
  await invoke(event,'launch','open YouTube');
  assert.deepEqual(opened,[]);
  dialog.showMessageBox=async()=>({response:1});
  await invoke(event,'launch','open YouTube then open Gmail');
  assert.deepEqual(opened,['https://www.youtube.com/','https://mail.google.com/']);
});
