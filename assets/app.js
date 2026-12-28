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
  return data.plans.filter(p=>p.direction===direction &&
    (!p.validFrom || d>=p.validFrom) && (!p.validTo || d<=p.validTo) &&
    (p.weekdays || p.candidateWeekdays).includes(day(d)) &&
    (!$('safe').checked || !tight(p))).sort((a,b)=>Number(tight(a))-Number(tight(b)) ||
    a.arrive.time.localeCompare(b.arrive.time));
}

function card(p) {
  const {depart:a,arrive:b,segments}=p;
  const trains=segments.filter(s=>s.train);
  const waits=segments.filter(s=>s.transferAt);
  const elapsed=1440*b.dayOffset+hm(b.time)-hm(a.time);
  const legDate=n=>short(add(date,n));
  const fare=k=>trains.reduce((sum,s)=>sum+s.fare[k],0);
  return `<details class="trip">
    <summary>
      <div class="row"><strong>经 ${waits.map(s=>s.transferAt).join('、')}</strong>
      <small>${waits.length} 次换乘</small></div>
      <div class="times">
        <div><b>${a.time}</b>${a.station}</div>
        <div class="rail">${duration(elapsed)}<i></i>次日 ${legDate(b.dayOffset)} 到</div>
        <div><b>${b.time}</b>${b.station}</div>
      </div>
      <div class="codes">${trains.map(s=>s.train).join('　→　')}</div>
      <div class="row tags">${waits.map(s=>`<span class="${s.tight?'warn':''}">${s.transferAt} ${s.waitMinutes} 分${s.tight?' · 紧张':''}</span>`).join('')}<em></em></div>
    </summary>
    <div class="legs">${segments.map(s=>s.train?
      `<div class="leg"><strong>${s.train}</strong> <small>${s.sleeper?'夜间动卧':'接驳'}</small>
      <div>${legDate(s.departDayOffset)} ${s.depart}　${s.from}</div>
      <div>${legDate(s.arriveDayOffset)} ${s.arrive}　${s.to}</div></div>`:
      `<div class="wait ${s.tight?'warn':''}">${s.transferAt}站内换乘 · ${s.waitMinutes} 分钟${s.tight?'，晚点易误车':''}</div>`).join('')}
      ${p.validTo?`旧图参考价 ¥${fare('min')}–${fare('max')}（含动卧）`: '购票时请逐段核对日期与动卧席别。'}
    </div>
  </details>`;
}

function render(d) {
  if(!data || !d) return;
  date=d;
  $('date').value=d;
  $('out').ariaPressed=String(direction==='成都-海安');
  $('back').ariaPressed=String(direction==='海安-成都');
  const monday=add(d,1-day(d));
  const now=today();
  $('week').innerHTML=Array.from('一二三四五六日',(w,i)=>{
    const key=add(monday,i), items=routes(key);
    const hint=items[0]?.candidateWeekdays?'待核':items.length?items.length+'条':'—';
    return `<button data-date="${key}" aria-pressed="${key===d}">${key===now?'今天':'周'+w}<b>${short(key)}</b><small>${hint}</small></button>`;
  }).join('');
  const plans=routes(d);
  const {meta:m}=data;
  $('title').textContent=short(d)+' 周'+'一二三四五六日'[day(d)-1]+'出发';
  let note='';
  if(d<=m.legacyLastDeparture) note='历史运行图 · 仅供回看';
  else if(d<m.newTimetableFrom) note='调图过渡日，跨夜车次请单独查询 12306。';
  else if(plans[0]?.candidateWeekdays) note='候选方案 · 仅部分日期有开行记录，所选日期及接驳均待核验。';
  else if(!plans.length) note='周四暂无收录方案，可切换日期或查询 12306。';
  else if(d>m.sampleThrough) note='超出近期查阅范围，以下按星期推算，请核实当日开行情况。';
  $('results').innerHTML=(note?`<aside>${note}</aside>`:'')+
    '<div class="grid">'+plans.map(card).join('')+'</div>';
}

async function init(){
  const response=await fetch('data/train-plans.json?v=1228',{cache:'no-cache'});
  if(!response.ok) throw Error(response.status);
  data=await response.json();
  const m=data.meta;
  $('notes').innerHTML=`更新于 ${m.version}。12 月 28 日起采用新图。周一至周三按近期时刻表整理，周五至周日仅列候选。周四未收录。日期下方为筛选后的路线数，不表示余票。
    <p>旧图截至 12 月 26 日。经江阴的第二趟动卧已无法衔接原接驳。杭州东转 K2160 的开行日仍待确认，暂未列入。</p>
    <a href="${m.notice.sourceUrl}">全国调图公告</a> · <a href="${m.notice.regionalSourceUrl}">成都局调图说明</a>`;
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
