// No prompt leaves the page until the visitor explicitly selects live mode.
let askLive=null;
(async()=>{
  try{
    const config=await fetch('/api/demo',{signal:AbortSignal.timeout(4500)});
    if(!config.ok||!config.headers.get('content-type')?.includes('application/json'))return;
    const {origin,local}=await config.json();
    if(!local&&!/^https:\/\/[a-z0-9-]+\.up\.railway\.app$/.test(origin))return;
    const day=new Date().toISOString().slice(0,10);
    const slot='omi-trial-six-'+day;
    const client=localStorage.getItem('omi-visitor')||crypto.randomUUID();
    localStorage.setItem('omi-visitor',client);
    const live=document.getElementById('live'),quota=document.getElementById('quota');
    const trial=document.querySelector('.trial');
    let pending=false;
    function update(n){
      localStorage.setItem(slot,String(n));
      quota.textContent=n?n+' of 6 live replies left today':'Trial complete · Download Omi to continue with your own model.';
      if(!n){live.checked=false;live.disabled=true;updateCaption();}
    }
    trial.hidden=false;
    const caption=document.querySelector('.caption span')||document.querySelector('.caption');
    function updateCaption(){
      if(caption)caption.textContent=live.checked?'Groq AI · Typed questions are sent to Groq.':'Sample mode · Enable live AI above to ask your own question.';
    }
    live.onchange=updateCaption;
    updateCaption();
    update(Number(localStorage.getItem(slot)??6));
    askLive=async(prompt,answer)=>{
      if(!live.checked)return;
      if(pending){answer.textContent='Please wait for the current answer.';return;}
      pending=true;
      answer.textContent='Thinking…';
      try{
        const res=await fetch(local?'/api/chat':origin+'/chat',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({client,prompt}),signal:AbortSignal.timeout(16000)});
        const data=await res.json();
        if(Number.isInteger(data.remaining))update(data.remaining);
        answer.textContent=res.ok?'Omi · Groq\n'+data.reply:data.error||'Live limit reached. Sample mode is still available.';
      }catch{answer.textContent='Could not reach live AI. Try again later or switch to samples.';}
      finally{pending=false;}
    };
  }catch{/* No deployment configuration. Keep offline examples available. */}
})();
