// node test.cjs — pure rules, private projections, and a three-client transport test.
const fs = require('node:fs');
const {EventEmitter} = require('node:events');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const path = require('node:path');
const src = name=>fs.readFileSync(path.join(__dirname,name+'.js'),'utf8');
const {Game:G,CARDS}=vm.runInNewContext(src('words')+src('game')+';({Game,CARDS})');
assert.equal(new Set(CARDS.map(c=>c.word)).size,CARDS.length);
assert.equal(CARDS.length,160);
for(const c of CARDS)assert(c.def && c.py && c.bluffs.length===2 && /^https?:\/\//.test(c.url));
for(let n=3;n<=10;n++){
  const s=G.create();
  for(let i=0;i<n;i++)G.add(s,'玩家'+i);
  assert.throws(()=>G.add(s,'玩家0'));
  const seen=new Set(),judges=new Set();
  for(let i=0;i<CARDS.length;i++){
    if(i%n===0)judges.clear();
    G.deal(s);
    const {judge,expert,serial,index}=s.round;
    assert(!seen.has(index));seen.add(index);
    assert(!judges.has(judge));judges.add(judge);
    assert.notEqual(judge,expert);
    const hints=new Set();
    for(const {id} of s.players){
      const v=G.viewFor(s,id);
      assert.equal(v.role,id===judge?'大聪明':id===expert?'老实人':'瞎掰王');
      assert.equal('definition' in v,id===expert);
      assert(!('expert' in v||'url' in v||'hints' in v||'index' in v||'deck' in v));
      if(id!==expert&&id!==judge){
        assert(v.hint);assert(!hints.has(v.hint));hints.add(v.hint);
      }
      assert(!G.act(s,id,{action:'ready',serial:serial-1}));
      assert(G.act(s,id,{action:'ready',serial}));
    }
    assert.equal(s.phase,'talk');
    const correct=i%2===0;
    const choice=correct?expert:s.round.order.find(v=>v!==expert);
    const vote={action:'vote',choice,serial};
    assert(!G.act(s,expert,vote));assert(!G.act(s,judge,{...vote,choice:judge}));
    const before=s.players.map(p=>p.score);
    assert(G.act(s,judge,vote));assert(!G.act(s,judge,vote));
    assert.equal(s.phase,'result');
    for(const p of s.players){
      assert.equal(p.score-before[p.id-1],correct?(p.id===judge||p.id===expert?2:0):(p.id===choice?2:0));
      assert.equal(G.viewFor(s,p.id).definition,CARDS[index].def);
    }
  }
  G.deal(s);let prev=s.round;G.deal(s,true);
  assert(prev.index!==s.round.index && s.turn===CARDS.length+1 && prev.judge===s.round.judge);
}
console.log(CARDS.length*8,'rounds passed: rotation, secrecy, no repeats, scoring, stale commands and redeals');
function tableState(){
  const s=G.create();
  for(const name of ['甲','乙','丙'])G.add(s,name);
  return s;
}
const all=G.pool('全部'),packs=[...new Set(CARDS.map(c=>c.category))];
assert.equal(packs.length,10);
for(const pack of packs){
  const ids=G.pool(pack),s=tableState();
  assert.equal(ids.length,16);
  const roundIds=new Set();
  s.pack=pack;
  for(let j=0;j<ids.length*2;j++){
    const last=s.last;
    G.deal(s,!!s.round);
    assert.notEqual(s.last,last);
    assert(ids.includes(s.last));
    assert(!roundIds.has(s.last));
    roundIds.add(s.last);
    if(roundIds.size===ids.length)roundIds.clear();
  }
  // Play remaining categories through mixed mode, without recycling this set.
  s.pack='全部';
  for(let j=0;j<CARDS.length-ids.length;j++){
    G.deal(s,true);
    assert(!ids.includes(s.last)&&!roundIds.has(s.last));
    roundIds.add(s.last);
  }
}
{
  let s=tableState();
  const seen=new Set();
  for(const pack of packs){
    s.pack=pack;
    for(let i=0;i<5;i++){
      G.deal(s,!!s.round);
      assert(!seen.has(s.last));seen.add(s.last);
    }
    G.lobby(s);
    s=JSON.parse(JSON.stringify(s));
  }
  s.pack='全部';
  const n=CARDS.length-seen.size;
  for(let i=0;i<n;i++){
    G.deal(s,!!s.round);
    assert(!seen.has(s.last));seen.add(s.last);
  }
  assert.equal(seen.size,CARDS.length);
  const old=tableState();
  delete old.uses;old.last=4;old.deck=all.filter(i=>i<64&&i>4);
  G.deal(old);
  assert(old.last>4&&old.uses[1]===1);
}
console.log('All 10 categories, second cycles, swaps, skips, mixed mode, v2 migration and refresh passed');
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
function client(hash='',session=new Map(),disk=new Map()){
  const dom={};
  const elem=k=>dom[k]||=( {innerHTML:'',textContent:'',value:'',dataset:{},focus(){},select(){},addEventListener(){},classList:{add(){},remove(){},toggle(){}},close(){this.open=false},showModal(){this.open=true}} );
  const store=m=>({setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k),removeItem:k=>m.delete(k)});
  const ctx=vm.createContext({document:{addEventListener(){},querySelector:elem},window:{scrollTo(){}},
    crypto,location:{hash},history:{replaceState(){}},sessionStorage:store(session),localStorage:store(disk),
    setTimeout:(f,t)=>setTimeout(f,t).unref(),clearTimeout,Peer,console});
  vm.runInContext(['words','game','room','app'].map(src).join('\n'),ctx);
  return {run:s=>vm.runInContext(s,ctx),dom,session,enter(n){
    elem('#nick').value=n;elem('#code').value=hash.slice(1);this.run("submit({target:{id:'start'},preventDefault(){}})");
  },act(a,id=0){return this.run('action('+JSON.stringify(a)+','+id+')')},view(){return this.run('view')},html(){return dom['#app'].innerHTML}};
}
const tick=()=>new Promise(r=>setImmediate(r));
async function testUI(){
  const aDisk=new Map(),bDisk=new Map();
  const h=client('',new Map(),aDisk);
  assert.match(h.html().replace(/<[^>]*>/g,''),/瞎掰王/);
  assert.doesNotMatch(h.html(),/class="stats"|class="hero"[^]*?<p>/);
  h.enter('小刘');await tick();
  const hash='#'+h.run('data.code');
  const a=client(hash,new Map(),bDisk),b=client(hash);
  a.run('CARDS.slice(0,80).forEach(c=>remember(c.word))');
  b.run('CARDS.slice(80,-1).forEach(c=>remember(c.word))');
  a.enter('小白');b.enter('小红');await tick();
  const c=client(hash);c.enter('小红');await tick();
  assert.match(c.html(),/有人用/);
  assert.equal(h.view().players.length,3);
  a.run("cmd('rename',{name:'<test>'})");await tick();
  assert(h.html().includes('&lt;test&gt;')&&!h.html().includes('<test>'));
  await h.act('deal');await tick();
  assert.equal(a.view().word,b.view().word);
  assert.equal(h.view().word,CARDS.at(-1).word);
  assert(!('uses' in b.view()||'avoid' in b.view()));
  assert.deepEqual(JSON.parse(aDisk.get('youzheci.seen.v1')),[h.view().word]);
  a.run('net.closed=true; net.conn.close()');await tick();
  assert.equal(h.view().players[1].online,false);
  const aa=client(hash,a.session,bDisk);await tick();
  assert.equal(aa.view().role,a.view().role);
  assert.equal(h.view().players[1].online,true);
  const table=[h,aa,b];
  for (const player of table){
    assert(!player.html().includes(player.view().word));
    await player.act('show');assert(player.html().includes(player.view().word));
    await player.act('ready');await tick();
  }
  assert(table.every(p=>p.view().phase==='talk'));
  const judge=table.find(p=>p.view().role==='大聪明');
  await judge.act('ask');await tick();
  assert.equal(h.view().question,b.view().question);
  await judge.act('choose');await judge.act('vote',judge.view().order[0]);
  await judge.act('confirmVote',judge.view().order[0]);await tick();
  assert(table.every(p=>p.view().phase==='result'&&p.html().includes('查看出处')));
  await h.act('lobby');await tick();assert.equal(aa.view().phase,'lobby');
  await h.act('drop',3);await tick();assert.equal(h.view().players.length,2);
  console.log('Simulated hosts and guests passed: join, rename, escaped names, refused duplicate, reconnect, voting, scoreboard');
  // The former guest starts a new pass-and-play game using the same browser.
  const local=client('',new Map(),bDisk);await local.act('local');
  for(const n of ['甲','乙','丙']){
    local.run("$('#newname').value='"+n+"';submit({preventDefault(){},target:{id:'person',dataset:{id:'0'}}})");
  }
  await local.act('deal');
  const previous=local.view().word;
  await local.act('replace');
  assert.notEqual(local.view().word,previous);
  const already=CARDS.slice(0,80).map(c=>c.word).concat(CARDS.at(-1).word);
  assert(!already.includes(local.view().word)&&!already.includes(previous));
  for(const id of [1,2,3]){
    assert.equal(local.view().me,id);assert(!local.html().includes('你的身份 ·'));
    await local.act('show');assert(local.html().includes('你的身份 ·'));
    if(local.view().hint){await local.act('hint');assert(local.html().includes(local.view().hint))}
    await local.act('ready');
  }
  assert.equal(local.view().phase,'talk');await local.act('confirmVote',local.view().order[0]);
  assert.equal(local.view().phase,'result');
  const again=client('',local.session,bDisk);assert.equal(again.view().phase,'result');
  assert.equal(JSON.parse(bDisk.get('youzheci.seen.v1')).length,83);
  const exhausted=client();
  exhausted.run("nick='甲';offline();Game.add(data.state,'乙');Game.add(data.state,'丙');data.state.pack=CARDS[0].category");
  for(let j=0;j<16;j++)await exhausted.act(j?'replace':'deal');
  await exhausted.act('replace');
  assert.match(exhausted.dom['#modal'].innerHTML,/切到混合/);
  const judgeBefore=exhausted.view().judge;
  await exhausted.act('mix',1);
  assert.equal(exhausted.view().judge,judgeBefore);
  assert.equal(exhausted.view().pack,'全部');
  assert(!CARDS.slice(0,16).some(c=>c.word===exhausted.view().word));
  const freshDisk=new Map();
  const encountered=new Set();
  for(let round=0;round<10;round++){
    const game=client('',new Map(),freshDisk);
    game.run("nick='甲'; offline(); Game.add(data.state,'乙');Game.add(data.state,'丙')");
    for(let i=0;i<16;i++){
      await game.act(i?'replace':'deal');
      assert(!encountered.has(game.view().word));
      encountered.add(game.view().word);
    }
  }
  assert.equal(encountered.size,160);
  console.log('Group preferences, guest becoming host, and 160 distinct draws across 10 rooms passed');
  console.log('Single-device handoff, private prompts and refresh passed');
}
testUI().catch(e=>{console.error(e);process.exitCode=1});
