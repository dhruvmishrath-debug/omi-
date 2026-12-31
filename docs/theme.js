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
    control.onclick=()=>{
      const next=root.dataset.sky==='night'?'day':'night';
      root.classList.add('changing');
      apply(next);
      try{localStorage.setItem(key,next);}catch{}
    };
    media.onchange=()=>{if(!read())apply(null);};
    window.addEventListener('storage',e=>{if(!e.key||e.key===key)apply(read());});
  });
})();
