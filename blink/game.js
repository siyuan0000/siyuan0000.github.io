// One trusted browser arbitrates all actions. Views omit other players' secrets.
const Game=(()=>{
  // Cells use x + 10*y. Top corner cells touch the stations on x=0 and x=n.
  const col=p=>p%10, row=p=>Math.floor(p/10), dirs=[-1,1,10,-10];
  const lamps=n=>[20,20+n-1], names=['月台','日台'];
  const valid=(p,n)=>Number.isInteger(p)&&p>=0&&row(p)<3&&col(p)<n;
  const dist=(a,b)=>Math.abs(col(a)-col(b))+Math.abs(row(a)-row(b));
  // Eight headings clockwise from the top row. Range is the full board.
  const sector=Math.PI/3;
  const bearing=(a,b)=>Math.atan2(col(b)-col(a),row(b)-row(a));
  const facingTo=(a,b)=>(Math.round(bearing(a,b)/(Math.PI/4))+8)%8;
  const nights=4, duration=30000, windowMs=15000;
  // The same passability and sight tests drive host, touch routing and rendering.
  function path(from,to,n,trees=[]){
    if(!valid(to,n)||trees.includes(to))return [];
    const todo=[[from]],seen=new Set([from]);
    for(const route of todo){
      const here=route.at(-1);
      if(here===to)return route;
      for(const delta of [10,-10,-1,1]){
        const next=here+delta;
        if(!seen.has(next)&&valid(next,n)&&!trees.includes(next)){
          seen.add(next);todo.push([...route,next]);
        }
      }
    }
    return [];
  }
  function clear(from,to,trees=[]){
    const x=col(from),y=row(from),dx=col(to)-x,dy=row(to)-y;
    if(!dx&&!dy)return true;
    return !trees.some(k=>{
      const ax=col(k)-x,ay=row(k)-y;
      const u=Math.min(1,Math.max(0,(ax*dx+ay*dy)/(dx*dx+dy*dy)));
      return (ax-u*dx)**2+(ay-u*dy)**2<.46**2;
    });
  }
  const inView=(p,pos,trees=[],wide=false)=>p.pos===pos||
    (wide||Math.cos(bearing(p.pos,pos)-p.facing*Math.PI/4)>=Math.cos(sector)-1e-9)&&clear(p.pos,pos,trees);
  const awake=(p,t)=>p.alive&&p.opened&&t<p.closeAt;
  const sees=(s,p,q,t)=>awake(p,t)&&inView(p,q.pos,s.trees,p.wideUntil>t);
  const mutual=(a,b)=>!!(a?.opened&&b?.opened&&a.look===b.id&&b.look===a.id);
  const sample=a=>a[Math.floor(Math.random()*a.length)];
  const shuffle=arr=>{const a=arr.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
  const clean=(n,l=8)=>typeof n==='string'?Array.from(n.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069]/g,'').trim()).slice(0,l).join(''):'';
  const get=(s,id)=>s.players.find(p=>p.id===id);
  const living=s=>s.players.filter(p=>p.alive);
  const spies=s=>s.players.length<7?1:s.count||(s.players.length>=7?2:1);
  const fail=t=>{throw Error(t)};
  function create(){return {phase:'lobby',players:[],next:1,count:0,game:0,epoch:0}}
  function rename(s,id,raw){
    const name=clean(raw);
    if(!name)fail('请输入昵称');
    if(s.players.some(p=>p.id!==id&&p.name.toLowerCase()===name.toLowerCase()))fail('这个昵称已经有人用了');
    return name;
  }
  function add(s,n,bot=false){
    if(s.phase!=='lobby')fail('游戏进行中，请等房主回到大厅');
    if(s.players.length>=8)fail('房间已满');
    const name=rename(s,0,n),id=s.next++;
    const color=Array.from({length:8},(_,i)=>i).find(c=>!s.players.some(p=>p.color===c));
    s.players.push({id,name,color,online:true,bot});return id;
  }
  function lobby(s){
    s.players=s.players.map(({id,name,color,online,bot})=>({id,name,color,online,bot}));
    s.epoch++;s.phase='lobby';s.count=0;s.events=[];s.meeting=null;
  }
  function start(s,t=Date.now(),practice=''){
    if(!['lobby','end'].includes(s.phase))fail('游戏已开始');
    const n=s.players.length,k=spies(s);
    if(n<5||n>8||![1,2].includes(k))fail('需要 5–8 人和 1–2 名卧底');
    if(s.players.some(p=>!p.online))fail('请等掉线玩家重连或回大厅移除');
    const roles=shuffle(s.players);
    if(practice){
      const i=roles.findIndex(p=>p.id===1),j=practice==='spy'?0:n-1;
      [roles[i],roles[j]]=[roles[j],roles[i]];
    }
    Object.assign(s,{game:s.game+1,practice:!!practice,night:0,goal:k===2?n-1:2*(n-k)-1,lit:0,
      events:[],winner:'',why:'',message:'',reel:[],scenery:[]});
    for(const p of s.players)Object.assign(p,{spy:roles.indexOf(p)<k,alive:true,deadBy:'',steps:0,offlineAt:0});
    newNight(s,t);
  }
  function newNight(s,t){
    const n=s.players.length;
    s.night++;s.phase='night';s.epoch++;s.meeting=null;
    s.launch=t+(s.night===1&&!s.practice?5000:0);
    s.until=s.launch+duration;
    s.killAt=s.launch+(s.night===1?10000:4000);
    // Both outer lanes and both end columns remain clear.
    s.trees=shuffle(Array.from({length:n-2},(_,i)=>11+i)).slice(0,n>=7?3:2);
    s.scenery.push(s.trees);s.trail=[];s.frames=[];s.lastFrame=-Infinity;
    const slots=shuffle(Array.from({length:n},(_,i)=>i));
    for(const [i,p] of s.players.entries()){
      const pos=slots[i],goal=lamps(n)[pos<n/2?0:1];
      Object.assign(p,{pos,spawn:pos,goal,marked:!p.alive,opened:false,look:0,pin:0,since:0,closeAt:0,
        openAt:s.launch+duration-windowMs,moveAt:0,facing:pos<n/2?1:7,
        pattern:pattern(goal),progress:0,taskAt:0,boost:false,wideUntil:0,flash:null,
        ear:pattern(20),beat:0,earAt:0,notes:[],wave:null,waveAt:0,seen:0,
        nextAI:s.launch+(p.spy?5500:1000)+Math.random()*(p.spy?9300:14000)});
    }
  }
  function pattern(goal){
    if(goal===20)return Array.from({length:5},()=>Math.floor(Math.random()*4));
    // Each entry is the index of the next key. The label on key k is its rank.
    const order=shuffle([0,1,2,3,4,5]);
    if(order.every((k,i)=>k===i))order.reverse();
    return order;
  }
  function finish(s,winner,why){
    s.phase='end';s.winner=winner;s.why=why;s.epoch++;
  }
  function check(s){
    const live=living(s),bad=live.filter(p=>p.spy).length;
    if(!bad)finish(s,'good','所有卧底均已出局');
    else if(s.lit>=s.goal)finish(s,'good','星灯全部点亮，长夜结束');
    else if(bad>=live.length-bad)finish(s,'spy','卧底人数已不少于好人');
  }
  function release(s,p){
    const q=get(s,p.look);
    if(q?.look===p.id){q.since=0;q.look=0;q.pin=0}
    p.pin=p.look=p.since=0;
  }
  function eliminate(s,p,why){
    release(s,p);p.alive=p.opened=false;p.deadBy=why;p.progress=0;
  }
  function open(p,t){
    p.opened=true;p.closeAt=t+windowMs;p.nextAI=t+460;
  }
  // Match only facing pairs. Any movement restarts the two-second timer.
  function gaze(s,t){
    let dirty=false;
    const eyes=living(s).filter(p=>awake(p,t));
    const looks=p=>eyes.filter(q=>q!==p&&p.pos!==q.pos&&facingTo(p.pos,q.pos)===p.facing&&clear(p.pos,q.pos,s.trees))
      .sort((a,b)=>Number(b.id===p.pin)-Number(a.id===p.pin)||dist(p.pos,a.pos)-dist(p.pos,b.pos))[0]?.id||0;
    const next=new Map(eyes.map(p=>[p.id,looks(p)]));
    for(const p of eyes){
      const id=next.get(p.id),locked=id&&next.get(id)===p.id;
      if(p.look!==id){p.look=id;p.since=0;dirty=true}
      const since=locked?p.since||t:0;
      if(p.since!==since){p.since=since;dirty=true}
      if(since&&t-since>=1500&&!p.boost){
        p.boost=true;
        if(p.taskAt>t+400)p.taskAt=Math.max(t,p.taskAt-5000);
        else p.progress=Math.min(p.progress+2,p.pattern.length-1);
        dirty=true;
      }
    }
    return dirty;
  }
  function timers(s,t){
    let dirty=false;
    for(const p of living(s)){
      if(!p.closeAt&&t>=p.openAt){open(p,p.openAt);dirty=true}
      if(p.opened&&t>=p.closeAt){release(s,p);p.opened=false;p.progress=0;dirty=true}
      if(p.wideUntil&&t>=p.wideUntil){p.wideUntil=0;dirty=true}
      if(p.wave&&t>=p.wave.until){p.wave=null;dirty=true}
    }
    return gaze(s,t)||dirty;
  }
  const stamp=(s,t)=>Math.max(0,Math.floor((t-s.launch)/1000));
  const zone=(s,pos)=>col(pos)<s.players.length/2?'月侧':'日侧';
  function remember(p,line){p.notes=[line,...p.notes].slice(0,4)}
  // Compact private samples. Only the post-game highlight reel leaves the host.
  function frame(s,t,event=''){
    if(t<s.launch||(!event&&t-s.lastFrame<330))return;
    s.lastFrame=t;
    const state=s.players.map(p=>p.marked?-1:p.pos+p.facing*30+(!p.alive?480:p.opened?240:0));
    s.frames.push([s.night,stamp(s,t),...state,event]);
  }
  function wrap(s,t,reason){
    frame(s,t,reason);
    const a=s.frames;
    // Keep at most 36 samples per night, centered on the strike if there was one.
    const hit=a.findIndex(f=>f.at(-1));
    const start=Math.max(0,Math.min(a.length-36,hit-24));
    s.reel.push(...a.slice(start,start+36));
    if(start+36<a.length)s.reel.push(a.at(-1));
  }
  function meeting(s,p,t){
    const dead=s.players.filter(q=>!q.alive&&!q.marked);
    if(p&&!dead.some(q=>sees(s,p,q,t)))fail('视野内没有可报告的现场');
    const line=p?p.name+' 报警':'天亮';
    wrap(s,t,line);dead.forEach(q=>q.marked=true);
    s.phase='meeting';s.epoch++;
    s.meeting={reporter:p?.id||0,dead:dead.map(d=>d.id),t0:t,ballots:{}};
    s.until=t+(dead.length?60000:20000);
    s.events.push('第 '+s.night+' 夜 · '+line+(dead.length?'，'+dead.map(x=>x.name).join('、')+' 出局':'，平安夜'));
    for(const a of s.players){a.opened=false;a.look=0;a.nextAI=t+1800+Math.random()*3500}
  }
  function resolve(s,t){
    const votes={};
    for(const p of living(s)){
      const v=s.meeting.ballots[p.id];
      if(v&&get(s,v)?.alive)votes[v]=(votes[v]||0)+1;
    }
    const out=living(s).find(p=>votes[p.id]>living(s).length/2);
    s.message=out?out.name+' 被多数票放逐':'无人过半，本次不放逐';
    if(out)eliminate(s,out,'投票放逐');
    s.events.push(s.message);
    s.meeting=null;check(s);
    if(s.phase==='end')return;
    if(s.night>=nights)finish(s,'spy','四夜已过，卧底仍在，星灯未满');
    else newNight(s,t);
  }
  function act(s,id,m,t=Date.now()){
    const p=get(s,id);
    if(!p?.online||!m||m.epoch!==s.epoch)return false;
    const a=m.action;
    if(s.phase==='lobby'){
      if(a!=='rename'||typeof m.name!=='string')return false;
      p.name=rename(s,id,m.name);return true;
    }
    if(!p.alive||s.phase==='end'||t>=s.until)return false;
    if(s.phase==='meeting'){
      const v=s.meeting.ballots;
      if(a!=='vote'||Object.hasOwn(v,id)||m.target===id||!(m.target===0||get(s,m.target)?.alive))return false;
      v[id]=m.target;
      if(living(s).every(q=>Object.hasOwn(v,q.id)))resolve(s,t);
      return true;
    }
    if(s.phase!=='night')return false;
    const dirty=timers(s,t);
    if(a==='schedule'&&!p.closeAt){
      const latest=s.until-windowMs;
      p.openAt=p.openAt<latest?latest:Math.min(latest,Math.max(t,s.launch)+5000);
      return true;
    }
    if(a==='open'&&!p.closeAt&&t>=s.launch){open(p,t);gaze(s,t);return true}
    if(!p.opened&&a==='listen'&&t>=p.earAt&&Number.isInteger(m.key)&&m.key>=0&&m.key<4){
      p.beat=m.key===p.ear[p.beat]?p.beat+1:0;p.earAt=t+150;
      if(p.beat===p.ear.length){
        const sounds=['月侧','日侧'].map(side=>new Set(s.trail.filter(e=>e.id!==id&&e.time>t-6000&&zone(s,e.pos)===side).map(e=>e.id)).size);
        remember(p,stamp(s,t)+' 秒 · 近 6 秒脚步　月侧 '+sounds[0]+' 人 / 日侧 '+sounds[1]+' 人');
        p.ear=pattern(20);p.beat=0;p.earAt=t+1200;
      }
      return true;
    }
    if(!awake(p,t))return dirty;
    const q=get(s,m.target);
    if(a==='report'){meeting(s,p,t);return true}
    if(a==='step'){
      if(t<p.moveAt||!dirs.includes(m.dir)||!valid(p.pos+m.dir,s.players.length)||s.trees.includes(p.pos+m.dir))return dirty;
      release(s,p);p.pos+=m.dir;p.moveAt=t+260;p.progress=0;
      s.trail.push({id,pos:p.pos,time:t});
    }else if(a==='turn'){
      if(!Number.isInteger(m.dir)||m.dir<0||m.dir>7||p.facing===m.dir)return dirty;
      release(s,p);p.facing=m.dir;
    }else if(a==='wave'||a==='look'){
      if(!q?.alive||q===p||!sees(s,p,q,t)||p.pos===q.pos)return dirty;
      if(a==='wave'&&t<p.waveAt)return dirty;
      if(p.look!==q.id)release(s,p);
      p.pin=q.id;p.facing=facingTo(p.pos,q.pos);
      if(a==='wave'){
        p.waveAt=t+3500;
        if(awake(q,t))q.wave={id,dir:facingTo(q.pos,p.pos),until:t+3500};
      }
    }else if(a==='strike'){
      if(!p.spy||t<s.killAt||!q?.alive||q===p||q.spy||!sees(s,p,q,t))return dirty;
      const locked=mutual(p,q)&&p.since&&t-p.since>=2000;
      if(!locked&&dist(p.pos,q.pos)>1)return dirty;
      for(const w of living(s)){
        if(w===q||!sees(s,w,p,t)||!sees(s,w,q,t)||dist(w.pos,p.pos)>3)continue;
        w.flash={from:p.pos,to:q.pos,until:t+1200};
        if(!w.spy)w.seen=p.id;
      }
      const line=p.name+(locked?' 对视淘汰 ':' 近身淘汰 ')+q.name;
      s.events.push('第 '+s.night+' 夜 · '+stamp(s,t)+' 秒 · '+line);
      eliminate(s,q,'夜间遇袭');s.killAt=s.until;
      frame(s,t,line);check(s);
    }else if(a==='record'){
      if(p.spy||!q?.alive||q===p||!sees(s,p,q,t))return dirty;
      remember(p,stamp(s,t)+' 秒 · 目击 '+q.name+' 在'+zone(s,q.pos)+(q.opened?'睁眼':'闭眼'));
    }else if(a==='pulse'){
      if(p.pos!==p.goal||t<p.taskAt||!Number.isInteger(m.key)||m.key<0||m.key>=(p.goal===20?4:6))return dirty;
      if(m.key!==p.pattern[p.progress]){p.progress=0;p.taskAt=t+420;return true}
      p.taskAt=t+180;p.progress++;
      if(p.progress===p.pattern.length){
        if(!p.spy){p.steps++;s.lit++}
        p.progress=0;p.taskAt=t+8500;
        if(p.goal===20){
          const at=Math.max(s.launch,t-6000),entry=sample(s.players.filter(o=>o!==p&&!o.marked));
          if(entry){
            const old=s.trail.findLast(e=>e.id===entry.id&&e.time<=at);
            remember(p,stamp(s,at)+' 秒 · 月台回声　'+entry.name+' 在'+zone(s,old?.pos??entry.spawn));
          }
        }else{
          p.wideUntil=t+3000;
          remember(p,stamp(s,t)+' 秒 · 日台亮起，环视 3 秒');
        }
        p.goal=lamps(s.players.length).find(k=>k!==p.pos);p.pattern=pattern(p.goal);
        check(s);
      }
    }else return dirty;
    if(s.phase==='end')wrap(s,t,s.why);else gaze(s,t);
    return true;
  }
  function tick(s,t=Date.now()){
    if(!['night','meeting'].includes(s.phase))return false;
    if(s.until<=t){
      if(s.phase==='meeting')resolve(s,t);else meeting(s,null,s.until);
      return true;
    }
    let dirty=false;
    for(const p of living(s)){
      if(!p.online){
        if(!p.offlineAt)p.offlineAt=t;
        if(t-p.offlineAt>=35000){
          eliminate(s,p,'离线超时');s.events.push(p.name+' 离线超时');dirty=true;
          const night=s.phase==='night';
          check(s);
          if(s.phase==='end'){if(night)wrap(s,t,s.why);return true}
        }
      }else p.offlineAt=0;
    }
    if(s.phase==='night'){
      if(t<s.launch)return dirty;
      dirty=timers(s,t)||dirty;frame(s,t);
    }
    if(s.practice){
      const phase=s.phase;
      for(const b of living(s).filter(q=>q.bot)){
        if(s.phase!==phase)break;
        if(b.alive&&b.nextAI<=t){ai(s,b,t);dirty=true}
      }
    }
    return dirty;
  }
  function ai(s,b,t){
    const send=(action,extra={})=>act(s,b.id,{action,epoch:s.epoch,...extra},t);
    const others=living(s).filter(x=>x!==b);
    b.nextAI=t+450+Math.random()*380;
    if(s.phase==='meeting'){
      const witnesses=others.filter(o=>o.bot&&o.seen&&get(s,o.seen)?.alive&&o.seen!==b.id);
      const suspect=b.seen||(witnesses.length&&Math.random()<.65?sample(witnesses).seen:0);
      b.nextAI=t+65000;
      send('vote',{target:b.spy?sample(others.filter(x=>!x.spy))?.id||0:suspect});
      return;
    }
    if(!b.opened){if(!b.closeAt)send('open');else b.nextAI=s.until;return}
    if(!b.spy&&s.players.some(p=>!p.alive&&!p.marked&&sees(s,b,p,t))&&Math.random()<.55){send('report');return}
    const visible=others.filter(o=>sees(s,b,o,t));
    const step=pos=>send('step',{dir:path(b.pos,pos,s.players.length,s.trees)[1]-b.pos});
    if(b.wave&&get(s,b.wave.id)?.alive&&b.facing!==b.wave.dir&&Math.random()<.75){
      send('turn',{dir:b.wave.dir});return;
    }
    if(b.spy&&s.killAt<s.until){
      const targets=visible.filter(x=>!x.spy).sort((x,y)=>dist(b.pos,x.pos)-dist(b.pos,y.pos));
      const target=targets.find(x=>mutual(b,x))||targets[0];
      if(!target){
        if(Math.random()<.65)send('turn',{dir:(b.facing+2)%8});
        else if(b.pos!==b.goal)step(b.goal);
        return;
      }
      const gap=dist(b.pos,target.pos);
      if(t>=s.killAt&&(gap<=1||mutual(b,target)&&t-b.since>=2000))send('strike',{target:target.id});
      else if(!b.since&&target.opened&&b.waveAt<=t&&gap>1)send('wave',{target:target.id});
      else if(gap>1&&!b.since&&b.waveAt-t<2400)step(target.pos);
    }else if(b.since&&t-b.since<1550&&!b.boost)return;
    else if(!b.progress&&Math.random()<.16){
      if(visible.length)send('wave',{target:sample(visible).id});
      else send('turn',{dir:(b.facing+2)%8});
    }else if(b.pos!==b.goal)step(b.goal);
    else if(t>=b.taskAt)send('pulse',{key:b.pattern[b.progress]});
    else if(!b.progress&&Math.random()<.4)send('turn',{dir:(b.facing+2)%8});
  }
  function viewFor(s,id,t=Date.now()){
    const p=get(s,id),night=s.phase==='night',end=s.phase==='end',m=s.meeting;
    const see=night&&awake(p,t),overview=night&&!p.alive;
    const v={me:id,phase:s.phase,epoch:s.epoch,now:t,count:s.count,spies:spies(s),game:s.game,practice:s.practice};
    v.players=s.players.map(q=>{
      const pub={id:q.id,name:q.name,color:q.color,bot:q.bot,online:q.online};
      if(s.phase==='lobby')return pub;
      const visible=night&&!q.marked&&(overview||p===q||sees(s,p,q,t));
      if(visible){
        const watched=awake(q,t)&&get(s,q.look);
        Object.assign(pub,{pos:q.pos,facing:awake(q,t)||q===p?q.facing:undefined,
          look:watched&&awake(watched,t)&&(overview||sees(s,p,watched,t))?q.look:0,
          opened:awake(q,t),body:!q.alive});
      }
      if(!night||visible||p===q)pub.alive=q.alive;
      if(end||q===p||p.spy&&q.spy)pub.spy=q.spy;
      if(end)Object.assign(pub,{steps:q.steps,deadBy:q.deadBy});
      if(m)pub.voted=Object.hasOwn(m.ballots,q.id);
      return pub;
    });
    if(s.phase==='lobby')return v;
    Object.assign(v,{lit:s.lit,goal:s.goal,launch:s.launch,until:s.until,opened:see,alive:p.alive,spy:p.spy,
      night:s.night,overview,trees:s.trees,notes:p.notes});
    if(see&&p.flash?.until>t&&inView(p,p.flash.from,s.trees,p.wideUntil>t)&&inView(p,p.flash.to,s.trees,p.wideUntil>t))v.flash=p.flash;
    if(night&&p.alive){
      Object.assign(v,{openAt:p.openAt,scheduled:p.openAt<s.until-windowMs,closeAt:p.closeAt,station:p.goal,steps:p.steps,
        pattern:(see?p.pattern:p.ear).slice(),progress:see?p.progress:p.beat,
        taskAt:see?p.taskAt:p.earAt,boost:p.boost,wide:p.wideUntil>t,wideUntil:p.wideUntil,
        since:see?p.since:0,waveAt:p.waveAt,wave:see?p.wave:null});
      if(p.spy)v.killAt=s.killAt;
    }
    if(m)Object.assign(v,{reporter:m.reporter,dead:m.dead,myVote:m.ballots[id]});
    if(night&&t<s.launch+4000)v.message=s.message;
    if(end)Object.assign(v,{winner:s.winner,why:s.why,events:s.events,reel:s.reel,scenery:s.scenery});
    return v;
  }
  return {create,add,start,act,tick,viewFor,lobby,get,col,row,valid,path,dist,sector,inView,facingTo,spies,clean,lamps,names,mutual,nights};
})();
