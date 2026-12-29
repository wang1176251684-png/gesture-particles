// Particle drawing. The static sky and the small sprites are cached at the current display scale.
const Art=(()=>{
  const {clamp,dist}=Motion, TAU=2*Math.PI, {sin,cos}=Math;
  const schemes=[
    ['#4bcaff','#ff914e','#86aaff','#ffc678'],
    ['#50eccd','#ff7ebd','#74ecff','#ffb4dd'],
    ['#b497ff','#70edff','#9491ff','#9ac5ff'],
    ['#ffb55b','#ff6364','#ffdd90','#ff9982']
  ];
  const random=Math.random;
  const dots=Array.from({length:4200},(_,i)=>{
    const z=2*random()-1;
    return {u:random(),a:TAU*random(),b:TAU*random(),s:random(),z,r:Math.sqrt(1-z*z),noise:(random()+random()+random()-1.5),i};
  });
  const atlas=new Map();
  function sprite(color){
    if(!atlas.has(color)){
      const tile=document.createElement('canvas');tile.width=tile.height=32;
      const c=tile.getContext('2d'),f=c.createRadialGradient(16,16,0,16,16,16);
      f.addColorStop(0,'#ffffff');f.addColorStop(.14,color);f.addColorStop(.28,color+'9b');f.addColorStop(.62,color+'21');f.addColorStop(1,color+'00');
      c.fillStyle=f;c.fillRect(0,0,32,32);atlas.set(color,tile);
    }
    return atlas.get(color);
  }
  function glow(c,x,y,r,col,a){
    if(r<=0||a<=0)return;
    const f=c.createRadialGradient(x,y,0,x,y,r);
    f.addColorStop(0,col);f.addColorStop(.27,col+'70');f.addColorStop(.62,col+'1d');f.addColorStop(1,col+'00');
    c.globalAlpha=clamp(a);c.fillStyle=f;c.fillRect(x-r,y-r,2*r,2*r)
  }
  function dot(c,x,y,size,tile,opacity){
    if(opacity<=.01||size<=0)return;
    c.globalAlpha=clamp(opacity);
    c.drawImage(tile,x-size*.5,y-size*.5,size,size);
  }
  function sky(w,h,dpr){
    const layer=document.createElement('canvas');
    layer.width=w*dpr;layer.height=h*dpr;
    const c=layer.getContext('2d');c.scale(dpr,dpr);
    c.fillStyle='#04060f';c.fillRect(0,0,w,h);c.globalCompositeOperation='lighter';
    glow(c,w*.29,h*.52,w*.57,'#124389',.24);
    glow(c,w*.72,h*.43,w*.53,'#7d391e',.16);
    const count=Math.min(2800,Math.floor(w*h/505)+180);
    for(let i=0;i<count;i++){
      const d=dots[i],x=d.u*w,y=d.s*h,r=.3+Math.pow((d.z+1)*.5,4)*1.26;
      c.globalAlpha=.15+.54*d.r;c.fillStyle=i%4?'#8daed7':'#ffe5cf';c.fillRect(x,y,r,r);
      if(i%31===0)dot(c,x,y,r*6+1,sprite('#abc9f8'),.8);
    }
    return layer;
  }
  function wave(c,x,y,r,age,col){
    if(age<0||age>1)return;
    c.save();c.strokeStyle=col;c.lineWidth=1.3;
    c.translate(x,y);c.rotate(-.25);c.scale(1,.7);
    c.globalAlpha=(1-age)**2*.82;c.beginPath();c.arc(0,0,r*(.65+age*3.4),0,TAU);c.stroke();
    c.restore();
  }
  function sphere(c,b,r,n,t,colors,index,opacity=1,fusion=false){
    if(r<.1||opacity<=0)return;
    const primary=colors[index],secondary=colors[index+2],sign=index?-1:1;
    const A=sprite(primary),B=sprite(secondary),C=sprite('#fff2df'),other=sprite(colors[1-index]);
    c.save();c.translate(b.x,b.y);c.scale(b.sx,b.sy);
    const angle=index?.32:-.42;
    c.rotate(angle+.065*sin(t*.63));
    const unit=clamp(r/110,.62,1.3);
    glow(c,0,0,r*2.45,primary,.37*opacity);
    glow(c,0,0,r*1.27,primary,.33*opacity);
    const spin=t*sign*.48+b.roll,tilt=.34+sin(t*.42)*.15+b.tilt;
    const ct=cos(tilt),st=sin(tilt);
    for(let i=0;i<n;i++){
      const d=dots[i];let x,y,light,alpha;
      if(i%6===0){
        // A sparsely populated accretion disk, tilted relative to the shell.
        const a=d.a+spin*(.63+d.s*.24),rad=1.2+.55*d.u+.042*d.noise;
        x=cos(a)*rad;y=sin(a)*rad*.255+d.noise*.038;
        alpha=.35+.49*d.s;light=i%12===0?B:A;
      }else if(i%6===1||i%6===2){
        const a=d.a+spin*1.34,rad=.98+d.noise*.091;
        x=d.r*cos(a)*rad;y=(d.z*ct-d.r*sin(a)*st)*rad;
        const z=d.z*st+d.r*sin(a)*ct;
        light=d.s>.9?C:d.u>.45?A:B;
        alpha=.27+.32*d.s+.26*Math.abs(1-Math.abs(z));
      }else{
        // Perturbed plasma filaments wind around the sphere in 3D.
        const v=d.u*2-1,rad=Math.sqrt(1-v*v),band=i%7;
        const a=band*TAU/7+v*3.9+spin*1.62+d.noise*.115+.17*sin(v*8+t*1.4+band);
        const size=.94+.045*sin(v*8+band+t)+d.noise*.035;
        x=rad*cos(a)*size;
        y=(v*ct-rad*sin(a)*st)*size;
        alpha=.27+.62*d.s;light=i%8===0?C:d.z>0?A:B;
      }
      if(fusion&&sin(d.a+spin+x*2)>0)light=other;
      dot(c,x*r,y*r,unit*(2.6+d.s*3.6+(d.s>.975?5:0)),light,opacity*alpha);
    }
    // Dust and narrow orbital paths just outside the bright edge.
    for(let j=0;j<3;j++){
      c.beginPath();c.ellipse(0,0,r*(1.29+.19*j),r*(.31+.025*j),.022*j,j*2+spin*.45,j*2+spin*.45+4.4);
      c.lineWidth=.65;c.strokeStyle=secondary;c.globalAlpha=.32*opacity;c.stroke();
    }
    for(let j=0;j<5;j++){
      const a=spin*(1+j*.07)+j*2.14;
      dot(c,r*(1.29+.19*(j%3))*cos(a),r*.33*sin(a),unit*(j?10:19),B,.95*opacity)
    }
    glow(c,0,0,r*.5,primary,.55*opacity);
    dot(c,0,0,r*.49,A,opacity);dot(c,0,0,r*.19,C,opacity);
    c.restore()
  }
  function bridge(c,lab,r,n,t,colors){
    const [a,b]=lab.twins,d=dist(a,b);
    if(d<r*.3)return;
    const amp=Math.min(d*.115,r*.45),k=lab.link;
    c.save();c.translate(a.x,a.y);c.rotate(lab.slant);
    const tiles=colors.map(sprite);
    for(let i=0;i<n;i++){
      const q=dots[i],s=i%2,v=(q.u+t*.18*(s?-1:1)+100)%1,f=sin(v*Math.PI);
      const y=amp*(s?-1:1)*sin(v*TAU*1.75-t*1.8)*f+q.noise*r*.16;
      dot(c,v*d,y,(2.5+q.s*3.2)*clamp(r/90,.65,1),tiles[s+2],(.1+k*.85)*f);
    }
    for(let i=0;i<2;i++){
      c.beginPath();c.moveTo(0,0);c.strokeStyle=colors[i];c.globalAlpha=.18+.38*k;
      for(let j=1;j<=100;j++){
        let u=j/100;
        c.lineTo(d*u,amp*(i?-1:1)*sin(u*TAU*1.75-t*1.8)*sin(u*Math.PI));
      }
      c.lineWidth=.7;c.stroke();
    }
    if(k>.55){
      for(let j=0;j<3;j++){
        c.beginPath();c.moveTo(0,0);
        for(let i=1;i<=32;i++)c.lineTo(d*i/32,sin(i*Math.PI/32)*(sin(i*1.71+j+Math.floor(t*14))*.65+sin(i*.62+t*32))*.135*r);
        c.globalAlpha=clamp((k-.55)*1.9)*(j?.45:1);c.lineWidth=j?1:2;c.strokeStyle=j?colors[j-1]:'#fff7ea';c.stroke();
      }
    }
    c.restore();
  }
  function burst(c,lab,age,colors,n){
    const a=lab.area,m=lab.merged;
    const range=Math.hypot(a.w,a.h)*.72,dt=1-Math.exp(-age*.0022);
    glow(c,m.x,m.y,range*.64,colors[2],.58*clamp(1-age/470));
    const tiles=colors.map(sprite);
    for(let i=0;i<n;i++){
      const d=dots[i],r=range*(.08+.97*d.u**.63)*dt,angle=d.a+.28*dt*(d.z+.15);
      const x=cos(angle),y=sin(angle),v=(1-dt)*range*.05*d.u;
      c.strokeStyle=colors[i%4];c.globalAlpha=clamp(1-age/1940)*(.4+d.s*.6);c.lineWidth=.6+1.25*d.s;
      c.beginPath();c.moveTo(m.x+x*(r-v),m.y+y*(r-v));c.lineTo(m.x+x*r,m.y+y*r);c.stroke();
      dot(c,m.x+x*r,m.y+y*r,3+6*d.s,tiles[i%4],clamp(1-age/1950)*d.s)
    }
    wave(c,m.x,m.y,a.r*2,age/920,colors[3]);
  }
  function dual(c,lab,count,t,now,colors){
    const a=lab.area,r=a.r,age=now-lab.at;
    if(lab.phase==='burst'){burst(c,lab,age,colors,count);return}
    if(lab.phase==='fused'){
      const k=clamp(age/380),m=lab.merged;
      wave(c,m.x,m.y,r,age/920,colors[2]);
      const radius=r*(.88+.44*k+.09*sin(k*Math.PI)+.035*sin(t*6));
      sphere(c,m,radius,count,t*1.7,colors,0,1,true);
      return;
    }
    const k=lab.phase==='return'?clamp(age/850):1;
    if(lab.phase==='return'){
      for(let i=0;i<count;i++){
        const d=dots[i],b=lab.twins[i%2],rr=(1-k)**2*Math.hypot(a.w,a.h)*d.u;
        dot(c,b.x+cos(d.a+k*3)*rr,b.y+sin(d.a+k*3)*rr,4+d.s*3,sprite(colors[i%2]),1-k)
      }
    }
    if(k>.6)bridge(c,lab,r,Math.floor(count*.17),t,colors);
    for(let j=0;j<2;j++){
      const b=lab.twins[j],rr=r*k;
      if(!b.held&&Math.hypot(b.vx,b.vy)>.09){
        for(let i=0;i<90;i++){
          const q=dots[i],s=q.u*125;
          dot(c,b.x-s*b.vx+cos(q.a)*rr*q.s*.65,b.y-s*b.vy+sin(q.a)*rr*q.s*.65,7,sprite(colors[j]),(1-q.u)*.82);
        }
      }
      sphere(c,b,rr,Math.floor(count*.415),t,colors,j,k);
    }
    if(lab.pulse&&now-lab.pulse<480){
      const mid=Motion.middle(...lab.twins);wave(c,mid.x,mid.y,r,(now-lab.pulse)/480,colors[3]);
    }
  }
  function solo(c,b,shape,r,n,t,colors){
    if(shape==='sphere'||b.compact){sphere(c,b,r,n,t,colors,0);return;}
    const cr=cos(b.roll),sr=sin(b.roll),ct=cos(b.tilt),st=sin(b.tilt);
    const tiles=colors.map(sprite);
    glow(c,b.x,b.y,r*1.52,colors[0],.3);
    for(let i=0;i<n;i++){
      const d=dots[i],angle=d.a+t*.28;
      let x,y,z;
      if(shape==='helix'){
        const u=d.u*6*Math.PI+t+(i%2)*Math.PI;
        x=cos(u)*.51+d.noise*.053;y=(d.u-.5)*1.95;z=sin(u)*.51;
      }else if(shape==='ring'){
        const rad=.71+d.u*.28;
        x=cos(angle)*rad;y=sin(angle)*rad*.38+d.noise*.06;z=sin(angle)*rad*.9;
      }else{
        const rad=d.u**.68,u=i%4*Math.PI/2+rad*6+t*.42+d.noise*.57;
        x=cos(u)*rad;y=sin(u)*rad*.65+d.noise*.08;z=sin(u)*rad*.78;
      }
      const X=x*cr+z*sr,Z=z*cr-x*sr,Y=y*ct-Z*st;
      dot(c,b.x+X*r*b.sx,b.y+Y*r*b.sy,3+d.s*5,tiles[i%4===0?2:0],.44+.53*d.s);
    }
  }
  function brush(c,path,n,t,colors,style,progress){
    if(!path.length)return;
    const tiles=colors.map(sprite),last=path.length-1;
    for(let i=0;i<n;i++){
      const d=dots[i],u=d.u,p=path[Math.floor(u*last)],s=i%2;
      const wave=style==='braid'?(s?-1:1)*sin(u*36-t*3)*10:0;
      const rad=d.s**3*12+1,lead=clamp(1-(progress-u)*6);
      if(u<=progress||i%6===0)
        dot(c,p.x+p.nx*wave+cos(d.a+t)*rad,p.y+p.ny*wave+sin(d.a+t)*rad,3+d.r*2,tiles[s],u>progress?.2:(.21+.4*lead)*(.4+d.r));
    }
    if(style==='flower')for(let j=0;j<10;j++){
      const u=(j+.5)/10;
      if(u>progress)break;
      const p=path[Math.round(u*last)],r=22*clamp((progress-u)*15);
      for(let k=0;k<110;k++){
        const a=TAU*k/110,rr=r*(.54+.45*cos(5*a));
        dot(c,p.x+cos(a+j)*rr,p.y+sin(a+j)*rr,4,tiles[j%2],.84)
      }
    }
    const end=path[Math.floor(progress*last)];
    dot(c,end.x,end.y,42,tiles[2],1);
  }
  function focus(c,p,col){
    if(!p)return;
    const {x,y}=p;c.strokeStyle=col;c.globalAlpha=.86;c.lineWidth=1.2;
    c.beginPath();c.arc(x,y,13,0,TAU);c.stroke();dot(c,x,y,18,sprite(col),1);
  }
  return {sky,dual,solo,brush,focus,schemes};
})();
