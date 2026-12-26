const express=require('express'),http=require('http'),fs=require('fs'),path=require('path');
const {WebSocketServer}=require('ws'),jwt=require('jsonwebtoken'),bcrypt=require('bcryptjs'),cors=require('cors');
const app=express();app.use(cors());app.use(express.json());app.use(express.static('public'));
const PORT=process.env.PORT||3000,SECRET=process.env.JWT_SECRET||'dev-secret-change-me';
let DB={users:[],balls:[],predictions:[],chat:[],nextUser:1,nextPred:1,nextChat:1};
try{DB=JSON.parse(fs.readFileSync('data.json'))}catch(e){}
let saveT;function save(){clearTimeout(saveT);saveT=setTimeout(()=>fs.writeFileSync('data.json',JSON.stringify(DB)),300)}
if(!DB.users.find(u=>u.email==='admin@krikbuzz.live')){DB.users.push({id:DB.nextUser++,email:'admin@krikbuzz.live',name:'Admin',role:'admin',pass:bcrypt.hashSync('admin123',10)});save()}
// --- Simulator state ---
const BAT=['Rohit','Gill','Kohli','Iyer','Rahul','Hardik','Jadeja','Axar','Kuldeep','Bumrah','Siraj'];
const BOWL=['Starc','Hazlewood','Cummins','Zampa','Maxwell'];
let seq=DB.balls.length?Math.max(...DB.balls.map(b=>b.seq)):0;
let sim={innings:1,over:0,legalInOver:0,wickets:0};
if(DB.balls.length){let l=DB.balls[DB.balls.length-1];sim.innings=l.innings;sim.over=l.over;sim.legalInOver=DB.balls.filter(b=>b.innings==l.innings&&b.over==l.over&&b.legal).length%6;if(sim.legalInOver==0&&DB.balls.some(b=>b.innings==l.innings&&b.over==l.over))sim.over=l.over+1;sim.wickets=DB.balls.filter(b=>b.innings==sim.innings&&b.wicket).length;if(sim.over>=20||sim.wickets>=10){sim={innings:sim.innings+1,over:0,legalInOver:0,wickets:0}}}
const clients=new Set();
function broadcast(m){const s=JSON.stringify(m);clients.forEach(c=>{if(c.matchId=='demo'){c.ready?c.send(s):c.queue.push(s)}})}
function score(inn){const b=DB.balls.filter(x=>x.innings==(inn||sim.innings));const runs=b.reduce((a,x)=>a+x.runs,0),wk=b.filter(x=>x.wicket).length,legal=b.filter(x=>x.legal).length;return{runs,wickets:wk,legalBalls:legal,overs:Math.floor(legal/6)+'.'+(legal%6),runRate:legal?+(runs/(legal/6)).toFixed(2):0,innings:inn||sim.innings}}
function commentary(b){return b.wicket?`WICKET! ${b.bowler} gets ${b.batter}! Huge moment.` : b.extra=='wide'?`${b.bowler} sprays it wide.` : b.runs==6?`SIX! ${b.batter} launches ${b.bowler} over the ropes!` : b.runs==4?`FOUR! Beautiful shot from ${b.batter}.` : b.runs==0?`Dot ball. ${b.bowler} keeps it tight to ${b.batter}.` : `${b.batter} takes ${b.runs} run${b.runs>1?'s':''} off ${b.bowler}.`}
async function aiCommentary(b){if(!process.env.GROQ_API_KEY)return;try{const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.GROQ_API_KEY},body:JSON.stringify({model:'llama-3.1-8b-instant',temperature:0,messages:[{role:'user',content:`One short cricket commentary line using ONLY this ball data, invent nothing: ${JSON.stringify(b)}`}]})});const j=await r.json();const t=j.choices?.[0]?.message?.content;if(t){b.commentary=t.trim();save();broadcast({type:'commentary',seq:b.seq,commentary:b.commentary})}}catch(e){}}
function scorePredictions(innings,over){const runs=DB.balls.filter(b=>b.innings==innings&&b.over==over).reduce((a,b)=>a+b.runs,0);const actual=runs<=5?0:runs<=10?1:2;const buckets=['0-5','6-10','11+'];DB.predictions.filter(p=>p.innings==innings&&p.over==over).forEach(p=>{const d=Math.abs(buckets.indexOf(p.bucket)-actual);p.points=d==0?10:d==1?3:0});save();broadcast({type:'leaderboard',leaderboard:leaderboard()})}
function makeBall(){const batter=BAT[Math.min(sim.wickets,10)],bowler=BOWL[sim.over%BOWL.length];const pool=[0,0,1,1,1,1,2,2,3,4,4,6,'W','W','wide'];const out=pool[Math.floor(Math.random()*pool.length)];let runs=0,wicket=0,legal=1,extra=null;if(out=='W'){wicket=1}else if(out=='wide'){runs=1;legal=0;extra='wide'}else runs=out;const b={matchId:'demo',seq:++seq,innings:sim.innings,over:sim.over,ball:sim.legalInOver+1,runs,wicket,extra,legal,batter,bowler,commentary:'',createdAt:new Date().toISOString()};b.commentary=commentary(b);DB.balls.push(b);if(DB.balls.length>5000)DB.balls=DB.balls.slice(-5000);save();broadcast({type:'ball',...b,score:score()});aiCommentary(b);
if(wicket)sim.wickets++;if(legal)sim.legalInOver++;
if(sim.legalInOver>=6){scorePredictions(sim.innings,sim.over);sim.over++;sim.legalInOver=0}
if(sim.over>=20||sim.wickets>=10){broadcast({type:'innings_end',innings:sim.innings,summary:summary(sim.innings)});sim={innings:sim.innings+1,over:0,legalInOver:0,wickets:0};if(sim.innings==1){/* loop forever, seq continues */}}
return b}
function summary(inn){const b=DB.balls.filter(x=>x.innings==inn);const top=topScorer(inn);return[`Innings ${inn} ended: ${score(inn).runs}/${score(inn).wickets} in ${score(inn).overs} overs.`,`Top scorer: ${top.name} with ${top.runs} runs.`,`Boundaries: ${b.filter(x=>x.runs==4).length} fours and ${b.filter(x=>x.runs==6).length} sixes.`]}
function topScorer(inn){const m={};DB.balls.filter(b=>!inn||b.innings==inn).forEach(b=>{if(!b.extra)m[b.batter]=(m[b.batter]||0)+b.runs});const e=Object.entries(m).sort((a,b)=>b[1]-a[1])[0];return e?{name:e[0],runs:e[1]}:{name:'None',runs:0}}
setInterval(makeBall,2500);
// --- Auth ---
function auth(req,res,next){try{req.user=jwt.verify((req.headers.authorization||'').replace('Bearer ',''),SECRET);next()}catch(e){res.status(401).json({error:'unauthorized'})}}
function pub(u){return{id:u.id,email:u.email,name:u.name,role:u.role}}
app.get('/api/health',(req,res)=>res.json({status:'ok'}));
app.post('/api/auth/signup',async(req,res)=>{const{email,password,name}=req.body||{};if(!email||!password||!name)return res.status(400).json({error:'email,password,name required'});if(DB.users.find(u=>u.email==email))return res.status(409).json({error:'user exists'});const u={id:DB.nextUser++,email,name,role:'fan',pass:bcrypt.hashSync(password,10)};DB.users.push(u);save();res.json({token:jwt.sign(pub(u),SECRET,{expiresIn:'7d'}),user:pub(u)})});
app.post('/api/auth/login',(req,res)=>{const{email,password}=req.body||{};const u=DB.users.find(x=>x.email==email);if(!u||!bcrypt.compareSync(password||'',u.pass))return res.status(401).json({error:'invalid credentials'});res.json({token:jwt.sign(pub(u),SECRET,{expiresIn:'7d'}),user:pub(u)})});
app.get('/api/matches',(req,res)=>res.json([{id:'demo',title:'India vs Australia',teams:['India','Australia'],status:'live',score:score(),currentOver:sim.over,innings:sim.innings}]));
app.get('/api/matches/:id/balls',(req,res)=>{const since=+req.query.since||0;res.json({balls:DB.balls.filter(b=>b.matchId==req.params.id&&b.seq>since)})});
app.get('/api/matches/:id/chat',(req,res)=>res.json({chat:DB.chat.slice(-50)}));
function leaderboard(){const m={};DB.predictions.forEach(p=>{m[p.userId]=m[p.userId]||{userId:p.userId,name:p.name,points:0};m[p.userId].points+=p.points||0});return Object.values(m).sort((a,b)=>b.points-a.points)}
app.get('/api/matches/:id/leaderboard',(req,res)=>res.json({leaderboard:leaderboard()}));
app.post('/api/matches/:id/predictions',auth,(req,res)=>{const{innings,over,bucket}=req.body||{};if(!['0-5','6-10','11+'].includes(bucket))return res.status(400).json({error:'invalid bucket'});if(DB.balls.some(b=>b.innings==innings&&b.over==over))return res.status(400).json({error:'prediction locked, over already started'});if(DB.predictions.some(p=>p.userId==req.user.id&&p.innings==innings&&p.over==over))return res.status(409).json({error:'already predicted for this over'});const p={id:DB.nextPred++,userId:req.user.id,name:req.user.name,matchId:req.params.id,innings,over,bucket,points:0};DB.predictions.push(p);save();res.json({prediction:p})});
const chatTimes={};const BAD=['abuse','idiot','stupid','hate','kill','fuck','shit','bastard'];
app.post('/api/matches/:id/chat',auth,async(req,res)=>{const text=(req.body?.text||'').trim();if(!text)return res.status(400).json({error:'text required'});const now=Date.now();chatTimes[req.user.id]=(chatTimes[req.user.id]||[]).filter(t=>now-t<10000);if(chatTimes[req.user.id].length>=5)return res.status(429).json({error:'rate limit: 5 messages per 10 seconds'});chatTimes[req.user.id].push(now);
let blocked=BAD.some(w=>text.toLowerCase().includes(w));
if(!blocked&&process.env.GROQ_API_KEY){try{const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.GROQ_API_KEY},body:JSON.stringify({model:'llama-3.1-8b-instant',temperature:0,messages:[{role:'user',content:`Reply only BLOCK or ALLOW. Block abuse/hate/threats. Message: ${text}`}]})});const j=await r.json();blocked=(j.choices?.[0]?.message?.content||'').includes('BLOCK')}catch(e){}}
if(blocked)return res.status(422).json({error:'message blocked by moderation'});
const c={id:DB.nextChat++,userId:req.user.id,name:req.user.name,matchId:req.params.id,text,createdAt:new Date().toISOString()};DB.chat.push(c);save();broadcast({type:'chat',...c});res.json({chat:c})});
app.post('/api/matches/:id/ask',async(req,res)=>{const q=(req.body?.question||'').toLowerCase();const s=score(),top=topScorer();const facts={score:s,topScorer:top,totalBalls:DB.balls.length,lastBall:DB.balls[DB.balls.length-1]||null};
let answer=null;
if(q.includes('top scorer')||q.includes('highest'))answer=`${top.name} is the top scorer with ${top.runs} runs.`;
else if(q.includes('score'))answer=`Score is ${s.runs}/${s.wickets} in ${s.overs} overs, run rate ${s.runRate}.`;
else if(q.includes('wicket'))answer=`${s.wickets} wickets have fallen in innings ${s.innings}.`;
else if(q.includes('run rate'))answer=`Current run rate is ${s.runRate}.`;
else if(q.includes('last ball'))answer=facts.lastBall?`Last ball: ${facts.lastBall.commentary}`:'No balls yet.';
if(!answer&&process.env.GROQ_API_KEY){try{const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.GROQ_API_KEY},body:JSON.stringify({model:'llama-3.1-8b-instant',temperature:0,messages:[{role:'user',content:`Answer ONLY from these FACTS. If facts cannot answer, say exactly: I don't have that data from this match yet. FACTS:${JSON.stringify(facts)} QUESTION:${req.body.question}`}]})});const j=await r.json();answer=j.choices?.[0]?.message?.content}catch(e){}}
res.json({answer:answer||"I don't have that data from this match yet."})});
app.post('/api/matches/:id/simulate',auth,(req,res)=>{if(req.user.role!=='admin')return res.status(403).json({error:'admin only'});res.json({ball:makeBall()})});
app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));
// --- WebSocket with replay ---
const server=http.createServer(app);const wss=new WebSocketServer({server,path:'/ws'});
wss.on('connection',(ws,req)=>{const u=new URL(req.url,'http://x');ws.matchId=u.searchParams.get('matchId')||'demo';const since=+u.searchParams.get('since')||0;ws.ready=false;ws.queue=[];clients.add(ws);
DB.balls.filter(b=>b.matchId==ws.matchId&&b.seq>since).forEach(b=>ws.send(JSON.stringify({type:'ball',...b,score:score()})));
ws.ready=true;ws.queue.forEach(m=>ws.send(m));ws.queue=[];ws.on('close',()=>clients.delete(ws))});
server.listen(PORT,()=>console.log('Krikbuzz Live on http://localhost:'+PORT));