// The host owns this state. Only viewFor() may cross a data channel.
const Game = (() => {
  const questions = [
    '用一句话讲给五岁小孩听，你会怎么说？',
    '如果把这个词写进日记，前后两句是什么？',
    '这个词最容易让人误会的地方是什么？',
    '给你十秒钟，画出来或比划一下。',
    '假装你在录科普节目。第一句怎么开场？',
    '什么人最有可能在工作中用到这个词？',
    '能举个具体例子吗？越具体越好。',
    '如果有人不信，你会带他去哪儿找证据？',
    '你第一次听说它，是在什么场合？',
    '哪一个字最关键？为什么？',
    '如果非要换个名字，你会管它叫什么？',
    '用新闻标题的语气，再解释一次。'
  ];
  const extras = [
    '从一个常见的误解讲起，再举个日常反例',
    '把它讲成一个曾经轰动一时的实验，交代实验条件',
    '给它安排一个很少有人知道的别名，再解释名字的由来',
    '编一个亲眼见过的场景，说清地点和季节',
    '给它安排两种相反的类型，解释两者的差别',
    '想象你刚看完一部纪录片，复述其中的一个镜头'
  ];
  const shuffle = input => {
    const out = input.slice();
    for(let i=out.length-1;i>0;i--){
      const j = Math.floor(Math.random()*(i+1));
      [out[i],out[j]] = [out[j],out[i]];
    }
    return out;
  };
  function clean(name){
    if(typeof name !== 'string')return '';
    return Array.from(name.replace(/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069]/g,'').trim()).slice(0,10).join('');
  }
  function create(){
    return {phase:'lobby',players:[],turn:0,uses:[],judges:[],next:1,pack:'全部',round:null};
  }
  function validName(s,name,exclude){
    const n=clean(name);
    if(!n)throw Error('先给自己起个名字吧');
    if(s.players.some(p=>p.id!==exclude && p.name.toLowerCase()===n.toLowerCase()))throw Error('这个名字有人用啦，换一个吧');
    return n;
  }
  function add(s,name){
    if(s.phase!=='lobby')throw Error('已经开局，请房主在这轮结束后回到大厅');
    if(s.players.length>=10)throw Error('房间已满，最多 10 人');
    const p={id:s.next++,name:validName(s,name),score:0,online:true};
    s.players.push(p);
    return p.id;
  }
  function lobby(s){
    s.phase='lobby';s.round=null;
  }
  // Stable card indices: append new cards, never reorder previous releases.
  function pool(pack){
    return CARDS.flatMap((c,i)=>pack==='全部'||c.category===pack?[i]:[]);
  }
  function draw(s,preferences){
    const indices=pool(s.pack);
    if(!indices.length)throw Error('请重新选择词库');
    if(!s.uses){
      // Recover the current bag from a v2 room, before the first v3 draw.
      s.uses=[];
      if(s.deck?.length)for(const i of indices){
        if(i<64&&!s.deck.includes(i))s.uses[i]=1;
      }
      if(Number.isInteger(s.last))s.uses[s.last]=1;
      delete s.deck;
    }
    const options=indices.filter(i=>i!==s.last||indices.length===1);
    // First complete the room's least-used set. Then minimise, in order,
    // players who recognise this word, players who saw it recently, and ties.
    const min=Math.min(...options.map(i=>s.uses[i]||0));
    let best=Infinity,choices=[];
    for(const i of options){
      if((s.uses[i]||0)!==min)continue;
      let cost=0;
      for(const ranks of preferences){
        if(ranks?.[i])cost+=preferences.length+1+(ranks[i]===2?1:0);
      }
      if(cost<best){choices=[];best=cost}
      if(cost===best)choices.push(i);
    }
    const i=choices[Math.floor(Math.random()*choices.length)];
    s.uses[i]=min+1;
    return i;
  }
  function deal(s,skip=false,preferences=[]){
    if(s.players.length<3 || s.players.some(p=>!p.online))throw Error('至少要有 3 位玩家，且全员在线');
    if(!skip && !['lobby','result'].includes(s.phase))return;
    if(skip && !['deal','talk'].includes(s.phase))return;
    const ids=s.players.map(p=>p.id);
    const index=draw(s,preferences);
    s.judges=s.judges.filter(id=>ids.includes(id));
    if(!s.judges.length){
      s.judges=shuffle(ids);
      if(s.judges.at(-1)===s.prevJudge)s.judges.unshift(s.judges.pop());
    }
    const judge=skip?s.round.judge:s.judges.pop();
    const order=shuffle(ids.filter(id=>id!==judge));
    const expert=shuffle(order)[0], card=CARDS[index];
    const prompts=[...shuffle(card.bluffs),...shuffle(extras)];
    const hints={};
    for(const id of order)if(id!==expert)hints[id]=prompts.shift();
    if(!skip)s.turn++;
    s.prevJudge=judge;s.last=index;
    s.round={index,judge,expert,order,hints,ready:[],serial:(s.serial||0)+1,questions:shuffle(questions),q:0};
    s.serial=s.round.serial;
    s.phase='deal';
  }
  function act(s,id,msg,admin=false){
    const p=s.players.find(v=>v.id===id), r=s.round;
    if(!p || !msg || typeof msg!=='object')return;
    const a=msg.action;
    if(a==='rename'&&s.phase==='lobby')p.name=validName(s,msg.name,id);
    else if(a==='ready' && s.phase==='deal' && msg.serial===r.serial){
      if(!r.ready.includes(id))r.ready.push(id);
      if(r.ready.length===s.players.length)s.phase='talk';
    }else if(a==='ask' && s.phase==='talk' && msg.serial===r.serial && (admin||id===r.judge)){
      r.q=(r.q+1)%r.questions.length;
    }else if(a==='vote' && s.phase==='talk' && msg.serial===r.serial && id===r.judge && r.order.includes(msg.choice)){
      r.choice=msg.choice;
      r.delta=msg.choice===r.expert?{[id]:2,[r.expert]:2}:{[msg.choice]:2};
      s.players.forEach(v=>v.score+=r.delta[v.id]||0);
      s.phase='result';
    }else return false;
    return true;
  }
  function viewFor(s,id){
    const r=s.round;
    const result={me:id,phase:s.phase,players:s.players.map(p=>({...p})),pack:s.pack,turn:s.turn};
    if(!r)return result;
    const c=CARDS[r.index];
    Object.assign(result,{serial:r.serial,judge:r.judge,order:r.order.slice(),word:c.word,py:c.py,ready:r.ready.slice()});
    if(s.phase==='result')return Object.assign(result,{expert:r.expert,choice:r.choice,delta:{...r.delta},definition:c.def,url:c.url,category:c.category});
    if(s.phase==='talk')result.question=r.questions[r.q];
    result.role=id===r.judge?'大聪明':id===r.expert?'老实人':'瞎掰王';
    if(id===r.expert)result.definition=c.def;
    if(r.hints[id])result.hint=r.hints[id];
    return result;
  }
  return {clean,create,add,lobby,deal,act,viewFor,pool};
})();
