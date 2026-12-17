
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
const LAB_MENU = [["🎮 Games","games"],["📊 Market Snapshot","snapshot"],["📰 News","news"],["📈 Virtual market","market"],["💰 My wallet","wallet"],["👤 My profile","profile"],["🏆 Leaderboard","rank"],["📅 Weekly challenges","daily"]];
const LAB_GAMES = [["🧠 Quick quiz","quiz"],["🧪 Beauty contest","beauty"],["🤝 Public goods","public"],["⚔️ Prisoner's dilemma","prison"],["🔨 Auction","auction"],["🐟 Common resources","commons"],["⚖️ Ultimatum","ultimatum"],["🤝 Trust game","trust"],["🏛️ Run a country","country"],["🔮 Forecast challenge","forecast"],["⬅️ Back to main menu","menu"]];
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
// Navigation panels edit the bot's existing message, never publish another panel.
const LAB_HOME=[["⬅️ Back to main menu","lab:m:menu"]];
async function labPanel(env,msg,text,entries=LAB_HOME){
 const payload={chat_id:msg.chat.id,message_id:msg.message_id,text,reply_markup:labButtons(entries),link_preview_options:{is_disabled:true}};
 try{return await labApi(env,"editMessageText",payload);}
 catch(e){if(String(e).includes("message is not modified"))return msg;throw e;}
}
async function labView(env,msg,text,entries=LAB_HOME,edit=false){
 if(edit)return labPanel(env,msg,text,entries);
 return labSend(env,msg,text,entries);
}
async function labLoading(env,msg,text,edit){
 if(edit){await labPanel(env,msg,text,[]);return msg;}
 const sent=await labSend(env,msg,text,[]);
 return {...msg,message_id:sent.message_id};
}
const labRun=(env,sql,...p)=>env.LAB_DB.prepare(sql).bind(...p).run();
const labFirst=(env,sql,...p)=>env.LAB_DB.prepare(sql).bind(...p).first();
const labAll=async(env,sql,...p)=>(await env.LAB_DB.prepare(sql).bind(...p).all()).results;
async function labPlayer(env,chat,user){
 await labRun(env,"INSERT INTO players(chat,uid,name) VALUES(?,?,?) ON CONFLICT(chat,uid) DO UPDATE SET name=excluded.name",chat,String(user.id),(user.first_name||"Player").slice(0,60));
}
const LAB_GAME_CHAT="-1004291242337", LAB_GAME_THREAD=4889;
function labGameDestination(msg){
 return String(msg.chat.id)===LAB_GAME_CHAT?{...msg,message_thread_id:LAB_GAME_THREAD}:msg;
}
async function labOpen(env,msg,user,kind,scheduledClose=null){
 msg=labGameDestination(msg);
 const chat=String(msg.chat.id), thread=msg.message_thread_id??null;
 const existing=await labFirst(env,"SELECT * FROM games WHERE chat=? AND thread IS ? AND kind=? AND closed=0 AND closes>? ORDER BY closes LIMIT 1",chat,thread,kind,labNow());
 if(existing&&kind!=="quiz"&&scheduledClose===null)return labSend(env,msg,"A round is already running.\n"+existing.question,JSON.parse(existing.options).labels.map((v,i)=>[v,"lab:v:"+existing.id+":"+i]));
 let question, labels, correct=null, explanation="", duration=86400;
 const revised=await labGameV3(env,chat,kind);
 if(revised){
  const id=labId(),closes=scheduledClose??(labNow()+duration);
  await labRun(env,"INSERT INTO games(id,chat,thread,kind,question,options,answer,closes) VALUES(?,?,?,?,?,?,?,?)",id,chat,thread,kind,revised.question,JSON.stringify(revised),null,closes);
  const post=await labSend(env,msg,revised.question+"\n⏳ "+(scheduledClose===null?"24 hours":"6 days • Until Friday 15:30 Iran time")+" • One hidden choice per player",revised.labels.map((v,i)=>[v,"lab:v:"+id+":"+i]));
  await labExplainFA(env,msg,post,revised.fa);
  return;
 }
 if(kind==="quiz"){
 const q=LAB_QUIZZES[Math.floor(Math.random()*LAB_QUIZZES.length)];[question,labels,correct,explanation]=q;duration=600;
 }else if(kind==="beauty"){
 question="🧪 Beauty Contest\nChoose a number from 0 to 100 (in steps of 10). Closest to two-thirds of the average wins. Choices stay hidden until closing.";
 labels=Array.from({length:11},(_,i)=>String(i*10));
 }else if(kind==="public"){
 question="🤝 Public Goods\nYou have 10 experimental tokens. Contribute 0, 5 or 10 to the shared fund. Total contributions are doubled and divided equally among participants.";labels=["0","5","10"];
 }else if(kind==="prison"){
 question="⚔️ Prisoner's Dilemma\nChoose cooperate or defect. After closing, players are randomly paired. Both cooperate: 3 each; both defect: 1 each; lone defector: 5, cooperator: 0. An unpaired player receives no payoff.";labels=["Cooperate","Defect"];
  }else if(kind==="auction"){
 question="🔨 Sealed-bid auction • second price\nEach bidder values the item at 100 experimental tokens. Highest bid wins and pays the second-highest bid (minimum 0). Ties share winner status for XP; no real money.";
 labels=["0","25","50","75","100","125"];
 }else if(kind==="commons"){
 question="🐟 Common resources\nChoose how many fish to harvest: 0, 2 or 4. The lake can sustainably support 2 fish per player. Excess harvest harms everyone.";
 labels=["0","2","4"];
 }else if(kind==="ultimatum"){
 question="⚖️ Ultimatum game • strategy method\nChoose both your offer from 10 tokens and the minimum you would accept. Players are paired at closing; one randomly becomes proposer. Rejection leaves both with zero.";
 labels=["Offer 1 / accept ≥1","Offer 1 / accept ≥3","Offer 3 / accept ≥1","Offer 3 / accept ≥3","Offer 5 / accept ≥3","Offer 5 / accept ≥5"];
 }else if(kind==="trust"){
 question="🤝 Trust game • strategy method\nInvestor starts with 10 tokens. Transfer 0, 5 or 10; transfer triples. Choose also the fraction you would return as trustee. Roles are randomly assigned in pairs.";
 labels=["Send 0 / return 0%","Send 0 / return 50%","Send 5 / return 0%","Send 5 / return 50%","Send 10 / return 0%","Send 10 / return 50%"];
 }else if(kind==="forecast"){
 question="🔮 Simulated market forecast\nA fictional stock starts at $100. At closing a fair random shock changes its price by −5%, 0% or +5%. Predict the direction. This is a simulation, not a real market prediction.";
 labels=["Lower","Unchanged","Higher"];
 }else if(kind==="country"){
 await labRun(env,"INSERT OR IGNORE INTO countries(chat) VALUES(?)",chat);
 const c=await labFirst(env,"SELECT * FROM countries WHERE chat=?",chat);
 question="🏛️ Republic of Novara • Quarter "+(c.turn+1)+"\nGDP growth: "+c.growth.toFixed(1)+"% | Inflation: "+c.inflation.toFixed(1)+"%\nUnemployment: "+c.unemployment.toFixed(1)+"% | Debt/GDP: "+c.debt.toFixed(1)+"%\nChoose a policy. Outcomes follow a simplified illustrative model, not an economic forecast.";
 labels=["Raise rates","Increase public spending","Cut taxes","Hold policy"];
 }else return;
 const id=labId();
 await labRun(env,"INSERT INTO games(id,chat,thread,kind,question,options,answer,closes) VALUES(?,?,?,?,?,?,?,?)",id,chat,thread,kind,question,JSON.stringify({labels,explanation}),correct,scheduledClose??(labNow()+duration));
 const post=await labSend(env,msg,question+"\n⏳ "+(scheduledClose!==null?"6 days • Until Friday 15:30 Iran time":duration===600?"10 minutes":"24 hours"),labels.map((v,i)=>[v,"lab:v:"+id+":"+i]));
 await labExplainFA(env,msg,post,labLegacyFA(kind));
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
 if(opts.version===3){
 const settled=labSettleV3(g,opts,v);
 result+="\n"+settled.text;
 for(const x of settled.awards)award(x.uid,x.points);
 if(settled.delta)statements.push(env.LAB_DB.prepare("UPDATE countries SET turn=turn+1,growth=growth+?,inflation=MAX(0,inflation+?),unemployment=MAX(0,MIN(100,unemployment+?)),debt=MAX(0,debt+?) WHERE chat=? AND EXISTS(SELECT 1 FROM games WHERE id=? AND closed=0)").bind(...settled.delta,g.chat,g.id));
 }else{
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
 if(g.kind==="auction"&&v.length){
 const bids=[0,25,50,75,100,125], sorted=v.map(x=>bids[x.choice]).sort((a,b)=>b-a),top=sorted[0],price=sorted[1]??0;
 result+="\nHighest bid: "+top+" | Second price: "+price+" | Winner surplus: "+(100-price)+"\nTruthful bidding is weakly dominant in a standard second-price private-value auction.";
 for(const x of v)award(x.uid,bids[x.choice]===top?15:5);
 }
 if(g.kind==="commons"&&v.length){
 const total=v.reduce((n,x)=>n+2*x.choice,0),capacity=2*v.length,excess=Math.max(0,total-capacity);
 result+="\nHarvest: "+total+" | Sustainable capacity: "+capacity+" | Excess: "+excess+"\nIndividual payoff = fish harvested minus excess harvest per person. Shared resources can be overused.";
 for(const x of v)award(x.uid,Math.max(0,Math.round(5+2*x.choice-excess/v.length)));
 }
 if(["ultimatum","trust"].includes(g.kind)&&v.length){
 for(let i=v.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[v[i],v[j]]=[v[j],v[i]];}
 for(let i=0;i+1<v.length;i+=2){const a=v[i],b=v[i+1];let p,q;
 if(g.kind==="ultimatum"){const offers=[1,1,3,3,5,5],mins=[1,3,1,3,3,5],offer=offers[a.choice];q=offer>=mins[b.choice]?offer:0;p=q?10-q:0;}
 else{const transfer=Math.floor(a.choice/2)*5,returned=3*transfer*(b.choice%2)/2;p=10-transfer+returned;q=3*transfer-returned;}
 result+="\n"+a.name+": "+p+" tokens | "+b.name+": "+q+" tokens";award(a.uid,5+Math.round(p));award(b.uid,5+Math.round(q));}
 result+="\n"+(g.kind==="ultimatum"?"Fairness and rejection threats can shape bargaining.":"Trust and reciprocity can create gains from exchange.");
 }
 if(g.kind==="forecast"&&v.length){const a=crypto.getRandomValues(new Uint32Array(1))[0]%3;result+="\nSimulated outcome: "+opts.labels[a]+"\nRandom shocks cannot reliably be forecast without information.";for(const x of v)award(x.uid,x.choice===a?15:3);}
 if(g.kind==="country"&&v.length){
 const counts=[0,0,0,0];v.forEach(x=>counts[x.choice]++);const max=Math.max(...counts);const winners=counts.map((n,i)=>n===max?i:-1).filter(i=>i>=0);const policy=winners.length===1?winners[0]:3;
 const delta=[[-.5,-2,.6,.2],[1.2,1.1,-.8,2],[.7,.5,-.4,1.5],[.1,-.2,0,.2]][policy];
 statements.push(env.LAB_DB.prepare("UPDATE countries SET turn=turn+1,growth=growth+?,inflation=MAX(0,inflation+?),unemployment=MAX(0,unemployment+?),debt=MAX(0,debt+?) WHERE chat=? AND EXISTS(SELECT 1 FROM games WHERE id=? AND closed=0)").bind(...delta,g.chat,g.id));
 result+="\nPolicy: "+opts.labels[policy]+(winners.length>1?" (tie: hold policy)":"")+"\nIllustrative changes: growth "+delta[0]+", inflation "+delta[1]+", unemployment "+delta[2]+", debt "+delta[3]+" percentage points.";
 for(const x of v)award(x.uid,5);
 }
 }
 statements.push(env.LAB_DB.prepare("UPDATE games SET closed=1 WHERE id=? AND closed=0").bind(g.id));
 // Cron invocations are expected to be serialized; awards are idempotent.
 await env.LAB_DB.batch(statements);
 await labSend(env,labGameDestination({chat:{id:g.chat},message_thread_id:g.thread}),result.slice(0,3900));
 }
}
async function labAction(env,msg,user,action,edit=false){
 const chat=String(msg.chat.id),uid=String(user.id);
 if(action==="menu"||action==="games"){await labRepairWebhook(env).catch(e=>console.error("Webhook check failed",String(e)));}
 if(action==="menu"||action==="games")return labView(env,msg,action==="menu"?"🌐 Economy Lab\nRead. Play. Learn.":"🎮 Economy Lab • Games\nChoose a game to play.",(action==="menu"?LAB_MENU:LAB_GAMES).map(([label,key])=>[label,"lab:m:"+key]),edit);
 if(["quiz","beauty","public","prison","country","auction","commons","ultimatum","trust","forecast"].includes(action)){const dest=labGameDestination(msg);if(dest.message_thread_id!==msg.message_thread_id)await labSend(env,msg,"🎮 Opening the game in the dedicated Games topic: https://t.me/c/4291242337/4889").catch(()=>{});return labOpen(env,dest,user,action);}
 if(action==="news")return labView(env,msg,NEWS_TITLE,newsButtons(),edit);
 if(action.startsWith("news_"))return labNews(env,msg,action.slice(5),edit);
 if(action==="snapshot")return labSnapshot(env,msg,edit);
 if(action==="market")return labMarket(env,labGameDestination(msg),user);
 if(action==="daily")return labView(env,msg,"Weekly challenges: a new game every Saturday at approximately 15:30 Iran time; voting closes and results appear Friday at approximately 15:30 Iran time. An admin can enable with /dailyon or disable with /dailyoff. Games are posted in the dedicated Games topic.",LAB_HOME,edit);
 if(action==="wallet"||action==="profile"){
 await labPlayer(env,chat,user);
 const p=await labFirst(env,"SELECT * FROM players WHERE chat=? AND uid=?",chat,uid);
 const a=await labFirst(env,"SELECT COALESCE(SUM(points),0) AS xp,COUNT(*) AS rounds FROM awards WHERE chat=? AND uid=?",chat,uid);
 return labView(env,msg,"👤 "+p.name+"\nXP: "+a.xp+" | Scored rounds: "+a.rounds+"\nVirtual cash: $"+p.cash+"\nNo real money.",LAB_HOME,edit);
 }
 if(action==="rank"){
 const rows=await labAll(env,"SELECT p.name,SUM(a.points) AS xp FROM awards a JOIN players p ON p.chat=a.chat AND p.uid=a.uid WHERE a.chat=? AND a.created>=? GROUP BY a.uid ORDER BY xp DESC,a.uid LIMIT 10",chat,labNow()-7*86400);
 return labView(env,msg,"🏆 Last 7 days\n"+(rows.map((r,i)=>(i+1)+". "+r.name+" — "+r.xp+" XP").join("\n")||"No scores yet."),LAB_HOME,edit);
 }
}
async function labHandle(update,env){
 if(!env.LAB_DB)return false;
 const cb=update.callback_query;
 if(cb?.data?.startsWith("lab:")&&cb.message){
 const parts=cb.data.split(":");
 if(parts[1]==="t"){await labTrade(env,cb,parts[2],parts[3]);return true;}
 if(parts[1]==="v"){await labVote(env,cb,parts[2],Number(parts[3]));return true;}
 if(parts[1]==="m"){
 await labApi(env,"answerCallbackQuery",{callback_query_id:cb.id}).catch(e=>console.error("Callback acknowledgement failed",String(e)));
 try{await labAction(env,cb.message,cb.from,parts[2],true);}
 catch(e){console.error("Lab menu action failed",String(e));await labPanel(env,cb.message,"⚠️ This action failed. Please try again.",parts[2].startsWith("news_")?[["🔄 Retry","lab:m:"+parts[2]],["⬅️ News categories","lab:m:news"],...LAB_HOME]:[["🔄 Retry","lab:m:"+parts[2]],...LAB_HOME]).catch(()=>{});}return true;}
 return false;
 }
 const m=update.message;if(!m?.text||m.from?.is_bot||!m.from)return false;
 const daily=m.text.trim().match(/^\/(dailyon|dailyoff)(?:@[\w_]+)?$/i);
 if(daily){const member=await labApi(env,"getChatMember",{chat_id:m.chat.id,user_id:m.from.id});if(!["administrator","creator"].includes(member.status)){await labSend(env,m,"Only group admins can change the schedule.");return true;}await labRun(env,"INSERT INTO settings(chat,thread,enabled) VALUES(?,?,?) ON CONFLICT(chat) DO UPDATE SET thread=excluded.thread,enabled=excluded.enabled",String(m.chat.id),labGameDestination(m).message_thread_id??null,daily[1].toLowerCase()==="dailyon"?1:0);await labSend(env,m,"Weekly challenge setting saved. New games on Saturdays at approximately 15:30 Iran time; results on Fridays at approximately 15:30 Iran time.");return true;}
 const match=m.text.trim().match(/^\/(menu|econ|game|games|quiz|experiment|country|wallet|leaderboard|profile|news|snapshot|market|auction|commons|trust|ultimatum|forecast|daily)(?:@[\w_]+)?$/i);
 if(!match)return false;
 const map={econ:"menu",game:"games",experiment:"beauty",leaderboard:"rank"};
 const cmd=match[1].toLowerCase();await labAction(env,m,m.from,map[cmd]||cmd);return true;
}

