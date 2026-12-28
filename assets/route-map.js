// Single schematic plane. Compress the western corridor and spread out the
// transfer stations; identical stations always share one point on a trip.
function layoutFor(rides){
  const names=[rides[0].from,...rides.map(s=>s.to)];
  const north=names.includes('盐城')||names.includes('淮安东');
  const viaNanjing=names.includes('南京南');
  const points=north?{
    成都东:[34,227],绵阳:[47,190],广元:[64,154],汉中:[81,119],
    西安北:[107,91],郑州东:[147,78],徐州东:[176,78],宿迁:[200,83],
    淮安东:[220,93],阜宁南:[242,108],盐城:names.includes('淮安东')?[264,130]:[237,87],
    盐城大丰:[278,156],东台:[267,149],海安:[299,217]
  }:{
    成都东:[30,213],天府机场:[37,227],自贡:[49,240],泸州:[66,252],
    重庆西:[83,241],重庆北:[97,229],万州北:[112,209],宜昌北:[127,196],
    武昌:[132,200],安庆:[145,204],南京南:viaNanjing?[163,178]:[167,188],
    金坛:[196,182],江阴:viaNanjing?[227,185]:[190,177],张家港:[302,189],
    南通西:[299,153],如皋南:[280,120],如皋:[276,119],海安:[251,75]
  };
  const labels={
    成都东:[19,north?254:174,'start'],海安:north?[311,248,'end']:[239,65,'end'],
    盐城:[237,53],淮安东:[220,57],南京南:[158,141],江阴:[183,139],张家港:[299,218]
  };
  const codes=north?[[92,154],[239,168]]:[[105,267],[viaNanjing?231:245,169],[243,134]];
  const ordered=names[0]==='成都东'?rides:[...rides].reverse();
  ordered.forEach((s,i)=>{s.codePoint=codes[i]});
  return {names,points,labels};
}

function pathStops(s,points){
  const stops=s.portion;
  let distance=0;
  return stops.map(({name,arr,dep},i)=>{
    const ratio=i/(stops.length-1);
    const [x,y]=points[name]||points[s.from].map((v,j)=>v+(points[s.to][j]-v)*ratio);
    if(i){
      const [a,b]=points[stops[i-1].name]||[x,y];
      distance+=Math.hypot(x-a,y-b);
    }
    return {name,arr,dep,x,y,distance};
  });
}

// Dwell times are stationary. Interpolate only between adjacent timed stops.
function locate(s,minute){
  if(!s.train) return {info:s.transferAt+'站内换乘'};
  const stops=s.path;
  for(let i=1;i<stops.length;i++){
    const a=stops[i-1], b=stops[i];
    if(minute<b.arr){
      const ratio=Math.max(0,(minute-a.dep)/(b.arr-a.dep));
      return {x:a.x+(b.x-a.x)*ratio,y:a.y+(b.y-a.y)*ratio,
        distance:a.distance+(b.distance-a.distance)*ratio,
        info:a.name+' → '+b.name+' · '+stamp(b.arr).slice(6)+' 到'};
    }
    if(minute<b.dep) return {...b,info:b.name+'停靠 · '+stamp(b.dep).slice(6)+' 发'};
  }
  return {...stops.at(-1),info:'抵达'+s.to};
}

