import {useEffect,useMemo,useState} from 'react'
import {Download,Play,Radio,Square} from 'lucide-react'
import {api} from './api'
import {periodDates} from './report-periods'
import type {Bootstrap,HoursReport,MyShift} from './types'

const hm=(m:number)=>`${Math.floor(m/60)} h ${String(m%60).padStart(2,'0')} min`
const num=(n:number)=>n.toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})
function elapsed(start?:string){if(!start)return'00:00';const m=Math.min(720,Math.max(0,Math.floor((Date.now()-new Date(start).getTime())/60000)));return`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`}

export default function WorkerPanel({data,reload,onMessage}:{data:Bootstrap;reload:()=>Promise<void>;onMessage:(s:string)=>void}){
 const active=data.activeShift
 const [siteId,setSiteId]=useState(''),[buildingId,setBuildingId]=useState(''),[description,setDescription]=useState(''),[busy,setBusy]=useState(false),[,tick]=useState(0)
 const buildings=useMemo(()=>data.buildings.filter(x=>x.parentId===siteId),[data,siteId])
 useEffect(()=>{if(!active)return;const id=setInterval(()=>tick(x=>x+1),30000);return()=>clearInterval(id)},[active])
 const siteName=(id?:string)=>data.sites.find(x=>x.id===id)?.name||'—',buildingName=(id?:string)=>data.buildings.find(x=>x.id===id)?.name||'—'
 async function start(){setBusy(true);try{await api.start({siteId,buildingId});await reload();setDescription('');onMessage('START zapisany. Czas liczy się od teraz.')}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 async function stop(){setBusy(true);try{const r=await api.stop(description);await reload();setDescription('');setSiteId('');setBuildingId('');onMessage(`STOP zapisany: ${hm(r.minutes)}${r.breakMinutes?` (odjęto ${r.breakMinutes} min przerwy)`:''}${r.capped?'. Zmiana trwała ponad 12 h — policzono maksymalnie 12 h.':''}${description.trim()?'':' Uzupełnij opis prac w Notatkach do dni pracy.'}`)}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 const perks=data.user.perks||[]
 return <section className="content worker">
  {perks.includes('oi')&&<OiBadge/>}
  <ReminderBar active={Boolean(active)}/>
  {perks.includes('radio')&&<RadioWidget/>}
  <div className="hero">
   <div><span className={`status ${active?'working':''}`}>{active?'Praca trwa':'Praca nierozpoczęta'}</span>
    <h2>{active?`${siteName(active.siteId)} · ${buildingName(active.buildingId)}`:'Wybierz budowę i budynek'}</h2>
    <p>{active?(Date.now()-new Date(active.startedAt).getTime()>=720*60000?'Minęło 12 h — czas się zatrzymał. Kliknij STOP.':'Wpisz, co było robione, i kliknij STOP. Po STOP możesz od razu zacząć na innej budowie.'):'Rozliczenie godzinowe: liczy się pełny czas od START do STOP, maksymalnie 12 h na jedną zmianę.'}</p></div>
   <div className="clock">{active?elapsed(active.startedAt):elapsed(undefined)}<small>{active?'trwa (godz. : min.)':'godz. : min.'}</small></div>
   {!active&&<div className="helper-selects">
    <label>Budowa<select value={siteId} onChange={e=>{setSiteId(e.target.value);setBuildingId('')}}><option value="">Wybierz budowę…</option>{data.sites.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label>Budynek<select value={buildingId} disabled={!siteId} onChange={e=>setBuildingId(e.target.value)}><option value="">Wybierz budynek…</option>{buildings.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   </div>}
   {active&&<label className="worker-desc">Co było robione<textarea required value={description} onChange={e=>setDescription(e.target.value)} placeholder="np. tynk gipsowy, klatka B, 2 piętro"/></label>}
   {active?<button className="stop-btn" disabled={busy} onClick={stop}><Square/>STOP</button>:<button className="start-btn" disabled={busy||!siteId||!buildingId} onClick={start}><Play/>START</button>}
  </div>
  <div className="reports-box worker-today">
   <div className="reports-head"><div><p className="eyebrow">Dzisiaj</p><h3>Łącznie: {hm(data.todayMinutes)}</h3></div></div>
   {data.todayEntries?.length?<div className="admin-table-wrap"><table><thead><tr><th>Od</th><th>Do</th><th>Budowa / budynek</th><th>Czas</th><th>Co robione</th></tr></thead><tbody>{data.todayEntries.map((x,i)=><tr key={i}><td>{x.start}</td><td>{x.end}</td><td>{x.site} · {x.building}</td><td>{hm(x.minutes)}</td><td>{x.description}</td></tr>)}</tbody></table></div>:<p className="account-note">Brak zakończonych wpisów z dzisiaj.</p>}
  </div>
  <NotesBox data={data} refresh={`${data.todayMinutes}-${active?.id||''}`} onMessage={onMessage} onChanged={reload}/>
  <HoursReportBox kind="worker" onMessage={onMessage}/>
 </section>
}

export function HoursReportBox({kind,onMessage,sites=[],workers=[],admin=false}:{kind:'worker'|'investor';onMessage:(s:string)=>void;sites?:{id:string;name:string}[];workers?:{id:string;name:string}[];admin?:boolean}){
 const init=periodDates('month')
 const [from,setFrom]=useState(init.from),[to,setTo]=useState(init.to),[siteId,setSiteId]=useState(''),[workerId,setWorkerId]=useState(''),[data,setData]=useState<HoursReport>(),[busy,setBusy]=useState(false)
 const adminWorker=kind==='worker'&&admin
 const ready=from&&to&&from<=to&&(kind!=='investor'||siteId)&&(!adminWorker||workerId)
 async function load(){if(!ready)return;setBusy(true);try{setData(await api.hoursReport({kind,from,to,siteId,workerId}))}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 async function pdf(){if(!ready)return;setBusy(true);try{const r=await api.hoursReport({kind,from,to,siteId,workerId});setData(r);const {makeHoursPdf,downloadPdf}=await import('./pdf');downloadPdf(await makeHoursPdf(r),`SEBDA-${kind==='investor'?'inwestor':'pracownik'}-${(kind==='investor'?r.site:r.title).replace(/[^\p{L}\p{N}]+/gu,'-')}-${from}-${to}.pdf`);onMessage('PDF gotowy. Pobieranie rozpoczęte.')}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 useEffect(()=>{if(kind==='worker'&&!adminWorker)load()},[from,to])
 const p=(x:'day'|'week'|'month')=>{const d=periodDates(x);setFrom(d.from);setTo(d.to)}
 return <div className="reports-box">
  <div className="reports-head"><div><p className="eyebrow">Raport PDF</p><h3><Download/>{kind==='investor'?'Raport godzinowy dla inwestora':adminWorker?'Raport pracownika godzinowego':'Mój raport godzin'}</h3></div>
   <div className="period-buttons"><button onClick={()=>p('day')}>Dzień</button><button onClick={()=>p('week')}>Tydzień</button><button onClick={()=>p('month')}>Miesiąc</button></div></div>
  <div className="report-range">
   <label>Od<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>Do<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>
   {kind==='investor'&&<label>Budowa (inwestor)<select value={siteId} onChange={e=>setSiteId(e.target.value)}><option value="">Wybierz budowę…</option>{sites.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
   {adminWorker&&<label>Pracownik<select value={workerId} onChange={e=>setWorkerId(e.target.value)}><option value="">Wybierz pracownika…</option>{workers.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
   <button className="secondary keep" disabled={busy||!ready} onClick={load}>Pokaż</button>
   <button className="primary" disabled={busy||!ready} onClick={pdf}><Download size={17}/>{busy?'Przygotowywanie…':'Pobierz PDF'}</button>
  </div>
  {from>to&&<p className="form-error">Data „Od” nie może być późniejsza niż „Do”.</p>}
  {data&&<><p className="report-total">{data.rows.length} wpisów · {num(data.totals.hours)} h · {num(data.totals.amount)} zł</p>
   {data.rows.length>0&&<div className="admin-table-wrap report-table"><table><thead><tr><th>Data</th><th>Od–do</th>{kind==='investor'&&<th>Pracownik</th>}<th>Budowa / budynek</th><th>Co robione</th><th>Godz.</th><th>Stawka</th><th>Kwota</th></tr></thead><tbody>{data.rows.map((r,i)=><tr key={i}><td>{r.date}</td><td>{r.start}–{r.end}</td>{kind==='investor'&&<td>{r.worker}</td>}<td>{r.site} · {r.building}</td><td>{r.description}</td><td>{num(r.hours)}</td><td>{num(r.rate)} zł</td><td>{num(r.amount)} zł</td></tr>)}</tbody></table></div>}</>}
 </div>
}

type Draft={id:string;date:string;start:string;end:string;siteId:string;buildingId:string;description:string;active:boolean}
const todayW=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date())
const minDayW=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date(Date.now()-31*86400000))
function NotesBox({data,refresh,onMessage,onChanged}:{data:Bootstrap;refresh:string;onMessage:(s:string)=>void;onChanged:()=>Promise<void>}){
 const canEdit=data.user.canEditShifts!==false
 const [entries,setEntries]=useState<MyShift[]>([]),[draft,setDraft]=useState<Draft>(),[busy,setBusy]=useState(false)
 const [siteId,setSiteId]=useState(''),[buildingId,setBuildingId]=useState(''),[problem,setProblem]=useState('')
 const buildings=useMemo(()=>data.buildings.filter(x=>x.parentId===siteId),[data,siteId])
 const draftBuildings=useMemo(()=>data.buildings.filter(x=>x.parentId===draft?.siteId),[data,draft?.siteId])
 const load=()=>api.myShifts().then(r=>setEntries(r.entries)).catch(e=>onMessage((e as Error).message))
 useEffect(()=>{load()},[refresh])
 const set=(k:keyof Draft,v:string)=>setDraft(d=>d&&({...d,[k]:v,...(k==='siteId'?{buildingId:''}:{})}))
 async function save(){if(!draft)return;if(!draft.siteId)return onMessage('Wybierz budowę.');if(!draft.start||(!draft.end&&!draft.active))return onMessage('Podaj godziny od i do.')
  setBusy(true);try{await api.saveShift(draft.id,{date:draft.date,start:draft.start,end:draft.end,siteId:draft.siteId,buildingId:draft.buildingId,description:draft.description});setDraft(undefined);await load();await onChanged();onMessage(draft.id?'Wpis poprawiony.':'Dzień dopisany.')}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 async function sendProblem(){if(!siteId||!problem.trim())return onMessage('Wybierz budowę i opisz problem.');setBusy(true);try{await api.reportProblem({siteId,buildingId,description:problem});setProblem('');setSiteId('');setBuildingId('');onMessage('Problem zgłoszony. Administrator zobaczy go w zakładce Problemy.')}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 const editor=draft&&<div className="note-edit day-edit">
   <div className="row"><label>Data<input type="date" min={minDayW()} max={todayW()} value={draft.date} onChange={e=>set('date',e.target.value)}/></label><label>Od<input type="time" value={draft.start} onChange={e=>set('start',e.target.value)}/></label><label>Do<input type="time" value={draft.end} onChange={e=>set('end',e.target.value)} placeholder={draft.active?'w toku':''}/></label></div>
   <div className="row"><label>Budowa<select value={draft.siteId} onChange={e=>set('siteId',e.target.value)}><option value="">Wybierz budowę…</option>{data.sites.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label><label>Budynek<select value={draft.buildingId} onChange={e=>set('buildingId',e.target.value)}><option value="">—</option>{draftBuildings.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label></div>
   <label>Co było robione<textarea rows={4} value={draft.description} onChange={e=>set('description',e.target.value)} placeholder="Co było robione, uwagi…"/></label>
   {draft.active&&<small>Ta praca jeszcze trwa — zostaw „Do” puste, żeby dalej liczyła się po STOP, albo wpisz godzinę zakończenia.</small>}
   <small>Maksymalnie 12 h na jedną zmianę. Każda poprawka jest widoczna dla administratora.</small>
   <div><button className="secondary keep" onClick={()=>setDraft(undefined)}>Anuluj</button><button className="primary" disabled={busy} onClick={save}>{busy?'Zapisywanie…':'Zapisz'}</button></div>
  </div>
 return <>
  <div className="reports-box">
   <div className="reports-head"><div><p className="eyebrow">Ostatnie 31 dni</p><h3>Moje dni pracy</h3></div>{canEdit&&<button className="secondary keep" onClick={()=>setDraft({id:'',date:todayW(),start:'07:00',end:'',siteId:'',buildingId:'',description:'',active:false})}>+ Dopisz dzień</button>}</div>
   <p className="account-note">{canEdit?'Możesz poprawić godziny, budowę i opis każdego wpisu albo dopisać dzień, którego nie udało się zapisać.':'Godzin i wpisów nie możesz zmieniać. Jeśli coś się nie zgadza, zgłoś to administratorowi.'}</p>
   {draft&&!draft.id&&editor}
   {entries.length?<div className="notes-list">{entries.map(e=><div className="note-row" key={e.id}>
    <div><strong>{e.date.slice(8,10)}.{e.date.slice(5,7)} · {e.start}–{e.active?'trwa':e.end}{e.minutes?` · ${hm(e.minutes)}`:''}</strong><small>{e.site} · {e.building}</small>{e.description&&<p>{e.description}</p>}</div>
    {!canEdit?null:draft?.id===e.id?editor:<button className="table-action" onClick={()=>setDraft({id:e.id,date:e.date,start:e.start,end:e.active?'':e.end,siteId:e.siteId,buildingId:e.buildingId,description:e.description,active:e.active})}>Edytuj</button>}
   </div>)}</div>:<p className="account-note">Brak wpisów z ostatnich 31 dni.</p>}
  </div>
  <div className="reports-box">
   <div className="reports-head"><div><p className="eyebrow">Do administratora</p><h3>Zgłoś problem</h3></div></div>
   <div className="report-range">
    <label>Budowa<select value={siteId} onChange={e=>{setSiteId(e.target.value);setBuildingId('')}}><option value="">Wybierz budowę…</option>{data.sites.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
    <label>Budynek (opcjonalnie)<select value={buildingId} disabled={!siteId} onChange={e=>setBuildingId(e.target.value)}><option value="">—</option>{buildings.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   </div>
   <label className="problem-text">Opis problemu<textarea value={problem} onChange={e=>setProblem(e.target.value)} placeholder="np. brak materiału, nieprzygotowane ściany, awaria agregatu"/></label>
   <button className="primary" disabled={busy||!siteId||!problem.trim()} onClick={sendProblem}>Zgłoś problem</button>
  </div>
 </>
}

/** Przypomnienia START 7:00 i STOP 17:00: plik do kalendarza telefonu (działa bez internetu) + pasek w aplikacji. */
function icsReminders(){
 const ev=(uid:string,h:string,title:string)=>['BEGIN:VEVENT',`UID:${uid}@godzinysebda`,`DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').slice(0,15)}Z`,`DTSTART;TZID=Europe/Warsaw:${todayW().replace(/-/g,'')}T${h}00`,`DURATION:PT5M`,'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',`SUMMARY:${title}`,'DESCRIPTION:https://godzinysebda.netlify.app','BEGIN:VALARM','ACTION:DISPLAY',`DESCRIPTION:${title}`,'TRIGGER:PT0M','END:VALARM','END:VEVENT']
 const body=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//SEBDA//godziny//PL','CALSCALE:GREGORIAN',...ev('sebda-start','0700','SEBDA: kliknij START'),...ev('sebda-stop','1700','SEBDA: kliknij STOP i wpisz co było robione'),'END:VCALENDAR'].join('\r\n')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([body],{type:'text/calendar'}));a.download='SEBDA-przypomnienia.ics';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
/** Kalendarz Google (Android/iPhone/komputer): gotowe wydarzenie powtarzane pn–pt, do zapisania jednym kliknięciem. */
function gcalLink(time:string,title:string){
 const d=todayW().replace(/-/g,''),end=String(Number(time.slice(0,2))).padStart(2,'0')+time.slice(2,4)
 const p=new URLSearchParams({action:'TEMPLATE',text:title,details:'https://godzinysebda.netlify.app',dates:`${d}T${time}00/${d}T${end.slice(0,2)}${String(Number(end.slice(2))+5).padStart(2,'0')}00`,ctz:'Europe/Warsaw',recur:'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'})
 return `https://calendar.google.com/calendar/render?${p}`
}
export function ReminderBar({active}:{active:boolean}){
 const h=Number(new Intl.DateTimeFormat('pl-PL',{timeZone:'Europe/Warsaw',hour:'2-digit',hourCycle:'h23'}).format(new Date()))
 const text=!active&&h>=7&&h<12?'Jest po 7:00 — pamiętaj kliknąć START.':active&&h>=17?'Jest po 17:00 — jeśli skończyłeś, kliknij STOP.':''
 const android=/android/i.test(navigator.userAgent)
 return <div className="reminder-bar">{text&&<b>{text}</b>}<div className="reminder-links"><span>Przypomnienia pn–pt:</span>
  <a className="table-action" href={gcalLink('0700','SEBDA: kliknij START')} target="_blank" rel="noreferrer">7:00 START</a>
  <a className="table-action" href={gcalLink('1700','SEBDA: kliknij STOP i wpisz co było robione')} target="_blank" rel="noreferrer">17:00 STOP</a>
  {!android&&<button className="table-action" onClick={icsReminders}>Plik do kalendarza (iPhone)</button>}</div>
  <small className="reminder-hint">Otworzy się Kalendarz Google z gotowym przypomnieniem — kliknij „Zapisz”. Najpewniej działa też zwykły budzik w telefonie na 7:00 i 17:00.</small></div>
}

/** Radio Nowy Świat — tylko dla wybranych kont. */
export function RadioWidget(){
 const [on,setOn]=useState(false),[err,setErr]=useState('')
 const ref=useMemo(()=>typeof Audio==='undefined'?undefined:new Audio(),[])
 useEffect(()=>()=>{ref?.pause()},[ref])
 async function toggle(){if(!ref)return;if(on){ref.pause();ref.src='';setOn(false);return}
  try{setErr('');ref.src='https://stream.rcs.revma.com/ypqt40u0x1zuv';await ref.play();setOn(true)}catch{setErr('Nie udało się włączyć radia — sprawdź internet.')}}
 return <div className="radio-widget"><button className={`radio-btn ${on?'on':''}`} onClick={toggle} aria-label={on?'Wyłącz radio':'Włącz Radio Nowy Świat'}><Radio size={22}/>{on?'Wyłącz radio':'Radio Nowy Świat'}</button>{err&&<small>{err}</small>}</div>
}
export function OiBadge(){
 return <svg className="oi-badge" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="56" fill="#111" stroke="#d70015" strokeWidth="6"/><circle cx="60" cy="60" r="44" fill="none" stroke="#fff" strokeWidth="2" strokeDasharray="4 5"/><text x="60" y="76" textAnchor="middle" fontFamily="Impact, 'Arial Black', sans-serif" fontSize="46" fontWeight="900" fill="#fff" transform="rotate(-8 60 60)">Oi!</text><path d="M24 92 L96 92" stroke="#d70015" strokeWidth="5"/></svg>
}