const LAB_ASSETS={stock:100,bond:200,gold:150};
function labPrice(asset){const day=Math.floor(Date.now()/86400000);let hash=0;for(const c of asset)hash=(hash*31+c.charCodeAt(0))>>>0;return Math.max(1,Math.round(LAB_ASSETS[asset]*(1+0.15*Math.sin(day*0.41+hash))));}
async function labMarket(env,msg,user){
 const chat=String(msg.chat.id),uid=String(user.id);await labPlayer(env,chat,user);
 const p=await labFirst(env,"SELECT cash FROM players WHERE chat=? AND uid=?",chat,uid),h=await labAll(env,"SELECT asset,quantity FROM holdings WHERE chat=? AND uid=?",chat,uid);let value=p.cash,lines=["📈 Virtual Market","Simulated daily prices • no real money","Cash: $"+p.cash],buttons=[];
 for(const asset of Object.keys(LAB_ASSETS)){const price=labPrice(asset),qty=h.find(x=>x.asset===asset)?.quantity||0;value+=price*qty;lines.push(asset+": $"+price+" | owned: "+qty);buttons.push(["Buy "+asset+" ($"+price+")","lab:t:buy:"+asset],["Sell "+asset+" ($"+price+")","lab:t:sell:"+asset]);}
 lines.push("Net worth: $"+value,"Prices follow an illustrative deterministic cycle, not live markets.");return labSend(env,msg,lines.join("\n"),buttons);
}
async function labTrade(env,cb,side,asset){
 if(!["buy","sell"].includes(side)||!Object.hasOwn(LAB_ASSETS,asset))return;
 const chat=String(cb.message.chat.id),uid=String(cb.from.id);await labPlayer(env,chat,cb.from);
 try{const price=labPrice(asset);const r=await labRun(env,"INSERT OR IGNORE INTO lab_trades(id,chat,uid,asset,side,price,created) VALUES(?,?,?,?,?,?,?)",cb.id,chat,uid,asset,side,price,labNow());await labApi(env,"answerCallbackQuery",{callback_query_id:cb.id,text:r.meta.changes?"Trade completed at $"+price:"Already processed.",show_alert:true});}catch(e){await labApi(env,"answerCallbackQuery",{callback_query_id:cb.id,text:"Trade unavailable: check cash or holdings.",show_alert:true});}
}
async function labTick(env){
 await labRepairWebhook(env).catch(e=>console.error('Webhook check failed',String(e)));
 await labClose(env);
 const now=new Date();if(now.getUTCDay()!==6||now.getUTCHours()!==12)return;
 const day=now.toISOString().slice(0,10),settings=await labAll(env,"SELECT * FROM settings WHERE enabled=1");
 const kinds=["auction","commons","ultimatum","trust","country","beauty","public","prison"];const offset=Math.floor((Date.parse(day+"T00:00:00Z")-Date.parse("2026-12-19T00:00:00Z"))/86400000);if(offset<0||offset%7!==0)return;const index=2+Math.floor(offset/7);const kind=kinds[index%kinds.length];const closes=Date.parse(day+"T12:00:00Z")/1000+6*86400;
 for(const x of settings){const r=await labRun(env,"INSERT OR IGNORE INTO lab_daily(chat,day) VALUES(?,?)",x.chat,day);if(r.meta.changes)try{await labOpen(env,{chat:{id:x.chat},message_thread_id:x.thread},{id:0},kind,closes);}catch(e){console.error("Weekly challenge failed",String(e));}}
}

