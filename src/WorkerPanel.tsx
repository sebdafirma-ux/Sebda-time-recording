import {useEffect,useMemo,useState} from 'react'
import {Download,Play,Square} from 'lucide-react'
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
 return <section className="content worker">
  <div className="hero">
   <div><span className={`status ${active?'working':''}`}>{active?'Praca trwa':'Praca nierozpoczęta'}</span>
    <h2>{active?`${siteName(active.siteId)} · ${buildingName(active.buildingId)}`:'Wybierz budowę i budynek'}</h2>
    <p>{active?(Date.now()-new Date(active.startedAt).getTime()>=720*60000?'Minęło 12 h — czas się zatrzymał. Kliknij STOP.':'Wpisz, co było robione, i kliknij STOP. Po STOP możesz od razu zacząć na innej budowie.'):'Rozliczenie godzinowe. Przerwa 30 min odejmowana jest raz dziennie. Maksymalnie 12 h na jedną zmianę.'}</p></div>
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
  <NotesBox data={data} refresh={`${data.todayMinutes}-${active?.id||''}`} onMessage={onMessage}/>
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

function NotesBox({data,refresh,onMessage}:{data:Bootstrap;refresh:string;onMessage:(s:string)=>void}){
 const [entries,setEntries]=useState<MyShift[]>([]),[open,setOpen]=useState(''),[text,setText]=useState(''),[busy,setBusy]=useState(false)
 const [siteId,setSiteId]=useState(''),[buildingId,setBuildingId]=useState(''),[problem,setProblem]=useState('')
 const buildings=useMemo(()=>data.buildings.filter(x=>x.parentId===siteId),[data,siteId])
 const load=()=>api.myShifts().then(r=>setEntries(r.entries)).catch(e=>onMessage((e as Error).message))
 useEffect(()=>{load()},[refresh])
 async function addNote(id:string){setBusy(true);try{await api.addNote(id,text);setText('');setOpen('');await load();onMessage('Notatka zapisana.')}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 async function sendProblem(){if(!siteId||!problem.trim())return onMessage('Wybierz budowę i opisz problem.');setBusy(true);try{await api.reportProblem({siteId,buildingId,description:problem});setProblem('');setSiteId('');setBuildingId('');onMessage('Problem zgłoszony. Administrator zobaczy go w zakładce Problemy.')}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 return <>
  <div className="reports-box">
   <div className="reports-head"><div><p className="eyebrow">Ostatnie 31 dni</p><h3>Notatki do dni pracy</h3></div></div>
   <p className="account-note">Przy każdym wpisie możesz w każdej chwili poprawić albo uzupełnić, co było robione.</p>
   {entries.length?<div className="notes-list">{entries.map(e=><div className="note-row" key={e.id}>
    <div><strong>{e.date.slice(8,10)}.{e.date.slice(5,7)} · {e.start}–{e.active?'trwa':e.end}</strong><small>{e.site} · {e.building}</small>{e.description&&<p>{e.description}</p>}</div>
    {open===e.id?<div className="note-edit"><textarea autoFocus value={text} onChange={ev=>setText(ev.target.value)} placeholder="Co było robione, uwagi…" rows={4}/><div><button className="secondary" onClick={()=>{setOpen('');setText('')}}>Anuluj</button><button className="primary" disabled={busy} onClick={()=>addNote(e.id)}>Zapisz</button></div></div>
     :<button className="table-action" onClick={()=>{setOpen(e.id);setText(e.description)}}>{e.description?'Edytuj notatkę':'Dodaj notatkę'}</button>}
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
