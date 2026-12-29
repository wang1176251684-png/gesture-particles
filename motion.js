// Screen-space physics, time in milliseconds. Coordinates are mirrored once at input.
const Motion = (() => {
  const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const middle=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  function hand(lm,side,ratio=4/3){
    const p=lm.map(a=>({x:a.x*ratio,y:a.y,z:(a.z||0)*ratio}));
    const length=(i,j)=>Math.hypot(p[i].x-p[j].x,p[i].y-p[j].y,p[i].z-p[j].z);
    const size=Math.max(.015,(length(0,9)+length(5,17))*.5);
    const raised=[8,12,16,20].map(i=>length(i,0)>1.14*length(i-2,0));
    const n=raised.filter(Boolean).length;
    const palm=middle(middle(lm[5],lm[17]),middle(lm[0],lm[9]));
    const tip={x:1-lm[8].x,y:lm[8].y};
    return {lm,side,tip,x:1-palm.x,y:palm.y,open:n>=3,point:raised[0]&&n===1,
      pinch:dist(p[4],p[8])/size,size,angle:Math.atan2(p[9].z-p[0].z,dist(p[9],p[0]))};
  }
  function assign(hands,slots,now){
    // Tracker array order can flip every frame. Compare both assignments with recent positions.
    const cost=(a,k)=>{
      const b=slots[k];
      if(!b||now-b.t>650)return Math.abs(a.x-(k?.75:.25))*.55;
      return dist(a,b)+(a.side&&b.side&&a.side!==b.side?.32:0);
    };
    const [a,b]=hands;
    if(!a)return [null,null];
    if(!b)return cost(a,0)<=cost(a,1)?[a,null]:[null,a];
    return cost(a,0)+cost(b,1)<=cost(a,1)+cost(b,0)?[a,b]:[b,a];
  }
  class Body{
    constructor(x,y){
      Object.assign(this,{x,y,vx:0,vy:0,sx:1,sy:1,roll:0,tilt:0,spin:0,pitch:0,held:false,history:[],trail:[]});
    }
    hold(p,t){
      if(!this.held){this.history=[];this.trail=[];}
      this.held=true;this.vx=this.vy=0;
      this.x=p.x;this.y=p.y;
      this.history.push({x:p.x,y:p.y,t});
      while(this.history.length>1&&t-this.history[0].t>190)this.history.shift();
    }
    release(t,throwIt=true){
      if(!this.held)return;
      this.held=false;
      const path=this.history,last=path.at(-1);
      if(throwIt&&last&&t-last.t<170&&path.length>1){
        // Only use closed-pinch samples. The opening thumb must not add momentum.
        const recent=path.filter(p=>t-p.t<210);
        const mean=recent.reduce((s,p)=>s+p.t,0)/recent.length;
        let xx=0,yy=0,tt=0;
        for(const p of recent){const dt=p.t-mean;xx+=dt*(p.x-last.x);yy+=dt*(p.y-last.y);tt+=dt*dt;}
        if(tt>10){
          const v=Math.hypot(xx,yy)/tt;
          const gain=v<.065?0:Math.min(1.12,2.7/v)*clamp(1-(t-last.t-50)/120);
          this.vx=gain*xx/tt;this.vy=gain*yy/tt;
        }
      }
      this.history=[];
    }
    tick(ms,r,area){
      const s=ms/16.667;
      this.roll+=this.spin*s;this.tilt+=this.pitch*s;
      this.spin*=.973**s;this.pitch*=.981**s;
      this.sx=1+(this.sx-1)*.94**s;this.sy=1+(this.sy-1)*.94**s;
      if(!this.held){
        this.x+=this.vx*ms;this.y+=this.vy*ms;
        this.vx*=.982**s;this.vy*=.982**s;
        for(const axis of ['x','y']){
          const lo=r,hi=(axis==='x'?area.w:area.h)-r,v='v'+axis;
          const direction=this[axis]<lo?1:this[axis]>hi?-1:0;
          if(direction){
            this[axis]=direction>0?lo:hi;
            if(this[v]*direction<0){
              const crush=clamp(Math.abs(this[v])*.29,.04,.48);
              this[v]*=-.78;
              this['s'+axis]=1-crush;this[axis==='x'?'sy':'sx']=1+crush*.75;
            }
          }
          if(Math.abs(this[v])<.002)this[v]=0;
        }
      }
    }
  }
  class Lab{
    constructor(area){this.area=area;this.reset()}
    reset(){
      const a=this.area;
      this.twins=[new Body(a.x-a.gap,a.y+a.gap*.14),new Body(a.x+a.gap,a.y-a.gap*.14)];
      this.solo=new Body(a.x,a.y);this.solo.compact=false;
      this.phase='pair';this.at=0;this.joinAt=null;this.merged=null;
      this.baseline=null;this.needSeparate=false;
      this.lastDistance=null;this.pulse=0;this.slots=[];this.prev=null;this.far=null;
      this.recallSolo=false;this.slant=-.14;this.link=0;
    }
    updateSolo(a,t){
      const b=this.solo,prev=this.prev;
      if(!a){this.prev=null;this.far=null;return;}
      this.prev={...a,t};
      const pinch=!a.point&&a.pinch<(b.held?.51:.31);
      if(pinch){
        b.compact=true;this.recallSolo=false;this.far=null;
        b.hold({x:a.tip.x*this.area.w,y:a.tip.y*this.area.h},t);
        return;
      }
      b.release(t);
      if(prev&&t-prev.t<230){
        const dt=Math.max(15,t-prev.t);
        const dx=a.tip.x-prev.tip.x;
        const dy=prev.y-a.y,da=a.angle-prev.angle;
        if(Math.abs(dx)>.004)b.spin=b.spin*.36+.64*clamp(105*dx/dt,-.085,.085);
        if(Math.abs(dy)>.004||Math.abs(da)>.035)b.pitch=b.pitch*.48+.52*clamp((dy*138-da*32)/dt,-.096,.096);
      }
      if(!a.open){this.far=null;return;}
      if(!this.far||a.size>=this.far.size||t-this.far.t>1800)this.far={size:a.size,t};
      else if(a.size<this.far.size*.82&&t-this.far.t>100){this.recall();this.far=null}
    }
    recall(){
      this.recallSolo=true;this.solo.release(0,false);this.solo.vx=this.solo.vy=0;
    }
    fuse(now){
      if(this.phase!=='pair')return;
      const [a,b]=this.twins,p=middle(a,b);
      a.release(now,false);b.release(now,false);
      this.merged=new Body(p.x,p.y);this.phase='fused';this.at=now;this.joinAt=null;
      this.baseline=null;this.lastDistance=null;
    }
    blast(now){
      if(this.phase!=='fused')return;
      this.phase='burst';this.at=now;this.merged.release(now,false);
    }
    returnPair(now){
      if(this.phase==='return')return;
      this.phase='return';this.at=now;this.needSeparate=true;this.joinAt=null;
      for(const b of this.twins){b.release(now,false);b.free=b.pinched=false;b.vx=b.vy=0;}
    }
    moveHands(pair,t){
      const [a,b]=pair,area=this.area;
      const screen=p=>({x:clamp(p.x*area.w,area.r,area.w-area.r),y:clamp(p.y*area.h,area.r,area.h-area.r)});
      if(this.phase==='burst'||this.phase==='return')return;
      if(this.phase==='pair'){
        if(this.needSeparate){
          if(!a||!b||dist(screen(a),screen(b))<area.r*2.2)return;
          this.needSeparate=false;
        }
        pair.forEach((p,i)=>{
          if(!p)return;
          const star=this.twins[i],pos=screen(p);
          const pinched=!p.point&&p.pinch<(star.pinched?.5:.31);
          if(pinched&&!star.pinched)star.release(t,false);
          if(star.pinched&&!pinched){
            star.release(t);star.pinched=false;
            star.free=Math.hypot(star.vx,star.vy)>.1;star.released=t;
          }
          if(star.free&&!pinched&&(t-star.released<360||!p.open||dist(star,pos)>area.r*1.25))return;
          star.free=false;star.pinched=pinched;
          if(pinched){pos.x=p.tip.x*area.w;pos.y=p.tip.y*area.h}
          if(star.held){pos.x=star.x*.25+pos.x*.75;pos.y=star.y*.25+pos.y*.75;}
          star.hold(pos,t);
        });
        if(!a||!b){this.joinAt=null;this.far=null;return}
        if(this.twins.some(s=>s.free)&&a.open&&b.open){
          const size=a.size+b.size;
          if(!this.far||t-this.far.t>1600||size>this.far.size)this.far={size,t};
          if(size<this.far.size*.82&&t-this.far.t>100){this.returnPair(t);this.far=null;return}
        }else this.far=null;
        this.contact(t,this.twins.every(s=>s.held));
        return;
      }
      if(!a||!b){this.lastDistance=null;return;}
      const p=middle(screen(a),screen(b)),d=dist(screen(a),screen(b));
      const m=this.merged;
      m.x+=(p.x-m.x)*.54;m.y+=(p.y-m.y)*.54;
      // Arm after fusion, then compare both palms with the same calibrated pose.
      if(!this.baseline||t-this.baseline.t>2200){
        this.baseline={a:a.size,b:b.size,t};this.lastDistance=d;return;
      }
      const base=this.baseline;
      const push=a.size>base.a*1.17&&b.size>base.b*1.17;
      const split=this.lastDistance!==null&&d>area.r*2.65&&d-this.lastDistance>area.r*.76;
      this.lastDistance=this.lastDistance===null?d:Math.min(this.lastDistance,d);
      if(t-this.at>240&&(push||split))this.blast(t);
    }
    contact(t,valid){
      if(this.phase!=='pair')return;
      const d=dist(...this.twins);
      if(!valid||d>this.area.r*1.65){this.joinAt=null;return}
      if(this.joinAt===null){this.joinAt=t;this.pulse=t}
      if(t-this.joinAt>=170)this.fuse(t);
    }
    tick(t,ms){
      const a=this.area,age=t-this.at;
      const step=1-Math.exp(-ms/128);
      if(this.recallSolo){
        const b=this.solo;b.x+=(a.x-b.x)*step;b.y+=(a.y-b.y)*step;
        if(dist(b,a)<.65){b.x=a.x;b.y=a.y;this.recallSolo=false}
      }
      this.solo.tick(ms,a.r*.83,a);
      if(this.phase==='pair'){
        this.twins.forEach(b=>b.tick(ms,a.r,a));
        const [p,q]=this.twins,d=dist(p,q);
        if(d>10)this.slant=Math.atan2(q.y-p.y,q.x-p.x);
        this.link=clamp(1-d/(a.gap*3.6));
        if(!this.needSeparate&&this.twins.some(b=>Math.hypot(b.vx,b.vy)>.01)&&d<a.r*1.65)this.fuse(t);
      }else if(this.phase==='burst'&&age>=1750)this.returnPair(t);
      else if(this.phase==='return'){
        this.twins.forEach((b,i)=>{
          const k=i?1:-1;
          b.x+=(a.x+k*a.gap-b.x)*step;b.y+=(a.y-k*a.gap*.14-b.y)*step;
        });
        if(age>950){this.phase='pair';this.merged=null;this.pulse=0;this.link=.43}
      }
    }
  }
  return {clamp,dist,middle,hand,assign,Lab};
})();
if(typeof module!=='undefined')module.exports=Motion;
