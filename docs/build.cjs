const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path')
const {minify}=require('terser')
const out='public'
const urls=new Map()
fs.mkdirSync(out+'/assets',{recursive:true})
function asset(key,data,name=key){
 const tag=crypto.createHash('sha256').update(data).digest('hex').slice(0,12)
 const dest='/assets/'+path.basename(name).replace(/\.(\w+)$/,'.'+tag+'.$1')
 fs.writeFileSync(out+dest,data)
 urls.set(key,dest)
}
function rewrite(s){
 for(const [file,url] of urls)s=s.replaceAll(file,url)
 return s
}
async function build(){
 for(const file of ['mac-alert.webp','mac-privacy.webp','mac-security.webp'])asset(file,fs.readFileSync('media/'+file))
 asset('mac-guide.css',fs.readFileSync('mac-guide.css','utf8').replace(/\s+/g,' '))
 asset('omi-loop.png',fs.readFileSync('omi-loop.png'))
 for(const icon of fs.readdirSync('icons').filter(f=>f.endsWith('.png')))asset('icons/'+icon,fs.readFileSync('icons/'+icon))
 for(const img of ['screen','small','settings','scene','mini'])asset(img+(!['scene','mini'].includes(img)?'.webp':'.png'),fs.readFileSync('media/'+img+'.webp'),img+'.webp')
 for(const name of ['theme','account','trial','panels','site']){
  const code=rewrite(fs.readFileSync(name+'.js','utf8'))
  asset(name+'.js',(await minify(code)).code)
 }
 const css=rewrite(fs.readFileSync('style.css','utf8')+'\n'+fs.readFileSync('portal.css','utf8')).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\s+/g,' ').replace(/\s*([{};,])\s*/g,'$1')
 asset('style.css',css)
 const pages=['home','mac','windows','android','downloads','guide','compare','recipes']
 for(const page of [...pages,'404']){
  const name=({home:'index',windows:'win',404:'index'})[page]||page
  let html=fs.readFileSync(name+'.html','utf8')
  if(page==='404')html=html.replace('Home | Omi','Page not found | Omi').replace(/<main>[\s\S]*?<\/main>/,'<main class="lead"><h1>Page not found</h1><a class="primary" href="/home">Back to home</a></main>').replace(/<link rel="canonical".*?>/,'<meta name="robots" content="noindex">')
  fs.writeFileSync(out+'/'+page+'.html',rewrite(html).replace(/\n\s*/g,'').trim())
 }
 const domain='https://omi-workspace-delta.vercel.app'
 fs.writeFileSync(out+'/sitemap.xml','<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+pages.map(p=>'<url><loc>'+domain+'/'+p+'</loc></url>').join('')+'</urlset>')
 fs.writeFileSync(out+'/robots.txt','User-agent: *\nDisallow: /api/\nDisallow: /google/\nSitemap: '+domain+'/sitemap.xml\n')
}
build().catch(e=>{console.error(e.message);process.exitCode=1})
