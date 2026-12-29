// Perspective software renderer. All scene positions are XYZ, Y is up.
const COLORS=['#ff9872','#6bdecf','#a99bff','#ffcb60','#65b8ff','#fa88bb','#bacf67','#f3e5c7'];
const Scene=(()=>{
 const tau=Math.PI*2,cs=Math.cos,sn=Math.sin,step=tau/16;
 function tint(color,n){
   const rgb=parseInt(color.slice(1),16);
   return 'rgb('+[16,8,0].map(k=>Math.min(255,Math.round((rgb>>k&255)*n))).join(',')+')';
 }
 function round(n){return n-Math.round(n/16)*16}
 function make(canvas){
  const c=canvas.getContext('2d',{alpha:false}),pose=new Map();
  let W,H,scale,angle=0,ca,sa,cy,aim=0,tilt=.68,st,ct,time=0,dt=0,previous=0;
  let view=null,hits=[],drag=0,hold=false,deck=0,jolt=0,lastKey='';
  let seed=117;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const stars=Array.from({length:155},()=>[rand(),rand(),rand(),rand()]);
  const rocks=Array.from({length:53},(_,i)=>[tau*i/53,rand(),rand()]);
  const land=(a,r,y=0)=>[r*sn(a),y,r*cs(a)];
  const loc=(pos,r=4.35,y=0)=>land(pos*step,r,y);
  function project(pt){
    const [x,y,z]=pt,h=x*ca-z*sa,d=x*sa+z*ca,dep=d*ct+y*st,k=scale*26/(26-dep);
    return [W/2+k*h,cy+k*(d*st-y*ct),k,dep];
  }
  function path(ps,closed=true){
    c.beginPath();ps.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));if(closed)c.closePath()
  }
  function polygon(ps,f){path(ps);c.fillStyle=f;c.fill()}
  function poly(ps,f){polygon(ps.map(project),f)}
  function line(ps,f,width=1){
    path(ps,false);c.lineWidth=width;c.strokeStyle=f;c.stroke()
  }
  function dot(x,y,w,h,f,rot=0){
    c.fillStyle=f;c.beginPath();c.ellipse(x,y,Math.max(.01,w),Math.max(.01,h),rot,0,tau);c.fill()
  }
  function haze(x,y,r,cl,a=.5){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,cl);g.addColorStop(1,cl+'00');c.save();c.globalAlpha*=a;dot(x,y,r,r,g);c.restore()
  }
  function grad(y,y2,a,b){const g=c.createLinearGradient(0,y,0,y2);g.addColorStop(0,a);g.addColorStop(1,b);return g}
  function sky(){
    const bg=c.createLinearGradient(0,0,0,H);
    bg.addColorStop(0,'#080f25');bg.addColorStop(.44,'#243865');bg.addColorStop(.68,'#604f76');bg.addColorStop(1,'#0a1024');
    c.fillStyle=bg;c.fillRect(0,0,W,H);
    haze(W*.66,H*.24,W*.45,'#557bcd',.24);
    const mx=W*.74,my=H*.179,r=Math.min(W,H)*.052;
    haze(mx,my,r*3.4,'#ffcfa0',.3);haze(mx,my,r*1.7,'#fff5c4',.28);
    dot(mx,my,r,r,grad(my-r,my+r,'#fffae2','#ffd79a'));
    for(const [fx,fy,s,ph] of stars){
      const x=((fx-angle*.014)%1+1)%1*W,y=fy*H*.8;
      if(Math.hypot(x-mx,y-my)<r*1.1)continue;
      c.globalAlpha=.48+.31*sn(time*.8+ph*18);
      dot(x,y,.32+s*.91,.32+s*.91,'#fffae4');
      if(s>.947){line([[x-3,y],[x+3,y]],'#f7fbff',.72);line([[x,y-4],[x,y+4]],'#f7fbff',.72)}
    }
    c.globalAlpha=1;
    for(let j=0;j<4;j++){
      const ps=[[-6,H]];
      for(let i=-1;i<=92;i++){
        const t=i/90,f=5*sn(t*17+j)+2.7*cs(t*29-j)+sn(t*70+j*8);
        ps.push([t*W,H*(.37+j*.097+f*.013+.16*sn(Math.PI*t))]);
      }
      ps.push([W+6,H]);
      polygon(ps,grad(H*.38,H,['#46507b','#2e3b62','#1d284a','#121e38'][j],'#0b1024'));
    }
    haze(W*.48,H*.82,W*.52,'#354a88',.35);
  }
  const ring=(r,y=0,n=64)=>Array.from({length:n},(_,i)=>land(i*tau/n,r,y));
  function band(r,r2,y,a,b,fill,n=6){
    const arr=[];for(let j=0;j<=n;j++)arr.push(land(a+(b-a)*j/n,r,y));
    for(let j=n;j>=0;j--)arr.push(land(a+(b-a)*j/n,r2,y));poly(arr,fill);
  }
  function cylinder(r,r2,base,top,color,n=48){
    const a=ring(r,base,n),b=ring(r2,top,n);
    for(let i=0;i<n;i++){
      const j=(i+1)%n,mid=tau*(i+.5)/n;
      if(cs(mid-angle)<-.1)continue;
      poly([a[i],a[j],b[j],b[i]],tint(color,.74+.16*sn(mid*4)+.11*cs(mid+2)));
    }
    poly(b,tint(color,1.4));
  }
  function ground(){
    const [x,y,k]=project([0,-2,0]);
    haze(x,y,k*6,'#5191fe',.28);
    for(const [a,f,g] of rocks){
      const r=5+f*.9;
      const v1=land(a-.13,r,-.26),v2=land(a+.13,r,-.26),v3=land(a,r-.9,-1.2-g*2);
      poly([v1,v2,v3],tint('#233355',.6+g*.6));
    }
    cylinder(5.45,6.2,-1.05,-.26,'#2a3556');
    cylinder(6.2,6.23,-.26,-.15,'#927c56');
    cylinder(6.23,6.23,-.15,0,'#273658');
    poly(ring(6.17),'#1d3351');poly(ring(5.82),'#142541');
    for(let i=0;i<48;i++){
      const a=i*tau/48;
      band(5.89,6.12,.01,a+.007,a+tau/48-.007,i%3===0?'#556884':'#374d69',3);
    }
    for(let i=0;i<16;i++){
      let a=i*step,station=i%4===0,goal=view?.station===i;
      band(3.29,5.33,.012,a-step*.48,a+step*.48,goal?'#406a70':station?'#344969':i%2?'#233854':'#263c59',6);
      band(3.29,3.345,.02,a-.174,a+.174,goal?'#a2ffe1':'#516585');
      const [xx,yy,u]=project(loc(i,4.35,.03));
      dot(xx,yy,u*.088,u*.06,goal?'#c0ffdf':'#8799aa');
      if(station)band(5.12,5.29,.024,a-.16,a+.16,goal?'#9cf5d4':'#eaba72');
      for(let j=0;j<3;j++){
        const z=a+j*.13;
        const [fx,fy,fu]=project(land(z,2.68+.19*sn(62*z),.035));
        dot(fx,fy,fu*.033,fu*.021,'#7b91a4');
      }
    }
    for(let i=0;i<12;i++){
      const a=i*tau/12;band(1.25,2.29,.02,a+.013,a+tau/12-.013,'#233c55');
      poly([land(a,2.1,.04),land(a-.13,1.58,.04),land(a+.13,1.58,.04)],'#435574');
    }
    band(2.36,2.39,.02,0,tau,'#8e835f',72);
    const n=view?.goal?view.lit/view.goal:.66;
    band(2.31,2.4,.03,0,tau*n,'#ffd18b',72);
  }
  function shrine(){
    cylinder(1.23,1.17,.045,.22,'#384463',12);
    cylinder(.93,.93,.22,.41,'#655980',12);
    cylinder(.79,.8,.41,.5,'#ac8057',12);
    const [x,y,u]=project([0,.5,0]);
    const y0=1.36+sn(time*2)*.08,top=[0,y0+.87,0],bottom=[0,y0-.65,0],waist=ring(.51,y0,6);
    haze(x,y-u*.6,u*2.12,'#ff9950',.63);haze(x,y-u*.6,u*1.21,'#ffcb66',.72);
    for(let i=0;i<6;i++){
      const a=i*tau/6;
      if(cs(a+tau/12-angle)<-.14)continue;
      let edge=[waist[i],waist[(i+1)%6]];
      poly([top,...edge],['#fffac6','#ffe996','#ffd269'][i%3]);poly([bottom,...edge],i%2?'#ffb55a':'#fff09f');
    }
    const tip=project(top);haze(tip[0],tip[1],u*.5,'#ffdd89',.56);
    for(let i=0;i<12;i++){
      let t=(time*.3+i*.17)%1;
      const [a,b]=project(land(i*3+time*.25,.68,.52+t*1.95));
      dot(a,b,1.4*(1-t),1.4*(1-t),'#fff1a9');
    }
  }
  function tree(pt,size,style){
    const [x,y,u]=project(pt);
    dot(x,y,size*u*.42,size*u*.18,'#0d193d9e');
    const [xx,yy,zz]=pt;
    const pp=(a,r,h)=>[xx+sn(a)*r*size,yy+h*size,zz+cs(a)*r*size];
    line([project(pt),project(pp(0,0,.52))],'#151c33',.16*u*size);
    for(let k=0;k<3;k++){
      const h=.18+k*.30,tip=pp(0,0,h+.74);
      for(let j=0;j<7;j++){
        const a=j*tau/7;
        if(cs(a+tau/14-angle)<-.38)continue;
        const r=.48-.087*k;
        poly([pp(a,r,h),pp(a+tau/7,r,h),tip],tint(style?'#427186':'#315779',.78+.15*k+.16*sn(a+1)));
      }
    }
  }
  function torch(i){
    const goal=view?.station===i;
    const [x,y,u]=project(loc(i,5.65,.05));
    const h=u*.64;
    dot(x,y,u*.26,u*.114,'#101a2f');
    const [a,b]=project(loc(i,5.65,.78));const cl=goal?'#83ffdb':'#ffca78';
    line([[x,y],[a,b]],'#836d65',u*.13);
    haze(a,b,h*1.35,cl,goal?.95:.46);
    c.fillStyle=cl;c.beginPath();c.roundRect(a-u*.14,b-u*.19,u*.28,u*.38,u*.06);c.fill();
    polygon([[a-u*.24,b-u*.18],[a+u*.24,b-u*.18],[a,b-u*.33]],'#c29364');
    if(view?.phase==='night'){
      const [lx,ly]=project(loc(i,6.8,.12));label(lx,ly,Game.names[i/4],goal?'#0d302f':'#191d37',cl,goal?15:12);
    }
  }
  function label(x,y,s,col,bg,fs){
    c.font='700 '+fs+'px "PingFang SC","Microsoft YaHei",sans-serif';c.textAlign='center';c.textBaseline='middle';
    const width=c.measureText(s).width+14;x=Math.max(width/2+2,Math.min(W-width/2-2,x));
    c.fillStyle=bg;c.beginPath();c.roundRect(x-width/2,y-fs*.82,width,fs*1.64,fs*.62);c.fill();
    c.fillStyle=col;c.fillText(s,x,y+.6);return {x,y,width};
  }
  function orb(pt,rx,ry,color,rot=0){
    const [x,y,k]=project(pt),w=k*rx,h=k*ry;
    const g=c.createRadialGradient(x-w*.3,y-h*.54,0,x,y,Math.max(w,h)*1.12);
    g.addColorStop(0,tint(color,1.18));g.addColorStop(.56,color);g.addColorStop(1,tint(color,.51));dot(x,y,w,h,g,rot);
  }
  function spirit(p,pos,bounce,home,labels){
    const col=COLORS[p.color],own=view?.me===p.id,selected=view?.target===p.id;
    let [xx,yy,zz]=pos;
    const [x,y,u]=project(pos),h=.04*sn(time*2.5+p.color*5)+bounce;
    dot(x,y,u*.55,u*.23,'#070e2688');
    if(own||selected){
      c.beginPath();c.ellipse(x,y,u*.61,u*.61*st,0,0,tau);c.strokeStyle=own?'#fff6c1':'#82ffde';c.lineWidth=2;c.stroke();
    }
    if(p.alive===false){
      const t=project([xx,.42,zz]);
      haze(t[0],t[1],u*.93,'#ff6483',.6);
      orb([xx,.21,zz],.54,.23,tintHex(col,.62));
      line([[x-u*.12,y-u*.3],[x+u*.12,y-u*.56]],'#fff4f2',2);line([[x-u*.12,y-u*.56],[x+u*.12,y-u*.3]],'#fff4f2',2);
      labels.push({p,x,y:y-u*.93});return;
    }
    const q=p.look?pose.get(p.look):null;
    const targetYaw=q?Math.atan2(q.x-xx,q.z-zz):angle+(home?.28*sn(p.color*3+time*.7):0);
    const face=targetYaw;
    const local=(a,b,d)=>[xx+a*cs(face)+d*sn(face),b+h,zz+d*cs(face)-a*sn(face)];
    const size=home?1.13:1;
    const at=(a,b,d)=>local(a*size,b*size,d*size);
    const body=(a,b,d,r,r2,f,rot=0)=>orb(at(a,b,d),r*size,r2*size,f,rot);
    for(const sign of [-1,1])body(sign*.19,.12,.07+sign*bounce,.145,.136,'#363451');
    body(0,.47,0,.405,.413,col);
    for(const sign of [-1,1])body(sign*.37,.49,.03,.13,.175,col,sign*-.32);
    body(0,.76,0,.42,.14,'#ffdb93');
    const ears=(p.color%3===0?.42:p.color%3===1?.21:.29);
    for(const sign of [-1,1]){
      body(sign*.29,1.43,0,.154,ears,col,sign*.23);
      if(cs(face-angle)>.32)body(sign*.29,1.47,.078,.074,ears*.62,tintHex(col,.74),sign*.23);
    }
    body(0,1.09,0,.536,.484,col);
    const front=cs(face-angle),side=sn(face-angle);
    if(front>-.08){
      const [a,b,k]=project(at(0,1.12,.36)),w=size*k*(.31+.076*front),r=.306*size*k;
      dot(a,b,w,r,'#141932');dot(a,b+r*.12,w*.89,r*.80,'#202341');
      for(const sign of [-1,1]){
        const ex=a+(sign*.414+side*.16)*w;
        if(p.opened){
          dot(ex,b,.061*k*size,.10*k*size,'#fff9d9');haze(ex,b,k*.15,'#ffdb75',.39);
        }else{
          c.beginPath();c.moveTo(ex-.078*k,b);c.quadraticCurveTo(ex,b+.094*k,ex+.078*k,b);c.lineCap='round';c.strokeStyle='#fff9d9';c.lineWidth=Math.max(1.2,k*.04);c.stroke();
        }
      }
    }
    if(!home)labels.push({p,x,y:project(at(0,1.46+ears,0))[1]-13});
    hits.push({x,y:y-u*.88,r:Math.max(20,u*.83),id:p.id});
  }
  function tintHex(cl,f){return '#'+cl.slice(1).match(/../g).map(v=>Math.floor(parseInt(v,16)*f).toString(16).padStart(2,'0')).join('')}
  function frame(v,ms){
    view=v;time=ms*.001;dt=Math.min(.075,time-previous);previous=time;
    const home=!v||v.phase==='home',night=v?.phase==='night';
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(2,window.devicePixelRatio||1);
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
      canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    }
    c.setTransform(ratio,0,0,ratio,0,0);W=w;H=h;c.lineJoin='round';c.lineCap='round';
    hits=[];
    const players=home?Array.from({length:6},(_,i)=>({id:i+1,color:[0,3,1,4,5,2][i],pos:i*16/6,alive:true,opened:i!==3&&i!==1})):v.players;
    const key=home?'home':v.phase+v.game;
    const me=players.find(p=>p.id===v?.me);
    if(key!==lastKey){pose.clear();drag=0;deck=(me?.pos||0)*step;lastKey=key}
    if(home)aim=.37+time*.083;
    else if(night){deck+=round((me.pos-deck/step))*step*(1-Math.exp(-dt*6));aim=deck}
    else aim=.2+time*.048;
    angle=aim+drag;ca=cs(angle);sa=sn(angle);
    tilt=home?.60:night?.855:.735;st=sn(tilt);ct=cs(tilt);
    scale=Math.min(W/(night?15.25:14.65),H/(night?13.48:11.65));
    cy=H*(home?.475:night?.455:.46);
    sky();ground();
    const objects=[],labels=[];
    const add=(p,fn)=>objects.push({depth:project(p)[3],fn});
    add([0,0,0],shrine);
    for(let i=0;i<16;i++){
      if(i%4===0){const pt=loc(i,5.65);add(pt,()=>torch(i));continue}
      const pt=loc(i+.1,5.79),size=(night?.43:.66)+.19*sn(i*8.2);
      add(pt,()=>tree(pt,size,i%2));
      if(i%2){const b=loc(i-.22,5.66);add(b,()=>tree(b,size*.67,!(i%2)))}
    }
    const active=players.filter(p=>p.alive!==false||p.body);
    active.forEach((p,i)=>{
      const pos=typeof p.pos==='number'?p.pos:i*16/active.length,others=active.filter(o=>o.pos===p.pos);
      const offset=others.length>1&&p.pos!==undefined?(others.indexOf(p)-(others.length-1)*.5):0;
      let m=pose.get(p.id);if(!m){m={pos,r:4.35};pose.set(p.id,m)}
      const delta=round(pos-m.pos);
      if(Math.abs(delta)>1.75){m.pos=pos;m.glow=time}
      else m.pos+=delta*(1-Math.exp(-12*dt));
      const r=4.35+Math.max(-1,Math.min(1,offset*.8));
      m.r+=(r-m.r)*(1-Math.exp(-dt*9));
      const point=loc(m.pos+offset*.52,m.r);
      [m.x,,m.z]=point;
      if(time-m.glow<.44){const [x,y,u]=project(point);haze(x,y-u,u*1.6,'#8bfffb',(.44-time+m.glow)*1.75)}
      add(point,()=>spirit(p,point,Math.abs(sn(delta*Math.PI))*.25,home,labels));
    });
    if(night)for(const p of active.filter(p=>p.alive&&p.look)){
      const a=pose.get(p.id),b=pose.get(p.look);if(!b)continue;
      const locked=players.find(q=>q.id===p.look)?.look===p.id;
      c.setLineDash(locked?[]:[4,6]);
      line([[a.x,.82,a.z],[b.x,.82,b.z]].map(project),locked?'#ff8794':'#f6efd3ab',locked?2.7:1.45);c.setLineDash([]);
    }
    objects.sort((a,b)=>a.depth-b.depth);for(const o of objects)o.fn();
    for(let i=0;i<33;i++){
      const pt=land(i*7+time*.08,3+i%7*.73,1.3+.9*sn(time*.67+3*i));
      const [x,y,k]=project(pt),alpha=.5+.45*sn(i*7+time*1.6);
      c.globalAlpha=alpha;dot(x,y,k*.024,k*.024,'#fff9be');c.globalAlpha=1;
    }
    if(night&&v.flash&&v.flash.until>v.now){
      const f=v.flash,life=(f.until-v.now)/1200;
      const start=project(loc(f.from,4.35,1)),end=project(loc(f.to,4.35,.4));
      c.save();c.globalAlpha=life;
      c.shadowColor='#ff3568';c.shadowBlur=13;
      line([start,end],'#ff547d',5);line([start,end],'#fff6ef',1.4);
      const r=end[2]*(1.8-life);
      c.beginPath();c.ellipse(end[0],end[1],r,r*st,0,0,tau);
      c.strokeStyle='#ff90a5';c.lineWidth=3;c.stroke();c.restore();
    }
    const placed=[];
    for(const tag of labels.sort((a,b)=>a.y-b.y)){
      const {p}=tag,own=p.id===v.me,sel=p.id===v.target;
      const s=own?'我':Array.from(p.name).slice(0,W<500?3:5).join(''),fs=W<500?11:12;
      let y=Math.max(14,tag.y);
      while(placed.some(a=>Math.abs(tag.x-a.x)<(a.width+fs*s.length+12)/2&&Math.abs(y-a.y)<fs*1.7))y+=fs*1.85;
      const shape=label(tag.x,y,s,own||sel?'#13182c':p.alive===false?'#ff9aab':COLORS[p.color],own?'#fff0bd':sel?'#abefda':'#0a102ce8',fs);
      placed.push(shape);
      if(p.alive!==false)hits.push({...shape,r:14,id:p.id});
    }
    if(home){c.fillStyle=grad(H*.82,H,'#080e2100','#080e21');c.fillRect(0,H*.82,W,H*.18)}
  }
  return {frame,spin:dx=>drag-=dx*.009,reset:()=>drag=0,
    pick:(x,y)=>hits.filter(h=>h.id!==view?.me).reverse().find(h=>Math.hypot((h.x-x)*(h.width?.64:1),h.y-y)<h.r)?.id};
 }
 return {make};
})();
