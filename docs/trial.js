// No prompt leaves the page until the visitor explicitly selects live mode.
let askLive=null;
(async()=>{
  try{
    const config=await fetch('/api/demo',{signal:AbortSignal.timeout(4500)});
    if(!config.ok||!config.headers.get('content-type')?.includes('application/json'))return;
    if(!(await config.json()).local)return;
    const live=document.getElementById('live'),quota=document.getElementById('quota');
    const trial=document.querySelector('.trial');
    let pending=false;
    function update(n){
      live.disabled=!n;
      quota.textContent=n?n+' of 6 live replies left today':'Trial complete · Download Omi to continue with your own model.';
      if(!n){live.checked=false;live.disabled=true;updateCaption();}
    }
    trial.hidden=false;
    const caption=document.querySelector('.caption span')||document.querySelector('.caption');
    function updateCaption(){
      if(caption)caption.textContent=live.checked?'Groq AI · Typed questions are sent to Groq.':'Sample mode · Enable live AI above to ask your own question.';
    }
    let version=0;
    async function refresh(interactive=false){
      const v=++version;
      try{
        const response=await fetch('/api/chat',{cache:'no-store'});
        if(v!==version)return;
        if(response.status===401){
          live.checked=false;live.disabled=false;
          quota.textContent='Sign in with Google for 6 live replies a day';
          if(interactive)document.getElementById('account').click();
        }else if(response.ok)update((await response.json()).remaining);
        else throw Error();
      }catch{live.checked=false;quota.textContent='Live replies temporarily unavailable';}
      updateCaption();
    }
    live.onchange=()=>live.checked?refresh(true):updateCaption();
    window.addEventListener('focus',()=>refresh());
    window.addEventListener('omi-logout',()=>{live.checked=false;refresh()});
    function reset(){setTimeout(()=>{refresh();reset()},86400000-Date.now()%86400000+500)}
    reset();
    updateCaption();
    refresh();
    askLive=async(prompt,answer)=>{
      if(!live.checked)return;
      if(pending){answer.textContent='Please wait for the current answer.';return;}
      pending=true;
      answer.textContent='Thinking…';
      try{
        const res=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({prompt}),signal:AbortSignal.timeout(16000)});
        const data=await res.json();
        if(res.status===401)refresh();
        if(Number.isInteger(data.remaining))update(data.remaining);
        answer.textContent=res.ok?'Omi · Groq\n'+data.reply:data.error||'Live limit reached. Sample mode is still available.';
      }catch{answer.textContent='Could not reach live AI. Try again later or switch to samples.';}
      finally{pending=false;}
    };
  }catch{/* No deployment configuration. Keep offline examples available. */}
})();
