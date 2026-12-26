require('dotenv').config();
const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ORIGIN = process.env.APP_ORIGIN || `http://localhost:${PORT}`;
const isProd = process.env.NODE_ENV === 'production';
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error('SESSION_SECRET must be set to a random value of at least 32 characters.');
  process.exit(1);
}
if (isProd && (!process.env.GITHUB_CLIENT_ID || !process.env.GITHUB_CLIENT_SECRET)) {
  console.warn('GitHub OAuth credentials are not configured; GitHub sign-in will be unavailable.');
}
app.disable('x-powered-by');
if (isProd) app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '12mb' }));
app.use(session({
  store: new SQLiteStore({ db: 'sessions.sqlite', dir: path.join(__dirname, 'data') }),
  secret: process.env.SESSION_SECRET,
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, secure: isProd, sameSite: 'lax', maxAge: 7*24*60*60*1000 }
}));
const dbDir = path.join(__dirname, 'data');
require('fs').mkdirSync(dbDir, { recursive: true });
const db = new sqlite3.Database(path.join(dbDir, 'emergenz.sqlite'));
db.serialize(() => {
  db.run('CREATE TABLE IF NOT EXISTS workspaces (user_id TEXT PRIMARY KEY, files_json TEXT NOT NULL, updated_at TEXT NOT NULL)');
});
const apiLimit = rateLimit({windowMs:60*1000,limit:90,standardHeaders:true,legacyHeaders:false});
app.use('/api', apiLimit);
function requireAuth(req,res,next){ if(!req.session.user || !req.session.githubToken) return res.status(401).json({error:'Sign in with GitHub to use this feature.'}); next(); }
function sameOrigin(req,res,next){
  const origin=req.get('origin');
  if(origin && origin !== ORIGIN) return res.status(403).json({error:'Cross-origin request blocked.'});
  next();
}
app.use('/api', sameOrigin);

app.get('/api/health', (req,res)=>res.json({ok:true,service:'Emergenz',version:'1.0.0'}));
app.get('/api/auth/github', (req,res)=>{
  if(!process.env.GITHUB_CLIENT_ID) return res.status(503).send('GitHub OAuth is not configured. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET to .env.');
  const state=crypto.randomBytes(24).toString('hex');
  req.session.oauthState=state;
  const u=new URL('https://github.com/login/oauth/authorize');
  u.searchParams.set('client_id',process.env.GITHUB_CLIENT_ID);
  u.searchParams.set('redirect_uri',process.env.GITHUB_CALLBACK_URL || `${ORIGIN}/api/auth/github/callback`);
  u.searchParams.set('scope','read:user repo gist');
  u.searchParams.set('state',state);
  res.redirect(u.toString());
});
app.get('/api/auth/github/callback', async (req,res)=>{
  try {
    if(!req.query.code || !req.query.state || req.query.state !== req.session.oauthState) return res.status(400).send('Invalid OAuth state. Please retry sign-in.');
    delete req.session.oauthState;
    const tokenRes=await fetch('https://github.com/login/oauth/access_token',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({client_id:process.env.GITHUB_CLIENT_ID,client_secret:process.env.GITHUB_CLIENT_SECRET,code:req.query.code,redirect_uri:process.env.GITHUB_CALLBACK_URL || `${ORIGIN}/api/auth/github/callback`})});
    const tokenData=await tokenRes.json();
    if(!tokenRes.ok || !tokenData.access_token) throw new Error(tokenData.error_description || 'GitHub token exchange failed.');
    const userRes=await fetch('https://api.github.com/user',{headers:{Authorization:`Bearer ${tokenData.access_token}`,Accept:'application/vnd.github+json','User-Agent':'Emergenz-Workspace'}});
    const user=await userRes.json();
    if(!userRes.ok || !user.id) throw new Error('Could not retrieve GitHub profile.');
    req.session.user={id:String(user.id),login:user.login,avatar_url:user.avatar_url};
    req.session.githubToken=tokenData.access_token;
    res.redirect('/');
  } catch(e){ res.status(502).send(`GitHub sign-in failed: ${String(e.message).replace(/[<>]/g,'')}`); }
});
app.get('/api/auth/me',(req,res)=>res.json({authenticated:!!req.session.user,user:req.session.user||null}));
app.post('/api/auth/logout',(req,res)=>req.session.destroy(()=>{res.clearCookie('connect.sid');res.json({ok:true});}));