async function labRepairWebhook(env){
 const info=await labApi(env,"getWebhookInfo",{});
 if(!info.url||info.has_custom_certificate)return;
 const updates=info.allowed_updates;
 // An omitted or empty list uses Telegram's default, which includes callback_query.
 if(!Array.isArray(updates)||!updates.length||updates.includes("callback_query"))return;
 const payload={url:info.url,allowed_updates:[...new Set([...updates,"message","callback_query"])],drop_pending_updates:false};
 if(info.max_connections)payload.max_connections=info.max_connections;
 if(env.TELEGRAM_WEBHOOK_SECRET)payload.secret_token=env.TELEGRAM_WEBHOOK_SECRET;
 await labApi(env,"setWebhook",payload);
 console.log("Webhook callback_query delivery enabled");
}

const SNAP_ASSETS=[
 ["📈 S&P 500","^GSPC",2,""],["💻 Nasdaq 100","^NDX",0,""],["🏭 Dow Jones","^DJI",0,""],["💵 DXY","DX-Y.NYB",3,""],
 ["🛢️ Brent","BZ=F",2,"$"],["🥇 Gold futures","GC=F",0,"$"],["₿ Bitcoin","BTC-USD",2,"$"],["🔷 Ethereum","ETH-USD",2,"$"],
 ["💶 EUR/USD","EURUSD=X",5,""],["💷 GBP/USD","GBPUSD=X",5,""]
];
const snapNumber=(n,d)=>n.toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d});
function snapChange(n,d=2){const x=Number(n.toFixed(d));return (x>0?"+":"")+x.toFixed(d);}
async function snapFetch(url,format="json"){
 const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0","Accept":format==="json"?"application/json":"text/csv"},signal:AbortSignal.timeout(6500)});
 if(!r.ok)throw Error("Market source HTTP "+r.status);
 return format==="json"?r.json():r.text();
}
async function snapQuote(asset){
 const [label,symbol,decimals,prefix]=asset;
 for(const host of ["query1.finance.yahoo.com","query2.finance.yahoo.com"]){
 try{
 const j=await snapFetch("https://"+host+"/v8/finance/chart/"+encodeURIComponent(symbol)+"?range=1mo&interval=1d");
 const row=j.chart?.result?.[0],values=row?.indicators?.quote?.[0]?.close||[],times=row?.timestamp||[];
 const valid=values.map((v,i)=>({v,t:times[i]})).filter(x=>Number.isFinite(x.v)&&Number.isFinite(x.t));
 if(valid.length<2||valid.at(-2).v<=0)throw Error("Missing quotes");
 const last=valid.at(-1),prev=valid.at(-2),change=100*(last.v-prev.v)/prev.v;
 const date=new Date(last.t*1000).toISOString().slice(0,10);
 return label+": "+prefix+snapNumber(last.v,decimals)+" ("+snapChange(change)+"%) • "+date;
 }catch(e){console.warn("Snapshot quote unavailable",symbol,host,String(e));}
 }
 return label+": unavailable";
}
function snapTreasuryRows(csv){
 const lines=csv.trim().replace(/^\uFEFF/,"").split(/\r?\n/);
 const parse=line=>line.split(",").map(s=>s.trim().replace(/^"|"$/g,""));
 const header=parse(lines[0]||""),indexes=["2 Yr","5 Yr","10 Yr","30 Yr"].map(x=>header.indexOf(x)),di=header.indexOf("Date");
 if(di<0||indexes.some(x=>x<0))return [];
 const today=new Date().toISOString().slice(0,10);
 return lines.slice(1).map(line=>{
 const cells=parse(line),parts=(cells[di]||"").split("/");if(parts.length!==3)return null;
 const date=parts[2]+"-"+parts[0].padStart(2,"0")+"-"+parts[1].padStart(2,"0");
 const vals=indexes.map(i=>cells[i]&&cells[i]!=="N/A"?Number(cells[i]):NaN);
 return date<=today&&vals.every(Number.isFinite)?{date,vals}:null;
 }).filter(Boolean);
}
async function snapYields(){
 try{
 const year=new Date().getUTCFullYear(),get=async y=>snapTreasuryRows(await snapFetch("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/"+y+"/all?_format=csv&field_tdr_date_value="+y+"&type=daily_treasury_yield_curve","text"));
 let rows=await get(year);if(rows.length<2)rows=rows.concat(await get(year-1));
 rows=[...new Map(rows.map(x=>[x.date,x])).values()].sort((a,b)=>a.date.localeCompare(b.date));
 if(rows.length<2)throw Error("Missing yield observations");
 const last=rows.at(-1),prev=rows.at(-2);
 return ["Daily par yields • "+last.date,...["2-Year","5-Year","10-Year","30-Year"].map((x,i)=>"🔹 "+x+": "+last.vals[i].toFixed(2)+"% ("+snapChange((last.vals[i]-prev.vals[i])*100,0)+" bps)")];
 }catch(e){console.warn("Snapshot Treasury unavailable",String(e));return ["Treasury yields unavailable"];}
}
async function labSnapshot(env,msg,edit=false){
 const buttons=[["🔄 Refresh","lab:m:snapshot"],...LAB_HOME];
 const key=new Request("https://economy-lab.invalid/cache/market-snapshot-v1");
 let cached;try{cached=await caches.default.match(key);}catch{}
 if(cached)return labView(env,msg,await cached.text(),buttons,edit);
 const panel=await labLoading(env,msg,"📊 Fetching Market Snapshot…",edit);
 const [quotes,yields]=await Promise.all([Promise.all(SNAP_ASSETS.map(snapQuote)),snapYields()]);
 const text=["📊 Market Snapshot","","📊 Key Market Prices",...quotes.slice(0,8),"","🇺🇸 US Treasury Yields",...yields,"","💱 Currency Pairs",...quotes.slice(8),"","Yahoo Finance • US Treasury","Latest available daily observations; prices may be delayed or reflect an unfinished trading session."].join("\n");
 if(quotes.some(x=>!x.endsWith("unavailable"))||yields.length>1){try{await caches.default.put(key,new Response(text,{headers:{"Cache-Control":"public, max-age=60"}}));}catch{}}
 return labPanel(env,panel,text,buttons);
}

