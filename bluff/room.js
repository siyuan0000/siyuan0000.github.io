// A star of reliable WebRTC data channels. The signalling service sees no cards.
const networkPrefix='youzheci-v1-';
function token(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
}
function newCode(){
  return String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
}
class Room {
  constructor(data,ui){
    this.data=data;
    this.ui=ui;
    this.links=new Map();
    this.avoid=new Map();
    this.host=data.mode==='host';
    this.attempts=0;
    this.open=false;
  }
  start(){
    if(this.closed)return;
    this.ui.status('正在连接…');
    this.attempts++;
    clearTimeout(this.retry);
    clearTimeout(this.limit);
    const prev=this.peer;
    this.peer=null;
    if(prev)prev.destroy();
    if(typeof Peer==='undefined'){this.ui.failed('联机组件未加载，刷新页面或选择单机传阅');return}
    let peer;
    try{
      peer=new Peer(networkPrefix+(this.host?this.data.code:'p-'+token()),{debug:0,secure:true});
    }catch(e){this.ui.failed('浏览器不支持联机，请用 Safari 或 Chrome 打开');return}
    this.peer=peer;
    const active=()=>!this.closed&&peer===this.peer;
    this.limit=setTimeout(()=>{if(active())this.again('连接超时，请换个网络，或用一部手机传着玩')},14500);
    peer.on('open',()=>{
      if(!active())return;
      if(this.host){
        clearTimeout(this.limit);clearTimeout(this.retry);
        this.attempts=0;this.open=true;this.ui.status('联机正常');this.ui.changed();
      }else if(!this.conn?.open){
        const conn=peer.connect(networkPrefix+this.data.code,{reliable:true,serialization:'json'});
        this.conn=conn;
        conn.on('open',()=>{
          if(active())conn.send({kind:'hello',name:this.data.name,token:this.data.token,avoid:this.ui.ranks()});
        });
        conn.on('data',m=>{
          if(!active()||!m)return;
          if(m.kind==='refused'){this.ui.failed(m.reason);return}
          if(m.kind==='error'){this.ui.note(m.reason);return}
          if(m.kind==='state'){
            clearTimeout(this.limit);clearTimeout(this.retry);
            this.open=true;this.attempts=0;this.ui.status('联机正常');this.ui.received(m.view);
          }
        });
        const lost=()=>{if(active())this.again('与房主的连接断开，确认房主还在房间里')};
        conn.on('close',lost);conn.on('error',lost);
      }
    });
    peer.on('connection',conn=>{
      if(!active()||!this.host){conn.close();return}
      this.accept(conn,active);
    });
    peer.on('disconnected',()=>{
      if(!active())return;
      if(!this.open){this.again('连不上房间服务，请检查网络');return}
      if(this.host)this.ui.status('正在重连…');
      this.reconnect();
    });
    peer.on('error',e=>{
      if(!active())return;
      if(this.host&&e.type==='unavailable-id'&&!this.open&&!this.data.started&&this.attempts<3){
        this.data.code=newCode();this.start();return;
      }
      if(e.type==='peer-unavailable'){this.again('没找到房间，请核对房间号并确认房主在线');return}
      if(this.open && (this.host||this.conn?.open)){
        if(peer.disconnected)this.reconnect();
        return;
      }
      this.again(e.type==='unavailable-id'?'房间号仍在使用，请稍后重试':'暂时无法联机，请检查网络或换用浏览器');
    });
  }
  reconnect(){
    clearTimeout(this.retry);
    this.retry=setTimeout(()=>{
      if(!this.peer||this.closed||!this.peer.disconnected)return;
      if(this.peer.destroyed){this.again('房间连接已中断');return}
      try{this.peer.reconnect()}catch{this.again('正在恢复连接')}
    },2000);
  }
  again(reason){
    if(this.closed||!this.peer)return;
    const old=this.peer;this.peer=null;this.open=false;this.conn=null;
    clearTimeout(this.limit);clearTimeout(this.retry);
    if(this.host){
      for(const p of this.data.state.players)if(p.id!==1)p.online=false;
      this.links.clear();
    }
    old.destroy();
    if(this.attempts>=3||(!this.data.started&&this.attempts>=2)){this.ui.failed(reason);return}
    this.ui.status('正在重连…');
    this.retry=setTimeout(()=>this.start(),1200*this.attempts+700);
  }
  accept(conn,active){
    let id=null;
    const {state,seats}=this.data;
    const refuse=reason=>{
      if(conn.open)conn.send({kind:'refused',reason});
      setTimeout(()=>conn.close(),450);
    };
    const timeout=setTimeout(()=>{if(!id)conn.close()},12000);
    const lost=()=>{
      clearTimeout(timeout);
      if(!active()||this.links.get(id)!==conn)return;
      this.links.delete(id);
      const p=state.players.find(v=>v.id===id);
      if(p){p.online=false;this.ui.changed()}
    };
    conn.on('error',lost);conn.on('close',lost);
    conn.on('data',m=>{
      if(!active()||!conn.open||!m||typeof m!=='object')return;
      if(!id){
        if(m.kind!=='hello'||typeof m.token!=='string'||!/^[a-f0-9]{32}$/.test(m.token))return refuse('无效的入房请求');
        clearTimeout(timeout);
        let player=state.players.find(p=>seats[p.id]===m.token);
        if(!player){
          try{id=Game.add(state,m.name)}catch(e){refuse(e.message);return}
          seats[id]=m.token;
        }else{id=player.id;player.online=true}
        // Only the linked host receives these coarse flags. No timestamps or play order.
        this.avoid.set(id,CARDS.map((_,i)=>m.avoid?.[i]===2?2:m.avoid?.[i]===1?1:0));
        const old=this.links.get(id);
        this.links.set(id,conn);old?.close();
        this.ui.changed();return;
      }
      if(this.links.get(id)!==conn)return;
      if(m.action==='leave'){
        if(state.phase==='lobby'||state.phase==='result')this.remove(id,'已退出房间');
        else {lost();conn.close()}
        return;
      }
      try{
        if(Game.act(state,id,m,false))this.ui.changed();
      }catch(e){conn.send({kind:'error',reason:e.message})}
    });
  }
  remove(id,reason='房主已将你移出房间'){
    if(!this.host||id===1)return;
    const {state,seats}=this.data,conn=this.links.get(id);
    if(state.phase!=='lobby'&&state.phase!=='result')return;
    if(state.phase==='result'&&state.players.some(p=>p.id===id)){
      const p=state.players.find(p=>p.id===id);
      p.online=false;
    }else{
      state.players=state.players.filter(p=>p.id!==id);delete seats[id];
    }
    this.links.delete(id);this.avoid.delete(id);
    if(conn){if(conn.open)conn.send({kind:'refused',reason});setTimeout(()=>conn.close(),450)}
    this.ui.changed();
  }
  preferences(){
    return [...this.links.keys()].map(id=>this.avoid.get(id));
  }
  broadcast(){
    for(const [id,conn] of this.links){
      if(conn.open)conn.send({kind:'state',view:Game.viewFor(this.data.state,id)});
    }
  }
  send(data){
    if(this.conn?.open&&this.open)this.conn.send(data);
    else this.ui.note('正在重连，请稍后再试');
  }
  stop(){
    this.closed=true;clearTimeout(this.limit);clearTimeout(this.retry);
    if(this.host){
      for(const conn of this.links.values())if(conn.open)conn.send({kind:'refused',reason:'房主已解散房间'});
    }else if(this.conn?.open)this.conn.send({action:'leave'});
    setTimeout(()=>this.peer?.destroy(),350);
  }
}
