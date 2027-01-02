const dialog=$('journey');
const sheet=dialog.querySelector('.sheet');
const listTitle=document.title;
const wide=matchMedia('(min-width: 900px) and (min-height: 481px)');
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
    if(s.train) attachStops(phase);
    minute=end;
    ms=phase.finish;
    return phase;
  });
}

function timetable(plan,phases){
  const stop=(station,t)=>`<div class="stop"><div><b>${stamp(t).slice(6)}</b><small>${stamp(t).slice(0,5)}</small></div>
    <span></span><strong>${station}</strong></div>`;
  return phases.map(s=>s.train?
    `<section class="ride" id="stage${s.index}">${stop(s.from,s.start)}
      <div class="onboard"><div><b>${s.train}</b> · ${s.sleeper?'夜间动卧':'接驳'}<small>${minutesText(s.end-s.start)}</small></div>
        ${s.calls?`<button class="viaBtn" data-index="${s.index}" aria-haspopup="dialog" aria-label="查看途经 ${s.train}">查看途经</button>`:'<small>途经待核</small>'}</div>
      ${stop(s.to,s.end)}</section>`:
    `<div id="stage${s.index}" class="change ${s.tight?'risky':''}"><span>⇄</span> ${s.transferAt}站内换乘 · ${s.waitMinutes} 分钟${s.tight?' · 紧张':''}</div>`
  ).join('')+`<div class="fine">购票前请核对每段的乘车日期和席别。</div>`;
}

// Convert clock times to minutes relative to the itinerary's departure day.
function attachStops(ride){
  const record=data.trains[ride.stopsKey ?? ride.train.split('/')[0]];
  let last=0;
  function unwrap(clock){
    if(clock==='—') return null;
    let m=hm(clock);
    while(m<last) m+=1440;
    last=m;
    return m;
  }
  const calls=(record?.stops||[]).map(row=>{
    const [name,arrival,departure]=row.split(' ');
    return {name,arr:unwrap(arrival),dep:unwrap(departure)};
  });
  const from=calls.findIndex(c=>c.name===ride.from);
  const to=calls.findIndex(c=>c.name===ride.to);
  const shift=ride.start-calls[from]?.dep;
  if(from<0 || to<=from || shift%1440!==0 || calls[to].arr+shift!==ride.end){
    ride.portion=[{name:ride.from,dep:ride.start},{name:ride.to,arr:ride.end}];
    return;
  }
  for(const c of calls){
    if(c.arr!==null) c.arr+=shift;
    if(c.dep!==null) c.dep+=shift;
  }
  Object.assign(ride,{calls,fromIndex:from,toIndex:to,source:record.source,portion:calls.slice(from,to+1)});
}

function showCalls(s){
  if(!s.calls) return;
  const {calls,fromIndex:a,toIndex:b}=s;
  const first=calls[0],last=calls.at(-1);
  $('trainTitle').textContent=s.train+' · 全程停站';
  $('trainExtent').textContent=first.name+' 始发 → '+last.name+' 终到 · 共 '+calls.length+' 站';
  $('ourRide').textContent='本次乘坐　'+s.from+' → '+s.to+'　途经 '+(b-a-1)+' 站';
  const time=t=>t===null?'—':`<b>${stamp(t).slice(6)}</b><small>${stamp(t).slice(0,5)}</small>`;
  $('callRows').innerHTML=calls.map((c,i)=>{
    const tag=i===a?'上车':i===b?'下车':i===0?'始发':i===calls.length-1?'终到':'';
    const duration=c.dep!==null&&c.arr!==null?c.dep-c.arr+'分':'—';
    return `<div class="call ${i>=a&&i<=b?'mine':''} ${i===a?'board':i===b?'alight':''}">
      <div>${c.name}${tag?`<span>${tag}</span>`:''}</div><div>${time(c.arr)}</div>
      <div>${time(c.dep)}</div><div>${duration}</div></div>`;
  }).join('');
  $('callSource').innerHTML=`北京时间 · <a target="_blank" rel="noopener" href="${s.source}">时刻表来源 ↗</a> · 以铁路 12306 为准`;
  $('calls').showModal();
  const list=$('callRows');
  list.scrollTop=list.querySelector('.board').offsetTop-63;
}