const NEWS_FEEDS=["https://feeds.marketwatch.com/marketwatch/topstories/","https://www.coindesk.com/arc/outboundfeeds/rss/","https://www.investing.com/rss/news.rss","https://www.investing.com/rss/news_25.rss","https://feeds.reuters.com/reuters/businessNews","https://feeds.reuters.com/reuters/globalmarketsNews","https://finance.yahoo.com/news/rssindex","https://feeds.finance.yahoo.com/rss/2.0/headline","https://www.ft.com/world?format=rss","https://www.ft.com/markets?format=rss","https://www.ft.com/global-economy?format=rss","https://news.google.com/rss/search?q=site:bloomberg.com+markets","https://news.google.com/rss/search?q=site:bloomberg.com+economy","https://wsj.com/xml/rss/3_7014.xml","https://wsj.com/xml/rss/3_7031.xml","https://news.google.com/rss/search?q=site:wsj.com+markets","https://news.google.com/rss/search?q=site:morningstar.com+stocks","https://news.google.com/rss/search?q=site:morningstar.com+fund","https://news.google.com/rss/search?q=site:barrons.com+markets","https://news.google.com/rss/search?q=site:economist.com+economy","https://www.forexfactory.com/news-feed"];

const NEWS_TITLE="📰 Economic News\nChoose a category to see recent stories and source links.";
const NEWS_CATS={
 macro:["🌍 Macroeconomy",/\b(inflation|cpi|ppi|gdp|econom(?:y|ic|ies)|recession|employment|unemployment|payrolls|pmi|retail sales|fiscal|budget|productivity|consumer confidence|growth|trade deficit)\b/i],
 banks:["🏦 Central Banks & Interest Rates",/\b(fed|federal reserve|ecb|central bank|bank of england|bank of japan|rate cut|rate hike|interest rates?|monetary policy|powell|lagarde|fomc|boj|boe)\b/i],
 markets:["📈 Financial Markets",/\b(stocks?|equities|shares|s&p|nasdaq|dow|markets?|bonds?|treasur(?:y|ies)|yields?|etfs?|forex|dollar|wall street|funds?|index|indices|investors?)\b/i],
 crypto:["₿ Crypto & Digital Assets",/\b(crypto\w*|bitcoin|ethereum|ether|stablecoins?|blockchain|digital assets?|tokenization|solana|xrp)\b/i],
 energy:["🛢️ Energy & Commodities",/\b(oil|brent|crude|opec|natural gas|energy|gold|silver|copper|commodit\w*|wheat|metals?|lng|petroleum)\b/i],
 corporate:["🤖 Corporate & Global Industry",/\b(earnings|corporate|companies|company|industry|industrial|mergers?|acquisition|ipo|semiconductors?|chipmakers?|nvidia|apple|tesla|microsoft|amazon|alphabet|meta|revenue|profits?|manufactur\w*|layoffs?|ceo)\b/i],
 geo:["⚠️ Geopolitics",/\b(tariffs?|sanctions?|trade war|trade deal|export controls?|supply chain|shipping|geopolitic\w*|war|conflict|ceasefire)\b/i]
};
function newsButtons(){return [...Object.entries(NEWS_CATS).map(([key,[label]])=>[label,"lab:m:news_"+key]),["⬅️ Back to main menu","lab:m:menu"]];}
function newsDecode(s){return String(s||"").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(m,x)=>{const k=x.toLowerCase();if(k[0]==="#"){const n=k[1]==="x"?parseInt(k.slice(2),16):parseInt(k.slice(1),10);return n>=0&&n<=0x10ffff?String.fromCodePoint(n):"";}return {amp:"&",lt:"<",gt:">",quot:'"',apos:"'",nbsp:" "}[k]||m;});}
function newsClean(s){return newsDecode(s).replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim();}
function newsTag(xml,tag){const m=xml.match(new RegExp("<"+tag+"(?:\\s[^>]*)?>([\\s\\S]*?)<\\/"+tag+">","i"));return m?m[1]:"";}
function newsParse(xml,feed){
 const items=xml.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi)||xml.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi)||[];
 const now=Date.now(),out=[];
 for(const item of items.slice(0,25)){
 const title=newsClean(newsTag(item,"title")),summary=newsClean(newsTag(item,"description")||newsTag(item,"summary")).slice(0,350);
 let link=newsDecode(newsTag(item,"link")).trim();if(!link){const m=item.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i);link=newsDecode(m?.[1]||"");}
 const time=Date.parse(newsClean(newsTag(item,"pubDate")||newsTag(item,"published")||newsTag(item,"updated")||newsTag(item,"dc:date")));
 if(!title||!Number.isFinite(time)||time>now+600000||now-time>48*3600000)continue;
 let u;try{u=new URL(link);}catch{continue;}if(!["http:","https:"].includes(u.protocol))continue;
 const google=u.hostname==="news.google.com";
 const source=google?(newsClean(newsTag(item,"source"))||"Google News"):u.hostname.replace(/^www\./,"");
 out.push({title,summary,link:u.href,time,source,google,feed});
 }
 return out;
}
async function newsFeed(url){
 try{const r=await fetch(url,{headers:{"User-Agent":"Mozilla/5.0","Accept":"application/rss+xml, application/atom+xml, application/xml, text/xml"},signal:AbortSignal.timeout(5500)});if(!r.ok)return [];return newsParse((await r.text()).slice(0,2000000),url);}
 catch(e){console.warn("News feed unavailable",new URL(url).hostname);return [];}
}
async function newsCollect(){
 const key=new Request("https://economy-lab.invalid/cache/news-rss-v1");try{const cached=await caches.default.match(key);if(cached)return await cached.json();}catch{}
 // Limit concurrent outgoing connections; stop after the existing feed list.
 const all=[];for(let i=0;i<NEWS_FEEDS.length;i+=6)all.push(...(await Promise.all(NEWS_FEEDS.slice(i,i+6).map(newsFeed))).flat());
 all.sort((a,b)=>b.time-a.time||Number(a.google)-Number(b.google));const seen=new Set(),items=[];
 for(const x of all){const k=x.title.toLowerCase().replace(/[^a-z0-9]+/g,"").slice(0,180);if(!k||seen.has(k))continue;seen.add(k);items.push(x);}
 if(items.length)try{await caches.default.put(key,new Response(JSON.stringify(items),{headers:{"Content-Type":"application/json","Cache-Control":"public, max-age=300"}}));}catch{}
 return items;
}
async function labNews(env,msg,category,edit=false){
 const config=NEWS_CATS[category];if(!config)return;
 const [label,pattern]=config;
 const waiting=await labLoading(env,msg,"🔎 Fetching "+label+" news…",edit);
 const all=await newsCollect(),now=Date.now();
 const matched=all.filter(x=>pattern.test(x.title+" "+x.summary)).filter(x=>category!=="geo"||/\b(econom\w*|trade|tariff|sanction|oil|energy|market|export|import|shipping|supply|price|invest)\b/i.test(x.title+" "+x.summary));
 const fresh=matched.filter(x=>now-x.time<=24*3600000);
 const selected=(fresh.length>=3?fresh:matched).slice(0,5);
 let text=label+"\nLatest published stories • "+(fresh.length>=3?"past 24 hours":"up to 48 hours")+"\n";
 if(!selected.length)text+="\nNo matching, date-verified stories were available from the feeds right now. Try another category.";
 else for(const [i,x] of selected.entries()){
 const stamp=new Date(x.time).toISOString().slice(0,16).replace("T"," ")+" UTC";
 text+="\n"+(i+1)+". "+x.title.slice(0,240)+"\n"+x.source+" • "+stamp+"\n"+(x.google?"Google News link: ":"")+x.link+"\n";
 }
 const entries=[["🔄 Refresh","lab:m:news_"+category],["⬅️ News categories","lab:m:news"],["🏠 Main menu","lab:m:menu"]];
 return labPanel(env,waiting,text.slice(0,3900),entries);
}


