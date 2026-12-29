// Perspective software renderer. All scene positions are XYZ, Y is up.
const COLORS=['#ff9872','#6bdecf','#a99bff','#ffcb60','#65b8ff','#fa88bb','#bacf67','#f3e5c7'];
const Scene=(()=>{
 const tau=Math.PI*2,cs=Math.cos,sn=Math.sin;
 function tint(color,n){
   const rgb=parseInt(color.slice(1),16);
   return 'rgb('+[16,8,0].map(k=>Math.min(255,Math.round((rgb>>k&255)*n))).join(',')+')';
 }
 function make(canvas){
  const c=canvas.getContext('2d',{alpha:false}),pose=new Map();
  let W,H,scale,angle=0,ca,sa,cy,aim=0,tilt=.68,st,ct,time=0,dt=0,previous=0;
  let view=null,hits=[],drag=0,lastKey='';
  let seed=117;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const stars=Array.from({length:155},()=>[rand(),rand(),rand(),rand()]);
  const land=(a,r,y=0)=>[r*sn(a),y,r*cs(a)];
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
  const dx=1.96,dz=2.68;
  let cols=6,tiles=[],stations=[];
  function tileAt(x,y){
    const mark=stations.find(s=>Math.hypot(x-s.x,y-s.y)<s.r||Math.hypot(x-s.x,y-s.ly)<19);
    if(mark)return mark.pos;
    for(const {bounds,pos} of tiles){
      const crosses=bounds.map(([a,b],i)=>{
        const [j,k]=bounds[(i+1)%4];return (j-a)*(y-b)-(k-b)*(x-a);
      });
      if(crosses.every(c=>c>=0)||crosses.every(c=>c<=0))return pos;
    }
  }
  const cell=(pos,y=0)=>[(Game.col(pos)-(cols-1)/2)*dx,y,(1-Game.row(pos))*dz];
  function slab(x,z,w,h,y,bottom,color,side,cut=.14){
    const corners=[[-w+cut,-h],[w-cut,-h],[w,-h+cut],[w,h-cut],[w-cut,h],[-w+cut,h],[-w,h-cut],[-w,-h+cut]];
    const at=(k,Y)=>[x+corners[k][0],Y,z+corners[k][1]];
    for(let i=0;i<8;i++){
      const j=(i+1)%8,a=corners[i],b=corners[j];
      if((b[1]-a[1])*sa-(b[0]-a[0])*ca<=0)continue;
      poly([at(i,bottom),at(j,bottom),at(j,y),at(i,y)],tint(side,.84+.17*cs(1.5*i)));
    }
    poly(corners.map((_,i)=>at(i,y)),color);
  }
  function sight(me,w,h){
    const [x,,z]=cell(me.pos), a=me.facing*tau/8, edge=Game.sector;
    const ray=(ang,r)=>project([x+sn(ang)*r*dx,.045,z-cs(ang)*r*dz]);
    const center=ray(a,0),far=Array.from({length:81},(_,i)=>{
      const ang=a-edge+edge*i/40;
      let depth=9;
      for(const treePos of view.trees||[]){
        const x=Game.col(treePos)-Game.col(me.pos),y=Game.row(treePos)-Game.row(me.pos);
        const ahead=x*sn(ang)+y*cs(ang),cross=x*cs(ang)-y*sn(ang);
        if(ahead>0&&Math.abs(cross)<.46)depth=Math.min(depth,ahead-Math.sqrt(.46**2-cross**2));
      }
      return ray(ang,depth);
    });
    c.save();
    path([[-w,-h],[w,-h],[w,h],[-w,h]].map(([X,Z])=>project([X,.04,Z])));c.clip();
    const light=c.createRadialGradient(center[0],center[1],0,center[0],center[1],scale*10);
    light.addColorStop(0,'#9dffe249');light.addColorStop(1,'#53eac816');
    polygon([center,...far],light);
    line([far[0],center,far.at(-1)],'#adffec94',1.4);
    c.restore();
    const tip=ray(a,.51),one=ray(a-.245,.34),two=ray(a+.245,.34);
    polygon([tip,one,ray(a,.39),two],'#b6fff2');
  }
  function ground(){
    tiles=[];stations=[];
    const w=cols*dx/2,h=dz*1.5;
    const [x,y,k]=project([0,-2,0]);
    haze(x,y,k*6,'#5191fe',.35);
    slab(0,0,w+.04,h+.04,-.37,-1.02,'#284967','#203053',.4);
    slab(0,0,w+.13,h+.13,-.27,-.38,'#a79377','#f2bf76',.34);
    slab(0,0,w+.13,h+.13,-.15,-.27,'#141f3a','#3a597e',.34);
    const self=view?.players.find(p=>p.id===view.me);
    const me=self&&view.aim!=null?{...self,facing:view.aim}:self;
    for(let r=2;r>=0;r--)for(let j=0;j<cols;j++){
      const pos=j+r*10,[X,,Z]=cell(pos);
      tiles.push({pos,bounds:[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>project([X+a*dx/2,.03,Z+b*dz/2]))});
      if(view?.walk===pos)line([...tiles.at(-1).bounds,tiles.at(-1).bounds[0]],'#fff6c1',2);
      const station=r===2&&(j===0||j===cols-1),own=me?.pos===pos,goal=view?.station===pos;
      const theme=j===0?'#91d4ff':'#ffcd77';
      const tile=station?(j===0?'#335a83':'#715536'):((j+r)%2?'#283f61':'#324e70');
      slab(X,Z,dx/2-.035,dz/2-.035,0,-.14,own?'#ffefb1':goal?'#91ffe5':station?theme:'#496888','#1b283e');
      slab(X,Z,dx/2-(own||goal?.12:.074),dz/2-(own||goal?.12:.074),.018,0,own?'#4b566a':tile,'#172644');
      const [cx,cy,u]=project(cell(pos,.03));
      if(!station)dot(cx,cy,u*.066,u*.05,'#7995b2');
      if(view?.phase==='night'&&!view.overview&&!Game.inView(me,pos,view.trees,view.wide))polygon(tiles.at(-1).bounds,'#060c22aa');
      if(station){
        const hot=goal?.53+.1*sn(time*3):.24;
        haze(cx,cy,u*1.48,goal?'#7fffe0':theme,hot);
        const diamond=[[0,-.71],[.55,0],[0,.71],[-.55,0],[0,-.71]].map(([a,b])=>project([X+a,.04,Z+b]));
        line(diamond,goal?'#94ffe4':theme,1.5);
      }
    }
    if(view?.phase==='night'&&!view.overview&&!view.wide&&me?.pos!=null)sight(me,w,h);
    if(view?.phase==='night'&&me?.pos!==undefined&&view.station!=null){
      const route=Game.path(me.pos,view.walk??view.station,cols,view.trees);
      if(route.length>1){
        c.setLineDash([4,6]);line(route.map(p=>project(cell(p,.055))),'#88eed6ba',2);c.setLineDash([]);
      }
    }
    for(let i=0;i<cols;i++){
      const [a,b,u]=project([(i-(cols-1)/2)*dx,-.66,h+.07]);
      dot(a,b,u*.075,u*.052,'#ffe2a2');haze(a,b,u*.32,'#ffac53',.55);
    }
  }
  function beacon(sign){
    const left=sign===-1,goal=view?.station===(left?20:20+cols-1);
    const X=sign*(cols*dx/2-.28),Z=-dz*1.33;
    const theme=left?'#a1dfff':'#ffcc72';
    slab(X,Z,.36,.38,.27,.02,'#7f9db6','#2d385c',.12);
    slab(X,Z,.22,.24,.9,.27,left?'#a7dfff':'#ffcd82','#586787',.08);
    slab(X,Z,.36,.38,1,.9,theme,'#5d8190',.12);
    const [x,baseY,u]=project([X,1.86+.09*sn(time*2+sign),Z]);
    const y=view?.phase==='night'?Math.max(36+u*.52,baseY-u*1.4):baseY;
    if(view?.phase==='night')line([[x,baseY+u*.53],[x,y]],theme,1.6);
    haze(x,y,u*1.38,theme,goal?.96:.6);
    dot(x,y,u*.58,u*.58,'#131f3a');
    c.beginPath();c.arc(x,y,u*.56,0,tau);c.lineWidth=goal?2.5:1.4;c.strokeStyle=goal?'#9bffe0':theme;c.stroke();
    if(left){
      dot(x,y,u*.34,u*.34,theme);
      dot(x+u*.13,y-u*.12,u*.305,u*.305,'#131f3a');
    }else{
      dot(x,y,u*.21,u*.21,theme);
      for(let i=0;i<8;i++){
        const a=tau*i/8+time*.18;
        line([.3,.4].map(r=>[x+cs(a)*r*u,y+sn(a)*r*u]),theme,1.6);
      }
    }
    stations.push({pos:left?20:20+cols-1,x,y,r:Math.max(20,u*.65),ly:Math.max(15,y-u*.68-14)});
    if(view?.phase==='night')label(x,Math.max(15,y-u*.68-14),(goal?'去':'')+(left?'月台':'日台'),goal?'#0a2540':theme,goal?'#98ffe4':'#101c35',12);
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
  function label(x,y,s,col,bg,fs){
    c.font='700 '+fs+'px "PingFang SC","Microsoft YaHei",sans-serif';c.textAlign='center';c.textBaseline='middle';
    const width=c.measureText(s).width+(W<500?9:14);x=Math.max(width/2+2,Math.min(W-width/2-2,x));
    c.fillStyle=bg;c.beginPath();c.roundRect(x-width/2,y-fs*.82,width,fs*1.64,fs*.62);c.fill();
    c.fillStyle=col;c.fillText(s,x,y+.6);return {x,y,width};
  }
  function orb(pt,rx,ry,color,rot=0){
    const [x,y,k]=project(pt),w=k*rx,h=k*ry;
    const g=c.createRadialGradient(x-w*.3,y-h*.54,0,x,y,Math.max(w,h)*1.12);
    g.addColorStop(0,tint(color,1.18));g.addColorStop(.56,color);g.addColorStop(1,tint(color,.51));dot(x,y,w,h,g,rot);
  }
  function spirit(p,pos,bounce,home,labels,scaleBy){
    const col=COLORS[p.color],own=view?.me===p.id,selected=view?.target===p.id;
    let [xx,yy,zz]=pos;
    const [x,y,unit]=project(pos),u=unit*scaleBy,h=.04*sn(time*2.5+p.color*5)+bounce;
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
    const face=q||p.facing==null?targetYaw:Math.PI-p.facing*tau/8;
    const local=(a,b,d)=>[xx+a*cs(face)+d*sn(face),b+h,zz+d*cs(face)-a*sn(face)];
    const size=home?1.13:scaleBy;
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
    if(!home&&(scaleBy===1||own||selected||view.overview))labels.push({p,x,y:project(at(0,1.46+ears,0))[1]-13});
    hits.push({x,y:y-u*.88,r:Math.max(scaleBy===1?18:9,u*.75),id:p.id});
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
    const players=home?Array.from({length:6},(_,i)=>({id:i+1,color:[0,3,1,4,5,2][i],pos:[1,14,10,23,12,5][i],alive:true,opened:i!==3&&i!==1})):v.players;
    const key=home?'home':v.phase+v.game+'-'+v.night;
    if(key!==lastKey){pose.clear();drag=0;lastKey=key}
    cols=night?players.length:Math.max(5,players.length);
    aim=home?-.13+.1*sn(time*.28):0;
    angle=aim+drag;ca=cs(angle);sa=sn(angle);
    tilt=home?.61:night?.805:.685;st=sn(tilt);ct=cs(tilt);
    const fit=cols*dx+2.3+Math.abs(sa)*8;
    scale=Math.min(W/fit,H/(10.8+Math.abs(sa)*cols*1.32));
    cy=H*(home?.53:night?.555:.54);
    sky();ground();
    const objects=[],labels=[];
    const add=(p,fn)=>objects.push({depth:project(p)[3],fn});
    for(const sign of [-1,1])add([sign*cols*dx/2,0,-dz*1.33],()=>beacon(sign));
    for(let j=0;j<cols;j++){
      const pt=[(j-(cols-1)*.94/2)*dx,0,-dz*1.6];
      if(j===0||j===cols-1)continue;
      add(pt,()=>tree(pt,.72+sn(j*9+2)*.22,j%2));
    }
    if(night)for(const k of v.trees||[]){
      const pt=cell(k);
      add(pt,()=>tree(pt,1.04,1));
    }
    const active=players.filter(p=>(!night||p.pos!=null)&&(p.alive!==false||p.body));
    for(const id of pose.keys())if(!active.some(p=>p.id===id))pose.delete(id);
    active.forEach((p,i)=>{
      const pos=p.pos??(i+Math.floor((cols-active.length)/2)),others=active.filter(o=>o.pos===p.pos);
      const group=others.length>1&&p.pos!==undefined,idx=others.indexOf(p);
      const [cx,,cz]=cell(pos);
      const amount=group?others.length:1, span=amount>4?3:2;
      const scaleBy=amount===1?1:amount===2?.78:amount<=4?.68:.49;
      const across=Math.min(span,amount-span*Math.floor(idx/span));
      const dx1=group?(idx%span-(across-1)/2)*(span===3?.60:.91):0;
      const dz1=group?(Math.floor(idx/span)-(Math.ceil(amount/span)-1)/2)*(span===3?.86:1.25):0;
      let m=pose.get(p.id);if(!m){m={pos,x:cx,z:cz};pose.set(p.id,m)}
      m.pos=pos;
      const delta=Math.min(1,Math.hypot(cx+dx1-m.x,cz+dz1-m.z)/2);
      m.x+=(cx+dx1-m.x)*(1-Math.exp(-15*dt));m.z+=(cz+dz1-m.z)*(1-Math.exp(-15*dt));
      const point=[m.x,0,m.z];
      add(point,()=>{
        spirit(p,point,Math.abs(sn(delta*Math.PI))*.25,home,labels,scaleBy);
        if(night&&p.alive&&p.opened){
          const a=p.facing*tau/8;
          const arrow=(ang,r)=>project([m.x+sn(ang)*r*scaleBy,.03,m.z-cs(ang)*r*scaleBy]);
          polygon([arrow(a,1.01),arrow(a-.235,.72),arrow(a,.79),arrow(a+.235,.72)],p.id===v.me?'#fff3bd':COLORS[p.color]);
        }
      });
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
      const start=project(cell(f.from,1)),end=project(cell(f.to,.4));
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
      const s=own?'我':Array.from(p.name).slice(0,W<500&&cols>=7?2:W<500?3:5).join(''),fs=W<500?11:12;
      let y=Math.max(14,tag.y);
      while(placed.some(a=>Math.abs(tag.x-a.x)<(a.width+fs*Array.from(s).length+9)/2&&Math.abs(y-a.y)<fs*1.7))y+=fs*1.85;
      const shape=label(tag.x,y,s,own||sel?'#13182c':p.alive===false?'#ff9aab':COLORS[p.color],own?'#fff0bd':sel?'#abefda':'#0a102ce8',fs);
      placed.push(shape);
      if(p.alive!==false)hits.push({...shape,r:14,id:p.id});
    }
    if(home){c.fillStyle=grad(H*.82,H,'#080e2100','#080e21');c.fillRect(0,H*.82,W,H*.18)}
  }
  return {frame,tileAt,spin:dx=>drag=Math.max(-.46,Math.min(.46,drag-dx*.006)),reset:()=>drag=0,
    pick:(x,y)=>hits.filter(h=>h.id!==view?.me).reverse().find(h=>Math.hypot((h.x-x)*(h.width?.64:1),h.y-y)<h.r)?.id};
 }
 return {make};
})();
