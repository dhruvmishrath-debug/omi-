const {createHmac}=require('node:crypto');
const site='https://omi-workspace-delta.vercel.app';
module.exports=async function chat(req,res){
  res.setHeader('Cache-Control','private, no-store');
  const fail=(status,error)=>res.status(status).json({error});
  const extra=process.env.OMI_SITE_ORIGIN||'';
  const custom=/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(extra)&&req.headers.origin===extra;
  if(req.method!=='POST'||(req.headers.origin!==site&&!custom))return fail(403,'Use the Omi website.');
  const key=process.env.GROQ_API_KEY;
  if(!key)return fail(503,'Live replies are not configured.');
  const {prompt,client}=req.body||{};
  if(req.headers['content-type']!=='application/json'||typeof prompt!=='string'||!prompt.trim()||prompt.length>500||
    typeof client!=='string'||!/^[a-f0-9-]{36}$/.test(client)||/gsk_|sk-proj-|PRIVATE KEY/i.test(prompt))return fail(400,'Ask a short question without keys.');
  const day=new Date().toISOString().slice(0,10);
  // Signed, first-party allowance. No prompts are included in the cookie.
  const sign=n=>createHmac('sha256',key).update('omi-web-trial:'+day+':'+n).digest('base64url');
  const token=(req.headers.cookie||'').split(/; */).find(x=>x.startsWith('__Host-omi-trial='))?.split('=')[1];
  const used=[1,2,3,4,5,6].find(n=>sign(n)===token)||0;
  if(used===6)return res.status(429).json({remaining:0,error:'Six replies used today.'});
  try{
    const response=await fetch('https://api.groq.com/openai/v1/chat/completions',{
      method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},
      redirect:'error',signal:AbortSignal.timeout(12000),
      body:JSON.stringify({model:'openai/gpt-oss-20b',reasoning_effort:'medium',temperature:0.15,max_completion_tokens:1024,messages:[
        {role:'system',content:'You are Omi on the Omi website. Reply concisely in the requested language. For Hindi or Hinglish, understand the facts first, check the causal explanation and any calculations, then answer in natural, simple Hindi. Use Devanagari for Hindi unless Roman script is requested. Never invent scientific terminology. If uncertain, say so. For an ordinary primary rainbow, visible sunlight refracts and disperses on entering raindrops, reflects inside and refracts again on exit. Do not attribute its colours to UV or absorption. Never ask for credentials or claim to have accessed or changed files, screens, devices or accounts.'},
        {role:'user',content:prompt.trim()}
      ]})
    });
    if(!response.ok){
      const message={401:'Groq rejected the configured API key.',403:'Groq access denied for this project.',404:'The configured Groq model is unavailable.',400:'Groq rejected the model or request settings.',429:'Groq is at capacity. Try again later.'};
      return fail(503,message[response.status]||'Groq could not answer. Try again later.');
    }
    const reply=(await response.json()).choices?.[0]?.message?.content?.trim();
    if(!reply)return fail(503,'No reply received.');
    res.setHeader('Set-Cookie','__Host-omi-trial='+sign(used+1)+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400');
    return res.status(200).json({reply,remaining:5-used});
  }catch{return fail(503,'Unable to reach Groq. Try again later.');}
};
