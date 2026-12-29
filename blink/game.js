// One trusted browser arbitrates all actions. Views omit other players' secrets.
const Game=(()=>{
  // Cells use x + 10*y. Top corner cells touch the stations on x=0 and x=n.
  const col=p=>p%10, row=p=>Math.floor(p/10), dirs=[-1,1,10,-10];
  const lamps=n=>[20,20+n-1], names=['月台','日台'];
  const valid=(p,n)=>Number.isInteger(p)&&p>=0&&row(p)<3&&col(p)<n;
  const dist=(a,b)=>Math.abs(col(a)-col(b))+Math.abs(row(a)-row(b));
  const dir=(a,b)=>row(a)!==row(b)?10*Math.sign(row(b)-row(a)):Math.sign(col(b)-col(a));
  // Eight headings clockwise from the top row. Range is the full board.
  const sector=Math.PI/3;
  const bearing=(a,b)=>Math.atan2(col(b)-col(a),row(b)-row(a));
  const facingTo=(a,b)=>(Math.round(bearing(a,b)/(Math.PI/4))+8)%8;
  const inView=(p,pos)=>p.pos===pos||Math.cos(bearing(p.pos,pos)-p.facing*Math.PI/4)>=Math.cos(sector)-1e-9;
  const sees=(p,q)=>p.alive&&p.opened&&inView(p,q.pos);
  function release(s,p){
    const q=get(s,p.look);
    if(q?.look===p.id)q.since=0;
    p.look=0;p.since=0;
  }
  function checkLooks(s){
    for(const a of s.players)if(a.look&&!sees(a,get(s,a.look)))release(s,a);
  }
  const sample=a=>a[Math.floor(Math.random()*a.length)];
  const shuffle=arr=>{const a=arr.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
  const clean=(n,l=8)=>typeof n==='string'?Array.from(n.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069]/g,'').trim()).slice(0,l).join(''):'';
  const get=(s,id)=>s.players.find(p=>p.id===id);
  const living=s=>s.players.filter(p=>p.alive);
  const spies=s=>s.count||(s.players.length>=7?2:1);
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
    s.epoch++;s.phase='lobby';s.count=0;s.chat=[];s.events=[];s.meeting=null;
  }
  function start(s,t=Date.now(),practice=''){
    if(!['lobby','end'].includes(s.phase))fail('游戏已开始');
    const n=s.players.length,k=spies(s);
    if(n<5||n>8||k<1||k>2||k*2>=n)fail('需要 5–8 人和 1–2 名卧底');
    if(s.players.some(p=>!p.online))fail('请等掉线玩家重连或回大厅移除');
    const order=shuffle(s.players),roles=shuffle(s.players);
    if(practice){
      const i=roles.findIndex(p=>p.id===1),j=practice==='spy'?0:n-1;
      [roles[i],roles[j]]=[roles[j],roles[i]];
    }
    const launch=t+(practice?0:7000);
    Object.assign(s,{game:s.game+1,epoch:s.epoch+1,phase:'night',practice:!!practice,
      launch,until:launch+150000,goal:3*(n-k),lit:0,chat:[],meeting:null,events:[],winner:'',why:'',message:'',meetings:0});
    for(const [i,p] of order.entries()){
      const spy=roles.indexOf(p)<k,pos=i,goal=lamps(n)[i<n/2?0:1];
      Object.assign(p,{spy,pos,alive:true,opened:false,look:0,marked:false,deadBy:'',steps:0,
        moveAt:0,facing:i<n/2?1:7,killAt:launch+6500,taskAt:0,goal,
        pattern:pattern(goal),progress:0,boost:false,since:0,flash:null,offlineAt:0,nextAI:launch+1100+Math.random()*6500,seen:0});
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
  function check(s,t){
    const live=living(s),bad=live.filter(p=>p.spy).length;
    if(!bad)finish(s,'good','所有卧底均已出局');
    else if(s.lit>=s.goal)finish(s,'good','星灯全部点亮，长夜结束');
    else if(bad>=live.length-bad)finish(s,'spy','卧底人数已不少于好人');
    else if(s.phase==='night'&&t>=s.until)finish(s,'spy','长夜结束前没能点亮全部星灯');
  }
  function eliminate(s,p,why){
    p.alive=false;p.deadBy=why;p.look=0;p.progress=0;
    for(const a of s.players)if(a.look===p.id)a.look=0;
  }
  const mutual=(a,b)=>a.look===b.id&&b.look===a.id&&sees(a,b)&&sees(b,a);
  function meeting(s,p,t){
    const dead=s.players.filter(q=>!q.alive&&!q.marked);
    if(!dead.some(q=>sees(p,q)))fail('视野内没有可报告的现场');
    dead.forEach(q=>q.marked=true);
    s.phase='meeting';s.epoch++;s.meetings++;
    s.meeting={reporter:p.id,dead:dead.map(d=>d.id),remaining:s.until-t,t0:t,ballots:{}};
    s.chat=[];s.until=t+45000;
    s.events.push(p.name+' 报警，发现 '+dead.map(x=>x.name).join('、'));
    for(const a of s.players){a.look=0;a.nextAI=t+2400+Math.random()*5800}
  }
  function resolve(s,t){
    const m=s.meeting, votes={};
    for(const p of living(s)){
      const v=m.ballots[p.id];
      if(v&&get(s,v)?.alive)votes[v]=(votes[v]||0)+1;
    }
    const out=living(s).find(p=>votes[p.id]>living(s).length/2);
    s.message=out?out.name+' 被多数票放逐':'无人过半，本次不放逐';
    if(out)eliminate(s,out,'投票放逐');
    s.events.push(s.message);
    for(const p of s.players){
      p.marked=!p.alive;p.seen=0;p.since=0;p.nextAI=t+1600+Math.random()*2800;
      for(const key of ['killAt','moveAt','taskAt'])p[key]=Math.max(t,p[key]+t-m.t0);
      p.killAt=Math.max(p.killAt,t+3400);
    }
    s.meeting=null;s.phase='night';s.epoch++;s.until=t+m.remaining;s.noticeUntil=t+5500;
    check(s,t);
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
      if(a==='chat'){
        const text=clean(m.text,90);if(!text)return false;
        if(s.chat.filter(x=>x.id===id&&t-x.t<1200).length>=2)fail('发言太快啦');
        s.chat.push({id,text,t});s.chat=s.chat.slice(-45);return true;
      }
      if(a!=='vote'||Object.hasOwn(v,id)||m.target===id||!(m.target===0||get(s,m.target)?.alive))return false;
      v[id]=m.target;
      if(living(s).every(q=>Object.hasOwn(v,q.id)))resolve(s,t);
      return true;
    }
    if(s.phase!=='night'||t<s.launch)return false;
    if(a==='open'){
      if(p.opened)return false;
      p.opened=true;return true;
    }
    if(!p.opened)return false;
    const q=get(s,m.target);
    if(a==='report'){meeting(s,p,t);return true}
    if(a==='step'){
      if(t<p.moveAt||!dirs.includes(m.dir)||!valid(p.pos+m.dir,s.players.length))return false;
      release(s,p);
      p.pos+=m.dir;p.moveAt=t+260;p.progress=0;
      checkLooks(s);
    }else if(a==='turn'){
      if(!Number.isInteger(m.dir)||m.dir<0||m.dir>7||p.facing===m.dir)return false;
      release(s,p);p.facing=m.dir;
    }else if(a==='look'){
      if(!q?.alive||q===p||!sees(p,q))return false;
      const cancel=p.look===q.id;
      release(s,p);
      if(!cancel){
        if(q.pos!==p.pos)p.facing=facingTo(p.pos,q.pos);
        p.look=q.id;
      }
    }else if(a==='strike'){
      if(!p.spy||t<p.killAt||!q?.alive||q===p||q.spy||!sees(p,q))return false;
      const locked=mutual(p,q);
      if(!locked&&dist(p.pos,q.pos)>1)fail('需要相邻或双方对视');
      for(const w of living(s)){
        if(w===q||!sees(w,p)||!sees(w,q)||dist(w.pos,p.pos)>3)continue;
        w.flash={from:p.pos,to:q.pos,until:t+1200};
        if(!w.spy)w.seen=p.id;
      }
      s.events.push(p.name+(locked?' 对视淘汰 ':' 近身淘汰 ')+q.name);
      eliminate(s,q,'夜间遇袭');p.killAt=t+(spies(s)===2?23500:15700);p.look=0;
      check(s,t);
    }else if(a==='pulse'){
      if(p.spy||p.pos!==p.goal||t<p.taskAt||!Number.isInteger(m.key)||m.key<0||m.key>=(p.goal===20?4:6))return false;
      if(m.key!==p.pattern[p.progress]){p.progress=0;p.taskAt=t+500;return true}
      p.taskAt=t+380;p.progress++;
      if(p.progress===p.pattern.length){
        p.steps++;s.lit++;p.progress=0;
        p.goal=lamps(s.players.length).find(k=>k!==p.pos);p.pattern=pattern(p.goal);p.taskAt=t+17000;p.boost=false;p.since=0;
        check(s,t);
      }
    }else return false;
    return true;
  }
  function tick(s,t=Date.now()){
    if(!['night','meeting'].includes(s.phase))return false;
    if(s.until<=t){
      if(s.phase==='meeting')resolve(s,t);else check(s,t);
      return true;
    }
    let dirty=false;
    for(const p of living(s)){
      if(!p.online){
        if(!p.offlineAt)p.offlineAt=t;
        if(t-p.offlineAt>=35000){
          eliminate(s,p,'离线超时');s.events.push(p.name+' 离线超时');check(s,t);dirty=true;
          if(s.phase==='end')return true;
        }
      }else p.offlineAt=0;
    }
    if(s.phase==='night'){
      for(const p of living(s)){
        if(!p.opened||p.spy||p.boost||t>=p.taskAt)continue;
        const q=get(s,p.look);
        if(!q||!mutual(p,q)){p.since=0;continue}
        if(!p.since)p.since=t;
        if(t-p.since>=1500){p.taskAt=Math.max(t,p.taskAt-8000);p.boost=true;dirty=true}
      }
    }
    if(s.practice&&t>=s.launch){
      for(const b of living(s).filter(q=>q.bot)){
        if(b.alive&&b.nextAI<=t&&s.phase!=='end'){ai(s,b,t);dirty=true}
      }
    }
    return dirty;
  }
  function ai(s,b,t){
    const send=(action,extra={})=>act(s,b.id,{action,epoch:s.epoch,...extra},t);
    const others=living(s).filter(x=>x!==b);
    b.nextAI=t+900+Math.random()*1100;
    if(s.phase==='meeting'){
      if(!s.chat.some(c=>c.id===b.id)){
        const msg=!b.opened?'我当时还没睁眼。':b.seen?'我看见 '+get(s,b.seen).name+' 在现场动手了。':
          b.spy?'我在赶路，没看清是谁。':'我修了 '+b.steps+' 盏灯，没看到凶手。';
        send('chat',{text:msg});b.nextAI=t+4600+Math.random()*4200;
      }else{
        const accused=others.find(o=>s.chat.some(c=>c.id!==o.id&&c.text==='我看见 '+o.name+' 在现场动手了。'));
        b.nextAI=t+50000;
        send('vote',{target:b.spy?sample(others.filter(x=>!x.spy))?.id||0:b.seen||(accused&&Math.random()<.65?accused.id:0)});
      }
      return;
    }
    if(!b.opened){send('open');return}
    if(!b.spy&&s.players.some(p=>!p.alive&&!p.marked&&sees(b,p))&&Math.random()<.55){send('report');return}
    const visible=others.filter(o=>sees(b,o));
    if(b.spy){
      const targets=visible.filter(x=>!x.spy).sort((x,y)=>dist(b.pos,x.pos)-dist(b.pos,y.pos));
      const target=targets.find(x=>mutual(b,x))||targets[0];
      if(!target){
        send('turn',{dir:(b.facing+2)%8});b.nextAI=t+550;return;
      }
      const gap=dist(b.pos,target.pos);
      if(t>=b.killAt&&(gap<=1||mutual(b,target)))send('strike',{target:target.id});
      else if(gap>1&&(!b.look||t>=b.killAt)&&Math.random()<.84){
        send('step',{dir:dir(b.pos,target.pos)});b.nextAI=t+475;
      }else if(!b.look)send('look',{target:target.id});
      else if(Math.random()<.3)send('turn',{dir:(b.facing+1)%8});
    }else if(!b.progress&&Math.random()<.18){
      if(visible.length&&Math.random()<.55)send('look',{target:(visible.find(o=>o.look===b.id)||sample(visible)).id});
      else send('turn',{dir:(b.facing+2)%8});
    }else if(b.pos!==b.goal)send('step',{dir:dir(b.pos,b.goal)});
    else if(t>=b.taskAt)send('pulse',{key:b.pattern[b.progress]});
  }
  function viewFor(s,id,t=Date.now()){
    const p=get(s,id), night=s.phase==='night',end=s.phase==='end', m=s.meeting;
    const see=night&&p.alive&&p.opened;
    const v={me:id,phase:s.phase,epoch:s.epoch,now:t,count:s.count,spies:spies(s),game:s.game,practice:s.practice};
    v.players=s.players.map(q=>{
      const pub={id:q.id,name:q.name,color:q.color,bot:q.bot,online:q.online};
      if(s.phase==='lobby')return pub;
      const visible=see&&(q.alive||!q.marked)&&sees(p,q);
      if(visible||end){
        const watched=q.look&&get(s,q.look);
        Object.assign(pub,{pos:q.pos,facing:q.opened?q.facing:undefined,
          look:watched&&(end||sees(p,watched))?q.look:0,opened:q.opened,body:!q.alive&&!q.marked});
      }
      if(!night||visible||p===q)pub.alive=q.alive;
      if(end||q===p||p.spy&&q.spy)pub.spy=q.spy;
      if(end)Object.assign(pub,{steps:q.steps,deadBy:q.deadBy});
      if(m)pub.voted=Object.hasOwn(m.ballots,q.id);
      return pub;
    });
    if(s.phase==='lobby')return v;
    Object.assign(v,{lit:s.lit,goal:s.goal,launch:s.launch,until:s.until,opened:p.opened,alive:p.alive,spy:p.spy,meetings:s.meetings});
    if(see&&p.flash?.until>t&&inView(p,p.flash.from)&&inView(p,p.flash.to))v.flash=p.flash;
    if(see)Object.assign(v,p.spy?{killAt:p.killAt}:{pattern:p.pattern.slice(),progress:p.progress,station:p.goal,steps:p.steps,taskAt:p.taskAt,boost:p.boost});
    if(m)Object.assign(v,{reporter:m.reporter,dead:m.dead,chat:s.chat,myVote:m.ballots[id]});
    if(night&&s.noticeUntil>t)v.message=s.message;
    if(end)Object.assign(v,{winner:s.winner,why:s.why,events:s.events});
    return v;
  }
  return {create,add,start,act,tick,viewFor,lobby,get,col,row,valid,dir,dist,sector,inView,facingTo,spies,clean,lamps,names,mutual};
})();
