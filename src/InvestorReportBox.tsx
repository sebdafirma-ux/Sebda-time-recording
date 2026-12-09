import {useMemo,useState} from 'react'
import {Download,X} from 'lucide-react'
import {api} from './api'
import {periodDates} from './report-periods'
import type {InvestorReport,Option} from './types'

const num=(n:number)=>n.toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})
const r2=(n:number)=>Math.round(n*100)/100
const parse=(v:string)=>{const n=Number(String(v).replace(/\s/g,'').replace(',','.'));return Number.isFinite(n)?n:0}

/** Stosuje poprawki admina: wspólną stawkę godzinową, marżę na zakupy i przeliczenie kwot. */
export function finalReport(d:InvestorReport,hourRate:string,markup:string):InvestorReport{
 const hr=hourRate.trim()===''?undefined:parse(hourRate),mk=parse(markup)
 const meters=d.meters.rows.map(x=>({...x,amount:r2(x.meters*x.rate)}))
 const hours=d.hours.rows.map(x=>{const rate=hr??x.rate;return{...x,rate,amount:r2(x.hours*rate)}})
 const purchases=d.purchases.rows.map(x=>({...x,amount:r2(x.amount*(1+mk/100))}))
 const mA=r2(meters.reduce((n,x)=>n+x.amount,0)),hA=r2(hours.reduce((n,x)=>n+x.amount,0)),pA=r2(purchases.reduce((n,x)=>n+x.amount,0))
 return{...d,meters:{rows:meters,totals:{meters:meters.reduce((n,x)=>n+x.meters,0),amount:mA}},hours:{rows:hours,totals:{hours:hours.reduce((n,x)=>n+x.hours,0),amount:hA}},purchases:{rows:purchases,totals:{amount:pA}},total:r2(mA+hA+pA)}
}

