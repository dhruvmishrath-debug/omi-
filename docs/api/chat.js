const quota=require('../lib/quota.cjs');
const {createHmac,timingSafeEqual}=require('node:crypto');
const site='https://omi-workspace-delta.vercel.app';
module.exports=(req,res)=>chat(req,res,()=>import('@vercel/blob'));
module.exports.withStore=chat;
async function chat(req,res,load){
  res.setHeader('Cache-Control','private, no-store');
  const fail=(status,error)=>res.status(status).json({error});
  const extra=process.env.OMI_SITE_ORIGIN||'';
  const custom=/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(extra)&&req.headers.origin===extra;
  if(!['POST','GET'].includes(req.method)||((req.method==='POST'||req.headers.origin)&&req.headers.origin!==site&&!custom))return fail(403,'Use the Omi website.');
  const key=process.env.GROQ_API_KEY;
  if(!key)return fail(503,'Live replies are not configured.');
  const {prompt}=req.body||{};
  if(req.method==='POST'&&(req.headers['content-type']!=='application/json'||typeof prompt!=='string'||!prompt.trim()||prompt.length>500||/gsk_|sk-proj-|PRIVATE KEY/i.test(prompt)))return fail(400,'Ask a short question without keys.');
  let account;
  try{
    const [value,mac]=req.cookies['__Host-omi-session'].split('.');
    const expected=createHmac('sha256',process.env.OMI_WEB_CLIENT_SECRET).update('omi-v1:session:'+value).digest('base64url');
    if(process.env.VERCEL_ENV==='production'&&timingSafeEqual(Buffer.from(mac),Buffer.from(expected))){
      const data=JSON.parse(Buffer.from(value,'base64url'));
      if(data.exp>Date.now()&&/^[a-zA-Z0-9_-]{43}$/.test(data.quota))account=data.quota;
    }
  }catch{}
  if(!account)return fail(401,'Please sign in again with Google.');
  const day=new Date().toISOString().slice(0,10);
  const path='daily/'+account+'.json';
  let store,slot,success=false;
  try{
    store=await load();
    if(req.method==='GET')return res.status(200).json(await quota(store,path,day));
    slot=await quota(store,path,day,'reserve');
  }catch{return fail(503,'Daily limit unavailable. Please try later.');}
  if(!slot.id)return res.status(429).json({remaining:0,error:'Six replies used today. Resets at midnight UTC.'});
  try{
    const response=await fetch('https://api.groq.com/openai/v1/chat/completions',{
      method:'POST',headers:{authorization:'Bearer '+key,'content-type':'application/json'},
      redirect:'error',signal:AbortSignal.timeout(12000),
      body:JSON.stringify({model:'openai/gpt-oss-20b',reasoning_effort:'medium',temperature:0.15,max_completion_tokens:1024,messages:[
        {role:'system',content:'You are Omi on the Omi website. Reply concisely in the requested language. For Hindi or Hinglish, understand the facts first, check the causal explanation and any calculations, then answer in natural, simple Hindi. Use Devanagari for Hindi unless Roman script is requested. Use plain descriptions. Write unfamiliar technical names in their original Latin spelling, for example geosmin and petrichor. Raindrop impacts release tiny airborne droplets carrying scent compounds. If uncertain, say so. For an ordinary primary rainbow, visible sunlight refracts and disperses on entering raindrops, reflects inside and refracts again on exit. Do not attribute its colours to UV or absorption. Never ask for credentials or claim to have accessed or changed files, screens, devices or accounts.'},
        {role:'user',content:prompt.trim()}
      ]})
    });
    if(!response.ok){
      const message={401:'Groq rejected the configured API key.',403:'Groq access denied for this project.',404:'The configured Groq model is unavailable.',400:'Groq rejected the model or request settings.',429:'Groq is at capacity. Try again later.'};
      return fail(503,message[response.status]||'Groq could not answer. Try again later.');
    }
    const reply=(await response.json()).choices?.[0]?.message?.content?.trim();
    if(!reply)return fail(503,'No reply received.');
    success=true;
    return res.status(200).json({reply,remaining:slot.remaining});
  }catch{return fail(503,'Unable to reach Groq. Try again later.');}
  finally{
    if(!success)await quota(store,path,day,'refund',slot.id).catch(()=>{});
  }
}
