const $ = id => document.getElementById(id);
const iso = d => d.toISOString().slice(0,10);
const today = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
const add = (date,n) => iso(new Date(Date.parse(date)+n*86400000));
const day = date => new Date(date).getUTCDay() || 7;
const short = date => date.slice(5).replace('-','/');
const hm = t => Number(t.slice(0,2))*60+Number(t.slice(3));
const duration = m => Math.floor(m/60)+'小时'+(m%60 ? m%60+'分':'');
const tight = p => p.segments.some(s=>s.tight);
let direction = '成都-海安';
let date = today();
let data;

function routes(d) {
  const ids=data.calendar[d] || [];
  return data.plans.filter(p=>p.direction===direction && ids.includes(p.id) &&
    (!$('safe').checked || !tight(p))).sort((a,b)=>Number(tight(a))-Number(tight(b)) ||
    a.arrive.time.localeCompare(b.arrive.time));
}

function card(p) {
  const {depart:a,arrive:b,segments}=p;
  const trains=segments.filter(s=>s.train);
  const waits=segments.filter(s=>s.transferAt);
  const elapsed=1440*b.dayOffset+hm(b.time)-hm(a.time);
  const legDate=n=>short(add(date,n));

  return `<a class="trip" data-plan="${p.id}" href="#plan/${date}/${encodeURIComponent(p.id)}">
      <div class="row"><strong>经 ${waits.map(s=>s.transferAt).join('、')}</strong>
      <small>${waits.length} 次换乘</small></div>
      <div class="times">
        <div><b>${a.time}</b>${a.station}</div>
        <div class="rail">${duration(elapsed)}<i></i>次日 ${legDate(b.dayOffset)} 到</div>
        <div><b>${b.time}</b>${b.station}</div>
      </div>
      <div class="codes">${trains.map(s=>s.train).join('　→　')}</div>
      <div class="row tags">${waits.map(s=>`<span class="${s.tight?'warn':''}">${s.transferAt} ${s.waitMinutes} 分${s.tight?' · 紧张':''}</span>`).join('')}<em>详情 ›</em></div>
  </a>`;
}

function render(d,notice='') {
  if(!data || !d) return;
  date=d;
  $('date').value=d;
  $('out').ariaPressed=String(direction==='成都-海安');
  $('back').ariaPressed=String(direction==='海安-成都');
  const monday=add(d,1-day(d));
  const now=today();
  $('week').innerHTML=Array.from('一二三四五六日',(w,i)=>{
    const key=add(monday,i), items=routes(key);
    const hint=!items.length?'—':items.length+'条';
    return `<button data-date="${key}" aria-pressed="${key===d}">${key===now?'今天':'周'+w}<b>${short(key)}</b><small>${hint}</small></button>`;
  }).join('');
  const plans=routes(d);
  $('title').textContent=short(d)+' 周'+'一二三四五六日'[day(d)-1]+'出发';
  if(!notice && !data.calendar[d]) notice='该日期暂无核验数据，请查询铁路 12306。';
  else if(!notice && !plans.length) notice=$('safe').checked && data.plans.some(p=>p.direction===direction && data.calendar[d].includes(p.id))
    ? '当天方案均为紧张换乘，可取消隐藏查看。'
    : '当天未查到符合条件的完整方案，请以铁路 12306 为准。';
  $('results').innerHTML=(notice?`<aside>${notice}</aside>`:'')+
    '<div class="grid">'+plans.map(card).join('')+'</div>';
}

async function init(){
  // GitHub Pages embeds the two datasets in the same document as the UI.
  const plans=JSON.parse($('train-plans').textContent);
  const trains=JSON.parse($('train-stops').textContent);
  data={...plans,trains};
  const m=data.meta;
  const days=Object.keys(data.calendar).sort();
  $('notes').innerHTML=`更新于 ${m.version}。按北京时间首段出发日查询，覆盖 ${days[0]} 至 ${days.at(-1)}。日期下方为筛选后的方案数。换乘时间为计划到发间隔，请在 <a href="${m.source}">铁路 12306</a> 核对各段余票和临时调整。`;
  $('week').onclick=e=>{
    const key=e.target.closest('button')?.dataset.date;
    if(key){render(key);$('week').querySelector('[aria-pressed=true]').focus({preventScroll:true});}
  };
  $('date').onchange=e=>render(e.target.value||date);
  $('prev').onclick=()=>render(add(date,-7));
  $('next').onclick=()=>render(add(date,7));
  $('today').onclick=()=>render(today());
  $('safe').onchange=()=>render(date);
  $('out').onclick=()=>{direction='成都-海安';render(date)};
  $('back').onclick=()=>{direction='海安-成都';render(date)};
  render(date);
}
init().catch(error=>{
  console.error(error);
  $('title').textContent='时刻表加载失败';
  $('results').innerHTML='<aside>请检查网络后 <a href="">重新加载</a></aside>';
});
