import {useState} from 'react'
import {Download} from 'lucide-react'
import {api} from './api'
import {periodDates} from './report-periods'
import type {InvestorReport,Option} from './types'

const num=(n:number)=>n.toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})

export default function InvestorReportBox({sites,crews,workers,onMessage}:{sites:Option[];crews:Option[];workers:Option[];onMessage:(s:string)=>void}){
 const init=periodDates('month')
 const [q,setQ]=useState({from:init.from,to:init.to,siteId:'',crewId:'',workerId:'',scope:'all' as 'all'|'meters'|'hours',purchases:true}),[data,setData]=useState<InvestorReport>(),[busy,setBusy]=useState(false)
 const set=(k:keyof typeof q,v:string|boolean)=>{setData(undefined);setQ(x=>({...x,[k]:v}))}
 const ok=q.from&&q.to&&q.from<=q.to
 async function show(){setBusy(true);try{setData(await api.investorReport(q))}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 async function pdf(){setBusy(true);try{const r=await api.investorReport(q);setData(r);const photos:Record<string,{contentType:string;base64:string}>={};for(const p of r.purchases.rows.filter(x=>x.hasPhoto)){try{photos[p.id]=await api.purchasePhoto(p.id)}catch{/* pominięte */}}const {makeInvestorPdf,downloadPdf}=await import('./pdf');downloadPdf(await makeInvestorPdf(r,photos),`SEBDA-inwestor-${r.site.replace(/[^\p{L}\p{N}]+/gu,'-')}-${q.from}-${q.to}.pdf`);onMessage('PDF dla inwestora gotowy.')}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 const p=(x:'day'|'week'|'month')=>{const d=periodDates(x);setData(undefined);setQ(o=>({...o,...d}))}
 return <div className="reports-box">
  <div className="reports-head"><div><p className="eyebrow">Tylko administrator · stawki „ile ja”</p><h3><Download/>Raport dla inwestora</h3></div>
   <div className="period-buttons"><button onClick={()=>p('day')}>Dzień</button><button onClick={()=>p('week')}>Tydzień</button><button onClick={()=>p('month')}>Miesiąc</button></div></div>
  <div className="report-range">
   <label>Od<input type="date" value={q.from} onChange={e=>set('from',e.target.value)}/></label><label>Do<input type="date" value={q.to} onChange={e=>set('to',e.target.value)}/></label>
   <label>Budowa<select value={q.siteId} onChange={e=>set('siteId',e.target.value)}><option value="">Wszystkie budowy</option>{sites.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label>Zakres<select value={q.scope} onChange={e=>set('scope',e.target.value)}><option value="all">m² i godziny</option><option value="meters">Tylko m²</option><option value="hours">Tylko godziny</option></select></label>
   {q.scope!=='hours'&&<label>Brygada<select value={q.crewId} onChange={e=>{set('crewId',e.target.value);if(e.target.value)set('workerId','')}}><option value="">Wszystkie</option>{crews.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
   {q.scope!=='meters'&&<label>Pracownik godzinowy<select value={q.workerId} onChange={e=>{set('workerId',e.target.value);if(e.target.value)set('crewId','')}}><option value="">Wszyscy</option>{workers.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}
   <label className="check"><input type="checkbox" checked={q.purchases} onChange={e=>set('purchases',e.target.checked)}/>Dołącz zakupy materiałów (ze zdjęciami faktur)</label>
   <button className="secondary" disabled={busy||!ok} onClick={show}>Pokaż</button>
   <button className="primary" disabled={busy||!ok} onClick={pdf}><Download size={17}/>{busy?'Przygotowywanie…':'Pobierz PDF'}</button>
  </div>
  {!ok&&<p className="form-error">Data „Od” nie może być późniejsza niż „Do”.</p>}
  {data&&<p className="report-total">m²: {num(data.meters.totals.meters)} m² = {num(data.meters.totals.amount)} zł · godziny: {num(data.hours.totals.hours)} h = {num(data.hours.totals.amount)} zł · zakupy: {data.purchases.rows.length} = {num(data.purchases.totals.amount)} zł · <b>razem {num(data.total)} zł</b></p>}
 </div>
}
