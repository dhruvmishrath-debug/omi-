// Apply before first paint. Without a saved choice, follow the operating system.
(()=>{
  const root=document.documentElement;
  const media=matchMedia('(prefers-color-scheme: dark)');
  const key='omi-website-theme';
  function read(){
    try{return localStorage.getItem(key);}catch{return null;}
  }
  function apply(value){
    const night=value==='night'||(value!=='day'&&media.matches);
    root.dataset.sky=night?'night':'day';
    const control=document.getElementById('sky');
    if(!control)return;
    control.setAttribute('aria-checked',String(night));
    control.title=night?'Switch to day mode':'Switch to night mode';
  }
  apply(read());
  document.addEventListener('DOMContentLoaded',()=>{
    const control=document.getElementById('sky');
    apply(read());
    let active;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    control.onclick=()=>{
      const next=(active?.next||root.dataset.sky)==='night'?'day':'night';
      active?.transition.skipTransition();
      active=null;
      try{localStorage.setItem(key,next);}catch{}
      if(reduced.matches||!document.startViewTransition){apply(next);return;}
      const rect=control.getBoundingClientRect();
      const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
      const radius=Math.ceil(Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y)))+2;
      root.style.setProperty('--sky-origin',x+'px '+y+'px');
      root.style.setProperty('--sky-radius',radius+'px');
      try{
        const transition=document.startViewTransition(()=>{
          if(active?.transition===transition)apply(next);
        });
        active={transition,next};
        transition.finished.then(()=>{
          if(active?.transition===transition)active=null;
        },()=>{if(active?.transition===transition){active=null;apply(next);}});
      }catch{apply(next);}
    };
    media.onchange=()=>{if(!read())apply(null);};
    window.addEventListener('storage',e=>{if(!e.key||e.key===key)apply(read());});
  });
})();
