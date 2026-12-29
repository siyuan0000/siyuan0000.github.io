'use strict';
const $=s=>document.querySelector(s),panel=$('#panel'),shell=$('#shell'),modal=$('#modal'),canvas=$('#island');
const scene=Scene.make(canvas), storage='blink5';
let data=null,net=null,v=null,target=0,offset=0,walk=null,lastMessage='',hold=0,toastTimer,linkCode='',drag,drawAt=0;
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=()=>Date.now()+offset, player=id=>Game.get(v,id), me=()=>player(v.me);
const solo=()=>data?.mode==='solo', host=()=>data?.mode==='host', live=()=>v?.phase==='night'&&v.opened&&v.alive;
const role=p=>p.spy?'卧底':'好人',tag=p=>`<span class="badge ${p.spy?'bad':''}">${role(p)}</span>`;
const nick=p=>`<b style="color:${COLORS[p.color]}">${esc(p.name)}</b>`;
const btn=(a,s,cl='',extra='')=>`<button data-do="${a}" class="${cl}" ${extra}>${s}</button>`;
const field=(id,placeholder,val='',len=8,extra='')=>`<input id="${id}" autocomplete="off" placeholder="${placeholder}" aria-label="${placeholder}" value="${esc(val)}" maxlength="${len}" ${extra}>`;
let plan=null,aim=null,peekUntil=0,replay=null,pinned=0,pressedId=0;
const playing=()=>v?.phase==='night'&&v.alive;
const planning=()=>playing()&&!live()&&!v.closeAt;
const canFace=()=>live()||planning();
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
  $('#exit').hidden=!data;$('#report').hidden=key!=='play';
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
  const reset=v?.epoch!==next.epoch;
  const opening=next.phase==='night'&&next.alive&&next.opened&&(reset||!v?.opened);
  if(reset){
    modal.close();stopMove();target=0;lastMessage='';plan=aim=null;peekUntil=0;replay=null;pinned=pressedId=0;
    clearTimeout(toastTimer);$('#toast').hidden=true;
  }else if(next.phase==='night'&&next.alive){
    if(next.boost&&!v.boost)note('对视成功 · 已加速，转头可断开');
    if(next.notes[0]&&next.notes[0]!==v.notes[0])note(next.notes[0]);
    if(next.opened&&v.opened&&next.progress===0&&next.taskAt>v.taskAt&&next.taskAt-next.now===420)note('顺序不对，再试一次');
  }
  if(!next.opened){stopMove();target=pinned=pressedId=0}
  v=next;offset=v.now-Date.now();data.started=true;store();
  if(v.phase==='lobby')lobby();
  if(v.phase==='night'){
    if(v.message&&lastMessage!==v.message){note(v.message);lastMessage=v.message}
    if(v.alive)play();else spectate();
  }
  if(v.phase==='meeting')meeting();
  if(v.phase==='end')end();
  clock();
  if(opening){
    if(modal.open)modal.close();
    const dest=plan,face=aim;plan=aim=null;
    if(face!=null&&face!==me().facing)turn(face);
    $('#heading').textContent='视野 '+headings[face??me().facing];
    if(dest!=null)walkTo(dest);
  }
}
function lobby(){
  layout('lobby',true);
  const list=v.players,ok=list.length>=5&&list.every(p=>p.online);
  panel.innerHTML=`<div class="row"><div><small>房间号</small><h2 class="number">${esc(data.code)}</h2></div>${btn('share','邀请好友 ↗','compact primary')}</div>
  <div class="row"><h3>已上岛　${list.length}/8</h3>${btn('rename','改昵称','plain')}</div>
  <div class="people">${list.map(p=>`<div>${nick(p)}<small>${p.id===1?' 房主':!p.online?' 离线':p.id===v.me?' 你':''}</small>${host()&&p.id!==1?btn('remove','×','plain',`data-id="${p.id}" aria-label="移除玩家"`):''}</div>`).join('')}</div>
  <div class="row"><h3>卧底人数</h3>${host()?`<div class="row">${(list.length<7?['自动',1]:['自动',1,2]).map((s,i)=>btn('count',s,'chip '+((list.length<7&&v.count===2?0:v.count)===i?'selected':''),'data-id="'+i+'"')).join('')}</div>`:v.spies+' 人'}</div>
  <p class="tip">大家全程看手机、当面聊。闭眼只指角色，出局后请保密。开局点「身份」私看。</p>
  ${host()?btn('start',ok?'开始游戏　·　'+v.spies+' 名卧底':list.length<5?'再等 '+(5-list.length)+' 人上岛':'等待玩家重连','primary full',ok?'':'disabled'):'<p>等待房主开始游戏…</p>'}`;
}
function invite(){return location.href.split('#')[0].split('?')[0]+'#'+data.code}
function share(){
  box(`<h2>邀请好友</h2><div id="qr"></div><h2 class="number">${data.code}</h2>${btn('copy','复制邀请链接','primary full')}`);
  if(typeof QRCode!=='undefined')new QRCode($('#qr'),{text:invite(),width:192,height:192,correctLevel:QRCode.CorrectLevel.M});
}
function spectate(){
  if(shell.className==='watch')return;
  layout('watch',true);
  panel.innerHTML='<h2>你已出局</h2><p>现在可以旁观全岛。请保持沉默，别让邻座看到你的屏幕。</p><div class="time"></div>'+(solo()?btn('restart','重新练习'):'');
}
function html(el,content){
  if(el._prev!==content){el.innerHTML=content;el._prev=content}
}
function targets(){
  return v.players.filter(p=>p.alive&&p.id!==v.me);
}
const headings=['↑','↗','→','↘','↓','↙','←','↖'],marks=['◆','●','▲','✦'];
function turn(dir){
  if(!canFace()||modal.open)return;
  dir=(dir+8)%8;
  if(planning()){aim=dir;play();clock()}else send('turn',{dir});
}
function routeTo(pos){
  return Game.path(me().pos,pos,v.players.length,v.trees);
}
function valid(pos){return Game.valid(pos,v.players.length)&&!v.trees.includes(pos)}
function prepare(pos){
  if(!planning()||!valid(pos))return;
  plan=pos===me().pos?null:pos;play();clock();
}
function showNotes(){
  box('<h2>我的线索</h2>'+(v.notes.map(s=>'<p>'+esc(s)+'</p>').join('')||'<p>按下方符号听脚步，或睁眼后记下目击。线索只给你自己看。</p>'));
}
function play(){
  if(shell.className!=='play'){
    layout('play',true);
    panel.innerHTML=`<div class="row hud"><div id="role">${btn('identity','身份','chip','id="identity"')}${btn('notes','线索','chip')}</div><strong class="time"></strong><div id="points"></div></div>
    <div id="route"><strong id="cue"></strong><small id="hint"></small></div>
    <div class="row move">${[[-1,'←','左'],[10,'↑','上'],[-10,'↓','下'],[1,'→','右']].map(([d,s,name])=>btn('step',s,'','data-id="'+d+'" aria-label="向'+name+'移动"')).join('')}</div>
    <div id="targets"></div><div class="row" id="focus"></div><div id="actions"></div>`;
  }
  const p=me(),opts=targets(),on=live(),before=planning(),lamp=v.station===20?'月台':'日台';
  $('#heading').textContent=(before?'预瞄 ':on?'视野 ':'听风 ')+headings[aim??p.facing];
  for(const b of document.querySelectorAll('#sight button'))b.disabled=!canFace();
  if(!opts.some(q=>q.id===pinned))pinned=0;
  // Retain an explicit selection. Otherwise prefer mutual gaze, then closest.
  const rank=q=>q.spy?100:v.since&&q.id===p.look?-1:Game.dist(p.pos,q.pos);
  const previous=target;
  target=pinned||opts.slice().sort((a,b)=>rank(a)-rank(b)||Number(b.id===target)-Number(a.id===target))[0]?.id||0;
  html($('#points'),'✦ '+v.lit+' / '+v.goal);
  const fallen=v.players.filter(a=>a.body);
  html($('#report'),on&&fallen.length?btn('report','报警 · '+fallen.map(a=>esc(a.name)).join('、')+' 倒下了','attack compact'):'');
  if(on){
    const strip=$('#targets');
    html(strip,opts.length?opts.map(a=>{
      const gap=Game.dist(p.pos,a.pos);
      return btn('target',(a.opened?'◉ ':'○ ')+nick(a)+' <small>'+(gap?gap+'格':'同格')+'</small>',
        'chip '+(a.id===target?'selected':'')+(a.id===pinned?' pinned':''),'data-id="'+a.id+'"');
    }).join(''):'<small>滑动棋盘转头 · 点空格走过去</small>');
    if(previous!==target&&target){
      const active=$('#targets .selected');
      if(active)strip.scrollLeft=active.offsetLeft-strip.offsetLeft-(strip.clientWidth-active.offsetWidth)/2;
    }
    html($('#focus'),btn('go','去'+lamp,'primary',p.pos===v.station?'disabled':'')+
      btn('wave',v.wave?'回望':'招手','','id="wave"')+btn(v.spy?'strike':'record',v.spy?'出手':'记下','','id="skill"'));
  }else{
    html($('#targets'),before?Game.lamps(v.players.length).map((pos,i)=>btn('plan','预走到'+Game.names[i],'chip '+(plan===pos?'selected':''),'data-id="'+pos+'"')).join('')+btn('cancel','重置','chip'):
      '<small>本夜已睁过眼 · 听脚步，和朋友核对位置</small>');
    html($('#focus'),before?btn('open','睁眼','primary','id="open"')+btn('auto','自动睁眼','','id="auto"'):
      btn('notes','看线索','primary')+btn('help','玩法'));
  }
  for(const b of document.querySelectorAll('.move button'))b.disabled=!canFace()||!valid((before?plan??p.pos:p.pos)+Number(b.dataset.id));
  const symbols=!on||v.station===20;
  const prompt=symbols?v.pattern.map((a,i)=>`<span class="${i<v.progress?'done':i===v.progress?'next':''}">${marks[a]}</span>`).join(''):'寻找数字 '+(v.progress+1)+' / 6';
  const keys=symbols?marks:v.pattern.map((_,i)=>v.pattern.indexOf(i)+1);
  const verb=on?symbols?'点亮 ':'校准 ':'听风 ';
  html($('#actions'),`<div class="row"><div class="pattern ${symbols?'':'digits'}">${prompt}</div><small id="charge"></small></div><div class="row keys ${symbols?'':'digits'}">${keys.map((m,i)=>btn(on?'pulse':'listen',m,!symbols&&m<=v.progress?'used':'','data-id="'+i+'" aria-label="'+verb+m+'"')).join('')}</div>`);
}
function meeting(){
  if(shell.className!=='meeting'){
    layout('meeting');
    panel.innerHTML=`<div class="row"><h2>${solo()?'放逐投票':'当面讨论'}</h2><strong class="time"></strong></div>
    <p>第 ${v.night} 夜 · ${v.reporter?nick(player(v.reporter))+' 报警':'天亮了'} · ${v.dead.length?v.dead.map(id=>nick(player(id))).join('、')+' 已出局':'平安夜'}</p>
    ${v.alive&&v.notes.length?'<details open><summary>我的线索 · 仅自己可见</summary>'+v.notes.map(x=>'<p>'+esc(x)+'</p>').join('')+'</details>':''}
    <div id="votes"></div>`;
  }
  const list=v.players.filter(p=>p.alive),can=v.alive&&v.myVote===undefined;
  html($('#votes'),`<div class="row"><h3>已投票　${list.filter(p=>p.voted).length}/${list.length}</h3><small>${Math.floor(list.length/2)+1} 票放逐</small></div>
  <div class="ballots">${list.map(p=>btn('vote',nick(p)+(p.id===v.me?' · 我':p.voted?' ✓':''),v.myVote===p.id?'selected':'',`data-id="${p.id}" ${can&&p.id!==v.me?'':'disabled'}`)).join('')}
  ${btn('vote','弃权',v.myVote===0?'selected':'','data-id="0" '+(can?'':'disabled'))}</div>
  ${can?'':`<p>${v.alive?'你已投票，等待其他人…':'你已出局，请保持安静。'}</p>`}`);
}
function end(){
  layout('end');
  const won=v.spy===(v.winner==='spy');
  panel.innerHTML=`<div class="eyebrow">${won?'你的阵营获胜':'你的阵营落败'}</div>
    <h2 class="${v.winner==='spy'?'red':'mint'}">${v.winner==='spy'?'卧底':'好人'}获胜</h2><p>${esc(v.why)} · 星灯 ${v.lit}/${v.goal}</p>
    ${v.reel.length?'<div class="film"><canvas id="replay" aria-label="全岛回放"></canvas><div class="row"><strong id="caption"></strong>'+btn('again','重播','chip')+'</div></div>':''}
    <div class="recap">${v.players.map(p=>`<div>${tag(p)} ${nick(p)}${p.id===v.me?' · 我':''}<small>${p.deadBy||'存活'}${p.spy?'':' · '+p.steps+' 盏'}</small></div>`).join('')}</div>
    ${v.events.length?`<details><summary>完整记录</summary>${v.events.map(s=>'<p>'+esc(s)+'</p>').join('')}</details>`:''}
    <div class="row">${solo()?btn('restart','再练一局','primary')+btn('swap','换个身份'):host()?btn('start','再来一局','primary')+btn('lobby','回大厅'):'<p>等待房主开下一局…</p>'}</div>`;
  if(v.reel.length)beginReplay();
}
function beginReplay(){
  const frames=[];
  for(const f of v.reel){
    frames.push(f);
    if(f.at(-1))for(let i=0;i<(f.at(-1).includes('淘汰')?10:5);i++)frames.push(f);
  }
  replay={scene:Scene.make($('#replay')),at:null,last:-1,frames};
}
function playFilm(t){
  if(!replay||!v?.reel?.length)return;
  const r=replay;
  if(r.at===null)r.at=t;
  const i=Math.min(r.frames.length-1,Math.floor((t-r.at)*r.frames.length/12000));
  const [night,sec,...cells]=r.frames[i];cells.pop();
  if(i!==r.last){
    r.last=i;
    const recent=r.frames.slice(0,i+1).reverse().find(f=>f[0]===night&&f.at(-1));
    $('#caption').textContent='第 '+night+' 夜 · '+sec+' 秒　'+(recent?.at(-1)||'全岛回放');
  }
  const players=v.players.map((p,k)=>{
    const code=cells[k];
    return {...p,pos:code<0?undefined:code%30,facing:Math.floor(code%240/30),opened:code>=240&&code<480,alive:code>=0&&code<480,body:code>=480};
  });
  r.scene.frame({phase:'night',me:0,game:night,players,trees:v.scenery[night-1],overview:true},t);
}
function clock(){
  if(!v||v.phase==='lobby'||v.phase==='end')return;
  const t=now(),sec=at=>Math.max(0,Math.ceil((at-t)/1000));
  const put=(el,txt)=>{if(el.textContent!==txt)el.textContent=txt};
  const left=sec(v.until),pre=sec(v.launch);
  put($('.time'),pre?'准备 '+pre:(playing()?'第 '+v.night+' 夜 · ':'')+left+'s');
  if(!playing())return;
  const p=me(),q=player(target),on=live(),before=planning(),moon=v.station===20,lamp=moon?'月台':'日台';
  const ally=v.players.find(a=>a.id!==v.me&&a.spy);
  put($('#identity'),peekUntil>t?role(p):'身份');
  let cue='',hint='',charge='';
  if(!on){
    const auto=sec(v.openAt);
    if(before){
      $('#open').disabled=pre>0;
      put($('#open'),pre?'准备中':'睁眼 15s');
      put($('#auto'),auto+'s 后睁眼'+(v.scheduled?' · 撤销':auto>5?' · 提前':''));
      $('#auto').disabled=!v.scheduled&&auto<=5;
    }
    cue=pre?'点「身份」私看 · 全程可当面聊':before?'闭眼听风 · 按顺序点下方星符':'已闭眼 · 继续点星符听脚步';
    hint=before?(plan==null?'可预选路线，睁眼后自动步行':'已规划 '+(routeTo(plan).length-1)+' 步 · 睁眼后出发')+(v.spy&&t<v.killAt?' · 保护 '+sec(v.killAt)+'s':''):v.notes[0]||'听到的脚步不含你自己';
    if(before&&v.notes[0]&&plan==null)hint=v.notes[0];
    charge=v.taskAt>t+250?'回声 '+sec(v.taskAt)+'s':'听近 6 秒脚步';
  }else{
    const gap=q?Game.dist(p.pos,q.pos):Infinity,locked=v.since&&p.look&&player(p.look);
    const elapsed=locked?t-v.since:0,at=p.pos===v.station;
    const reach=q&&!q.spy&&(gap<=1||locked&&locked.id===target&&elapsed>=2000);
    const b=$('#skill');
    b.disabled=v.spy?!reach||t<v.killAt:!q;
    if(v.spy)put(b,v.killAt>=v.until?'已出手':v.killAt>t?'出手 '+sec(v.killAt)+'s':'出手');
    $('#wave').disabled=!v.wave&&(!q||!gap||t<v.waveAt);
    const action=at?(moon?'依次点星符':'从 1 点到 6'):'去'+lamp+' · '+(routeTo(v.station).length-1)+' 步';
    cue='睁眼 '+sec(v.closeAt)+'s · '+action;
    hint=v.wide?'日台环视 '+sec(v.wideUntil)+'s · 树后仍不可见':q?q.name+' · '+(q.opened?'睁眼':'闭眼')+' · '+gap+' 格'+(q.spy?' · 同伴':''):v.notes[0]||'转头寻找朋友，招手邀请对视';
    if(on&&v.spy&&v.killAt>=v.until)hint='本夜已出手 · 可继续伪装点灯';
    if(v.wave&&!locked)hint=player(v.wave.id).name+' 向你招手 '+headings[v.wave.dir]+' · 点回望';
    if(locked&&elapsed>=500)hint='与 '+locked.name+' 对视 '+(elapsed/1000).toFixed(1)+'s · '+(elapsed>=2000?'可被袭击，转头断开':elapsed>=1500?'已加速，快转头！':'1.5s 加速 / 2s 危险');
    charge=v.taskAt>t+450?'充能 '+sec(v.taskAt)+'s':!at?'到'+lamp+'后操作':v.spy?'模拟点灯':moon?'依次点亮':'按数字顺序';
  }
  if(peekUntil>t)hint=ally?'同伴 '+ally.name+' · 每夜共一次出手':v.spy?'近身或对视 2 秒可出手 · 点灯可伪装':'点灯或找齐卧底 · 当心对视超过 2 秒';
  put($('#cue'),cue);put($('#hint'),hint);put($('#charge'),charge);
  for(const b of document.querySelectorAll('.keys button'))b.disabled=on&&v.station!==p.pos||v.taskAt>t||b.classList.contains('used');
}
function quit(){
  net?.stop();linkCode='';history.replaceState(null,'',location.href.split('#')[0]);home();store();
}
function select(id){
  if(!live()||!targets().some(p=>p.id===id))return;
  pinned=pinned===id?0:id;target=id;play();clock();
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
      case 'identity':peekUntil=peekUntil>now()?0:now()+2700;clock();break;
      case 'notes':showNotes();break;
      case 'again':beginReplay();break;
      case 'plan':prepare(id);break;
      case 'cancel':plan=aim=null;play();clock();break;
      case 'auto':send('schedule');break;
      case 'go':walkTo(v.station);break;
      case 'turn':if(canFace())turn((aim??me().facing)+id);break;
      case 'target':select(id);break;
      case 'wave':
        if(v.wave){
          pinned=target=v.wave.id;
          if(player(target)?.alive)send('look',{target});else turn(v.wave.dir);
          play();clock();
        }
        else if(target){send('wave',{target});note('已招手 · 对方睁眼时能看到邀请')}
        break;
      case 'record':case 'strike':{
        // A different player may move into range between touch-down and release.
        const chosen=e.detail&&pressedId?pressedId:target;pressedId=0;
        if(chosen!==target){note('目标已变化，请重新选择');break}
        send(a,{target:chosen});break;
      }
      case 'step':if(planning())prepare((plan??me().pos)+id);else if(!e.detail)send(a,{dir:id});break;
      case 'listen':case 'pulse':send(a,{key:id});break;
      case 'open':case 'report':send(a);break;
      case 'vote':box('<h2>'+(id?'投票放逐 '+nick(player(id)):'本轮弃权')+'？</h2><div class="row">'+btn('close','取消')+btn('confirm','确认','primary','data-id="'+id+'"')+'</div>');break;
      case 'confirm':modal.close();send('vote',{target:id});break;
    }
  }catch(err){if(modal.open){let tip=modal.querySelector('.error');if(!tip){tip=document.createElement('p');tip.className='error red';modal.append(tip)}tip.textContent=err.message}else note(err.message)}
});
function stopMove(){clearInterval(hold);hold=0;walk=null}
function walkTo(pos){
  if(!live()||!valid(pos))return;
  stopMove();walk=pos;
  const step=()=>{
    if(!live()||modal.open||me().pos===pos)return stopMove();
    const route=routeTo(pos);if(route.length<2)return stopMove();
    send('step',{dir:route[1]-me().pos});
  };
  hold=setInterval(step,325);step();
}
function move(dir){
  if(!live()||modal.open)return;
  stopMove();send('step',{dir});
  hold=setInterval(()=>live()&&!modal.open&&valid(me().pos+dir)?send('step',{dir}):stopMove(),325);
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
  pressedId=e.target.closest('#skill')?target:0;
  const b=e.target.closest('[data-do="step"]');if(b&&!b.disabled&&e.button===0)move(+b.dataset.id);
  if(e.target===canvas){drag={x:e.clientX,y:e.clientY,lastX:e.clientX,path:0,pointer:e.pointerId};canvas.setPointerCapture(e.pointerId)}
});
canvas.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.pointer)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  drag.path=Math.max(drag.path,Math.hypot(dx,dy));
  if(canFace()){
    if(Math.hypot(dx,dy)>14){
      const dir=(Math.round(Math.atan2(dx,-dy)*4/Math.PI)+8)%8;
      if(dir!==drag.dir){drag.dir=dir;turn(dir)}
    }
  }else if(!playing())scene.spin(e.clientX-drag.lastX);
  drag.lastX=e.clientX;
});
document.addEventListener('pointerup',e=>{
  if(drag&&drag.pointer!==e.pointerId)return;
  if(!drag&&walk===null)stopMove();
  if(drag&&canFace()&&drag.path<9&&Math.abs(e.clientY-drag.y)<10){
    const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
    const id=scene.pick(x,y);
    if(planning())prepare(scene.tileAt(x,y));else if(id){stopMove();select(id)}else walkTo(scene.tileAt(x,y));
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
  if(document.hidden||t-drawAt<(live()?30:45))return;
  drawAt=t;
  if(v?.phase==='end')return playFilm(t);
  if($('#world').hidden)return;
  scene.frame(v?{...v,now:now(),target,walk:walk??plan,aim}:null,t);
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
