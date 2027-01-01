// Single schematic plane. Compress the western corridor and spread out the
// transfer stations; identical stations always share one point on a trip.
function layoutFor(rides){
  const names=[rides[0].from,...rides.map(s=>s.to)];
  if(names.includes('上海虹桥') && names.includes('杭州东')){
    rides[0].codePoint=[315,112];
    rides[1].codePoint=[222,176];
    rides[2].codePoint=[112,244];
    return {names,points:{
      海安:[261,88],南通西:[270,107],张家港:[274,128],常熟:[285,144],
      上海虹桥:[300,160],嘉兴南:[257,191],杭州东:[211,225],武昌:[151,180],
      重庆北:[96,199],重庆西:[80,214],泸州:[56,222],成都东:[31,190]
    },labels:{海安:[261,53],上海虹桥:[305,192],杭州东:[211,254],成都东:[17,151,'start']}};
  }
  if(names.includes('合肥南')){
    rides[0].codePoint=[278,181];
    rides[1].codePoint=[95,178];
    return {names,points:{
      海安:[314,116],姜堰:[291,124],泰州:[271,133],江都:[250,147],扬州:[232,157],
      合肥南:[209,197],汉口:[168,213],西安东:[118,93],西安北:[97,80],
      汉中:[77,117],广元:[58,153],绵阳:[43,187],成都东:[32,220]
    },labels:{海安:[301,78],合肥南:[216,230],成都东:[19,249,'start']}};
  }
  if(names.includes('南通西')){
    rides.find(s=>s.sleeper).codePoint=[120,141];
    rides.find(s=>!s.sleeper).codePoint=[323,168];
    return {names,points:{
      成都东:[34,227],绵阳:[47,190],广元:[64,154],西安北:[107,91],
      郑州东:[143,78],徐州东:[174,78],宿迁:[193,86],淮安东:[213,107],
      南通西:[286,219],如皋:[293,157],海安:[302,102]
    },labels:{成都东:[19,254,'start'],南通西:[286,249],海安:[302,65]}};
  }
  if(names.includes('上海虹桥')){
    const sleeper=rides.find(s=>s.sleeper);
    const north=sleeper.portion.some(p=>p.name==='西安北');
    sleeper.codePoint=north?[112,143]:[126,251];
    rides.find(s=>!s.sleeper).codePoint=[321,178];
    return {names,points:{
      成都东:[32,218],绵阳:[43,179],广元:[56,147],汉中:[76,120],
      西安北:[99,94],郑州东:[130,82],徐州东:[156,77],宿迁:[177,87],
      淮安东:[199,106],盐城:[211,135],天府机场:[43,234],自贡:[57,244],
      泸州:[76,249],重庆西:[91,238],重庆北:[104,224],万州北:[125,207],
      宜昌北:[149,193],武昌:[129,210],安庆:[158,203],南京南:[181,183],
      江阴:[225,193],上海虹桥:[305,235],太仓:[294,209],常熟:[279,203],
      张家港:[271,177],南通西:[286,147],如皋南:[295,126],海安:[303,105]
    },labels:{成都东:[19,north?251:177,'start'],上海虹桥:[295,261],海安:[303,68]}};
  }
  if(names.includes('杭州东')){
    rides[0].codePoint=[151,213];
    rides[1].codePoint=[258,148];
    return {names,points:{
      成都东:[35,195],绵阳:[50,152],广元:[66,117],汉中:[88,91],西安北:[112,65],
      西安东:[137,77],合肥南:[196,138],泸州:[63,244],重庆西:[92,248],
      重庆北:[118,243],万州北:[151,236],宜昌北:[184,229],杭州东:[246,224],
      桐乡:[268,209],嘉兴南:[282,194],嘉善南:[295,179],上海松江:[307,161],
      上海虹桥:[317,142],张家港:[302,111],海安:[282,77]
    },labels:{成都东:[16,163,'start'],杭州东:[246,257],海安:[282,39]}};
  }
  const north=names.includes('盐城')||names.includes('淮安东');
  const viaNanjing=names.includes('南京南');
  const viaChangshu=names.includes('常熟');
  const points=north?{
    成都东:[34,227],绵阳:[47,190],广元:[64,154],汉中:[81,119],
    西安北:[107,91],郑州东:[147,78],徐州东:[176,78],宿迁:[200,83],
    淮安东:[220,93],阜宁南:[242,108],盐城:names.includes('淮安东')?[264,130]:[237,87],
    盐城大丰:[278,156],东台:[267,149],海安:[299,217]
  }:{
    成都东:[30,213],天府机场:[37,227],自贡:[49,240],泸州:[66,252],
    重庆西:[83,241],重庆北:[97,229],万州北:[112,209],宜昌北:[127,196],
    武昌:[132,200],安庆:[145,204],南京南:viaNanjing?[163,178]:[167,188],
    江宁:[172,179],句容:[181,180],金坛:[196,182],武进:[211,183],
    江阴:viaNanjing?[227,185]:[190,177],张家港:viaChangshu?[303,174]:[302,189],常熟:[307,205],
    南通西:[299,153],如皋南:[280,120],如皋:[276,119],海安:[251,75]
  };
  const labels={
    成都东:[19,north?254:174,'start'],海安:north?[311,248,'end']:[239,65,'end'],
    盐城:[237,53],淮安东:[220,57],南京南:[158,141],江阴:[183,139],张家港:[299,218],常熟:[296,233]
  };
  const codes=north?[[92,154],[239,168]]:[[105,267],viaChangshu?[251,173]:[viaNanjing?231:245,169],[243,134]];
  const ordered=names[0]==='成都东'?rides:[...rides].reverse();
  ordered.forEach((s,i)=>{s.codePoint=codes[i]});
  return {names,points,labels};
}