// Versioned rules: existing posted rounds retain their original contracts.
function labLegacyFA(kind){
 const map={
 quiz:"این یک سؤال چهارچوب اقتصاد است. گزینه‌ای را که درست می‌دانید انتخاب کنید؛ پس از ثبت پاسخ، توضیح علمی پاسخ را می‌بینید. هر نفر یک پاسخ دارد.",
 beauty:"عددی بین صفر و صد انتخاب کنید. بات میانگین عددهای همه را حساب می‌کند و دو سوم آن را هدف قرار می‌دهد. مثلاً اگر میانگین ۶۰ باشد، هدف ۴۰ است. باید حدس بزنید دیگران چه عددی انتخاب می‌کنند.",
 public:"هر نفر ۱۰ ژتون فرضی دارد و می‌تواند بخشی از آن را به صندوق مشترک بدهد. مبلغ صندوق دو برابر و بین همه تقسیم می‌شود؛ حتی کسانی که چیزی نداده‌اند. انتخاب شما بین منفعت شخصی و منفعت جمعی است.",
 prison:"شما با یک نفر دیگر جفت می‌شوید. اگر هر دو همکاری کنید، هر نفر ۳ ژتون می‌گیرد؛ اگر هر دو خیانت کنید، هر نفر ۱ ژتون. اگر یکی خیانت کند و دیگری همکاری، خائن ۵ و دیگری صفر می‌گیرد. باید رفتار طرف مقابل را پیش‌بینی کنید.",
 country:"شما به سیاست اقتصادی یک کشور فرضی رأی می‌دهید. افزایش نرخ بهره، افزایش مخارج دولت، کاهش مالیات یا ادامه سیاست فعلی را انتخاب کنید. نتیجه رأی جمعی روی تورم، بیکاری، رشد و بدهی کشور اثر می‌گذارد. مدل ساده و آموزشی است."
 };return map[kind]||"یک گزینه را انتخاب کنید. پاسخ‌ها تا پایان بازی مخفی هستند و سپس نتیجه اعلام می‌شود. هیچ پول واقعی در کار نیست.";
}
async function labExplainFA(env,msg,post,fa){
 const p={chat_id:msg.chat.id,text:"🇮🇷 راهنمای بازی\n\n"+fa+"\n\nتمام ژتون‌ها و امتیازها مجازی‌اند. برای شرکت روی دکمه پیام بازی بزنید.",reply_parameters:{message_id:post.message_id,allow_sending_without_reply:true}};
 if(msg.message_thread_id!=null)p.message_thread_id=msg.message_thread_id;
 try{await labApi(env,"sendMessage",p);}catch(e){console.error("Persian guide failed",String(e));}
}
const LAB_FORECASTS=[
 {question:"A company has a 40% chance of strong earnings. A positive signal occurs with probability 75% if earnings are strong and 25% otherwise. Given a positive signal, estimate the probability of strong earnings.",labels:["25%","40%","50%","67%","75%"],answer:3,why:"Bayes: 0.40×0.75 / (0.40×0.75+0.60×0.25) = 2/3.",fa:"فرض کنید احتمال گزارش سود قوی یک شرکت ۴۰٪ است. اگر سود واقعاً قوی باشد، احتمال مشاهده یک علامت مثبت ۷۵٪ و اگر قوی نباشد ۲۵٪ است. اکنون علامت مثبت دیده‌ایم. احتمال جدیدِ سود قوی را حدس بزنید. باید احتمال اولیه و کیفیت علامت را با هم در نظر بگیرید."},
 {question:"Two investments cost 100 tokens. A pays 140 with probability 50%, otherwise 80. B pays 115 for certain. Which choice has the higher expected net payoff?",labels:["Investment A","Investment B","Same expected payoff"],answer:1,why:"A expected net payoff = 10; B = 15. Risk preferences are a separate question.",fa:"دو سرمایه‌گذاری هر کدام ۱۰۰ ژتون هزینه دارند. گزینه A با احتمال برابر ۱۴۰ یا ۸۰ ژتون برمی‌گرداند. گزینه B قطعاً ۱۱۵ ژتون می‌دهد. کدام گزینه میانگین سود مورد انتظار بیشتری دارد؟ بحث ریسک‌پذیری جدا از محاسبه میانگین است."},
 {question:"Demand is Q = 100 − 2P. A seller can serve all demand at a constant marginal cost of 10. Which listed price maximizes profit?",labels:["15","25","30","40","50"],answer:2,why:"Profit = (P−10)(100−2P); its maximum is at P=30.",fa:"فروشنده‌ای دارید که اگر قیمت را P بگذارد، تعداد مشتری‌ها برابر ۱۰۰ منهای دو برابر قیمت است. هزینه تولید هر واحد ۱۰ ژتون است. قیمتی را انتخاب کنید که سود کل (درآمد منهای هزینه) بیشتری ایجاد کند. قیمت خیلی بالا مشتری کم و قیمت خیلی پایین سود هر فروش را کم می‌کند."}
];
const LAB_SHOCKS=[
 {name:"Energy supply shock",fa:"شوک عرضه انرژی: قیمت انرژی بالا رفته و هم‌زمان تولید تحت فشار است.",base:[-0.8,2,0.5,0.5]},
 {name:"Demand recession",fa:"رکود تقاضا: خانوارها کمتر خرج می‌کنند و بیکاری رو به افزایش است.",base:[-1.6,-1.2,1.3,1]},
 {name:"Demand boom",fa:"رونق تقاضا: اقتصاد سریع‌تر رشد کرده اما فشار تورمی ایجاد شده است.",base:[1.2,1.6,-0.6,0]},
 {name:"Debt financing shock",fa:"بحران تأمین مالی: هزینه استقراض بالا رفته و بودجه دولت تحت فشار است.",base:[-0.5,0.4,0.4,2.5]}
];
async function labGameV3(env,chat,kind){
 const mk=(question,labels,fa,extra={})=>({version:3,question,labels,fa,...extra});
 if(kind==="auction")return mk("🔨 First-price sealed-bid auction\nThe item is worth 100 tokens to each bidder. Highest bid wins and pays THEIR OWN bid. One winner is randomly selected among tied high bids. Winner earns value minus price; others earn 0. XP = 5 + nonnegative profit.",["0","10","20","30","40","50","60","70","80","90","100"],"همه برای یک کالا ارزش ۱۰۰ ژتونی در نظر می‌گیرند. مبلغ پیشنهادی خودتان را مخفیانه ثبت کنید. بالاترین پیشنهاد برنده می‌شود و دقیقاً همان مبلغی را می‌پردازد که خودش پیشنهاد داده. مثلاً اگر با پیشنهاد ۷۰ برنده شوید، ۳۰ ژتون سود می‌کنید. پیشنهاد بالاتر احتمال برد را زیاد ولی سود را کم می‌کند. در تساوی فقط یک نفر به قید قرعه برنده می‌شود. ۵ XP مشارکت به‌علاوه سود غیرمنفی دارید.",{values:[0,10,20,30,40,50,60,70,80,90,100],min:2});
 if(kind==="public")return mk("🤝 Public Goods • contribution dilemma\nEach player owns 10 tokens. Contribute 0, 2, 4, 6, 8 or 10. The shared pot is multiplied by 1.5 and split equally among everyone. Your payoff = unspent tokens + your share. XP = rounded payoff.",["0","2","4","6","8","10"],"هر نفر ۱۰ ژتون دارد و می‌تواند صفر تا ۱۰ ژتون به صندوق مشترک بدهد. بات صندوق را ۱٫۵ برابر می‌کند و بین همه، حتی کسانی که چیزی نداده‌اند، مساوی تقسیم می‌کند. مثلاً اگر ۴ نفر در مجموع ۲۰ ژتون بدهند، سهم هر نفر ۷٫۵ است. کسی که ۴ ژتون داده، ۶ ژتون برای خودش نگه داشته و در نهایت ۱۳٫۵ دارد. امتیاز بر اساس دریافتی واقعی بازی است.",{values:[0,2,4,6,8,10],min:2});
 if(kind==="commons")return mk("🐟 Fishery dilemma\nEach player has 10 tokens. Harvest 0–4 fish (2 tokens revenue each). Sustainable capacity is 2 fish/player. Everyone pays an equal environmental penalty of 3 tokens per excess fish, shared across all players. Payoff = 10 + revenue − penalty share. XP = rounded nonnegative payoff.",["0","1","2","3","4"],"فرض کنید همه از یک دریاچه ماهی می‌گیرند. هر ماهی ۲ ژتون درآمد دارد و هر نفر از ابتدا ۱۰ ژتون دارد. دریاچه برای هر نفر حداکثر دو ماهی ظرفیت پایدار دارد. اگر مجموع صید از ظرفیت بگذرد، به ازای هر ماهی اضافه ۳ ژتون خسارت ایجاد می‌شود که بین همه تقسیم می‌شود. پس زیاد صید کردن درآمد شخصی را زیاد می‌کند ولی به دیگران و خودتان آسیب می‌زند.",{values:[0,1,2,3,4],min:2});
 if(kind==="ultimatum"){
 const plans=[];for(const offer of [1,3,5])for(const min of [1,3,5])plans.push([offer,min]);
 return mk("⚖️ Ultimatum • strategy method\nChoose an offer from 10 tokens AND your minimum acceptable offer. Random pairs and roles at closing. If accepted, proposer keeps 10 − offer, responder gets offer; otherwise both get zero. Unpaired players receive participation XP only.",plans.map(x=>"Offer "+x[0]+" / accept ≥"+x[1]),"دو نفر باید ۱۰ ژتون را تقسیم کنند. یکی پیشنهاد می‌دهد و دیگری قبول یا رد می‌کند. مثلاً پیشنهاد ۳ یعنی طرف مقابل ۳ و پیشنهاددهنده ۷ ژتون می‌گیرد. اگر طرف مقابل حداقل ۵ بخواهد، پیشنهاد رد می‌شود و هر دو صفر می‌گیرند. چون نقش‌ها بعداً تصادفی مشخص می‌شوند، الان هم مبلغ پیشنهادی خودتان و هم حداقل مبلغی را که قبول می‌کنید انتخاب کنید.",{plans,min:2});
 }
 if(kind==="trust"){
 const plans=[];for(const transfer of [0,5,10])for(const pct of [0,25,50,75])plans.push([transfer,pct]);
 return mk("🤝 Trust game • strategy method\nInvestor has 10 tokens. Transfer 0, 5 or 10; the transfer triples. Trustee returns 0%, 25%, 50% or 75% of received tokens. Choose both decisions before random pairing and roles. Payoffs determine XP.",plans.map(x=>"Send "+x[0]+" / return "+x[1]+"%"),"یکی از دو بازیکن سرمایه‌گذار و دیگری دریافت‌کننده است. سرمایه‌گذار ۱۰ ژتون دارد؛ هر مقدار بفرستد سه برابر به طرف مقابل می‌رسد. مثلاً ارسال ۵ ژتون باعث می‌شود طرف مقابل ۱۵ ژتون بگیرد. اگر او ۵۰٪ را برگرداند، ۷٫۵ ژتون به سرمایه‌گذار می‌دهد. چون نقش‌ها بعداً مشخص می‌شوند، هم مقدار ارسال خودتان و هم درصدی را که در نقش دریافت‌کننده پس می‌دهید انتخاب کنید.",{plans,min:2});
 }
 if(kind==="forecast"){
 const f=LAB_FORECASTS[crypto.getRandomValues(new Uint32Array(1))[0]%LAB_FORECASTS.length];
 return mk("🔮 Economic decision challenge\n"+f.question,f.labels,f.fa,{correct:f.answer,why:f.why,min:1});
 }
 if(kind==="country"){
 await labRun(env,"INSERT OR IGNORE INTO countries(chat) VALUES(?)",chat);
 const c=await labFirst(env,"SELECT * FROM countries WHERE chat=?",chat);
 const shock=LAB_SHOCKS[c.turn%LAB_SHOCKS.length];
 return mk("🏛️ Republic of Novara • Quarter "+(c.turn+1)+"\nGDP growth: "+c.growth.toFixed(1)+"% | Inflation: "+c.inflation.toFixed(1)+"%\nUnemployment: "+c.unemployment.toFixed(1)+"% | Debt/GDP: "+c.debt.toFixed(1)+"%\nScenario: "+shock.name+"\nVote for a policy. Collective goal: growth near 3%, inflation near 2%, lower unemployment and sustainable debt. No policy solves everything. This is a toy model.",["Raise rates","Increase public spending","Cut taxes","Targeted fiscal consolidation","Hold policy"],shock.fa+"\nشما به عنوان دولت باید بین مهار تورم، کاهش بیکاری، رشد اقتصادی و کنترل بدهی تصمیم بگیرید. افزایش نرخ بهره معمولاً تقاضا را کم می‌کند؛ افزایش هزینه دولت می‌تواند اشتغال را تقویت کند ولی بدهی را بیشتر کند. گزینه منتخب جمع در مدل فرضی اجرا می‌شود و فصل بعد کشور از همان وضعیت ادامه می‌دهد. این مدل آموزشی است و پیش‌بینی واقعی نیست.",{shock:shock.base,min:1});
 }
 return null;
}
function labSettleV3(g,o,v){
 const awards=[],add=(x,p)=>awards.push({uid:x.uid,points:Math.max(0,Math.round(p))});
 const fmt=n=>Number(n.toFixed(2)).toString();
 let text="",delta;
 if(v.length<(o.min||1)){
 for(const x of v)add(x,5);
 return {text:"Not enough participants for this round. Participation XP only.",awards};
 }
 if(g.kind==="auction"){
 const top=Math.max(...v.map(x=>o.values[x.choice])),ties=v.filter(x=>o.values[x.choice]===top);
 const winner=ties[crypto.getRandomValues(new Uint32Array(1))[0]%ties.length],profit=100-top;
 text="Winning bidder: "+winner.name+"\nWinning bid and price: "+top+"\nWinner profit: "+profit+" tokens\nHigher bids improve the chance of winning but reduce profit if you win.";
 for(const x of v)add(x,5+(x.uid===winner.uid?profit:0));
 }else if(g.kind==="public"){
 const total=v.reduce((n,x)=>n+o.values[x.choice],0),share=1.5*total/v.length;
 text="Total contributed: "+total+" | Share per player: "+fmt(share)+"\n"+v.map(x=>x.name+": "+fmt(10-o.values[x.choice]+share)+" tokens").join("\n")+"\nFree-riding can benefit an individual while reducing the collective return.";
 for(const x of v)add(x,10-o.values[x.choice]+share);
 }else if(g.kind==="commons"){
 const total=v.reduce((n,x)=>n+o.values[x.choice],0),cap=2*v.length,penalty=3*Math.max(0,total-cap)/v.length;
 text="Harvest: "+total+" | Capacity: "+cap+"\nDamage per player: "+fmt(penalty)+" tokens\n"+v.map(x=>x.name+": "+fmt(10+2*o.values[x.choice]-penalty)+" tokens").join("\n")+"\nPrivate gains can create a shared environmental cost.";
 for(const x of v)add(x,10+2*o.values[x.choice]-penalty);
 }else if(g.kind==="ultimatum"||g.kind==="trust"){
 const paired=v.slice();for(let i=paired.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[paired[i],paired[j]]=[paired[j],paired[i]];}
 for(let i=0;i+1<paired.length;i+=2){const a=paired[i],b=paired[i+1];let p,q,detail;
 if(g.kind==="ultimatum"){const offer=o.plans[a.choice][0],min=o.plans[b.choice][1],ok=offer>=min;p=ok?10-offer:0;q=ok?offer:0;detail="offer "+offer+", minimum "+min+(ok?" — accepted":" — rejected");}
 else{const sent=o.plans[a.choice][0],pct=o.plans[b.choice][1],back=3*sent*pct/100;p=10-sent+back;q=3*sent-back;detail="sent "+sent+", returned "+fmt(back)+" ("+pct+"%)";}
 text+=(text?"\n":"")+a.name+" / "+b.name+": "+detail+"\nPayoffs: "+fmt(p)+" / "+fmt(q);add(a,5+p);add(b,5+q);}
 if(paired.length%2){const x=paired.at(-1);text+="\n"+x.name+": unpaired, +5 participation XP";add(x,5);}
 text+="\n"+(g.kind==="trust"?"Trust creates potential gains, but the trustee determines how they are shared.":"Rejecting an unfair offer sacrifices income and can affect bargaining incentives.");
 }else if(g.kind==="forecast"){
 text="Correct answer: "+o.labels[o.correct]+"\n"+o.why;for(const x of v)add(x,x.choice===o.correct?20:5);
 }else if(g.kind==="country"){
 const counts=o.labels.map((_,i)=>v.filter(x=>x.choice===i).length),max=Math.max(...counts),win=counts.map((n,i)=>n===max?i:-1).filter(i=>i>=0),policy=win.length===1?win[0]:4;
 const effects=[[-.7,-2.5,.7,.5],[1.6,1.2,-1.2,2.5],[1,.7,-.7,1.8],[-.6,-.5,.4,-2],[0,0,0,0]][policy];
 delta=effects.map((x,i)=>x+o.shock[i]);
 text="Selected policy: "+o.labels[policy]+(win.length>1?" (tie: hold policy)":"")+"\nVotes: "+counts.join(" / ")+"\nCombined shock and policy effects (percentage points):\nGrowth "+fmt(delta[0])+" | Inflation "+fmt(delta[1])+"\nUnemployment "+fmt(delta[2])+" | Debt/GDP "+fmt(delta[3])+"\nNext quarter starts from the updated country. These are illustrative assumptions, not estimated causal effects.";
 for(const x of v)add(x,5);
 }
 return {text,awards,delta};
}
