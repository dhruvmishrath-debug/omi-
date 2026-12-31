// Only expose the public Railway origin. The provider key stays in Railway.
module.exports = function handler(req,res){
  const base=process.env.OMI_API_ORIGIN||'';
  res.setHeader('Cache-Control','no-store');
  res.status(200).json({local:Boolean(process.env.GROQ_API_KEY)&&process.env.VERCEL_ENV==='production',origin:/^https:\/\/[a-z0-9-]+\.up\.railway\.app$/.test(base)?base:null});
};
