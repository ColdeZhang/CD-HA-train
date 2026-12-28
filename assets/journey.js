// WGS84 station coordinates [longitude, latitude], rounded to 0.0001°.
const stations = {
  成都东:[104.1389,30.6310], 海安:[120.4993,32.5494],
  盐城:[120.1803,33.3752], 淮安东:[119.1836,33.5706],
  江阴:[120.2754,31.8621], 张家港:[120.6708,31.8195], 南京南:[118.7931,31.9707]
};
const dialog=$('journey');
const wide=matchMedia('(min-width: 900px)');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const pad=n=>String(n).padStart(2,'0');
const stamp=minutes=>short(add(date,Math.floor(minutes/1440)))+' '+
  pad(Math.floor(minutes/60)%24)+':'+pad(minutes%60);
const minutesText=m=>m<60?m+'分钟':duration(m);

// Each phase gets enough screen time to read, including short transfers.
function phasesOf(plan){
  let minute=hm(plan.depart.time), ms=0;
  return plan.segments.map((s,i)=>{
    const end=s.train ? s.arriveDayOffset*1440+hm(s.arrive) : minute+s.waitMinutes;
    const length=s.train ? 2400+Math.sqrt(end-minute)*215 : 2600;
    const phase={...s,index:i,start:minute,end,begin:ms,finish:ms+Math.round(length)};
    minute=end;
    ms=phase.finish;
    return phase;
  });
}

function timetable(plan,phases){
  const stop=(station,t)=>`<div class="stop"><div><b>${stamp(t).slice(6)}</b><small>${stamp(t).slice(0,5)}</small></div>
    <span></span><strong>${station}</strong></div>`;
  const fare=k=>phases.reduce((sum,s)=>sum+(s.fare?.[k]||0),0);
  return phases.map(s=>s.train?
    `<section class="ride" id="stage${s.index}">${stop(s.from,s.start)}
      <div class="onboard"><b>${s.train}</b> · ${s.sleeper?'夜间动卧':'接驳'}<small>${minutesText(s.end-s.start)}</small></div>
      ${stop(s.to,s.end)}</section>`:
    `<div id="stage${s.index}" class="change ${s.tight?'risky':''}"><span>⇄</span> ${s.transferAt}站内换乘 · ${s.waitMinutes} 分钟${s.tight?' · 紧张':''}</div>`
  ).join('')+`<div class="fine">${plan.validTo?'旧图参考价 ¥'+fare('min')+'–'+fare('max')+'（含动卧）':'购票前请核对每段的乘车日期和席别。'}</div>`;
}

// Equirectangular projection around 32° N. Each view uses a uniform scale.
function project(names,cx,cy,width,height){
  const pts=names.map(n=>[stations[n][0]*Math.cos(32*Math.PI/180),-stations[n][1]]);
  const xs=pts.map(p=>p[0]), ys=pts.map(p=>p[1]);
  const x0=Math.min(...xs),y0=Math.min(...ys);
  const dx=Math.max(...xs)-x0,dy=Math.max(...ys)-y0;
  const scale=Math.min(width/dx,height/dy);
  return Object.fromEntries(names.map((n,i)=>[n,[
    cx+(pts[i][0]-x0-dx/2)*scale, cy+(pts[i][1]-y0-dy/2)*scale
  ]]));
}