function pathStops(s,points){
  const stops=s.portion;
  let distance=0,previous;
  return stops.map(({name,arr,dep},i)=>{
    const ratio=i/(stops.length-1);
    const [x,y]=points[name]||points[s.from].map((v,j)=>v+(points[s.to][j]-v)*ratio);
    if(previous) distance+=Math.hypot(x-previous.x,y-previous.y);
    previous={x,y};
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
    s.path.slice(1,-1).forEach(p=>{
      via.push(`<g transform="translate(${p.x} ${p.y})"><g class="pin">
        <circle r="3.2" fill="#99c1c1" stroke="#031110" stroke-width="1"/>
        <g data-label="${p.name}" data-x="${p.x}" data-y="${p.y}">
          ${text(0,0,p.name,'viaName')}${text(0,12,stamp(p.arr).slice(6),'viaTime')}
        </g>
      </g></g>`);
    });
  });
  const dots=names.map((n,i)=>{
    const [x,y]=points[n],[tx,ty,anchor]=labels[n];
    const times=rides.flatMap(s=>s.to===n?[s.arrive]:s.from===n?[s.depart]:[]);
    annotations.push(text(tx,ty,n,'town',anchor),text(tx,ty+18,times.join(' / '),'when',anchor));
    return `<circle cx="${x}" cy="${y}" r="5" class="point" id="point${i}"/>
      <g class="detailPins" transform="translate(${x} ${y})"><g class="pin"><g data-label="${n}" data-x="${x}" data-y="${y}">${text(0,0,n,'town')}</g></g></g>`;
  });
  return `<svg id="routeSvg" viewBox="0 0 360 300" role="img" aria-label="${names.join(' 至 ')} 站点示意图">
    <g id="world">${lines.join('')}${dots.join('')}
      <g class="overview">${annotations.join('')}</g>
      <g class="detailPins">${via.join('')}</g>
      <g id="traveller"><g class="pin">
        <g class="moving"><circle r="12" fill="#61ffe344"/><circle r="5.5" fill="#65f4cf" stroke="white" stroke-width="2"/></g>
        <g class="countdown">
          <circle r="14" fill="#ffb64c33"/>
          <circle r="10.5" fill="#392d1c" stroke="#ffe3a6" stroke-width="1.4"/>
          <circle id="remainingPie" r="4.6" fill="none" stroke="#ffbd50" stroke-width="9.2"
            transform="rotate(-90)" pathLength="1" stroke-dasharray="1 1"/>
        </g>
      </g></g>
    </g>
  </svg>`;
}

// Work in SVG viewport units, after zoom. Reserve the toolbar and each
// station marker before placing names. Key stations have first choice.
function placeLabels(svg,scale,x,y){
  const matrix=svg.getScreenCTM();
  if(!matrix?.a) return;
  const rect=svg.getBoundingClientRect();
  const left=(rect.left-matrix.e)/matrix.a, right=left+rect.width/matrix.a;
  const top=(rect.top-matrix.f)/matrix.d, bottom=top+rect.height/matrix.d;
  const pins=[...svg.querySelectorAll('[data-label]')].map(node=>({
    node,px:x+Number(node.dataset.x)*scale,py:y+Number(node.dataset.y)*scale
  }));
  const used=[[left,top,left+146/matrix.a,top+52/matrix.d]];
  for(const {px,py} of pins) used.push([px-6,py-6,px+6,py+6]);
  for(const {node,px,py} of pins){
    node.style.visibility='hidden';
    if(px<left || px>right || py<top || py>bottom) continue;
    const w=Math.max(39,node.dataset.label.length*14+6);
    const h=scale>=3.5&&node.children.length>1?31:19;
    for(const [dx,dy] of [[0,-1],[0,1],[-1,0],[1,0],[-1,-1],[1,1],[-1,1],[1,-1]]){
      const cx=px+dx*(9+w/2),cy=py+dy*(9+h/2);
      const l=cx-w/2,t=cy-h/2,r=l+w,b=t+h;
      if(l<left+1 || r>right-1 || t<top+1 || b>bottom-1) continue;
      if(used.some(([a,b0,c,d])=>l<c && r>a && t<d && b>b0)) continue;
      used.push([l,t,r,b]);
      node.setAttribute('transform',`translate(${cx-px} ${t+14-py})`);
      node.style.visibility='visible';
      break;
    }
  }
}

let mapObserver;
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
    if(scale>1.25) placeLabels(svg,scale,x,y);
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
  $('plus').onclick=()=>zoom(1.42,{x:184,y:183});
  $('minus').onclick=()=>zoom(1/1.42);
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
    else if(['+','=','-','0'].includes(e.key)) zoom(e.key==='0'?0:e.key==='-'?1/1.42:1.42);
    else return;
    e.preventDefault();
  };
  mapObserver?.disconnect();
  mapObserver=new ResizeObserver(()=>{if(scale>1.25) placeLabels(svg,scale,x,y)});
  mapObserver.observe(svg);
  update();
}
