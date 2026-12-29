const fs=require('node:fs');
const path=require('node:path');
const shortcuts=new Map([
  ['open youtube','https://www.youtube.com/'],
  ['youtube kholo','https://www.youtube.com/'],
  ['open gmail','https://mail.google.com/'],
  ['open github','https://github.com/'],
  ['open whatsapp','https://web.whatsapp.com/'],
]);
function plan(input){
  const steps=input.toLowerCase().trim().replace(/[.!]$/,'').split(/\s+(?:and then|then|and|phir)\s+/);
  return steps.length<=5 && steps.every(s=>shortcuts.has(s)) ? steps.map(s=>shortcuts.get(s)) : [];
}
function preferences(dir){
  const file=path.join(dir,'desktop-preferences.json');
  return {
    read(){
      if(!fs.existsSync(file))return {};
      const data=JSON.parse(fs.readFileSync(file,'utf8'));
      if(!data || typeof data!=='object'||Array.isArray(data))throw Error('Invalid preferences');
      return data;
    },
    write(data){
      const text=JSON.stringify(data);
      if(text.length>2000000)throw Error('Preference size limit reached');
      fs.writeFileSync(file+'.tmp',text,'utf8');
      fs.renameSync(file+'.tmp',file);
    }
  };
}
function register({ipcMain,dialog,shell,app},getWindow,getOrigin,getFolder=()=>null){
  const prefs=preferences(app.getPath('userData'));
  let normal;
  ipcMain.handle('omi:desktop',async(event,action,data)=>{
    const win=getWindow();
    if(!win || event.sender!==win.webContents || event.senderFrame!==win.webContents.mainFrame ||
       new URL(event.senderFrame.url).origin!==getOrigin())throw Error('Unknown window');
    if(action==='files'){
      const root=getFolder()
      if(!root)return null
      const entries=await fs.promises.readdir(root,{withFileTypes:true})
      return entries.filter(e=>!e.name.startsWith('.')&&(e.isFile()||e.isDirectory())).map(e=>e.name+(e.isDirectory()?'/':'')).sort()
    }
    if(action==='read')return prefs.read();
    if(action==='save')return prefs.write(data);
    if(action==='mini'){
      if(!normal){
        if(win.isMaximized())win.unmaximize();
        normal=win.getBounds();
        win.setMinimumSize(360,400);
        win.setSize(420,540);
        win.setAlwaysOnTop(true);
      }else{
        win.setAlwaysOnTop(false);
        win.setMinimumSize(760,560);
        win.setBounds(normal);
        normal=null;
      }
      return Boolean(normal);
    }
    if(action==='launch'){
      const urls=plan(data);
      if(!urls.length)return null;
      const {response}=await dialog.showMessageBox(win,{type:'question',message:'Open these websites?',detail:urls.join('\n'),buttons:['Cancel','Open'],defaultId:0,cancelId:0});
      if(response!==1)return 'Cancelled';
      for(const url of urls)await shell.openExternal(url);
      return 'Sent to your browser · '+urls.length;
    }
    throw Error('Unsupported action');
  });
}
module.exports={register,plan,preferences};