function drawRoute(phases){
  const rides=phases.filter(s=>s.train);
  const names=[rides[0].from,...rides.map(s=>s.to)];
  const east=names.filter(n=>n!=='成都东');
  const all=project(names,173,63,292,62);
  const nan=names.includes('南京南'), jiang=names.includes('江阴');
  const local=nan?project(east,174,200,202,108):
    jiang?project(east,174,204,130,115):project(east,174,212,144,118);
  const lines=[],labels=[];
  function label(x,y,txt,style,anchor='middle'){
    labels.push(`<text class="${style}" x="${x}" y="${y}" text-anchor="${anchor}">${txt}</text>`);
  }
  for(const name of names){
    const cd=name==='成都东';
    const [x,y]=(cd?all:local)[name];
    const times=rides.flatMap(s=>s.to===name?[s.arrive]:s.from===name?[s.depart]:[]);
    const anchor=cd?'start':nan?'middle':name==='江阴'||name==='淮安东'||(name==='海安'&&names.includes('盐城'))?'end':'start';
    const tx=cd?x-5:nan?x:x+(anchor==='end'?-14:14);
    const ty=cd?y-37:nan?(name==='海安'?y-27:y+31):y-5;
    label(tx,ty,name,'town',anchor);
    label(tx,ty+17,times.join(' / '),'when',anchor);
  }
  for(const s of rides){
    const points=s.sleeper?all:local;
    const [x,y]=points[s.from], [u,v]=points[s.to];
    s.line={x,y,u,v};
    const path=`M${x},${y} L${u},${v}`;
    lines.push(`<path d="${path}" class="track"/><path d="${path}" class="passed" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" id="leg${s.index}"/>`);
    const horizontal=Math.abs(x-u)>Math.abs(y-v)*1.4;
    const codeX=(x+u)/2+(horizontal?0:jiang?-12:12);
    const codeY=(y+v)/2+(horizontal?(s.sleeper?-10:nan?-16:26):4);
    label(codeX,codeY,s.train,'service',horizontal?'middle':jiang?'end':'start');
  }
  const dot=([x,y],n)=>`<circle cx="${x}" cy="${y}" r="5" class="point" id="point${n}"/>`;
  return `<svg viewBox="0 0 348 314" role="img" aria-label="${names.join(' 至 ')} 站点示意图">
    <defs><pattern id="dots" width="16" height="16" patternUnits="userSpaceOnUse">
      <circle cx="8" cy="8" r=".85" fill="#273339"/></pattern></defs>
    <rect width="348" height="314" fill="url(#dots)"/>
    <path d="M278 78L10 110H338L330 78" fill="#72e6ce08" stroke="#30474b" stroke-dasharray="3 4"/>
    <rect x="278" y="17" width="52" height="61" rx="7" fill="#102729" stroke="#39665e"/>
    <text x="16" y="130" class="caption">江苏段放大</text>
    ${east.map(n=>`<circle cx="${all[n][0]}" cy="${all[n][1]}" r="2.7" fill="#86bcb8"/>`).join('')}
    ${lines.join('')}
    ${names.map((n,i)=>dot(local[n]||all[n],i)).join('')}
    ${labels.join('')}
    <g id="traveller"><circle r="12" fill="#61ffe344"/><circle r="5.5" fill="#65f4cf" stroke="white" stroke-width="2"/></g>
  </svg>`;
}

function createPlayer(phases){
  const rides=phases.filter(s=>s.train);
  const total=phases.at(-1).finish;
  const slider=$('scrub');
  slider.max=total;
  let position=0,rate=1,frame=0,previous=0,active=-1,lastClockStep=-1;
  $('speed').textContent='1×';
  function draw(){
    const done=position>=total;
    const s=phases.find(p=>p.finish>position)||phases.at(-1);
    const fraction=(position-s.begin)/(s.finish-s.begin);
    const current=s.start+Math.floor(fraction*(s.end-s.start));
    const step=done?phases.length:s.index;
    if(step!==active){
      if(active>=0 && active<phases.length) $('stage'+active).classList.remove('current');
      active=step;
      const row=$('stage'+s.index);
      row.classList.toggle('current',!done);
      if(wide.matches && dialog.open){
        const list=$('schedule');
        const bounds=row.getBoundingClientRect(), area=list.getBoundingClientRect();
        if(bounds.top<area.top || bounds.bottom>area.bottom){
          list.scrollTo({top:list.scrollTop+bounds.top-area.top-12,behavior:reduced.matches?'instant':'smooth'});
        }
      }
      $('stage').textContent=done?'抵达'+s.to:s.train||s.transferAt+'换乘';
      $('status').textContent=done?'行程结束 · 全程 '+duration(s.end-phases[0].start):
        s.train?`${s.from} → ${s.to} · ${s.sleeper?'夜间动卧':'接驳'} · ${s.arrive} 到`:
        `等待 ${s.waitMinutes} 分钟 · ${phases[s.index+1].train} ${phases[s.index+1].depart} 发`;
      $('stage').classList.toggle('waiting',!s.train);
      for(let i=0;i<=rides.length;i++){
        $('point'+i).classList.toggle('reached',i<=Math.floor((step+1)/2));
      }
      for(const ride of rides) $('leg'+ride.index).setAttribute('stroke-dashoffset',ride.index<step?0:1);
    }
    const clock=stamp(current);
    if($('clock').textContent!==clock || step!==lastClockStep){
      lastClockStep=step;
      $('clock').textContent=clock;
      slider.setAttribute('aria-valuetext',clock+' '+$('stage').textContent);
    }
    slider.value=Math.round(position);
    slider.style.setProperty('--fill',position/total*100+'%');
    if(s.train){
      $('leg'+s.index).setAttribute('stroke-dashoffset',1-fraction);
      const {x,y,u,v}=s.line;
      $('traveller').setAttribute('transform',`translate(${x+(u-x)*fraction} ${y+(v-y)*fraction})`);
    }else{
      const pt=$('point'+(s.index+1)/2);
      $('traveller').setAttribute('transform',`translate(${pt.getAttribute('cx')} ${pt.getAttribute('cy')})`);
    }
    $('traveller').classList.toggle('waiting',!s.train);
  }
  function button(){
    $('action').textContent=frame?'暂停':position===total?'重播':position?'继续':'播放';
    $('playIcon').setAttribute('d',frame?'M5 4h5v16H5zM14 4h5v16h-5z':'M6 3L21 12L6 21Z');
  }
  function pause(){
    cancelAnimationFrame(frame);
    frame=0;
    button();
  }
  function tick(now){
    position=Math.min(total,position+Math.max(0,now-previous)*rate);
    previous=now;
    draw();
    if(position>=total) pause();
    else frame=requestAnimationFrame(tick);
  }
  $('play').onclick=()=>{
    if(frame) return pause();
    if(position>=total) position=0;
    previous=performance.now();
    frame=requestAnimationFrame(tick);
    button();
  };
  $('speed').onclick=()=>{
    rate=rate===1?2:rate===2?0.5:1;
    $('speed').textContent=rate+'×';
  };
  slider.oninput=()=>{
    position=Number(slider.value);
    if(position===total) pause();
    draw();
    button();
  };
  draw();
  button();
  return pause;
}