function drawRoute(phases){
  const rides=phases.filter(s=>s.train);
  const {names,points,labels}=layoutFor(rides);
  const lines=[], annotations=[], via=[];
  function text(x,y,label,cls,anchor='middle'){
    return `<text class="${cls}" x="${x}" y="${y}" text-anchor="${anchor}">${label}</text>`;
  }
  rides.forEach(s=>{
    s.path=pathStops(s,points);
    const d='M'+s.path.map(p=>p.x+','+p.y).join(' L');
    lines.push(`<path d="${d}" class="track"/><path d="${d}" class="passed" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1" id="leg${s.index}"/>`);
    annotations.push(text(...s.codePoint,s.train,'service'));
    s.path.slice(1,-1).forEach((p,i)=>{
      const a=s.path[i],b=s.path[i+2];
      const vertical=Math.abs(b.y-a.y)>Math.abs(b.x-a.x);
      const dx=vertical?(i%2?-7:7):0,dy=vertical?3:(i%2?17:-9);
      const anchor=dx<0?'end':dx>0?'start':'middle';
      via.push(`<g transform="translate(${p.x} ${p.y})"><g class="pin">
        <circle r="3.2" fill="#99c1c1" stroke="#031110" stroke-width="1"/>
        ${text(dx,dy,p.name,'viaName',anchor)}
        ${text(dx,dy+12,stamp(p.arr).slice(6),'viaTime',anchor)}
      </g></g>`);
    });
  });
  const dots=names.map((n,i)=>{
    const [x,y]=points[n],[tx,ty,anchor]=labels[n];
    const times=rides.flatMap(s=>s.to===n?[s.arrive]:s.from===n?[s.depart]:[]);
    annotations.push(text(tx,ty,n,'town',anchor),text(tx,ty+18,times.join(' / '),'when',anchor));
    return `<circle cx="${x}" cy="${y}" r="5" class="point" id="point${i}"/>
      <g class="detailPins" transform="translate(${x} ${y})"><g class="pin">${text(0,-12,n,'town')}</g></g>`;
  });
  return `<svg id="routeSvg" viewBox="0 0 360 300" role="img" aria-label="${names.join(' 至 ')} 站点示意图">
    <g id="world">${lines.join('')}${dots.join('')}
      <g class="overview">${annotations.join('')}</g>
      <g class="detailPins">${via.join('')}</g>
      <g id="traveller"><g class="pin"><circle r="12" fill="#61ffe344"/><circle r="5.5" fill="#65f4cf" stroke="white" stroke-width="2"/></g></g>
    </g>
  </svg>`;
}

function setupZoom(){
  const svg=$('routeSvg'),world=$('world'),box=$('drawing');
  let scale=1,x=0,y=0;
  const pointers=new Map();
  const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
  function update(){
    x=clamp(x,360*(1-scale),0);
    y=clamp(y,300*(1-scale),0);
    world.setAttribute('transform',`translate(${x} ${y}) scale(${scale})`);
    svg.style.setProperty('--inv',1/scale);
    svg.style.setProperty('--radius',5/scale+'px');
    svg.classList.toggle('zoomed',scale>1.25);
    svg.classList.toggle('near',scale>=3.5);
    $('minus').disabled=scale===1;
    $('plus').disabled=scale===6;
    box.style.touchAction=scale===1?'pan-y':'none';
  }
  function zoom(factor,at={x:180,y:160},target=at){
    const next=clamp(scale*factor,1,6);
    x=target.x-(at.x-x)*next/scale;
    y=target.y-(at.y-y)*next/scale;
    scale=next;
    update();
  }
  function local(e){
    return new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
  }
  function gesture(){
    const [a,b]=pointers.values();
    return b?{center:{x:(a.x+b.x)/2,y:(a.y+b.y)/2},span:Math.hypot(a.x-b.x,a.y-b.y)}:
      {center:a,span:0};
  }
  $('plus').onclick=()=>zoom(1.65);
  $('minus').onclick=()=>zoom(1/1.65);
  $('fit').onclick=()=>zoom(0);
  box.onwheel=e=>{
    e.preventDefault();
    zoom(Math.exp(-clamp(e.deltaY,-180,180)*.004),local(e));
  };
  box.ondblclick=e=>zoom(scale>1?0:2,local(e));
  box.onpointerdown=e=>{
    if(e.button!==0) return;
    box.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,local(e));
  };
  box.onpointermove=e=>{
    if(!pointers.has(e.pointerId)) return;
    const before=gesture();
    pointers.set(e.pointerId,local(e));
    const after=gesture();
    zoom(before.span?after.span/before.span:1,before.center,after.center);
  };
  box.onlostpointercapture=box.onpointercancel=box.onpointerup=e=>pointers.delete(e.pointerId);
  box.onkeydown=e=>{
    const move={ArrowUp:[0,32],ArrowDown:[0,-32],ArrowRight:[-32,0],ArrowLeft:[32,0]}[e.key];
    if(move){x+=move[0];y+=move[1];update()}
    else if(['+','=','-','0'].includes(e.key)) zoom(e.key==='0'?0:e.key==='-'?1/1.65:1.65);
    else return;
    e.preventDefault();
  };
  update();
}
