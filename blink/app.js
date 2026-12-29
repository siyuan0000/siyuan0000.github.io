'use strict';
const $=s=>document.querySelector(s),panel=$('#panel'),shell=$('#shell'),modal=$('#modal'),canvas=$('#island');
const scene=Scene.make(canvas), storage='blink3';
let data=null,net=null,v=null,target=0,offset=0,walk=null,lastMessage='',hold=0,toastTimer,linkCode='',drag,drawAt=0;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=()=>Date.now()+offset, player=id=>Game.get(v,id), me=()=>player(v.me);
const solo=()=>data?.mode==='solo', host=()=>data?.mode==='host', live=()=>v?.phase==='night'&&v.opened&&v.alive;
const role=p=>p.spy?'卧底':'好人',tag=p=>`<span class="badge ${p.spy?'bad':''}">${role(p)}</span>`;
const nick=p=>`<b style="color:${COLORS[p.color]}">${esc(p.name)}</b>`;
const btn=(a,s,cl='',extra='')=>`<button data-do="${a}" class="${cl}" ${extra}>${s}</button>`;
const field=(id,placeholder,val='',len=8,extra='')=>`<input id="${id}" autocomplete="off" placeholder="${placeholder}" aria-label="${placeholder}" value="${esc(val)}" maxlength="${len}" ${extra}>`;
function note(s){
  const t=$('#toast');t.textContent=s;t.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,3000);
}
function box(content){
  modal.innerHTML=btn('close','×','x','aria-label="关闭"')+content;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
function store(){
  try{if(data&&!solo()&&data.started)sessionStorage.setItem(storage,JSON.stringify(data));else sessionStorage.removeItem(storage)}catch{}
}
function layout(key,world=false){
  if(shell.className!==key){stopMove();scene.reset();window.scrollTo(0,0)}
  shell.className=key;$('#world').hidden=!world;$('#sight').hidden=key!=='play';
  $('#exit').hidden=!data;
}
function home(){
  modal.close();data=v=net=null;target=0;lastMessage='';$('#status').textContent='';
  layout('home',true);let n='';
  try{n=localStorage.getItem('blinkName')||''}catch{}
  panel.innerHTML=`<div class="intro"><div class="eyebrow">✦　5–8 人　·　3D 推理</div><h1>一眼入夜</h1></div>
    <div class="stack"><label>你的昵称${field('name','输入昵称',n)}</label>
    ${linkCode?`<label>房间号${field('code','6 位房间号',linkCode,6,'inputmode="numeric"')}</label>
    ${btn('enter','加入房间','primary')}${btn('back','返回首页','plain')}`:
    `${btn('create','创建房间','primary')}${btn('join','加入房间')}
    ${btn('solo','单人练习　→','plain')}`}</div>`;
}
function nameInput(optional=false){
  const n=Game.clean($('#name').value)||(optional?'小夜灯':'');
  if(!n){$('#name').focus();throw Error('先取一个昵称吧')}
  try{localStorage.setItem('blinkName',n)}catch{}
  return n;
}
function choose(){
  const n=nameInput(true);
  box(`<h2>单人练习</h2><p>${esc(n)} 和 5 位电脑玩家一起上岛。</p><div class="stack">${btn('good','好人　·　点灯找卧底','primary')}${btn('spy','卧底　·　近身和对视','attack')}</div>`);
}
function practice(as,n){
  modal.close();
  const state=Game.create();
  Game.add(state,n);for(const b of ['青团','阿紫','柚子','小蓝','桃酥','卷毛'].filter(x=>x!==n).slice(0,5))Game.add(state,b,true);
  data={mode:'solo',state,role:as};$('#status').textContent='单人练习';
  Game.start(state,Date.now(),as);lastMessage='';changed();
}
function connect(d){
  modal.close();data=d;v=null;layout('center');
  panel.innerHTML='<div class="orb"></div><h2>正在连接小岛</h2>'+btn('quit','取消','plain');
  const ui={
    status:s=>$('#status').textContent=s,changed,received:apply,note,
    failed(s){
      net.stop();$('#status').textContent='未连接';modal.close();v=null;layout('center');
      panel.innerHTML=`<h2>未连接</h2><p>${esc(s)}</p><div class="stack">${btn('retry','重试','primary')}${btn('quit','回到首页')}</div>`;
    }
  };
  net=new Room(data,ui);net.start();
}
function changed(){
  if(!data?.state)return;
  net?.broadcast();apply(Game.viewFor(data.state,1));
}
function send(action,args={}){
  if(!v)return;
  const m={action,epoch:v.epoch,...args};
  try{
    if(data.mode==='guest')net.send(m);
    else if(Game.act(data.state,1,m))changed();
  }catch(e){note(e.message)}
}
function apply(next){
  if(v&&next.phase==='night'&&next.epoch===v.epoch&&next.alive&&next.opened){
    if(next.steps>v.steps)note('星灯已点亮 · 下一盏开始充能');
    if(next.boost&&!v.boost)note('对视成功 · 充能加速');
    if(!v.spy&&next.steps===v.steps&&next.progress===0&&next.taskAt>v.taskAt&&next.taskAt-next.now<=500&&Game.get(next,next.me).pos===v.station)note('顺序不对，再试一次');
  }
  if(v?.epoch!==next.epoch){modal.close();stopMove();target=0;lastMessage=''}
  v=next;offset=v.now-Date.now();data.started=true;store();
  if(v.phase==='lobby')lobby();
  if(v.phase==='night'){
    if(v.message&&lastMessage!==v.message){note(v.message);lastMessage=v.message}
    if(live())play();else sleeping();
  }
  if(v.phase==='meeting')meeting();
  if(v.phase==='end')end();
  clock();
}
function lobby(){
  layout('lobby',true);
  const list=v.players,ok=list.length>=5&&list.every(p=>p.online);
  panel.innerHTML=`<div class="row"><div><small>房间号</small><h2 class="number">${esc(data.code)}</h2></div>${btn('share','邀请好友 ↗','compact primary')}</div>
  <div class="row"><h3>已上岛　${list.length}/8</h3>${btn('rename','改昵称','plain')}</div>
  <div class="people">${list.map(p=>`<div>${nick(p)}<small>${p.id===1?' 房主':!p.online?' 离线':p.id===v.me?' 你':''}</small>${host()&&p.id!==1?btn('remove','×','plain',`data-id="${p.id}" aria-label="移除玩家"`):''}</div>`).join('')}</div>
  <div class="row"><h3>卧底人数</h3>${host()?`<div class="row">${['自动',1,2].map((s,i)=>btn('count',s,'chip '+(v.count===i?'selected':''),'data-id="'+i+'"')).join('')}</div>`:v.spies+' 人'}</div>
  ${host()?btn('start',ok?'开始游戏　·　'+v.spies+' 名卧底':list.length<5?'再等 '+(5-list.length)+' 人上岛':'等待玩家重连','primary full',ok?'':'disabled'):'<p>等待房主开始游戏…</p>'}`;
}
function invite(){return location.href.split('#')[0].split('?')[0]+'#'+data.code}
function share(){
  box(`<h2>邀请好友</h2><div id="qr"></div><h2 class="number">${data.code}</h2>${btn('copy','复制邀请链接','primary full')}`);
  if(typeof QRCode!=='undefined')new QRCode($('#qr'),{text:invite(),width:192,height:192,correctLevel:QRCode.CorrectLevel.M});
}
function sleeping(){
  const key=v.alive?'asleep':'dead';
  if(shell.className===key)return;
  layout(key);
  const ally=v.players.find(p=>p.spy&&p.id!==v.me);
  panel.innerHTML=v.alive?`<div class="closedEye"><svg viewBox="0 0 200 100" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round"><path d="M26 35 Q100 116 174 35 M54 60l-11 15m39-4-4 17m40-17 4 17m24-28 11 15"/></svg></div>
    <h2>你是<span class="${v.spy?'red':'mint'}">${role(v)}</span></h2>
    <p>${v.spy?'走近目标，或诱导对视后出手。':'点日月图标自动前往，留意谁在靠近。'}${ally?'<br>你的同伴是 '+nick(ally):''}</p>
    <div class="time"></div>
    ${btn('open','睁眼','primary full','id="open"')}<p>整局仅一次，闭眼时也可能遇袭。</p>`:
    `<div class="orb"></div><h2>你已出局</h2><p>请保持安静。讨论时可以旁听。</p><div class="time"></div>${solo()?btn('restart','重新练习'):''}`;
}
function html(el,content){
  if(el._prev!==content){el.innerHTML=content;el._prev=content}
}
function targets(){
  return v.players.filter(p=>p.alive&&p.id!==v.me&&!(v.spy&&p.spy));
}
const headings=['↑','↗','→','↘','↓','↙','←','↖'];
function turn(dir){
  if(!live()||modal.open)return;
  send('turn',{dir:(dir+8)%8});
}
const marks=['◆','●','▲','✦'];
function play(){
  if(shell.className!=='play'){
    layout('play',true);
    panel.innerHTML=`<div class="row hud"><div id="role"></div><strong class="time"></strong><div id="points"></div></div>
    <div id="report"></div><div id="route"></div>
    <div class="row move">${[[-1,'←','左'],[10,'↑','上'],[-10,'↓','下'],[1,'→','右']].map(([d,s,name])=>btn('step',s,'','data-id="'+d+'" aria-label="向'+name+'移动"')).join('')}</div>
    <div id="targets"></div><div class="row" id="focus"></div><div id="actions"></div>`;
  }
  const p=me(),opts=targets();
  $('#heading').textContent='视野 '+headings[p.facing];
  if(!opts.some(q=>q.id===target))target=0;
  const q=player(target),lock=q&&Game.mutual(p,q);
  const ally=v.players.find(a=>a.spy&&a.id!==v.me);
  html($('#role'),tag(p)+(ally?' <small>同伴 '+nick(ally)+'</small>':''));
  html($('#points'),'✦ '+v.lit+' / '+v.goal);
  const fallen=v.players.filter(a=>a.body);
  html($('#report'),fallen.length?btn('report','报警　·　'+fallen.map(a=>esc(a.name)).join('、')+' 倒下了','attack full'):'');
  const looking=opts.filter(a=>a.look===p.id);
  const selected=q?`${nick(q)}　${q.opened?'睁眼':'闭眼'} · ${Game.dist(q.pos,p.pos)} 格`:opts.length?'点选视野内的人':'转头寻找玩家';
  html($('#focus'),`<div>${selected}</div>${btn('look',q&&p.look===target?(lock?'对视中 · 断开':'取消注视'):'注视',lock?'attack compact':'compact',q?'':'disabled')}`);
  html($('#targets'),opts.map(a=>btn('target',(a.look===p.id?'◉ ':'')+nick(a),'chip '+(a.id===target?'selected':''),'data-id="'+a.id+'"')).join(''));
  for(const b of document.querySelectorAll('.move button'))b.disabled=!Game.valid(p.pos+Number(b.dataset.id),v.players.length);
  let route='';
  if(!v.spy){
    const moon=v.station===20, dx=Game.col(v.station)-Game.col(p.pos),dy=2-Game.row(p.pos);
    const lamp=moon?'月台':'日台';
    const path=[dy?'↑ '+dy+' 格':'',dx?(dx>0?'→ ':'← ')+Math.abs(dx)+' 格':''].filter(Boolean).join('　');
    route=`<strong>${path?lamp+'　'+path:'已到'+lamp+' · '+(moon?'依次点亮星符':'从 1 点到 6')}</strong>`;
    const prompt=moon?v.pattern.map((a,i)=>`<span class="${i<v.progress?'done':i===v.progress?'next':''}">${marks[a]}</span>`).join(''):'寻找数字 '+(v.progress+1)+' / 6';
    const keys=moon?marks:v.pattern.map((_,i)=>v.pattern.indexOf(i)+1);
    html($('#actions'),`<div class="row"><div class="pattern ${moon?'':'digits'}">${prompt}</div><small id="charge"></small></div><div class="row keys ${moon?'':'digits'}">${keys.map((m,i)=>btn('pulse',m,!moon&&m<=v.progress?'used':'','data-id="'+i+'" aria-label="'+(moon?'点亮 ':'校准 ')+m+'"')).join('')}</div>`);
  }else{
    route=`<strong>${!q?'转头观察，走近目标':lock?'对视中 · 可以隔空出手':Game.dist(q.pos,p.pos)<=1?'已近身 · 在袭击范围内':'靠近目标，或等待对方回望'}</strong>`;
    html($('#actions'),`<div class="row">${btn('strike','袭击','attack','id="strike"')}</div>`);
  }
  html($('#route'),route+`<small>${looking.length?looking.map(nick).join('、')+' 正注视你':p.look?'你在注视 '+nick(player(p.look)):v.spy?'移动或转头会断开注视':'对视可加速充能，也可能遇袭'}</small>`);
}
function meeting(){
  if(shell.className!=='meeting'){
    layout('meeting');
    panel.innerHTML=`<div class="row"><h2>集中讨论</h2><strong class="time"></strong></div>
    <p>${nick(player(v.reporter))} 报警 · ${v.dead.map(id=>nick(player(id))).join('、')} 已倒下</p>
    <div id="chat" role="log"></div>
    <form id="speak" class="row">${field('text','说说你看到了什么…','',90)}<button class="primary compact">发送</button></form>
    <div id="votes"></div>`;
  }
  const chat=$('#chat'),bottom=chat.scrollHeight-chat.clientHeight-chat.scrollTop<40;
  html(chat,v.chat.map(c=>`<div>${nick(player(c.id))}　${esc(c.text)}</div>`).join('')||'<small>夜间已暂停，存活玩家可发言。</small>');
  if(bottom)chat.scrollTop=chat.scrollHeight;
  $('#speak').hidden=!v.alive;
  const list=v.players.filter(p=>p.alive),can=v.alive&&v.myVote===undefined;
  html($('#votes'),`<div class="row"><h3>放逐投票　${list.filter(p=>p.voted).length}/${list.length}</h3><small>超过半数生效</small></div>
  <div class="ballots">${list.map(p=>btn('vote',nick(p)+(p.id===v.me?' · 我':p.voted?' ✓':''),v.myVote===p.id?'selected':'',`data-id="${p.id}" ${can&&p.id!==v.me?'':'disabled'}`)).join('')}
  ${btn('vote','弃权',v.myVote===0?'selected':'','data-id="0" '+(can?'':'disabled'))}</div>
  ${can?'':`<p>${v.alive?'你已投票，等待其他人…':'已出局，仅可旁听。'}</p>`}`);
}
function end(){
  layout('end');
  const won=v.spy===(v.winner==='spy');
  panel.innerHTML=`<div class="eyebrow">${won?'你的阵营获胜':'你的阵营落败'}</div>
    <h2 class="${v.winner==='spy'?'red':'mint'}">${v.winner==='spy'?'卧底':'好人'}获胜</h2><p>${esc(v.why)} · 星灯 ${v.lit}/${v.goal}</p>
    <div class="recap">${v.players.map(p=>`<div>${tag(p)} ${nick(p)}${p.id===v.me?' · 我':''}<small>${p.deadBy||'存活'}${p.spy?'':' · '+p.steps+' 盏'}</small></div>`).join('')}</div>
    ${v.events.length?`<details><summary>对局回放</summary>${v.events.map(s=>'<p>'+esc(s)+'</p>').join('')}</details>`:''}
    <div class="row">${solo()?btn('restart','再练一局','primary')+btn('swap','换个身份'):host()?btn('start','再来一局','primary')+btn('lobby','回大厅'):'<p>等待房主开下一局…</p>'}</div>`;
}

function clock(){
  if(!v||v.phase==='lobby'||v.phase==='end')return;
  const t=now(),sec=at=>Math.max(0,Math.ceil((at-t)/1000));
  const put=(el,txt)=>{if(el.textContent!==txt)el.textContent=txt};
  const left=sec(v.until),pre=sec(v.launch);
  put($('.time'),pre?'准备 '+pre:Math.floor(left/60)+':'+String(left%60).padStart(2,'0'));
  if(!live()){
    if($('#open'))$('#open').disabled=pre>0;
    return;
  }
  if(v.spy){
    const q=player(target);
    const b=$('#strike');
    b.disabled=v.killAt>t||!q||Game.dist(me().pos,q.pos)>1&&!Game.mutual(me(),q);
    put(b,'袭击'+(v.killAt>t?' '+sec(v.killAt)+'s':''));
  }else{
    const d=v.station!==me().pos;
    put($('#charge'),v.taskAt>t+500?'充能 '+sec(v.taskAt)+'s'+(v.boost?' · 已加速':''):d?'请先到任务点':'已点亮 '+v.steps+' 盏');
    for(const b of document.querySelectorAll('.keys button'))b.disabled=d||v.taskAt>t||b.classList.contains('used');
  }
}
function quit(){
  net?.stop();linkCode='';history.replaceState(null,'',location.href.split('#')[0]);home();store();
}
function select(id){
  if(!live()||!targets().some(p=>p.id===id))return;
  target=id;play();clock();
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-do]');if(!b||b.disabled)return;
  const a=b.dataset.do,id=Number(b.dataset.id);
  try{
    if(walk!==null&&a!=='step'&&a!=='turn')stopMove();
    switch(a){
      case 'help':box($('#rules').innerHTML);break;
      case 'close':modal.close();break;
      case 'back':quit();break;
      case 'solo':choose();break;
      case 'spy':case 'good':practice(a,nameInput(true));break;
      case 'restart':case 'swap':practice(a==='swap'?(v.spy?'good':'spy'):data.role,me().name);break;
      case 'create':{
        const state=Game.create();Game.add(state,nameInput());
        connect({mode:'host',code:newCode(),state,seats:{}});break;
      }
      case 'join':
        nameInput();box('<h2>加入房间</h2><div class="stack">'+field('code','6 位房间号','',6,'inputmode="numeric"')+btn('enter','加入房间','primary')+'</div>');$('#code').focus();break;
      case 'enter':{
        const code=$('#code').value.trim();if(!/^\d{6}$/.test(code))throw Error('请输入 6 位房间号');
        connect({mode:'guest',code,name:nameInput(),token:token()});break;
      }
      case 'retry':connect(data);break;
      case 'quit':quit();break;
      case 'leave':box(`<h2>${host()?'解散整个房间？':'确定退出？'}</h2><div class="row">${btn('close','取消')}${btn('quit','确认退出','attack')}</div>`);break;
      case 'share':share();break;
      case 'copy':
        try{await navigator.clipboard.writeText(invite());note('邀请链接已复制')}
        catch{box('<h2>长按复制链接</h2>'+field('address','邀请链接',invite(),150,'readonly'));$('#address').select()}break;
      case 'rename':box('<h2>修改昵称</h2><div class="stack">'+field('newname','新昵称',me().name)+btn('save','保存','primary')+'</div>');break;
      case 'save':send('rename',{name:$('#newname').value});modal.close();break;
      case 'remove':box('<h2>移除 '+nick(player(id))+'？</h2>'+btn('kick','确认移除','attack full','data-id="'+id+'"'));break;
      case 'kick':modal.close();net.remove(id);break;
      case 'count':if(host()&&v.phase==='lobby'){data.state.count=id;changed()}break;
      case 'lobby':if(host()&&v.phase==='end'){Game.lobby(data.state);changed()}break;
      case 'start':if(host()){Game.start(data.state);changed()}break;
      case 'turn':if(live())turn(me().facing+id);break;
      case 'target':select(id);break;
      case 'look':case 'strike':send(a,{target});break;
      case 'step':if(!e.detail)send(a,{dir:id});break;
      case 'pulse':send(a,{key:id});break;
      case 'open':case 'report':send(a);break;
      case 'vote':box('<h2>'+(id?'投票放逐 '+nick(player(id)):'本轮弃权')+'？</h2><div class="row">'+btn('close','取消')+btn('confirm','确认','primary','data-id="'+id+'"')+'</div>');break;
      case 'confirm':modal.close();send('vote',{target:id});break;
    }
  }catch(err){if(modal.open){let tip=modal.querySelector('.error');if(!tip){tip=document.createElement('p');tip.className='error red';modal.append(tip)}tip.textContent=err.message}else note(err.message)}
});
document.addEventListener('submit',e=>{
  e.preventDefault();
  if(e.target.id==='speak'){send('chat',{text:$('#text').value});$('#text').value='';$('#text').focus()}
});
function stopMove(){clearInterval(hold);hold=0;walk=null}
function walkTo(pos){
  if(!live()||!Game.valid(pos,v.players.length))return;
  stopMove();walk=pos;
  const step=()=>{
    if(!live()||modal.open||me().pos===pos)return stopMove();
    send('step',{dir:Game.dir(me().pos,pos)});
  };
  hold=setInterval(step,325);step();
}
function move(dir){
  if(!live()||modal.open)return;
  stopMove();send('step',{dir});
  hold=setInterval(()=>live()&&!modal.open&&Game.valid(me().pos+dir,v.players.length)?send('step',{dir}):stopMove(),325);
}
document.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&e.target.tagName==='INPUT'&&!e.isComposing){
    const a={code:'enter',newname:'save',name:linkCode?'enter':'create'}[e.target.id];
    if(a){e.preventDefault();$('[data-do="'+a+'"]').click()}return;
  }
  if(e.repeat||!live()||e.ctrlKey||e.altKey||e.metaKey||modal.open)return;
  if(e.code==='KeyQ'||e.code==='KeyE'){e.preventDefault();turn(me().facing+(e.code==='KeyQ'?-1:1));return}
  const d={ArrowLeft:-1,KeyA:-1,ArrowRight:1,KeyD:1,ArrowUp:10,KeyW:10,ArrowDown:-10,KeyS:-10}[e.code];
  if(d){e.preventDefault();move(d)}
});
document.addEventListener('keyup',e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyA','KeyD','KeyW','KeyS'].includes(e.code))stopMove()});
document.addEventListener('pointerdown',e=>{
  const b=e.target.closest('[data-do="step"]');if(b&&!b.disabled&&e.button===0)move(+b.dataset.id);
  if(e.target===canvas){drag={x:e.clientX,y:e.clientY,lastX:e.clientX,path:0,pointer:e.pointerId};canvas.setPointerCapture(e.pointerId)}
});
canvas.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.pointer)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  drag.path=Math.max(drag.path,Math.hypot(dx,dy));
  if(live()){
    if(Math.hypot(dx,dy)>14){
      const dir=(Math.round(Math.atan2(dx,-dy)*4/Math.PI)+8)%8;
      if(dir!==drag.dir){drag.dir=dir;turn(dir)}
    }
  }else scene.spin(e.clientX-drag.lastX);
  drag.lastX=e.clientX;
});
document.addEventListener('pointerup',e=>{
  if(drag&&drag.pointer!==e.pointerId)return;
  if(!drag&&walk===null)stopMove();
  if(drag&&live()&&drag.path<9&&Math.abs(e.clientY-drag.y)<10){
    const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
    const id=scene.pick(x,y);
    if(id){stopMove();select(id)}else walkTo(scene.tileAt(x,y));
  }
  drag=null;
});
for(const k of ['blur','pointercancel'])window.addEventListener(k,()=>{drag=null;stopMove()});
function tick(){
  if(data?.state&&v&&Game.tick(data.state))changed();
  clock();
}
document.addEventListener('visibilitychange',()=>{stopMove();tick()});
setInterval(tick,105);
function paint(t){
  requestAnimationFrame(paint);
  if(document.hidden||$('#world').hidden||t-drawAt<(live()?30:45))return;
  drawAt=t;scene.frame(v?{...v,now:now(),target,walk}:null,t);
}
function init(){
  linkCode=location.hash.match(/^#(\d{6})$/)?.[1]||'';
  let saved;
  try{saved=JSON.parse(sessionStorage.getItem(storage))}catch{}
  if(saved&&(!linkCode||saved.code===linkCode)){
    if(saved.state)for(const p of saved.state.players)if(p.id!==1)p.online=false;
    connect(saved);
  }else home();
  requestAnimationFrame(paint);
}
init();
