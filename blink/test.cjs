// node test.cjs — rules and eight simulated browser clients.
const fs = require('node:fs');
const {EventEmitter} = require('node:events');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const src = name=>fs.readFileSync(path.join(__dirname,name+'.js'),'utf8');
const peers=new Map();
class Link extends EventEmitter {
  constructor(){super();this.open=true}
  send(d){const msg=structuredClone(d);queueMicrotask(()=>{if(this.other.open)this.other.emit('data',msg)})}
  close(){if(this.open){this.open=false;this.emit('close');this.other.close()}}
}
class Peer extends EventEmitter {
  constructor(id){super();this.id=id;peers.set(id,this);queueMicrotask(()=>this.emit('open',id))}
  connect(to){
    const a=new Link(),b=new Link();
    a.other=b;b.other=a;
    queueMicrotask(()=>{peers.get(to).emit('connection',b);a.emit('open');b.emit('open')});
    return a;
  }
  destroy(){peers.delete(this.id)}
}

const G=vm.runInNewContext(src('game')+';Game');
function setup(n,as=''){
  const s=G.create();
  for(let i=0;i<n;i++)G.add(s,'玩家'+i,!!as&&i>0);
  G.start(s,0,as);
  return s;
}
for(let n=5;n<=8;n++){
  const s=setup(n);
  const spies=s.players.filter(p=>p.spy),[bad]=spies,[a,b,c,d]=s.players.filter(p=>!p.spy);
  assert.equal(spies.length,n>=7?2:1);
  const run=(p,action,t=16000,q,more={})=>G.act(s,p.id,{action,epoch:s.epoch,target:q?.id,...more},t);
  assert(!run(a,'open',400));
  assert(!run(bad,'strike',16000,a));
  for(const p of s.players){
    const v=G.viewFor(s,p.id);
    assert(v.players.every(q=>!('pos' in q)));
    if(!p.spy)assert(v.players.filter(q=>q.id!==p.id).every(q=>!('spy' in q)));
    else assert.equal(v.players.filter(q=>q.spy).length,spies.length);
  }
  for(const p of [bad,a,b])assert(run(p,'open',8000));
  assert(!run(b,'open'));
  assert(!run(b,'blink',14000,a));
  assert(!run(b,'strike',14000,a));
  assert.throws(()=>run(b,'report'));
  assert.deepEqual(Array.from(s.players,p=>p.pos).sort(),Array.from({length:n},(_,i)=>i));
  assert.equal(Array.from({length:30},(_,i)=>i).filter(i=>G.valid(i,n)).length,n*3);
  for(let y=0;y<3;y++)for(let x=0;x<n;x++){
    const pos=y*10+x;
    for(const dir of [-1,1,10,-10]){
      const expected=dir===1?x<n-1:dir===-1?x>0:dir===10?y<2:y>0;
      const old=a.pos;a.pos=pos;a.moveAt=0;
      assert.equal(run(a,'step',13000,null,{dir}),expected);
      assert.equal(a.pos,expected?pos+dir:pos);a.pos=old;
    }
    for(const goal of G.lamps(n)){
      let at=pos;
      for(let k=0;k<10&&at!==goal;k++){at+=G.dir(at,goal);assert(G.valid(at,n))}
      assert.equal(at,goal);
    }
  }
  a.pos=0;bad.pos=n-1;a.facing=2;bad.facing=2;
  b.pos=1;b.facing=2;
  assert(!run(bad,'blink',15000,a));assert.equal(bad.pos,n-1);
  assert(!run(bad,'look',15000,a));assert(!run(bad,'strike',15000,a));
  const hidden=G.get(G.viewFor(s,bad.id),a.id);
  for(const key of ['pos','alive','look','opened','facing','body'])assert(!(key in hidden));
  assert(!run(c,'turn',15000,null,{dir:6}));
  assert(!run(bad,'turn',15000,null,{dir:-1}));
  assert(run(bad,'turn',15100,null,{dir:6}));assert.equal(bad.pos,n-1);
  assert.equal(G.get(G.viewFor(s,bad.id),a.id).pos,0);
  assert(run(bad,'look',15500,a));
  assert.throws(()=>run(bad,'strike',15600,a));
  assert(run(a,'look',15700,bad));assert(G.mutual(a,bad));
  assert(run(bad,'strike',16000,a));assert(!a.alive);
  assert(!G.get(G.viewFor(s,b.id),a.id).body);
  assert(!G.viewFor(s,b.id,16001).flash);
  assert.throws(()=>run(b,'report',16002));
  assert(run(b,'turn',16005,null,{dir:6}));
  assert(G.get(G.viewFor(s,b.id),a.id).body);
  assert(!run(c,'report'));assert(!run(a,'report'));assert(run(b,'report',16100));
  assert.equal(s.phase,'meeting');
  assert(!run(a,'chat',16400,null,{text:'x'}));assert(!run(a,'vote',16500,bad));
  assert(!run(c,'chat',16600,null,{text:'hi'}));assert(run(b,'vote',17000,bad));assert(!run(b,'vote',17001,bad));
  assert(!run(c,'open',17500));assert(!run(b,'step',17600,null,{dir:1}));
  for(const p of s.players.filter(p=>p.alive&&p!==b))assert(run(p,'vote',19000,{id:0}));
  assert.equal(s.phase,'night');assert.equal(s.until,159900);
  assert(!run(b,'open',19500));assert(run(c,'open',19500));assert.throws(()=>run(c,'report',19500));
  d.pos=n-3;c.pos=n-4;c.facing=2;
  assert(run(bad,'step',30000,null,{dir:-1}));assert.equal(G.dist(bad.pos,d.pos),1);
  assert(!run(bad,'step',30100,null,{dir:-1}));
  assert(!run(bad,'strike',30600,d));assert(!run(bad,'blink',41000,c));
  assert(run(bad,'strike',42500,d));
  assert(G.viewFor(s,c.id,42520).flash);
  assert(run(c,'report',42800));
  for(const p of s.players.filter(p=>p.alive))assert(run(p,'vote',43000,p===bad?{id:0}:bad));
  assert(!bad.alive);
  if(n<=6)assert.equal(s.winner,'good');else {assert.equal(s.phase,'night');G.tick(s,s.until);assert.equal(s.winner,'spy')}
  G.lobby(s);assert.equal(s.phase,'lobby');G.start(s);assert(s.players.every(p=>p.alive&&!p.opened));
}
{
  const s=setup(5),[a,b]=s.players.filter(p=>!p.spy);
  const act=(p,action,more={},t=8800)=>G.act(s,p.id,{epoch:s.epoch,action,...more},t);
  act(a,'open');act(b,'open');
  a.pos=0;assert(!act(a,'step',{dir:-1}));assert(!act(a,'step',{dir:-10}));
  assert(!act(a,'step',{dir:11}));assert(act(a,'step',{dir:10}));assert.equal(a.pos,10);
  assert(!act(a,'pulse',{key:a.pattern[0]}));
  assert(!act(a,'step',{dir:1}));
  a.pos=a.goal;
  const first=a.goal;
  assert(act(a,'pulse',{key:(a.pattern[0]+1)%4},9100));
  assert.equal(a.progress,0);
  a.pattern.slice().forEach((key,i)=>assert(act(a,'pulse',{key},10000+500*i)));
  assert.equal(s.lit,1);
  assert.notEqual(first,a.goal);
  assert.deepEqual([first,a.goal].sort(),[20,24]);
  assert.equal(a.pattern.length,a.goal===20?5:6);
  if(a.goal===24)assert.equal(new Set(a.pattern).size,6);
  const afterBoost=a.taskAt-8000;
  a.facing=G.facingTo(a.pos,b.pos);b.facing=G.facingTo(b.pos,a.pos);
  act(a,'look',{target:b.id},13000);act(b,'look',{target:a.id},13000);
  G.tick(s,13000);G.tick(s,14600);assert(a.boost);assert.equal(a.taskAt,afterBoost);
  G.tick(s,15500);assert.equal(a.taskAt,afterBoost);
  a.pos=a.goal;s.lit=s.goal-1;
  a.pattern.slice().forEach((key,i)=>assert(act(a,'pulse',{key},22000+500*i)));
  assert.equal(s.winner,'good');
}
{
  const s=setup(5);const p=s.players.find(p=>p.spy);p.online=false;G.tick(s,8000);G.tick(s,43001);
  assert.equal(s.winner,'good');
}
{
  const s=setup(5),[a,b]=s.players;
  a.opened=b.opened=true;
  a.pos=11;b.pos=12;a.facing=2;b.facing=6;
  const go=(p,action,args)=>G.act(s,p.id,{epoch:s.epoch,action,...args},9000);
  assert(go(a,'look',{target:b.id}));assert(go(b,'look',{target:a.id}));
  assert(G.mutual(a,b));
  assert(go(a,'turn',{dir:0}));assert(!G.mutual(a,b));
  assert(!G.get(G.viewFor(s,a.id),b.id).pos);
  assert(go(a,'step',{dir:-1}));assert.equal(a.facing,0);
  assert(!go(a,'step',{dir:10}));assert.equal(a.pos,10);
  assert(go(a,'turn',{dir:2}));assert(go(a,'look',{target:b.id}));
  assert(go(b,'step',{dir:10}));assert.equal(b.look,0);
  for(let i=0;i<8;i++){
    const p={pos:11,facing:i};
    for(const [j,pos] of [21,22,12,2,1,0,10,20].entries()){
      const delta=Math.abs(i-j);
      assert.equal(G.inView(p,pos),delta<2||delta===7);
    }
    assert(G.inView(p,p.pos));
  }
}
for(let i=0;i<80;i++){
  const s=setup(6,i%2?'spy':'good');assert.equal(s.players[0].spy,!!(i%2));
  s.players[0].bot=true;
  for(let t=0;t<500000&&s.phase!=='end';t+=200)G.tick(s,t);
  assert.equal(s.phase,'end');
}
console.log('3-row grid, all routes and boundaries, both stations, 5–8 seats, roles, private views, cooldowns, eight headings, sight restrictions, gaze, walking only, strikes, reports, voting, mute, tasks, disconnect, timeout and 80 practice rounds passed');
const flush=()=>new Promise(r=>setImmediate(r));
function client(name,hash='',session=new Map()){
  const els={},events={},el=k=>els[k]||=( {innerHTML:'',textContent:'',value:'',dataset:{},focus(){},select(){},addEventListener(){},close(){this.open=false},showModal(){this.open=true},getContext(){return {}}} );
  const ctx=vm.createContext({document:{addEventListener(k,fn){events[k]=fn},querySelector:el,querySelectorAll(){return []}},window:{scrollTo(){},addEventListener(){}},
    crypto,location:{hash,href:'https://example.test/'+hash},history:{replaceState(){}},sessionStorage:{setItem:(k,v)=>session.set(k,v),getItem:k=>session.get(k),removeItem:k=>session.delete(k)},
    setTimeout:(f,t)=>setTimeout(f,t).unref(),clearTimeout,clearInterval,setInterval(){},requestAnimationFrame(){},Peer,console});
  vm.runInContext(['game','room','scene','app'].map(src).join('\n'),ctx);
  el('#name').value=name;el('#code').value=hash.slice(1);
  return {run:q=>vm.runInContext(q,ctx),session,el,async click(a,id=0){
    await events.click({target:{closest:()=>({dataset:{do:a,id}})}});await flush();
  }};
}
async function testClients(){
 const h=client('房主');await h.click('create');
 const code='#'+h.run('data.code'),table=[h];
 for(let i=1;i<8;i++){
   const c=client('友'+i,code);await c.click('enter');table.push(c);
 }
 const extra=client('多',code);await extra.click('enter');assert.match(extra.el('#panel').innerHTML,/已满/);
 assert(table.every(c=>c.run('v.players.length')===8));
 await h.click('count',1);await h.click('start');
 assert(table.every(c=>c.run('v.phase==="night"&&!v.opened&&v.spies===1')));
 h.run('data.state.launch=0;for(const p of data.state.players)p.killAt=0;changed()');await flush();
 for(const c of table)await c.click('open');
 assert(table.every(c=>c.run('live()')));
 const old=table[3];
 old.run('net.closed=true;net.conn.close()');await flush();
 assert(!h.run('v.players[3].online'));
 table[3]=client('友3',code,old.session);await flush();assert(table[3].run('live()&&v.me===4'));
 const spy=table.find(c=>c.run('v.spy')),[a,b]=table.filter(c=>c!==spy),id=a.run('v.me');
 h.run('Object.assign(Game.get(data.state,'+spy.run('v.me')+'),{pos:0,facing:0});Object.assign(Game.get(data.state,'+id+'),{pos:2});Object.assign(Game.get(data.state,'+b.run('v.me')+'),{pos:3,facing:6});changed()');await flush();
 assert(!spy.run('targets().some(a=>a.id==='+id+')'));
 await spy.click('turn',1);await spy.click('turn',1);
 await spy.click('target',id);
 spy.run("send('step',{dir:1})");await flush();
 assert.equal(spy.run('Game.dist(me().pos,player(target).pos)'),1);
 await spy.click('strike');assert.equal(a.run('v.alive'),false);
 await b.click('report');assert(table.every(c=>c.run('v.phase==="meeting"')));
 a.run('send("chat",{text:"ghost"})');b.run('send("chat",{text:"<b>hi</b>"})');await flush();
 assert(!h.run('"chat" in data.state'));
 for(const client of table){
   assert(!client.run('"chat" in v'));
   assert.doesNotMatch(client.el('#panel').innerHTML,/<input|<form|<textarea|发送|role="log"/);
   assert.match(client.el('#panel').innerHTML,/当面讨论/);
   assert.match(client.el('#votes').innerHTML,/4 票放逐/);
 }
 assert.match(a.el('#votes').innerHTML,/出局/);
 for(const c of table.filter(c=>c!==a)){
   const target=c===spy?0:spy.run('v.me');
   await c.click('vote',target);
   assert.match(c.el('#modal').innerHTML,/确认/);
   await c.click('confirm',target);
 }
 assert(table.every(c=>c.run('v.phase==="end"&&v.winner==="good"')));
 await h.click('lobby');assert(table.every(c=>c.run('v.phase==="lobby"')));
 const p=client('solo');await p.click('solo');await p.click('spy');await p.click('open');assert(p.run('v.spy&&live()'));
 const good=client('练习');
 good.run('let fakeNow=Date.now();Date.now=()=>fakeNow');
 await good.click('solo');await good.click('good');await good.click('open');
 const stations=new Set();
 for(let round=1;round<=2;round++){
   const station=good.run('v.station');
   stations.add(station);
   for(let i=0;i<10&&good.run('me().pos!==v.station');i++){
     good.run('fakeNow+=330');
     await good.click('step',good.run('Game.dir(me().pos,v.station)'));
   }
   assert.equal(good.run('me().pos'),station);
   const actions=good.el('#actions').innerHTML;
   assert.match(actions,station===20?/点亮/:/校准/);
   for(const key of good.run('v.pattern.slice()')){
     good.run('fakeNow+=450');
     await good.click('pulse',key);
   }
   assert.equal(good.run('v.lit'),round);
   good.run('fakeNow+=17000');
 }
 assert.equal(stations.size,2);
 console.log('Both stations completed through in-game movement and task buttons');
 console.log('8 simulated browser contexts passed: create, join, full room, reconnect, open, attack, report, face-to-face discussion without chat, votes, replay lobby, solo');
}
testClients().catch(e=>{console.error(e);process.exitCode=1});
