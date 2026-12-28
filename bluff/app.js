'use strict';
const $=s=>document.querySelector(s);
const app=$('#app'),bar=$('#bar'),modal=$('#modal');
const safe=s=>String(s??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const icons={
  arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
  back:'<path d="M20 12H4m6-6-6 6 6 6"/>',
  book:'<path d="M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14"/>',
  dice:'<rect x="4" y="4" width="16" height="16" rx="4" transform="rotate(-13 12 12)"/><path d="M8 10h.2m3.7 2h.2m3.7 2h.2" stroke-width="3"/>',
  copy:'<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h1"/>',
  qr:'<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h4m-7 3h1m5-6h1m-1 7h1"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  check:'<path d="m4 12 5 5L20 6"/>',
  phone:'<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  plus:'<path d="M5 12h14M12 5v14"/>',
  edit:'<path d="m4 15 12-12 5 5-12 12-6 1zM13 6l5 5"/>',
  eye:'<path d="M2 12Q12-4 22 12 12 28 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  redo:'<path d="M4 9a8 8 0 1 1 1 9M4 3v6h6"/>',
  bulb:'<path d="M9 17c0-4-4-4-4-9a7 7 0 1 1 14 0c0 5-4 5-4 9zM10 21h4"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 5v2"/>'
};
function icon(key,size=20){return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+icons[key]+'</svg>'}
function btn(action,label,cls='primary',attr=''){return '<button type="button" class="'+cls+'" data-do="'+action+'" '+attr+'>'+label+'</button>'}
function tiny(action,key,alt,id=''){return btn(action,icon(key,18),'tiny','aria-label="'+safe(alt)+'" title="'+safe(alt)+'" data-id="'+id+'"')}
const storageKey='youzheci.room.v1',nickKey='youzheci.name';
const read=(k,ss=false)=>{try{return JSON.parse((ss?sessionStorage:localStorage).getItem(k))}catch{return null}};
const write=(k,v,ss=false)=>{try{const store=ss?sessionStorage:localStorage;v===null?store.removeItem(k):store.setItem(k,JSON.stringify(v))}catch{}};
const seenKey='youzheci.seen.v1';
const dictionary=new Set(CARDS.map(c=>c.word));
let memory=[];
function seenWords(){
  const disk=read(seenKey);
  return Array.isArray(disk)?disk.filter(w=>dictionary.has(w)):memory;
}
function remember(word){
  if(!dictionary.has(word))return;
  memory=[word,...seenWords().filter(w=>w!==word)];
  write(seenKey,memory);
}
function ranks(){
  const previous=seenWords();
  // Avoid the last eight words overall and the last three in each category.
  const recent=new Set(previous.slice(0,8));
  const counts=new Map(),byWord=new Map(CARDS.map(c=>[c.word,c.category]));
  for(const word of previous){
    const pack=byWord.get(word),count=counts.get(pack)||0;
    if(count<3)recent.add(word);
    counts.set(pack,count+1);
  }
  const seen=new Set(previous);
  return CARDS.map(c=>recent.has(c.word)?2:seen.has(c.word)?1:0);
}
function drawRound(skip=false,allowRepeat=false){
  if(!admin())return;
  const s=data.state,preferences=[ranks(),...(host()?net.preferences():[])];
  const fresh=i=>!s.uses?.[i]&&preferences.every(rank=>!rank?.[i]);
  if(!allowRepeat&&s.pack!=='全部'&&s.repeatPack!==s.pack&&
     !Game.pool(s.pack).some(fresh)&&Game.pool('全部').some(fresh)){
    const flag='data-id="'+Number(skip)+'"';
    dialog('这组词都有人玩过了','<p>换到混合词库，还能抽到大家都没玩过的词。</p>'+
      btn('mix','切到混合，抽新词','primary',flag)+btn('repeat','继续玩这一类','secondary',flag));
    return;
  }
  Game.deal(s,skip,preferences);
  changed();
}
let data=null,net=null,view=null,linkState='',faceUp=false,hintOpen=false,peek=false;
let codeInput=/^#\d{6}$/.test(location.hash)?location.hash.slice(1):'';
let landing=codeInput?'join':'home',notice='',nick=Game.clean(read(nickKey)),toastId;
const host=()=>data?.mode==='host', local=()=>data?.mode==='local', admin=()=>host()||local();
const save=()=>write(storageKey,data,true);
const invitation=()=>location.href.split(/[?#]/)[0]+'#'+data.code;
const one=id=>view.players.find(p=>p.id===id);
const name=id=>safe(one(id)?.name);
function note(message){
  const el=$('#toast');el.textContent=message;el.classList.add('show');
  clearTimeout(toastId);toastId=setTimeout(()=>el.classList.remove('show'),2600);
}
function dialog(title,contents){
  modal.innerHTML='<div class="row"><h2 id="dialogTitle">'+title+'</h2>'+tiny('close','close','关闭')+'</div>'+contents;
  if(!modal.open)modal.showModal();
}
function rules(){
  dialog('怎么玩？',`<div class="rules">
    <p>3–10 人围坐，或另开语音通话。一人建房，其他人扫码或输入房间号。也可以共用一部手机。</p>
    <h3>01　偷偷看牌</h3><p>大家看到同一个生僻词。每轮一人当大聪明，一人当老实人，其余都是瞎掰王。只有老实人拿到真释义。</p>
    <h3>02　轮流解释</h3><p>老实人用自己的话说真相。瞎掰王现场编，卡壳就点开自己的灵感。每个人都要让大聪明相信自己。</p>
    <h3>03　大聪明追问</h3><p>按屏幕顺序发言后，大聪明抽一道追问题，点人回答，也可以自己提问。有人知道答案？房主可换词重发。</p>
    <h3>04　投给说真话的人</h3><p>大聪明猜对了，和老实人各得 2 分。猜错了，被选中的瞎掰王独得 2 分。每个人都当过一次大聪明后，重新抽顺序。</p>
    <p class="muted">已发过的词会记在本机。加入房间时会把看过、近期看过的词编号发给房主，优先避开全桌的旧词。</p>
    <p class="muted">联机时请让房主保持网页打开。刷新原标签页可尝试恢复。仅与信任的朋友分享房间号。</p></div>`+btn('close','知道了'));
}
function resetCard(){faceUp=false;hintOpen=false;peek=false}
function apply(v){
  if(v.phase==='deal'||v.phase==='talk'){
    v.role=v.me===v.judge?'大聪明':v.definition?'老实人':'瞎掰王';
  }
  const change=!view||view.phase!==v.phase||view.serial!==v.serial||view.me!==v.me;
  if(change){
    resetCard();if(modal.open)modal.close();
  }
  if(v.word&&data.lastRecorded!==v.serial){
    remember(v.word);
    data.lastRecorded=v.serial;
  }
  view=v;
  if(data.mode==='guest'){data.name=one(v.me)?.name||data.name;data.started=true}
  if(!local()&&one(v.me)){nick=one(v.me).name;write(nickKey,nick)}
  save();render();if(change)window.scrollTo(0,0);
}
function changed(){
  if(!admin())return;
  const s=data.state;
  if(host()){data.started=true;net.broadcast()}
  const who=!local()?1:s.phase==='deal'?s.players.find(p=>!s.round.ready.includes(p.id)).id:s.phase==='talk'?s.round.judge:1;
  apply(Game.viewFor(s,who));
}
function status(str){
  linkState=str;
  const label=$('#status');
  if(label){label.textContent=str;label.classList.toggle('warning',str!=='联机正常')}
}
function failed(reason){
  if(data?.started && !/解散|移出|退出/.test(reason)){
    status('连接已中断');
    dialog('连接中断','<p>'+safe(reason)+'</p>'+btn('retry','重新连接')+btn('quit','返回首页','secondary'));
  }else{
    const guest=data?.mode==='guest',code=data?.code;
    leave();notice=reason;
    if(guest){landing='join';codeInput=code}
    render();
  }
}
function connect(){
  net=new Room(data,{ranks,changed,received:apply,note,failed,status});
  linkState='正在连接…';render();net.start();
}
function leave(){
  if(modal.open)modal.close();
  net?.stop();net=null;data=view=null;save();landing='home';notice='';codeInput='';resetCard();
  if(location.hash)history.replaceState(null,'',location.pathname+location.search);
  render();
}
function home(){
  const join=landing==='join';
  return `<section class="hero">
    <img src="./party.svg" class="art" alt="">
    <h1>瞎掰<span>王</span></h1>
  </section>
  <section class="controls">
    ${join?'<div class="row joinHead">'+btn('back',icon('back',18)+' 返回','text')+'<b>加入房间</b></div>':''}
    <form id="start">
    <label for="nick">你的名字</label>
    <div class="input"><input id="nick" maxlength="20" placeholder="起个好记的昵称" autocomplete="off" value="${safe(nick)}" enterkeyhint="${join?'next':'go'}">${tiny('random','dice','随机昵称')}</div>
    ${join?'<label for="code">房间号</label><input id="code" type="text" inputmode="numeric" pattern="[0-9]{6}" autocomplete="off" maxlength="6" value="'+safe(codeInput)+'" placeholder="输入 6 位数字" required>':''}
    ${notice?'<p class="error" role="alert">'+safe(notice)+'</p>':''}
    <button type="submit" class="primary">${join?'进入房间':'创建房间'} ${icon('arrow')}</button>
    </form>
    ${join?'':btn('join','加入房间','secondary')}
    ${btn('local',icon('phone',17)+' 只有一部手机？传着玩','text solo')}
  </section>`;
}
function loading(){
  return '<section class="loading"><img class="float" src="./face.svg" width="68" alt=""><h2>'+(host()?'正在创建房间':'正在加入 '+safe(data.code))+'</h2><p id="status">'+safe(linkState)+'</p>'+btn('quit','取消','text')+'</section>';
}
function badge(p){
  return '<span class="avatar c'+(p.id-1)%6+'">'+safe(Array.from(p.name)[0])+'</span>';
}
function roster(){
  return view.players.map(p=>{
    const edit=local()||p.id===view.me;
    const remove=local()||(host()&&p.id!==1);
    return `<li>${badge(p)}<strong>${safe(p.name)}</strong>${!local()&&p.id===1?'<em>房主</em>':''}${!local()&&p.id===view.me?'<em>我</em>':''}
    <span class="spacer"></span>${!p.online?'<em class="off">离线</em>':''}${p.score?'<b>'+p.score+' 分</b>':''}
    ${edit?tiny('rename','edit','修改'+p.name+'的名字',p.id):''}${remove?tiny('remove','close','移除'+p.name,p.id):''}</li>`;
  }).join('');
}
function lobby(){
  const n=view.players.length,absent=view.players.some(p=>!p.online);
  const invite=local()?'<div class="localTitle"><h2>传着玩</h2><p>加上大家的名字，轮流传手机看牌。</p></div>':
   `<div class="invite"><div><small>房间号</small><div class="code">${data.code}</div></div>
   <div class="inviteActions">${btn('showQr',icon('qr',30),'qbutton','aria-label="邀请二维码"')}${btn('copy',icon('copy',16)+' 复制邀请','text')}</div></div>`;
  return invite+`<div class="row listHead"><h3>房间成员 <small>${n} / 10</small></h3>
   ${!local()?'<small class="'+(linkState!=='联机正常'?'warning':'')+'" id="status">'+safe(linkState)+'</small>':''}</div>
   <ul class="roster">${roster()}</ul>
   ${local()&&n<10?btn('add',icon('plus',18)+' 添加玩家','secondary dashed'):''}
   <div class="row pack"><label for="pack">词库</label>${admin()?'<select id="pack">'+['全部',...new Set(CARDS.map(c=>c.category))].map(k=>'<option '+(k===view.pack?'selected':'')+' value="'+k+'">'+((k==='全部'?'混合':k)+' · '+Game.pool(k).length+' 词')+'</option>').join('')+'</select>':'<b>'+view.pack+'</b>'}</div>
   ${admin()?btn('deal',n<3?'再来 '+(3-n)+' 人就能开局':absent?'等待离线玩家重连':'开始发牌 '+icon('arrow'),'primary',n<3||absent?'disabled':''):'<div class="muted center">等房主发牌…</div>'}
   <p class="foot">${local()?'只用这部手机，不需要联网。':host()?'房主请保持网页打开，离线成员可以移除。':'请用原标签页操作，刷新可尝试重连。'}</p>`;
}
function card(v){
  const text=v.role==='大聪明'?'听完大家的解释，找出唯一知道真实含义的人。':v.role==='老实人'?v.definition:'编一个像真的解释，让大聪明选你。';
  return `<section class="private"><small>你的身份 · ${v.role}</small><div class="word"><span>${safe(v.py)}</span>${safe(v.word)}</div>
  <p>${safe(text)}</p>
  ${v.role==='瞎掰王'?(hintOpen?'<div class="hint"><b>虚构灵感</b>　'+safe(v.hint)+'。</div>':btn('hint',icon('bulb',18)+' 给我一点灵感','text')):''}</section>`;
}
function dealScreen(){
  const ready=view.ready.includes(view.me);
  if(faceUp)return card(view)+btn('ready',ready?'收起卡片':'看完了，收起 '+icon('check'));
  if(ready)return `<div class="center wait"><img width="58" src="./face.svg" alt=""><h2>你的牌已收好</h2><p>等大家看完就可以开讲了。</p>${btn('show',icon('eye',18)+' 再看一眼','secondary')}</div>
    <h3>已看牌　${view.ready.length} / ${view.players.length}</h3><ul class="roster">${view.players.map(p=>'<li>'+badge(p)+'<strong>'+safe(p.name)+'</strong><span class="spacer"></span><small>'+(view.ready.includes(p.id)?'已就绪':p.online?'看牌中':'已离线')+'</small></li>').join('')}</ul>`;
  return `<section class="center"><h2>${local()?'请把手机交给':'轮到你看牌了，'}<br><span class="largename">${name(view.me)}</span></h2>
   <button class="backcard" data-do="show"><img src="./face.svg" alt=""><b>${icon('eye')} 点开我的词卡</b></button>
   <p class="foot">${local()?'第 '+(view.ready.length+1)+' / '+view.players.length+' 位 · ':''}别让身边的人看到你的身份。</p></section>`;
}
function talk(){
  const detective=view.judge===view.me;
  return `<div class="center"><div class="smallword">${view.py}</div><h1 class="term">${view.word}</h1>
  <p>大聪明 <strong>${name(view.judge)}</strong> 听大家按顺序解释</p></div>
  <div class="question"><div class="row"><b>加戏追问</b>${detective||host()?btn('ask',icon('redo',17)+' 换一句','text'):''}</div><p>${view.question}</p></div>
  <div class="row"><h3>发言顺序</h3>${!local()?btn('peek',icon('eye',17)+' 看我的牌','text'):''}</div>
  <ol class="roster">${view.order.map((id,i)=>'<li><small>'+(i+1)+'</small>'+badge(one(id))+'<strong>'+name(id)+'</strong><span class="spacer"></span>'+(!one(id).online?'<em class="off">离线</em>':'')+'</li>').join('')}</ol>
  ${detective?btn('choose',local()?'请 '+name(view.judge)+' 投票':'我来投票 '+icon('arrow')):'<p class="center muted">等大聪明选出说真话的人…</p>'}`;
}
function result(){
  const hit=view.expert===view.choice;
  return `<div class="center"><h2 class="headline">${hit?'大聪明猜对了！':'编得漂亮！'}</h2>
    <p>${name(view.judge)} 选了 ${name(view.choice)}。<br>老实人是 <strong>${name(view.expert)}</strong>。</p></div>
    <section class="answer"><small>${view.category} · 正解</small><h2>${view.word}</h2><p>${view.definition}</p>
    <a href="${safe(view.url)}" target="_blank" rel="noopener noreferrer">查看出处 ↗</a></section>
    <h3>累计得分</h3><ol class="roster">${[...view.players].sort((a,b)=>b.score-a.score).map(p=>'<li>'+badge(p)+'<strong>'+safe(p.name)+'</strong><small>'+(p.id===view.judge?'大聪明':p.id===view.expert?'老实人':'瞎掰王')+'</small><span class="spacer"></span>'+(view.delta[p.id]?'<b class="accent">+'+view.delta[p.id]+'</b>':'')+'<b>'+p.score+' 分</b></li>').join('')}</ol>
    ${admin()?btn('deal','下一轮 '+icon('arrow'),'primary',view.players.some(p=>!p.online)?'disabled':'')+btn('lobby',view.players.some(p=>!p.online)?'有人离线，回大厅调整':'回到大厅','secondary'):'<p class="center muted">等待房主开始下一轮</p>'}`;
}
function render(){
  const homePage=!data;
  bar.innerHTML=(homePage?'<div class="brand"><img width="32" height="32" src="./face.svg" alt="">瞎聊俱乐部</div>':btn('exit',icon('back',18)+' 退出','text'))+
    btn('rules',icon('book',18)+' 玩法','text');
  app.className=homePage?'home':'room';
  if(homePage){app.innerHTML=home();return}
  if(!view){app.innerHTML=loading();return}
  let html='';
  if(view.phase!=='lobby'){
    html='<div class="row round"><b>第 '+view.turn+' 轮</b><small>'+(local()?'单机传阅':'房间 '+data.code)+'</small></div>';
    if(!local()&&(linkState!=='联机正常'||view.players.some(p=>!p.online))){
      html+='<p class="warning">'+(linkState!=='联机正常'?safe(linkState):'有玩家离线，可等待重连或请房主返回大厅。')+'</p>';
    }
  }
  html+=({lobby,deal:dealScreen,talk,result})[view.phase]();
  if(admin()&&['deal','talk'].includes(view.phase)&&!faceUp)
    html+='<div class="tools">'+btn('skip',icon('redo',16)+' 换词','text')+btn('cancelRound','返回大厅','text')+'</div>';
  if(admin()&&view.phase==='lobby'&&view.players.some(p=>p.score))html+=btn('reset','清空得分','text solo');
  app.innerHTML=html;
}
function cmd(action,extra={}){
  const m={action,serial:view.serial,...extra};
  if(admin()){if(Game.act(data.state,view.me,m,true))changed()}
  else net.send(m);
}
function playerDialog(id){
  const player=one(id);
  dialog(player?'修改名字':'添加玩家','<form id="person" data-id="'+id+'"><input id="newname" autocomplete="off" aria-label="玩家名字" maxlength="20" placeholder="输入名字" value="'+safe(player?.name||'')+'" required>'+btn('randomPerson',icon('dice',18)+' 随机一个','text')+'<button class="primary">确定</button></form>');
  $('#newname').focus();$('#newname').select();
}
function randomName(){
  const pick=str=>{const list=str.split(' ');return list[Math.floor(Math.random()*list.length)]};
  let n;do{n=pick('认真 犯困 冲浪 熬夜 摸鱼 滑水 脆皮 路过 神秘 冷面')+pick('土豆 橘子 猫头鹰 水豚 饭团 海獭 小狗 柠檬 芋圆 企鹅')}while(n===nick||view?.players.some(p=>p.name===n));return n;
}
function confirmAction(title,desc,action,label,id=0){
  dialog(title,'<p>'+desc+'</p>'+btn(action,label,'primary','data-id="'+id+'"')+btn('close','取消','secondary'));
}
function offline(){
  const s=Game.create();if(nick)Game.add(s,nick);
  data={mode:'local',state:s};changed();
  if(!s.players.length)playerDialog(0);
}
function submit(ev){
  ev.preventDefault();
  const form=ev.target;
  if(form.id==='start'){
    if(data)return;
    nick=Game.clean($('#nick').value);
    if(!nick){note('先起个名字，或点骰子随机一个');$('#nick').focus();return}
    write(nickKey,nick);
    if(landing==='join'){
      codeInput=$('#code').value.trim();
      if(!/^\d{6}$/.test(codeInput)){note('房间号是 6 位数字');return}
      data={mode:'guest',name:nick,code:codeInput,token:token()};
    }else{
      const state=Game.create();Game.add(state,nick);
      data={mode:'host',state,code:newCode(),seats:{}};
    }
    notice='';connect();
  }else if(form.id==='person'){
    const id=Number(form.dataset.id),n=Game.clean($('#newname').value);
    if(!n)throw Error('名字不能为空');
    if(view.players.some(p=>p.id!==id&&p.name.toLowerCase()===n.toLowerCase()))throw Error('这个名字有人用啦');
    if(id){
      if(local()){data.state.players.find(p=>p.id===id).name=n;changed()}
      else cmd('rename',{name:n});
    }else if(local()){Game.add(data.state,n);changed()}
    modal.close();
  }
}
async function action(a,id){
  if(['join','back','local'].includes(a))nick=Game.clean($('#nick')?.value);
  switch(a){
    case 'rules':rules();break;
    case 'close':modal.close();break;
    case 'random':nick=randomName();$('#nick').value=nick;break;
    case 'randomPerson':$('#newname').value=randomName();break;
    case 'join':landing='join';notice='';render();$('#code').focus();break;
    case 'back':landing='home';notice='';codeInput='';history.replaceState(null,'',location.pathname+location.search);render();break;
    case 'quit':leave();break;
    case 'retry':modal.close();net.attempts=0;net.start();break;
    case 'local':offline();break;
    case 'copy':{
      const link=invitation();
      try{await navigator.clipboard.writeText('来玩「瞎掰王」 房间号 '+data.code+'\n'+link);note('邀请链接和房间号已复制')}
      catch{dialog('复制邀请链接','<input readonly aria-label="邀请链接" id="url" value="'+safe(link)+'">');$('#url').select()}
      break;
    }
    case 'showQr':
      dialog('扫码加入 '+data.code,'<div id="qr"></div><p class="center muted">用手机扫码，或输入上方房间号。</p>'+btn('copy','复制邀请链接'));
      if(typeof QRCode==='function')new QRCode($('#qr'),{text:invitation(),width:240,height:240,correctLevel:QRCode.CorrectLevel.M});
      else $('#qr').textContent='请复制链接邀请好友';
      break;
    case 'exit':confirmAction(host()?'解散房间？':'离开房间？',host()?'所有人都会退出，当前得分将清空。':local()?'当前得分将清空。':'离开后，正在进行的回合可能需要重新开始。','quit',host()?'解散房间':'确认离开');break;
    case 'rename':playerDialog(id);break;
    case 'add':playerDialog(0);break;
    case 'remove':confirmAction('移除 '+name(id)+'？','这位玩家的得分也会被清空。','drop','确认移除',id);break;
    case 'drop':
      modal.close();
      if(local()){data.state.players=data.state.players.filter(p=>p.id!==id);changed()}
      else if(host())net.remove(id);
      break;
    case 'deal':drawRound();break;
    case 'mix':case 'repeat':
      if(admin()){
        modal.close();
        if(a==='mix')data.state.pack='全部';
        else data.state.repeatPack=data.state.pack;
        drawRound(Boolean(id),true);
      }
      break;
    case 'skip':confirmAction('换一个词？','本轮不计分，大聪明不变，其他人重新抽身份。','replace','重新发牌');break;
    case 'replace':modal.close();drawRound(true);break;
    case 'show':faceUp=true;render();break;
    case 'hint':hintOpen=true;if(peek)showPeek();else render();break;
    case 'ready':{
      if(!faceUp||view.phase!=='deal')return;
      resetCard();render();
      if(!view.ready.includes(view.me))cmd('ready');break;
    }
    case 'ask':cmd('ask');break;
    case 'peek':showPeek();break;
    case 'choose':
      dialog('谁说的是真的？','<p>选出你认为的老实人。</p>'+view.order.map(k=>btn('vote',badge(one(k))+name(k)+icon('arrow',17),'secondary choice','data-id="'+k+'"')).join(''));
      break;
    case 'vote':confirmAction('确定选 '+name(id)+'？','确认后，所有人都会看到答案。','confirmVote','确认并揭晓',id);break;
    case 'confirmVote':modal.close();cmd('vote',{choice:id});break;
    case 'cancelRound':confirmAction('结束本轮？','本轮不计分，保留之前的得分。','lobby','回到大厅');break;
    case 'lobby':if(admin()){modal.close();Game.lobby(data.state);changed()}break;
    case 'reset':confirmAction('清空得分？','保留当前玩家和词库。','zero','清空得分');break;
    case 'zero':if(admin()){modal.close();data.state.players.forEach(p=>p.score=0);data.state.turn=0;data.state.judges=[];changed()}break;
  }
}
function showPeek(){
  peek=true;dialog('仅自己可见',card(view)+btn('close','收起词卡'));
}
function error(e){
  if(modal.open){
    let p=modal.querySelector('.error');
    if(!p){p=document.createElement('p');p.className='error';modal.appendChild(p)}
    p.textContent=e.message;
  }else note(e.message);
}
document.addEventListener('submit',e=>{try{submit(e)}catch(err){error(err)}});
document.addEventListener('click',e=>{
  const target=e.target.closest('[data-do]');
  if(target&&!target.disabled)action(target.dataset.do,Number(target.dataset.id)).catch(error);
});
document.addEventListener('change',e=>{
  if(e.target.id==='pack'&&admin()&&data.state.phase==='lobby'){
    data.state.pack=e.target.value;data.state.repeatPack=null;changed();
  }
});
document.addEventListener('input',e=>{if(e.target.id==='code')e.target.value=e.target.value.replace(/\D/g,'').slice(0,6)});
modal.addEventListener('close',()=>{peek=false;if(!modal.open)modal.innerHTML=''});
modal.addEventListener('cancel',e=>{if(linkState==='连接已中断'&&$('#modal [data-do=retry]'))e.preventDefault()});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    if(peek)modal.close();
    if(faceUp){resetCard();render()}
  }else if(net?.peer?.disconnected)net.reconnect();
});
function init(){
  const previous=read(storageKey,true);
  if(previous && (!codeInput||codeInput===previous.code) && ['local','host','guest'].includes(previous.mode)){
    data=previous;
    if(local()){changed();return}
    if(host())data.state.players.forEach(p=>p.online=p.id===1);
    connect();
  }else render();
}
init();
