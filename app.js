'use strict';
const $=s=>document.querySelector(s);
const canvas=$('#scene'),ctx=canvas.getContext('2d',{alpha:false});
const {clamp,dist,Lab}=Motion;
const area={},pointers=new Map();
let lab,sky,dpr,mode='dual',shape='nebula',brush='braid',scheme=0;
let count=2400,speed=1,clock=0,spread=1,previous=0,demoAt=null;
let stream=null,tracker=null,epoch=0,lastDetection=0,found=0,hands=[],paintAt=0,pen=false;
let path=[],lastLabel='',toastTimer,strokePoints=[],penMiss=0,focusTrail=[];
const video=$('#video'),overlay=$('#tracking'),camera=$('#camera'),action=$('#action'),panel=$('#panel');
const options={
  solo:[['nebula','星云'],['sphere','球体'],['ring','星环'],['helix','螺旋']],
  paint:[['comet','流星'],['braid','双星缠绕'],['flower','沿途开花']]
};
const help={
  dual:[['双手入镜','左右各伸出一只手，掌心分别控制两颗星。两手靠近停留片刻，双星就会融合。'],['向前推掌','融合后，将双掌一起推向镜头，或向两侧拉开。爆发后星光会自动聚回。'],['甩出与接住','捏合一颗星并甩出，张掌靠近它接住。双掌一起远离镜头可以召回。'],['鼠标或触屏','拖动任一颗星靠近另一颗，或用两指同时拖动。松手可甩出，融合后点一下星球引爆。']],
  solo:[['旋转和缩放','食指左右划动，手掌上下翻动。张开手掌扩散，握拳聚拢。'],['抓取和召回','拇指与食指捏合后拖动，松手甩出。张掌远离摄像头召回。点击形态可恢复星团。'],['鼠标或触屏','拖动并松开即可抛球，也可点击下方召回按钮。']],
  paint:[['指尖绘画','只伸出食指，沿空中轨迹描画。收起食指或张开手掌，播放刚才的轨迹。'],['鼠标或触屏','按住画布画一笔，松开后粒子会沿线飞行。切换下方效果可重播同一条轨迹。']]
};
const theme=()=>Art.schemes[scheme];
function toast(text,duration=4600){
  clearTimeout(toastTimer);$('#message').hidden=false;$('#message').textContent=text;
  toastTimer=setTimeout(()=>$('#message').hidden=true,duration)
}
function resize(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  dpr=Math.min(devicePixelRatio||1,w<800?1.65:1.8);
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const r=Math.min(w*.146,h*.161);
  Object.assign(area,{w,h,x:w/2,y:h*(w<721&&h>610?.535:.52),r,gap:Math.min(w*.216,r*1.63)});
  sky=Art.sky(w,h,dpr);
  pointers.clear();lab=new Lab(area);demoAt=null;endStroke();resample();
}
function hint(title,detail){
  if(lastLabel===title+detail)return;
  lastLabel=title+detail;$('#state').textContent=title;$('#hint').textContent=detail;
}
function canRecall(){
  return lab.phase!=='pair'||lab.twins.some(b=>b.free||Math.hypot(b.vx,b.vy)>.005||dist(b,area)>area.gap*1.3)
}
function prompts(){
  const pair=mode==='dual',playing=demoAt!==null,cam=!!stream;
  const label=pair?(playing?'停止演示':lab.phase==='fused'?'引爆星球':canRecall()?'召回双星':'播放演示'):mode==='paint'?'重播轨迹':'召回星团';
  if(action.lastElementChild.textContent!==label){
    action.lastElementChild.textContent=label;
    action.querySelector('use').setAttribute('href',label==='播放演示'||label==='重播轨迹'?'#play':'#orbit')
  }
  if(pair){
    if(lab.phase==='burst')return hint('星爆','星尘正在向外扩散');
    if(lab.phase==='return')return hint('双星召回','两颗星正在重新聚合');
    if(lab.phase==='fused')return hint('双星已融合',playing?'双掌前推，释放能量':cam?'双掌推向镜头或向两侧拉开，也可轻点星球':'轻点星球，释放能量');
    if(playing)return hint('双星缠绕','双手靠近，星球开始融合');
    if(lab.joinAt!==null)return hint('正在融合','保持靠近');
    if(lab.twins.some(b=>b.free))return hint('星球已甩出','张掌靠近接住，或双掌远离镜头召回');
    if(lab.twins.some(b=>b.pinched))return hint('已抓住星球','快速移动后松开，甩出星球');
    if(cam&&!pointers.size)return hint(found===2?'双手已锁定':found===1?'已识别一只手':'双手入镜',lab.needSeparate?'将双手分开，重新接住双星':found===2?'双手缓缓靠近，停留片刻融合':'左右各伸出一只手，掌心控制星球');
    return hint('双星缠绕','拖动两颗星靠近，融合后轻点引爆');
  }
  if(mode==='paint')return hint(pen?'正在描画':'指尖绘画',pen?'收起食指或松开，播放轨迹':cam?'单伸食指作画，收起后播放':'按住画一笔，松开后沿轨迹飞行');
  const b=lab.solo;
  hint(lab.recallSolo?'正在召回':b.held?'已抓住':b.compact?'粒子球':'星团操控',b.held?'移动后松开，沿轨迹甩出':cam?'食指滑动旋转，捏合抓取，张掌远移召回':'按住拖动，松开甩出，点选形态恢复星团');
}
function chooseMode(next){
  mode=next;pointers.clear();demoAt=null;lab.reset();pen=false;spread=1;lastLabel='';focusTrail=[];
  $('#scene').classList.toggle('paint',next==='paint');panel.hidden=true;syncPanel();
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  $('#options').hidden=mode==='dual';$('#options').replaceChildren();
  for(const [key,title] of options[mode]||[]){
    const b=document.createElement('button');b.textContent=title;
    b.setAttribute('aria-pressed',String(key===(mode==='solo'?shape:brush)));
    b.onclick=()=>{
      if(mode==='solo'){shape=key;lab.reset();spread=1}
      else {brush=key;paintAt=performance.now();}
      for(const e of $('#options').children)e.setAttribute('aria-pressed',String(e===b))
    };
    $('#options').append(b)
  }
  if(mode==='paint'){
    if(!strokePoints.length)sampleHeart();
    resample();paintAt=performance.now();
  }
  prompts();
}
function sampleHeart(){
  const {w,h,x,y}=area,l=Math.min(w*.71,h*.47);
  strokePoints=Array.from({length:201},(_,i)=>{
    const a=i*Math.PI/100;
    return [(x+16*Math.sin(a)**3*l/32)/w,(y+(-13*Math.cos(a)+5*Math.cos(2*a)+2*Math.cos(3*a)+Math.cos(4*a)-2.5)*l/32)/h];
  })
}
function resample(){
  path=[];
  if(!strokePoints.length)return;
  const pts=strokePoints.map(p=>({x:p[0]*area.w,y:p[1]*area.h}));
  const arc=[0];
  for(let i=1;i<pts.length;i++)arc.push(arc[i-1]+dist(pts[i],pts[i-1]));
  if(arc.at(-1)<1){path=[{...pts[0],nx:0,ny:0}];return}
  let j=1;
  for(let i=0;i<=500;i++){
    const u=arc.at(-1)*i/500;
    while(j<pts.length-1&&arc[j]<u)j++;
    const a=pts[j-1],b=pts[j],d=arc[j]-arc[j-1]||1,f=(u-arc[j-1])/d;
    path.push({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,nx:(a.y-b.y)/d,ny:(b.x-a.x)/d});
  }
}
function trace(x,y){
  const last=strokePoints.at(-1);penMiss=0;
  if(!pen){strokePoints=[];pen=true;}
  else if(last&&Math.hypot((x-last[0])*area.w,(y-last[1])*area.h)<2)return;
  strokePoints.push([x,y]);if(strokePoints.length>1500)strokePoints.shift();resample()
}
function endStroke(){if(pen){pen=false;paintAt=performance.now()}}
function dualDemo(t){
  const age=t-demoAt,a=area;
  if(age<2450){
    const k=clamp((age-570)/1750),ease=k*k*(3-2*k),ang=age*.002-.16;
    lab.twins.forEach((b,i)=>{
      const s=i?1:-1;
      b.hold({x:a.x+s*a.gap*(1-.91*ease)*Math.cos(ang),y:a.y+s*a.r*1.19*(1-.91*ease)*Math.sin(ang)},t);
    });
    lab.contact(t,true)
  }else if(age<3360&&lab.phase==='pair')lab.fuse(t);
  if(age>3360&&lab.phase==='fused')lab.blast(t);
  if(age>6000&&lab.phase==='pair'){demoAt=null;lab.needSeparate=false}
}
function releasePointers(){
  pointers.clear();[...lab.twins,lab.solo].forEach(b=>b.release(0,false));endStroke()
}
function screenPoint(e){return {x:clamp(e.clientX,0,area.w),y:clamp(e.clientY,0,area.h)}}
canvas.onpointerdown=e=>{
  if(!panel.hidden){panel.hidden=true;syncPanel();return;}
  if(e.button!==0||pointers.size>=(mode==='dual'?2:1))return;
  if(demoAt!==null){demoAt=null;lab.reset();}
  const p=screenPoint(e),t=performance.now();
  if(mode==='dual'&&lab.phase!=='pair'){
    if(lab.phase==='fused'&&dist(p,lab.merged)<area.r*2)lab.blast(t);
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  if(mode==='paint'){pointers.set(e.pointerId,{});trace(p.x/area.w,p.y/area.h);return}
  const targets=mode==='dual'?lab.twins:[lab.solo];
  const b=targets.filter(s=>![...pointers.values()].includes(s)).sort((a,b)=>dist(a,p)-dist(b,p))[0];
  if(!b)return;
  pointers.set(e.pointerId,b);
  lab.needSeparate=false;lab.recallSolo=false;
  b.compact=true;b.hold(p,t);
  if(mode==='dual')lab.contact(t,true)
};
canvas.onpointermove=e=>{
  const b=pointers.get(e.pointerId);if(!b)return;
  const p=screenPoint(e);
  if(mode==='paint')trace(p.x/area.w,p.y/area.h);
  else if(mode==='solo'||lab.phase==='pair')b.hold(p,performance.now());
};
function pointerEnd(e){
  const b=pointers.get(e.pointerId);if(!b)return;
  pointers.delete(e.pointerId);
  if(mode==='paint')endStroke();
  else{
    b.release(performance.now(),e.type==='pointerup');
    if(mode==='dual'&&lab.phase==='pair'&&e.type==='pointerup'&&dist(...lab.twins)<area.r*1.65)lab.fuse(performance.now())
  }
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=pointerEnd;
action.onclick=()=>{
  const now=performance.now();releasePointers();
  if(mode==='paint')paintAt=now;
  else if(mode==='solo')lab.recall();
  else if(demoAt!==null){demoAt=null;lab.reset()}
  else if(lab.phase==='fused')lab.blast(now);
  else if(canRecall()){lab.returnPair(now)}
  else{lab.reset();demoAt=now}
};

function preview(pair){
  const box=overlay.getBoundingClientRect();
  if(!box.width||!video.videoWidth)return;
  const c=overlay.getContext('2d'),scale=Math.min(box.width/video.videoWidth,box.height/video.videoHeight);
  const w=video.videoWidth*scale,h=video.videoHeight*scale;
  overlay.width=box.width*dpr;overlay.height=box.height*dpr;
  c.setTransform(dpr,0,0,dpr,(box.width-w)*dpr/2,(box.height-h)*dpr/2);
  const fingers=['拇指','食指','中指','无名指','小指'],colors=['#ffbd78','#79f3c5','#77ceff','#bcacff','#ff94c5'];
  pair.forEach((hand,i)=>{
    if(!hand)return;
    const p=hand.lm.map(v=>({x:(1-v.x)*w,y:v.y*h}));
    const color=theme()[i];c.lineWidth=1.65;c.lineCap='round';
    const line=(ids,col)=>{
      c.strokeStyle=col;c.beginPath();for(const n of ids)c.lineTo(p[n].x,p[n].y);c.stroke();
    };
    line([0,5,9,13,17,0],color);
    for(let k=0;k<5;k++){
      const id=k*4+4,tip=p[id];line([k?id-3:0,id-3,id-2,id-1,id],colors[k]);
      for(let n=id-3;n<=id;n++){
        c.fillStyle=colors[k];c.beginPath();c.arc(p[n].x,p[n].y,n===id?2.8:1.5,0,Math.PI*2);c.fill()
      }
      if(found===1&&w>150){
        c.font='10px sans-serif';c.lineWidth=2;c.strokeStyle='#081223';c.textAlign='center';
        const x=clamp(tip.x,12,w-12),y=clamp(tip.y-6,10,h-5);
        c.strokeText(fingers[k],x,y);c.fillText(fingers[k],x,y);
      }
    }
    c.fillStyle=color;c.beginPath();c.arc(w*hand.x,h*hand.y,4,0,Math.PI*2);c.fill()
  });
  $('#handCount').textContent=found?found+' 只手':'等待手势';
}
function acceptHands(result){
  const t=performance.now();lastDetection=t;
  const seen=(result.multiHandLandmarks||[]).slice(0,2).map((lm,i)=>Motion.hand(lm,result.multiHandedness?.[i]?.label,video.videoWidth/video.videoHeight||4/3));
  found=seen.length;
  hands=Motion.assign(seen,lab.slots,t);
  hands.forEach((p,i)=>{if(p)lab.slots[i]={...p,t}});
  preview(hands);
  if(pointers.size||demoAt!==null)return;
  if(mode==='dual'){
    lab.moveHands(hands,t);
  }else if(mode==='solo'){
    const current=hands.find(Boolean);
    lab.updateSolo(current,t);
  }else{
    const penHand=hands.find(h=>h?.point);
    if(penHand)trace(penHand.tip.x,penHand.tip.y);
    else if(++penMiss>2)endStroke()
  }
}
function stopCamera(){
  ++epoch;
  if(stream)stream.getTracks().forEach(track=>track.stop());
  stream=null;video.srcObject=null;found=0;hands=[];lastDetection=0;
  const old=tracker;tracker=null;
  if(old)old.close().catch(()=>{});
  $('#preview').hidden=true;camera.classList.remove('on');
  camera.lastElementChild.textContent='开启摄像头';camera.disabled=false;
  if(!pointers.size)releasePointers();
  lab.prev=null;lab.slots=[];lab.baseline=null;lab.joinAt=null;
}
camera.onclick=async()=>{
  if(stream||camera.classList.contains('on')){stopCamera();return}
  if(!navigator.mediaDevices?.getUserMedia)return toast('当前浏览器无法打开摄像头，请用系统浏览器通过 HTTPS 访问。');
  if(!window.Hands)return toast('手势组件未加载，请刷新页面重试。');
  demoAt=null;releasePointers();lab.reset();
  const session=++epoch;
  camera.classList.add('on');camera.lastElementChild.textContent='取消开启';
  $('#message').hidden=true;
  try{
    const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
    if(epoch!==session){media.getTracks().forEach(track=>track.stop());return}
    stream=media;video.srcObject=media;
    $('#preview').hidden=false;$('#handCount').textContent='加载手势模型…';
    await video.play();if(epoch!==session)return;
    const detector=tracker=new Hands({locateFile:file=>new URL('vendor/hands/'+file,document.baseURI).href});
    detector.setOptions({maxNumHands:2,modelComplexity:0,minDetectionConfidence:.55,minTrackingConfidence:.55});
    detector.onResults(result=>{if(session===epoch)acceptHands(result)});
    camera.lastElementChild.textContent='关闭摄像头';
    media.getVideoTracks()[0].onended=()=>{if(epoch===session)stopCamera()};
    let lastTime=-1;
    async function detect(){
      if(epoch!==session)return;
      if(!document.hidden&&video.readyState>=2&&video.currentTime!==lastTime){
        lastTime=video.currentTime;let timeout;
        try{
          await Promise.race([detector.send({image:video}),new Promise((_,reject)=>{
            timeout=setTimeout(()=>reject(Error('模型加载超时，请检查网络后重试')),45000)
          })]);
        }catch(e){
          if(epoch===session){stopCamera();toast('识别中断，请重新开启摄像头。'+e.message)}
          return
        }finally{clearTimeout(timeout)}
      }
      if(epoch===session)setTimeout(detect,document.hidden?300:24)
    }
    detect()
  }catch(e){
    if(epoch!==session)return;
    stopCamera();
    toast(({NotAllowedError:'请在浏览器中允许摄像头权限后重试。',NotFoundError:'未发现摄像头，仍可拖动星球体验。',NotReadableError:'摄像头被占用，请关闭其他视频应用。'})[e.name]||'摄像头启动失败，仍可用手指拖动。')
  }
};
function syncPanel(){
  $('#settings').setAttribute('aria-expanded',String(!panel.hidden&&!$('#controls').hidden));
  $('#helpBtn').setAttribute('aria-expanded',String(!panel.hidden&&!$('#guide').hidden));
}
function openPanel(guide){
  if(!panel.hidden&&$('#guide').hidden!==guide){panel.hidden=true;syncPanel();return}
  panel.hidden=false;$('#controls').hidden=guide;$('#guide').hidden=!guide;
  $('#panel h2').textContent=guide?'玩法指南':'粒子设置';
  if(guide)$('#guide').innerHTML=help[mode].map(([title,detail])=>'<p><strong>'+title+'</strong>'+detail+'</p>').join('');
  syncPanel();
}
$('#settings').onclick=()=>openPanel(false);$('#helpBtn').onclick=()=>openPanel(true);
$('#close').onclick=()=>{panel.hidden=true;syncPanel()};
document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>chooseMode(b.dataset.mode));
$('#density').oninput=e=>{count=+e.target.value;$('#amount').textContent=$('#count').textContent=count.toLocaleString()};
$('#speed').oninput=e=>{speed=+e.target.value;$('#speedval').textContent=speed.toFixed(1)+'×'};
Art.schemes.forEach(([a,b],i)=>{
  const button=document.createElement('button');
  button.setAttribute('aria-label',['冰蓝与熔金','薄荷与玫瑰','星紫与湖蓝','琥珀与朱红'][i]);button.setAttribute('aria-pressed',String(i===scheme));
  button.style.setProperty('--swatch','linear-gradient(125deg,'+a+' 49%,'+b+' 51%)');button.innerHTML='<i></i>';
  button.onclick=()=>{scheme=i;for(const other of $('#colors').children)other.setAttribute('aria-pressed',String(other===button))};
  $('#colors').append(button);
});
$('#capture').onclick=()=>{
  const a=document.createElement('a');a.download='ether-'+mode+'.png';a.href=canvas.toDataURL();a.click();
};
const exit=document.createElement('button');exit.id='exitFull';exit.hidden=true;exit.textContent='退出沉浸';document.body.append(exit);
function immersive(on){document.body.classList.toggle('immersive',on);exit.hidden=!on}
$('#fullscreen').onclick=async()=>{
  panel.hidden=true;syncPanel();immersive(true);
  try{await document.documentElement.requestFullscreen?.()}catch{}
};
exit.onclick=()=>{immersive(false);if(document.fullscreenElement)document.exitFullscreen()};
document.addEventListener('fullscreenchange',()=>immersive(!!document.fullscreenElement));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){panel.hidden=true;syncPanel();immersive(false)}});
let frames=0,lastFps=performance.now();
function tick(t){
  const ms=clamp(t-previous,1,44);previous=t;clock+=ms*.001*speed;
  if(++frames&&t-lastFps>1000){$('#fps').textContent=Math.round(frames*1000/(t-lastFps))+' FPS';lastFps=t;frames=0}
  if(stream&&!pointers.size&&demoAt===null){
    if(t-lastDetection>420){found=0;hands=[];lab.joinAt=null;lab.prev=null;endStroke()}
    for(let i=0;i<2;i++)if(t-(lab.slots[i]?.t||0)>220){
      lab.twins[i].release(t,false);lab.twins[i].pinched=false;
    }
    if(!found&&t-Math.max(...lab.slots.filter(Boolean).map(p=>p.t),0)>220)lab.solo.release(t,false);
  }
  if(demoAt!==null)dualDemo(t);
  if(pointers.size&&mode==='dual')lab.contact(t,true);
  lab.tick(t,ms);
  ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
  ctx.drawImage(sky,0,0,area.w,area.h);ctx.globalCompositeOperation='lighter';
  if(mode==='dual'){
    Art.dual(ctx,lab,count,clock,t,theme());
  }else if(mode==='solo'){
    const hand=hands.find(Boolean);
    const target=lab.solo.compact?.83:!hand?1.32:hand.open?1.72:.75;
    spread+=(target-spread)*(1-Math.exp(-ms/140));
    Art.solo(ctx,lab.solo,shape,area.r*spread,count,clock,theme());
    if(hand&&!pointers.size){
      const p={x:hand.tip.x*area.w,y:hand.tip.y*area.h};
      focusTrail.push(p);if(focusTrail.length>15)focusTrail.shift();
      ctx.strokeStyle=theme()[0];ctx.lineWidth=2;
      for(let i=1;i<focusTrail.length;i++){
        const u=focusTrail[i-1],v=focusTrail[i];ctx.globalAlpha=i*.045;
        ctx.beginPath();ctx.moveTo(u.x,u.y);ctx.lineTo(v.x,v.y);ctx.stroke();
      }
      Art.focus(ctx,p,theme()[0]);
    }else focusTrail.length=0;
  }else Art.brush(ctx,path,count,clock,theme(),brush,pen?1:clamp((t-paintAt)/2600));
  prompts();requestAnimationFrame(tick);
}
addEventListener('resize',resize);
addEventListener('pagehide',stopCamera);
addEventListener('blur',releasePointers);
resize();chooseMode('dual');requestAnimationFrame(tick);