$('returnTrip').onclick=()=>$('calls').close();
$('calls').onclick=e=>{if(e.target===$('calls')) $('calls').close()};

// Date.now() is absolute. Treat the train timetable as Beijing time even
// when the browser's display time zone is elsewhere.
function minuteNow(departureDate,now=Date.now()){
  return (now-Date.parse(departureDate+'T00:00:00+08:00'))/60000;
}

function createPlayer(phases){
  const rides=phases.filter(s=>s.train);
  const first=phases[0],last=phases.at(-1),total=last.finish;
  const slider=$('scrub'),live=$('live');
  // Use the same compressed time scale for phase boundaries and seeking.
  $('rail').innerHTML=phases.map(p=>
    `<span id="rail${p.index}" class="${p.train?'ridePart':'waitPart'}" style="left:${p.begin/total*100}%;width:${(p.finish-p.begin)/total*100}%"></span>`
  ).join('');
  slider.max=total;
  let position=0,rate=1,frame=0,previous=0,active=-1,following=false;
  function showRate(){
    $('speed').textContent=rate+'×';
    $('speed').setAttribute('aria-label','切换播放速度，当前 '+rate+' 倍');
  }
  showRate();
  function highlight(step,s,done){
    if(active>=0) $('stage'+Math.min(active,last.index)).classList.remove('current');
    active=step;
    for(const p of phases) $('rail'+p.index).style.setProperty('--filled',p.index<step?1:0);
    $('prevPhase').disabled=step===0;
    $('nextPhase').disabled=step>=last.index;
    const row=$('stage'+s.index);
    row.classList.add('current');
    revealPhase(row);
    $('stage').textContent=done?'抵达'+s.to:s.train||s.transferAt+'换乘';
    $('stage').classList.toggle('waiting',!s.train);
    for(let i=0;i<=rides.length;i++){
      $('point'+i).classList.toggle('reached',i<=Math.floor((step+1)/2));
    }
    for(const ride of rides) $('leg'+ride.index).setAttribute('stroke-dashoffset',ride.index<step?0:1);
  }

  function draw(realMinute){
    const done=position>=total;
    const s=phases.find(p=>p.finish>position)||last;
    const fraction=(position-s.begin)/(s.finish-s.begin);
    const current=realMinute??(s.start+fraction*(s.end-s.start));
    const step=done?phases.length:s.index;
    if(step!==active) highlight(step,s,done);
    $('rail'+s.index).style.setProperty('--filled',fraction);
    $('stage'+s.index).style.setProperty('--progress',fraction*100+'%');
    const clock=stamp(Math.floor(current)),point=locate(s,current);
    const info=done?'行程结束 · 全程 '+duration(last.end-first.start):
      s.train?point.info:`剩余 ${Math.ceil(s.end-current)} 分钟 · ${phases[s.index+1].train} ${phases[s.index+1].depart} 发`;
    if($('status').textContent!==info) $('status').textContent=info;
    if($('clock').textContent!==clock) $('clock').textContent=clock;
    slider.setAttribute('aria-valuetext',clock+' '+$('stage').textContent+' '+info);
    slider.value=Math.round(position);
    if(s.train){
      $('leg'+s.index).setAttribute('stroke-dashoffset',1-point.distance/s.path.at(-1).distance);
      $('traveller').setAttribute('transform',`translate(${point.x} ${point.y})`);
    }else{
      // Erase the filled disc clockwise from twelve o'clock as time elapses.
      $('remainingPie').setAttribute('stroke-dashoffset',-fraction);
      const pt=$('point'+(s.index+1)/2);
      $('traveller').setAttribute('transform',`translate(${pt.getAttribute('cx')} ${pt.getAttribute('cy')})`);
    }
    $('traveller').classList.toggle('waiting',!s.train);
  }
  function button(){
    $('action').textContent=following?'演示':frame?'暂停':position===total?'重播':position?'继续':'播放';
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
  function follow(on){
    following=on;
    live.setAttribute('aria-pressed',String(on));
    sheet.classList.toggle('following',on);
    $('estimate').hidden=!on;
    $('speed').disabled=on;
    button();
  }
  function sync(){
    const now=minuteNow(date);
    live.hidden=now<first.start || now>=last.end;
    if(!following) return;
    if(live.hidden){
      follow(false);
      position=now>=last.end?total:0;
      draw();
      button();
      return;
    }
    const phase=phases.find(p=>p.end>now);
    position=phase.begin+(now-phase.start)/(phase.end-phase.start)*(phase.finish-phase.begin);
    draw(now);
  }
  live.onclick=()=>{
    pause();
    follow(!following);
    sync();
  };
  $('play').onclick=()=>{
    if(frame) return pause();
    if(following){follow(false);position=0}
    if(position>=total) position=0;
    previous=performance.now();
    frame=requestAnimationFrame(tick);
    button();
  };
  $('speed').onclick=()=>{
    rate=rate===1?2:rate===2?0.5:1;
    showRate();
  };
  function seek(target){
    if(following) follow(false);
    position=target;
    if(position===total) pause();
    draw();
    button();
  }
  slider.oninput=()=>seek(Number(slider.value));
  $('prevPhase').onclick=()=>seek(phases[active-1].begin);
  $('nextPhase').onclick=()=>seek(phases[active+1].begin);
  follow(false);
  draw();
  sync();
  const timer=setInterval(sync,1000);
  const visibility=()=>document.hidden?pause():sync();
  document.addEventListener('visibilitychange',visibility);
  return {pause,destroy(){
    pause();
    clearInterval(timer);
    document.removeEventListener('visibilitychange',visibility);
  }};
}

let player,activeTrip;
function revealPhase(row){
  if(!player || $('schedule').hidden || !row) return;
  const list=$(wide.matches?'schedule':'pane');
  const bounds=row.getBoundingClientRect(),area=list.getBoundingClientRect();
  if(bounds.top<area.top || bounds.bottom>area.bottom){
    list.scrollTo({top:list.scrollTop+bounds.top-area.top-12,behavior:reduced.matches?'instant':'smooth'});
  }
}

// Only the content above the transport changes. The shared slider retains
// focus, its current time, playback rate and live/paused state.
function mode(map){
  const narrowMap=map && !wide.matches;
  sheet.classList.toggle('dark',narrowMap);
  $('scheduleMode').setAttribute('aria-pressed',String(!map));
  $('mapMode').setAttribute('aria-pressed',String(map));
  $('schedule').hidden=narrowMap;
  $('atlas').hidden=!map && !wide.matches;
  if(!narrowMap) revealPhase($('schedule').querySelector('.current'));
}

// Move the same player and map between a page and a desktop dialog.
function presentJourney(){
  const calls=$('calls'),showingCalls=calls.open;
  if(showingCalls) calls.close();
  if(dialog.open) dialog.close();
  $('listing').hidden=!wide.matches;
  $('journeyPage').hidden=wide.matches;
  document.documentElement.classList.toggle('locked',wide.matches);
  if(wide.matches){
    dialog.append(sheet);
    dialog.showModal();
  }else{
    $('journeyPage').append(sheet);
    $('routeTitle').focus({preventScroll:true});
  }
  if(showingCalls) calls.showModal();
}

wide.addEventListener('change',()=>{
  if(!player) return;
  presentJourney();
  mode($('mapMode').getAttribute('aria-pressed')==='true');
});

function showJourney(plan){
  const phases=phasesOf(plan);
  $('routeTitle').textContent=plan.depart.station+' → '+plan.arrive.station;
  $('routeMeta').textContent=short(date)+' 出发 · '+duration(phases.at(-1).end-phases[0].start)+' · '+(phases.length-1)/2+' 次换乘';
  document.title=short(date)+' '+$('routeTitle').textContent+' · '+phases.filter(s=>s.train).map(s=>s.train).join(' → ');
  $('schedule').innerHTML=timetable(plan,phases);
  $('schedule').onclick=e=>{
    const index=e.target.closest('[data-index]')?.dataset.index;
    if(index!==undefined){player.pause();showCalls(phases[index])}
  };
  $('drawing').innerHTML=drawRoute(phases);
  setupZoom();
  mode(false);
  player=createPlayer(phases);
  presentJourney();
  sheet.scrollTop=0;
  $('pane').scrollTop=0;
  $('schedule').scrollTop=0;
  $('atlas').scrollTop=0;
}

function closeJourney(){
  if($('calls').open) $('calls').close();
  player.destroy();
  player=null;
  mapObserver.disconnect();
  if(dialog.open) dialog.close();
  $('journeyPage').hidden=true;
  $('listing').hidden=false;
  document.documentElement.classList.remove('locked');
  document.title=listTitle;
  $('copyStatus').textContent='';
  const {link,listY}=activeTrip;
  activeTrip=null;
  link?.focus({preventScroll:true});
  if(listY!=null) window.scrollTo(0,listY);
  else link?.scrollIntoView({block:'center'});
}

// A plan template is only valid on the departure dates in the calendar.
function syncJourney(){
  const hash=location.hash;
  if(activeTrip?.hash===hash) return;
  if(activeTrip) closeJourney();
  if(hash!=='#plan' && !hash.startsWith('#plan/')) return;
  const [,start,id]=hash.match(/^#plan\/(\d{4}-\d{2}-\d{2})\/([^/]+)$/)||[];
  const plan=data.plans.find(p=>encodeURIComponent(p.id)===id);
  if(!plan || !data.calendar[start]?.includes(plan.id)){
    history.replaceState(null,'',location.pathname+location.search);
    if(plan) direction=plan.direction;
    const notice=!start?'方案链接不完整，请重新选择行程。':
      !data.calendar[start]?'链接中的出发日期不在当前时刻表内，请重新选择日期。':
      '当天未收录链接中的方案，请重新选择行程。';
    render(data.calendar[start]?start:date,notice);
    return;
  }
  const {listY,safe}=history.state||{};
  const hideTight=!tight(plan) && (safe??$('safe').checked);
  if(date!==start || direction!==plan.direction || $('safe').checked!==hideTight || $('results').querySelector('aside')){
    $('safe').checked=hideTight;
    direction=plan.direction;
    render(start);
  }
  const link=$('results').querySelector(`.trip[href="${hash}"]`);
  activeTrip={hash,listY,link};
  showJourney(plan);
}

function dismiss(){
  if(!activeTrip) return;
  if(activeTrip.listY!=null) return history.back();
  // A shared link can be the first page in this tab.
  history.replaceState(null,'',location.pathname+location.search);
  syncJourney();
}

$('results').onclick=e=>{
  const link=e.target.closest('.trip');
  if(!link || e.button!==0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  history.pushState({listY:window.scrollY,safe:$('safe').checked},'',link.href);
  syncJourney();
};
window.addEventListener('popstate',syncJourney);
window.addEventListener('hashchange',syncJourney);
let copyTimer;
$('copyLink').onclick=async()=>{
  const trip=activeTrip;
  let message;
  try{
    await navigator.clipboard.writeText(location.href);
    message='已复制方案链接';
  }catch{
    message='请从浏览器地址栏复制链接';
  }
  if(activeTrip!==trip) return;
  clearTimeout(copyTimer);
  $('copyStatus').textContent=message;
  copyTimer=setTimeout(()=>$('copyStatus').textContent='',2200);
};
$('scheduleMode').onclick=()=>mode(false);
$('mapMode').onclick=()=>mode(true);
$('toList').onclick=dismiss;
$('dismiss').onclick=dismiss;
dialog.oncancel=e=>{e.preventDefault();dismiss()};
dialog.onclick=e=>{if(e.target===dialog) dismiss()};
$('journeyPage').onkeydown=e=>{
  if(e.key==='Escape') dismiss();
};
if(data) syncJourney();
