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
const act=(s,p,action,t,extra={})=>G.act(s,p.id,{epoch:s.epoch,action,...extra},t);
for(let n=5;n<=8;n++){
  const s=setup(n),k=n>=7?2:1,spy=s.players.find(p=>p.spy);
  const [a,b,c]=s.players.filter(x=>!x.spy);
  assert.equal(s.players.filter(p=>p.spy).length,k);
  assert.equal(s.goal,[7,9,6,7][n-5]);
  assert.equal(s.until-s.launch,30000);
  assert.equal(s.killAt,15000);
  assert.equal(new Set(s.players.map(p=>p.pos)).size,n);
  assert(s.players.every(p=>G.row(p.pos)===0));
  for(const p of s.players){
    const v=G.viewFor(s,p.id,1000);
    assert.equal(v.players.filter(q=>q.pos!=null).length,1);
    assert.equal(v.players.filter(q=>q.spy!==undefined).length,p.spy?k:1);
    assert(!v.reel&&!v.trail&&!v.frames);
    for(const corner of G.lamps(n)){
      const route=G.path(p.pos,corner,n,s.trees);
      assert(route.length&&route.at(-1)===corner);
      assert(route.every((k,i)=>!s.trees.includes(k)&&(i===0||G.dist(k,route[i-1])===1)));
    }
  }
  assert(!act(s,a,'open',1000));
  assert(!act(s,a,'step',5000,{dir:1}));
  assert(!act(s,a,'report',5000));
  assert(act(s,b,'open',5000));
  b.pos=0;
  assert(act(s,b,'step',5001,{dir:1}));
  assert(!act(s,b,'step',5002,{dir:1}));
  for(const [i,key] of a.ear.slice().entries())assert(act(s,a,'listen',5200+i*210,{key}));
  assert.match(a.notes[0],/月侧 1 人/);
  assert.equal(G.viewFor(s,b.id,6500).notes.length,0);
  assert(!G.get(G.viewFor(s,a.id,6500),b.id).opened);
  assert(act(s,c,'schedule',7000));assert.equal(c.openAt,12000);
  G.tick(s,12000);assert(c.opened);
  const tree=s.trees[0];
  c.pos=tree-10;c.facing=0;
  assert(!act(s,c,'step',12000,{dir:10}));
  assert(!G.inView(c,tree+10,s.trees,true));
  assert(!G.path(c.pos,tree,n,s.trees).length);
  G.tick(s,20000);
  assert(!b.opened&&a.opened);
  assert(!act(s,b,'open',20000));assert(!act(s,b,'step',20001,{dir:1}));
  assert.equal(G.viewFor(s,b.id,20000).players.filter(q=>q.pos!=null).length,1);
  assert(!act(s,b,'strike',21000,{target:a.id}));
  G.tick(s,35000);assert.equal(s.phase,'meeting');assert(!s.meeting.reporter);
  const epoch=s.epoch;
  for(const p of s.players)assert(act(s,p,'vote',35500,{target:0}));
  assert(s.night===2&&s.phase==='night'&&!b.opened&&!b.closeAt);
  assert(!G.act(s,a.id,{action:'open',epoch},35501));
  for(let i=0;i<3;i++){G.tick(s,s.until);G.tick(s,s.until)}
  assert.equal(s.winner,'spy');assert.equal(s.night,4);
  assert(G.viewFor(s,spy.id).reel.length);
}
{
  const s=setup(8),[a,b]=s.players.filter(p=>p.spy),[x,y,z]=s.players.filter(p=>!p.spy);
  a.pos=0;a.facing=2;x.pos=4;x.facing=0;y.pos=5;y.facing=6;b.pos=6;b.facing=6;
  for(const p of [a,b,x])assert(act(s,p,'open',11000));
  assert(act(s,a,'wave',12000,{target:x.id}));
  assert.equal(G.viewFor(s,x.id,12001).wave.id,a.id);
  assert(act(s,x,'turn',12010,{dir:x.wave.dir}));
  assert(G.mutual(a,x));
  G.tick(s,13520);
  assert(x.boost&&x.progress===2);
  assert(!act(s,a,'strike',14200,{target:x.id}));
  assert(act(s,x,'turn',14201,{dir:0}));assert(!G.mutual(a,x));
  assert(act(s,x,'turn',14202,{dir:6}));
  G.tick(s,16000);assert(!act(s,a,'strike',16000,{target:x.id}));assert(x.alive);
  assert(act(s,a,'strike',16203,{target:x.id}));
  assert(!x.alive&&G.viewFor(s,x.id,16210).overview);
  assert(!act(s,b,'strike',16204,{target:y.id}));
  assert(!act(s,x,'report',16204));
  assert(!act(s,z,'report',16204));
  assert.equal(G.get(G.viewFor(s,z.id,16210),x.id).alive,undefined);
  assert(act(s,y,'open',16300));
  assert(G.get(G.viewFor(s,y.id,16301),x.id).body);
  assert(act(s,y,'report',16302));
  assert.equal(s.until,76302);
  assert(!act(s,x,'vote',16401,{target:a.id}));
  assert(!act(s,y,'vote',16401,{target:y.id}));
  assert(act(s,y,'vote',16401,{target:a.id}));
  assert(!act(s,y,'vote',16401,{target:0}));
}
{
  const s=setup(5),a=s.players.find(p=>!p.spy),b=s.players.find(p=>p.spy);
  a.pos=0;a.facing=2;b.pos=4;b.facing=6;
  act(s,a,'open',5000);act(s,b,'open',5000);
  assert(G.mutual(a,b));
  act(s,a,'step',6000,{dir:1});
  assert.equal(a.since,6000);assert.equal(b.since,6000);
  assert(a.facing===2);
  G.tick(s,7000);assert(!a.boost);
  a.taskAt=14000;G.tick(s,7500);assert.equal(a.taskAt,9000);
}
for(const spy of [false,true]){
  const s=setup(6),a=s.players.find(p=>p.spy===spy);
  let t=5000;assert(act(s,a,'open',t));
  const stations=new Set();
  for(let round=1;round<=2;round++){
    const station=a.goal;stations.add(station);
    for(const to of G.path(a.pos,a.goal,6,s.trees).slice(1))assert(act(s,a,'step',t+=300,{dir:to-a.pos}));
    t=Math.max(t,a.taskAt);
    assert(act(s,a,'pulse',t,{key:(a.pattern[0]+1)%4}));
    assert(!a.progress);
    t+=450;
    for(const key of a.pattern.slice())assert(act(s,a,'pulse',t+=185,{key}));
    assert.equal(s.lit,spy?0:round);
    assert.match(a.notes[0],station===20?/月台/:/日台/);
    if(station!==20)assert(G.viewFor(s,a.id,t).wide);
  }
  assert.equal(stations.size,2);
}
{
  const s=setup(5),a=s.players.find(p=>!p.spy);
  a.online=false;a.offlineAt=200;
  G.tick(s,35000);G.tick(s,36000);assert(!a.alive);
}
for(let i=0;i<80;i++){
  const s=setup(5+i%4,i%2?'spy':'good');assert.equal(s.players[0].spy,!!(i%2));
  s.players[0].bot=true;
  for(let t=0;t<500000&&s.phase!=='end';t+=200)G.tick(s,t);
  assert.equal(s.phase,'end');
  assert(Buffer.byteLength(JSON.stringify(G.viewFor(s,1)))<16000);
}
console.log('Passed: 5–8 seats, routes, sight, privacy, listening, windows, gaze, strikes, voting, tasks and 80 practice rounds');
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
 h.run('data.state.launch=Date.now()-10000;data.state.killAt=Date.now()-10;changed()');await flush();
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
 p.run('const seats=data.state.players;Object.assign(seats[0],{pos:0,facing:2});for(const q of seats.slice(1))q.pos=5;seats[4].pos=0;changed()');
 assert.equal(p.run('target'),5);
 assert.match(p.el('#targets').innerHTML,/同格/);
 await p.click('target',2);
 p.run('seats[4].pos=1;changed()');assert.equal(p.run('target'),2);
 await p.click('target',2);assert.equal(p.run('target'),5);
 p.run('seats[4].pos=20;changed()');assert.notEqual(p.run('target'),5);
 const good=client('练习');
 good.run('let fakeNow=Date.now();Date.now=()=>fakeNow');
 await good.click('solo');await good.click('good');
 assert.match(good.el('#actions').innerHTML,/听风/);
 await good.click('identity');assert.equal(good.el('#identity').textContent,'好人');
 for(const key of good.run('v.pattern.slice()')){
   good.run('fakeNow+=220');await good.click('listen',key);
 }
 assert.match(good.run('v.notes[0]'),/脚步/);
 await good.click('plan',20);await good.click('auto');
 good.run('fakeNow+=5200;tick()');
 assert(good.run('v.opened&&walk===20'));
 await good.click('go');assert.equal(good.run('v.station'),good.run('walk'));
 console.log('8 simulated clients passed: join, capacity, reconnect, report, ghost, live discussion, vote, rematch, practice and planning');
}
testClients().catch(e=>{console.error(e);process.exitCode=1});