app.get('/api/workspace',requireAuth,(req,res)=>{
  db.get('SELECT files_json,updated_at FROM workspaces WHERE user_id=?',[req.session.user.id],(err,row)=>{
    if(err) return res.status(500).json({error:'Workspace lookup failed.'});
    if(!row) return res.json({files:null,updatedAt:null});
    try{return res.json({files:JSON.parse(row.files_json),updatedAt:row.updated_at});}
    catch{return res.status(500).json({error:'Stored workspace data is invalid.'});}
  });
});
app.put('/api/workspace',requireAuth,(req,res)=>{
  const files=req.body?.files;
  if(!files || typeof files!=='object' || Array.isArray(files)) return res.status(400).json({error:'Expected a files object.'});
  const entries=Object.entries(files);
  if(entries.length>500 || entries.some(([k,v])=>typeof k!=='string'||k.length>240||typeof v!=='string'||v.length>2_000_000)) return res.status(413).json({error:'Workspace exceeds supported file or size limits.'});
  const now=new Date().toISOString();
  db.run('INSERT INTO workspaces(user_id,files_json,updated_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET files_json=excluded.files_json,updated_at=excluded.updated_at',[req.session.user.id,JSON.stringify(files),now],err=>{
    if(err) return res.status(500).json({error:'Could not save workspace.'});
    res.json({ok:true,updatedAt:now});
  });
});

app.all('/api/github/*',requireAuth,async(req,res)=>{
  try{
    const suffix=req.originalUrl.replace(/^\/api\/github/,'');
    const url='https://api.github.com'+suffix;
    const headers={Accept:'application/vnd.github+json',Authorization:`Bearer ${req.session.githubToken}`,'User-Agent':'Emergenz-Workspace'};
    if(req.method!=='GET') headers['Content-Type']='application/json';
    const upstream=await fetch(url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:JSON.stringify(req.body)});
    const body=await upstream.text();
    res.status(upstream.status).type(upstream.headers.get('content-type')||'application/json').send(body);
  }catch(e){res.status(502).json({error:'GitHub API request failed.'});}
});

app.post('/api/run',async(req,res)=>{
  try{
    const {language,version='*',code}=req.body||{};
    if(typeof language!=='string'||typeof code!=='string'||code.length>200000) return res.status(400).json({error:'Invalid code-runner request.'});
    const upstream=await fetch('https://emkc.org/api/v2/piston/execute',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({language,version,files:[{content:code}]})});
    const data=await upstream.json();
    res.status(upstream.status).json(data);
  }catch(e){res.status(502).json({error:'Code execution service is unavailable.'});}
});
app.post('/api/ai',requireAuth,async(req,res)=>{
  if(!process.env.AI_API_URL || !process.env.AI_API_KEY || !process.env.AI_MODEL) return res.status(503).json({error:'Configure AI_API_URL, AI_API_KEY and AI_MODEL on the server first.'});
  try{
    const prompt=String(req.body?.prompt||'').slice(0,20000);
    if(!prompt) return res.status(400).json({error:'Prompt is required.'});
    const upstream=await fetch(process.env.AI_API_URL,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${process.env.AI_API_KEY}`},body:JSON.stringify({model:process.env.AI_MODEL,messages:[{role:'user',content:prompt}]})});
    const data=await upstream.json();
    if(!upstream.ok) return res.status(upstream.status).json({error:'AI provider request failed.'});
    res.json({answer:data.choices?.[0]?.message?.content||'No answer returned.'});
  }catch(e){res.status(502).json({error:'AI provider is unavailable.'});}
});

app.use(express.static(path.join(__dirname,'public')));
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
app.listen(PORT,()=>console.log(`Emergenz running at ${ORIGIN}`));
