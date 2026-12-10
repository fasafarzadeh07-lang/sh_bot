
const LAB_QUIZZES = [
 ["A binding price ceiling below equilibrium typically causes:",["Shortage","Surplus","No change"],0,"Quantity demanded exceeds quantity supplied."],
 ["A monopolist with positive output maximizes profit at an interior optimum where:",["P = MC","MR = MC","AC = MR"],1,"Marginal revenue equals marginal cost at an interior maximum under suitable second-order conditions."],
 ["Which is an example of adverse selection?",["Riskier buyers disproportionately purchase insurance","Insured drivers become less careful","A firm raises its price"],0,"Adverse selection concerns hidden information before contracting."],
 ["Two firms simultaneously choose output in which model?",["Bertrand","Cournot","Stackelberg"],1,"Cournot competition models simultaneous quantity choice."],
 ["A public good is:",["Rival and excludable","Non-rival and non-excludable","Always provided by government"],1,"Public goods are non-rival and non-excludable."],
 ["Which is a sunk cost?",["An unrecoverable past payment","Tomorrow's wages","A refundable deposit"],0,"A sunk cost cannot be recovered and should not affect marginal decisions."],
 ["If demand is elastic, a small price increase usually:",["Raises revenue","Lowers revenue","Leaves revenue unchanged"],1,"Quantity falls proportionately more than price rises."],
 ["A negative production externality generally implies:",["Social marginal cost exceeds private marginal cost","Social marginal cost is zero","Private and social costs always coincide"],0,"The external damage adds to private marginal cost."],
 ["A Pareto improvement makes:",["Everyone strictly better off","Someone better off without making anyone worse off","Total income equal"],1,"At least one person gains and nobody loses."],
 ["In a competitive market, a tax burden falls more heavily on:",["The less elastic side","The more elastic side","Always sellers"],0,"The less responsive side bears more of the economic incidence."]
];
const LAB_MENU = [["🧠 Quick quiz","quiz"],["🧪 Beauty contest","beauty"],["🤝 Public goods","public"],["⚔️ Prisoner's dilemma","prison"],["🏛️ Run a country","country"],["💰 My wallet","wallet"],["🏆 Leaderboard","rank"],["👤 My profile","profile"]];
const labNow=()=>Math.floor(Date.now()/1000);
const labId=()=>crypto.randomUUID().replace(/-/g,"").slice(0,20);
function labButtons(entries){return {inline_keyboard:entries.map(([text,callback_data])=>[{text,callback_data}])};}
async function labApi(env,method,payload){
 const r=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/"+method,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
 const j=await r.json();if(!r.ok||!j.ok)throw Error("Telegram "+method+": "+r.status+" "+(j.description||""));return j.result;
}
async function labSend(env,msg,text,entries){
 const p={chat_id:msg.chat.id,text};if(msg.message_thread_id!=null)p.message_thread_id=msg.message_thread_id;if(entries)p.reply_markup=labButtons(entries);return labApi(env,"sendMessage",p);
}
const labRun=(env,sql,...p)=>env.LAB_DB.prepare(sql).bind(...p).run();
const labFirst=(env,sql,...p)=>env.LAB_DB.prepare(sql).bind(...p).first();
const labAll=async(env,sql,...p)=>(await env.LAB_DB.prepare(sql).bind(...p).all()).results;
async function labPlayer(env,chat,user){
 await labRun(env,"INSERT INTO players(chat,uid,name) VALUES(?,?,?) ON CONFLICT(chat,uid) DO UPDATE SET name=excluded.name",chat,String(user.id),(user.first_name||"Player").slice(0,60));
}
async function labOpen(env,msg,user,kind){
 const chat=String(msg.chat.id), thread=msg.message_thread_id??null;
 const existing=await labFirst(env,"SELECT * FROM games WHERE chat=? AND thread IS ? AND kind=? AND closed=0 AND closes>? ORDER BY closes LIMIT 1",chat,thread,kind,labNow());
 if(existing&&kind!=="quiz")return labSend(env,msg,"A round is already running.\n"+existing.question,JSON.parse(existing.options).labels.map((v,i)=>[v,"lab:v:"+existing.id+":"+i]));
 let question, labels, correct=null, explanation="", duration=86400;
 if(kind==="quiz"){
 const q=LAB_QUIZZES[Math.floor(Math.random()*LAB_QUIZZES.length)];[question,labels,correct,explanation]=q;duration=600;
 }else if(kind==="beauty"){
 question="🧪 Beauty Contest\nChoose a number from 0 to 100 (in steps of 10). Closest to two-thirds of the average wins. Choices stay hidden until closing.";
 labels=Array.from({length:11},(_,i)=>String(i*10));
 }else if(kind==="public"){
 question="🤝 Public Goods\nYou have 10 experimental tokens. Contribute 0, 5 or 10 to the shared fund. Total contributions are doubled and divided equally among participants.";labels=["0","5","10"];
 }else if(kind==="prison"){
 question="⚔️ Prisoner's Dilemma\nChoose cooperate or defect. After closing, players are randomly paired. Both cooperate: 3 each; both defect: 1 each; lone defector: 5, cooperator: 0. An unpaired player receives no payoff.";labels=["Cooperate","Defect"];
 }else if(kind==="country"){
 await labRun(env,"INSERT OR IGNORE INTO countries(chat) VALUES(?)",chat);
 const c=await labFirst(env,"SELECT * FROM countries WHERE chat=?",chat);
 question="🏛️ Republic of Novara • Quarter "+(c.turn+1)+"\nGDP growth: "+c.growth.toFixed(1)+"% | Inflation: "+c.inflation.toFixed(1)+"%\nUnemployment: "+c.unemployment.toFixed(1)+"% | Debt/GDP: "+c.debt.toFixed(1)+"%\nChoose a policy. Outcomes follow a simplified illustrative model, not an economic forecast.";
 labels=["Raise rates","Increase public spending","Cut taxes","Hold policy"];
 }else return;
 const id=labId();
 await labRun(env,"INSERT INTO games(id,chat,thread,kind,question,options,answer,closes) VALUES(?,?,?,?,?,?,?,?)",id,chat,thread,kind,question,JSON.stringify({labels,explanation}),correct,labNow()+duration);
 await labSend(env,msg,question+"\n⏳ "+(duration===600?"10 minutes":"24 hours"),labels.map((v,i)=>[v,"lab:v:"+id+":"+i]));
}
async function labAward(env,g,uid,points){
 await labRun(env,"INSERT OR IGNORE INTO awards(game,uid,chat,points,created) VALUES(?,?,?,?,?)",g.id,uid,g.chat,points,labNow());
}
async function labVote(env,cb,id,choice){
 const msg=cb.message,uid=String(cb.from.id),chat=String(msg.chat.id);
 const g=await labFirst(env,"SELECT * FROM games WHERE id=? AND chat=?",id,chat);
 const a=async text=>labApi(env,"answerCallbackQuery",{callback_query_id:cb.id,text,show_alert:true});
 if(!g||g.closed||g.closes<=labNow())return a("This round has closed.");
 const opts=JSON.parse(g.options);if(!Number.isInteger(choice)||choice<0||choice>=opts.labels.length)return a("Invalid choice.");
 await labPlayer(env,chat,cb.from);
 const r=await labRun(env,"INSERT OR IGNORE INTO votes(game,uid,choice,name) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM games WHERE id=? AND closed=0 AND closes>?)",id,uid,choice,(cb.from.first_name||"Player").slice(0,60),id,labNow());
 if(!r.meta.changes)return a("Already answered or round closed.");
 if(g.kind==="quiz"){await labAward(env,g,uid,choice===g.answer?10:0);return a((choice===g.answer?"Correct! +10 XP. ":"Not quite. ")+opts.explanation.slice(0,145));}
 return a("Choice saved. Results appear after closing.");
}
async function labClose(env){
 const due=await labAll(env,"SELECT * FROM games WHERE closed=0 AND closes<=? ORDER BY closes LIMIT 20",labNow());
 for(const g of due){
 const v=await labAll(env,"SELECT * FROM votes WHERE game=? ORDER BY uid",g.id);
 const opts=JSON.parse(g.options);
 let result="📊 Results • "+g.kind+"\nParticipants: "+v.length;
 const statements=[];
 const award=(uid,points)=>statements.push(env.LAB_DB.prepare("INSERT OR IGNORE INTO awards(game,uid,chat,points,created) VALUES(?,?,?,?,?)").bind(g.id,uid,g.chat,points,labNow()));
 if(g.kind==="quiz"){result+="\nAnswer: "+opts.labels[g.answer]+"\n"+opts.explanation;for(const x of v)award(x.uid,x.choice===g.answer?10:0);}
 if(g.kind==="beauty"&&v.length){
 const mean=v.reduce((s,x)=>s+x.choice*10,0)/v.length,target=mean*2/3,best=Math.min(...v.map(x=>Math.abs(x.choice*10-target)));
 const winners=v.filter(x=>Math.abs(Math.abs(x.choice*10-target)-best)<1e-8);
 result+="\nMean: "+mean.toFixed(2)+" | Target: "+target.toFixed(2)+"\nWinner(s): "+winners.map(x=>x.name).join(", ")+"\nThis tests strategic reasoning about others' choices.";
 for(const x of v)award(x.uid,winners.includes(x)?20:5);
 }
 if(g.kind==="public"&&v.length){
 const sum=v.reduce((s,x)=>s+x.choice*5,0),share=2*sum/v.length;
 result+="\nContributions: "+sum+" | Shared return per person: "+share.toFixed(2)+"\nPrivate payoff = 10 − contribution + shared return. Individual incentives can conflict with collective welfare.";
 for(const x of v)award(x.uid,5);
 }
 if(g.kind==="prison"&&v.length){
 for(let i=v.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[v[i],v[j]]=[v[j],v[i]];}
 for(let i=0;i+1<v.length;i+=2){const a=v[i],b=v[i+1];const p=a.choice===b.choice?(a.choice===0?3:1):a.choice===1?5:0;const q=a.choice===b.choice?p:b.choice===1?5:0;result+="\n"+a.name+" ("+opts.labels[a.choice]+", "+p+") vs "+b.name+" ("+opts.labels[b.choice]+", "+q+")";award(a.uid,5+p);award(b.uid,5+q);}
 result+="\nDefection is individually dominant in this payoff matrix, although mutual cooperation pays more than mutual defection.";
 }
 if(g.kind==="country"&&v.length){
 const counts=[0,0,0,0];v.forEach(x=>counts[x.choice]++);const max=Math.max(...counts);const winners=counts.map((n,i)=>n===max?i:-1).filter(i=>i>=0);const policy=winners.length===1?winners[0]:3;
 const delta=[[-.5,-2,.6,.2],[1.2,1.1,-.8,2],[.7,.5,-.4,1.5],[.1,-.2,0,.2]][policy];
 statements.push(env.LAB_DB.prepare("UPDATE countries SET turn=turn+1,growth=growth+?,inflation=MAX(0,inflation+?),unemployment=MAX(0,unemployment+?),debt=MAX(0,debt+?) WHERE chat=? AND EXISTS(SELECT 1 FROM games WHERE id=? AND closed=0)").bind(...delta,g.chat,g.id));
 result+="\nPolicy: "+opts.labels[policy]+(winners.length>1?" (tie: hold policy)":"")+"\nIllustrative changes: growth "+delta[0]+", inflation "+delta[1]+", unemployment "+delta[2]+", debt "+delta[3]+" percentage points.";
 for(const x of v)award(x.uid,5);
 }
 statements.push(env.LAB_DB.prepare("UPDATE games SET closed=1 WHERE id=? AND closed=0").bind(g.id));
 // Cron invocations are expected to be serialized; awards are idempotent.
 await env.LAB_DB.batch(statements);
 await labSend(env,{chat:{id:g.chat},message_thread_id:g.thread},result.slice(0,3900));
 }
}
async function labAction(env,msg,user,action){
 const chat=String(msg.chat.id),uid=String(user.id);
 if(action==="menu")return labSend(env,msg,"🌐 Economy Lab\nRead. Play. Learn.",LAB_MENU.map(([label,key])=>[label,"lab:m:"+key]));
 if(["quiz","beauty","public","prison","country"].includes(action))return labOpen(env,msg,user,action);
 if(action==="wallet"||action==="profile"){
 await labPlayer(env,chat,user);
 const p=await labFirst(env,"SELECT * FROM players WHERE chat=? AND uid=?",chat,uid);
 const a=await labFirst(env,"SELECT COALESCE(SUM(points),0) AS xp,COUNT(*) AS rounds FROM awards WHERE chat=? AND uid=?",chat,uid);
 return labSend(env,msg,"👤 "+p.name+"\nXP: "+a.xp+" | Scored rounds: "+a.rounds+"\nVirtual cash: $"+p.cash+"\nNo real money. Trading is not enabled yet.");
 }
 if(action==="rank"){
 const rows=await labAll(env,"SELECT p.name,SUM(a.points) AS xp FROM awards a JOIN players p ON p.chat=a.chat AND p.uid=a.uid WHERE a.chat=? AND a.created>=? GROUP BY a.uid ORDER BY xp DESC,a.uid LIMIT 10",chat,labNow()-7*86400);
 return labSend(env,msg,"🏆 Last 7 days\n"+(rows.map((r,i)=>(i+1)+". "+r.name+" — "+r.xp+" XP").join("\n")||"No scores yet."));
 }
}
async function labHandle(update,env){
 if(!env.LAB_DB)return false;
 const cb=update.callback_query;
 if(cb?.data?.startsWith("lab:")&&cb.message){
 const parts=cb.data.split(":");
 if(parts[1]==="v"){await labVote(env,cb,parts[2],Number(parts[3]));return true;}
 if(parts[1]==="m"){await labApi(env,"answerCallbackQuery",{callback_query_id:cb.id});await labAction(env,cb.message,cb.from,parts[2]);return true;}
 return false;
 }
 const m=update.message;if(!m?.text||m.from?.is_bot||!m.from)return false;
 const match=m.text.trim().match(/^\/(menu|econ|quiz|experiment|country|wallet|leaderboard|profile)(?:@[\w_]+)?$/i);
 if(!match)return false;
 const map={econ:"menu",experiment:"beauty",leaderboard:"rank"};
 const cmd=match[1].toLowerCase();await labAction(env,m,m.from,map[cmd]||cmd);return true;
}