let pausePlayer=()=>{};
let resizeMotion;
function mode(map){
  const pane=$('pane');
  const before=dialog.open ? pane.getBoundingClientRect().height : 0;
  resizeMotion?.cancel();
  if(!wide.matches && !map) pausePlayer();
  dialog.classList.toggle('dark',map && !wide.matches);
  $('scheduleMode').setAttribute('aria-pressed',String(!map));
  $('mapMode').setAttribute('aria-pressed',String(map));
  $('schedule').hidden=map && !wide.matches;
  $('atlas').hidden=!map && !wide.matches;
  pane.scrollTop=0;
  if(before && !wide.matches && !reduced.matches){
    const after=pane.getBoundingClientRect().height;
    resizeMotion=pane.animate([{height:before+'px'},{height:after+'px'}],
      {duration:300,easing:'cubic-bezier(.2,.75,.25,1)'});
  }
}

wide.addEventListener('change',()=>{
  if(dialog.open) mode(!wide.matches || $('mapMode').getAttribute('aria-pressed')==='true');
});

function showJourney(plan){
  const phases=phasesOf(plan);
  const qualifier=plan.validTo?' · 历史':plan.candidateWeekdays?' · 待核验':date>data.meta.sampleThrough?' · 推算':'';
  $('routeTitle').textContent=plan.depart.station+' → '+plan.arrive.station;
  $('routeMeta').textContent=short(date)+' 出发 · '+duration(phases.at(-1).end-phases[0].start)+' · '+(phases.length-1)/2+' 次换乘'+qualifier;
  $('schedule').innerHTML=timetable(plan,phases);
  $('plot').innerHTML=drawRoute(phases);
  pausePlayer=createPlayer(phases);
  mode(false);
  document.documentElement.classList.add('locked');
  dialog.showModal();
  $('schedule').scrollTop=0;
  $('atlas').scrollTop=0;
}

function dismiss(){
  if(!dialog.open || dialog.classList.contains('leaving')) return;
  pausePlayer();
  dialog.classList.add('leaving');
  function finish(){
    dialog.close();
    dialog.classList.remove('leaving');
    document.documentElement.classList.remove('locked');
  }
  if(reduced.matches) finish();
  else setTimeout(finish,190);
}

$('results').onclick=e=>{
  const id=e.target.closest('[data-plan]')?.dataset.plan;
  if(id) showJourney(data.plans.find(p=>p.id===id));
};
$('scheduleMode').onclick=()=>mode(false);
$('mapMode').onclick=()=>mode(true);
$('dismiss').onclick=dismiss;
dialog.oncancel=e=>{e.preventDefault();dismiss()};
dialog.onclick=e=>{if(e.target===dialog) dismiss()};
document.addEventListener('visibilitychange',()=>{if(document.hidden) pausePlayer()});