export default function InvestorReportBox({sites,crews,workers,onMessage}:{sites:Option[];crews:Option[];workers:Option[];onMessage:(s:string)=>void}){
 const init=periodDates('month')
 const [q,setQ]=useState({from:init.from,to:init.to,siteId:'',crewId:'',workerId:'',scope:'all' as 'all'|'meters'|'hours',purchases:true})
 const [draft,setDraft]=useState<InvestorReport>(),[hourRate,setHourRate]=useState(''),[markup,setMarkup]=useState('0'),[busy,setBusy]=useState(false),[ver,setVer]=useState(0)
 const set=(k:keyof typeof q,v:string|boolean)=>{setDraft(undefined);setQ(x=>({...x,[k]:v}))}
 const ok=q.from&&q.to&&q.from<=q.to
 const final=useMemo(()=>draft&&finalReport(draft,hourRate,markup),[draft,hourRate,markup])
 async function load(){setBusy(true);try{const r=await api.investorReport(q);setVer(v=>v+1);setDraft(r);const rates=[...new Set(r.hours.rows.map(x=>x.rate))];setHourRate(rates.length===1?String(rates[0]):'');setMarkup('0')}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 async function pdf(){if(!final)return;setBusy(true);try{const photos:Record<string,{contentType:string;base64:string}>={};for(const p of final.purchases.rows.filter(x=>x.hasPhoto)){try{photos[p.id]=await api.purchasePhoto(p.id)}catch{/* pominięte */}}const {makeInvestorPdf,downloadPdf}=await import('./pdf');downloadPdf(await makeInvestorPdf(final,photos),`SEBDA-inwestor-${final.site.replace(/[^\p{L}\p{N}]+/gu,'-')}-${q.from}-${q.to}.pdf`);onMessage('PDF dla inwestora gotowy.')}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 const p=(x:'day'|'week'|'month')=>{const d=periodDates(x);setDraft(undefined);setQ(o=>({...o,...d}))}
 type Sec='meters'|'hours'|'purchases'
 const edit=(sec:Sec,i:number,k:string,v:string|number)=>setDraft(d=>{if(!d)return d;const rows=[...d[sec].rows] as Array<Record<string,unknown>>;rows[i]={...rows[i],[k]:v};return{...d,[sec]:{...d[sec],rows}} as InvestorReport})
 const drop=(sec:Sec,i:number)=>{setVer(v=>v+1);setDraft(d=>{if(!d)return d;const rows=(d[sec].rows as unknown[]).filter((_,j)=>j!==i);return{...d,[sec]:{...d[sec],rows}} as InvestorReport})}
 const inp=(sec:Sec,i:number,k:string,v:string|number,numeric=false,w=90)=><input className="cell-input" style={{width:w}} inputMode={numeric?'decimal':undefined} defaultValue={numeric?String(v).replace('.',','):String(v)} onBlur={e=>edit(sec,i,k,numeric?parse(e.target.value):e.target.value)}/>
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
   <button className="secondary keep" disabled={busy||!ok} onClick={load}>{draft?'Wczytaj od nowa':'Przygotuj raport'}</button>
  </div>
  {!ok&&<p className="form-error">Data „Od” nie może być późniejsza niż „Do”.</p>}
  {draft&&final&&<div className="inv-editor">
   <p className="account-note">Podgląd do edycji. Zmiany dotyczą tylko tego PDF — nie zmieniają wpisów w bazie. Pole zatwierdza się po kliknięciu obok.</p>
   <div className="report-range">
    {draft.hours.rows.length>0&&<label>Stawka za godzinę dla inwestora (zł/h)<input inputMode="decimal" value={hourRate} onChange={e=>setHourRate(e.target.value)} placeholder="puste = stawki z wpisów"/></label>}
    {draft.purchases.rows.length>0&&<label>Marża na zakupy %<input inputMode="decimal" value={markup} onChange={e=>setMarkup(e.target.value)}/></label>}
   </div>
   {draft.meters.rows.length>0&&<><h4>Roboty za m²</h4><div className="admin-table-wrap"><table><thead><tr><th>Data</th><th>Brygada</th><th>Budynek / strefa</th><th>Uwagi</th><th>m²</th><th>Stawka zł/m²</th><th>Kwota</th><th></th></tr></thead><tbody>{draft.meters.rows.map((x,i)=><tr key={`m${ver}-${i}`}><td>{x.date}</td><td>{x.crew}</td><td>{inp('meters',i,'building',x.building,false,130)}</td><td>{inp('meters',i,'notes',x.notes,false,160)}</td><td>{inp('meters',i,'meters',x.meters,true,70)}</td><td>{inp('meters',i,'rate',x.rate,true,70)}</td><td>{num(final.meters.rows[i].amount)} zł</td><td><button className="iconbtn small" title="Usuń z raportu" onClick={()=>drop('meters',i)}><X size={14}/></button></td></tr>)}</tbody></table></div></>}
   {draft.hours.rows.length>0&&<><h4>Roboty za godziny</h4><div className="admin-table-wrap"><table><thead><tr><th>Data</th><th>Od–do</th><th>Pracownik</th><th>Co było robione</th><th>Godz.</th><th>Stawka zł/h</th><th>Kwota</th><th></th></tr></thead><tbody>{draft.hours.rows.map((x,i)=><tr key={`h${ver}-${i}`}><td>{x.date}</td><td>{x.start}–{x.end}</td><td>{x.worker}</td><td>{inp('hours',i,'description',x.description,false,220)}</td><td>{inp('hours',i,'hours',x.hours,true,60)}</td><td>{hourRate.trim()?`${num(final.hours.rows[i].rate)}`:inp('hours',i,'rate',x.rate,true,70)}</td><td>{num(final.hours.rows[i].amount)} zł</td><td><button className="iconbtn small" title="Usuń z raportu" onClick={()=>drop('hours',i)}><X size={14}/></button></td></tr>)}</tbody></table></div></>}
   {draft.purchases.rows.length>0&&<><h4>Zakupy materiałów</h4><div className="admin-table-wrap"><table><thead><tr><th>Data</th><th>Co kupione</th><th>Faktura</th><th>Kwota zakupu</th><th>Dla inwestora</th><th></th></tr></thead><tbody>{draft.purchases.rows.map((x,i)=><tr key={`p${x.id}`}><td>{x.date}</td><td>{inp('purchases',i,'description',x.description,false,240)}</td><td>{x.hasPhoto?'zdjęcie ✓':'—'}</td><td>{inp('purchases',i,'amount',x.amount,true,90)}</td><td>{num(final.purchases.rows[i].amount)} zł</td><td><button className="iconbtn small" title="Usuń z raportu" onClick={()=>drop('purchases',i)}><X size={14}/></button></td></tr>)}</tbody></table></div></>}
   <p className="report-total">m²: {num(final.meters.totals.amount)} zł · godziny: {num(final.hours.totals.hours)} h = {num(final.hours.totals.amount)} zł · zakupy: {num(final.purchases.totals.amount)} zł · <b>razem {num(final.total)} zł</b></p>
   <button className="primary" disabled={busy} onClick={pdf}><Download size={17}/>{busy?'Przygotowywanie…':'Pobierz PDF dla inwestora'}</button>
  </div>}
 </div>
}
