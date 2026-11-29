import {list,type RecordRow} from './airtable'
import {hoursReport} from './hourly'
import {purchasesFor} from './purchases'
import type {InvestorReport,MeterRow} from '../../../src/types'

const links=(r:RecordRow,key:string)=>Array.isArray(r.fields[key])?r.fields[key] as string[]:[]
const num=(v:unknown)=>Number.isFinite(Number(v))?Number(v):0
const round2=(n:number)=>Math.round(n*100)/100

/** Raport dla inwestora: roboty za m² i/lub za godziny, ze stawkami „dla inwestora” (nigdy stawki brygad/pracowników). */
export async function investorReport(from:string,to:string,f:{siteId:string;crewId:string;workerId:string;scope:'all'|'meters'|'hours';purchases:boolean}):Promise<InvestorReport>{
 const wantMeters=f.scope!=='hours'&&!f.workerId,wantHours=f.scope!=='meters'&&!f.crewId
 const[reports,sites,crews]=await Promise.all([wantMeters?list('Postęp robót'):Promise.resolve([]),list('Budowy'),list('Brygady')])
 const site=f.siteId?sites.find(x=>x.id===f.siteId):undefined
 const meterRows:MeterRow[]=reports.filter(r=>{const d=String(r.fields.Data||'').slice(0,10);return d>=from&&d<=to&&(!f.siteId||links(r,'Powiązana budowa').includes(f.siteId))&&(!f.crewId||links(r,'Brygada').includes(f.crewId))})
  .map(r=>{const crew=crews.find(x=>x.id===links(r,'Brygada')[0]),st=sites.find(x=>x.id===links(r,'Powiązana budowa')[0]),meters=num(r.fields['Wykonano m²'])
   const rate=num(r.fields['Stawka inwestora zł/m²'])||num(crew?.fields['Stawka dla inwestora zł/m²'])||num(st?.fields['Stawka zł/m²'])
   return{date:String(r.fields.Data||'').slice(0,10),crew:String(crew?.fields['Nazwa brygady']||'—'),site:String(st?.fields['Nazwa budowy']||r.fields.Budowa||'—'),building:String(r.fields['Budynek / etap']||'—'),zone:String(r.fields['Kondygnacja / strefa']||''),notes:String(r.fields.Uwagi||''),meters,rate,amount:round2(meters*rate)}})
  .sort((a,b)=>a.date.localeCompare(b.date)||a.crew.localeCompare(b.crew,'pl'))
 let email='';if(f.workerId){const w=(await list('Pracownicy godzinowi',`RECORD_ID()='${f.workerId.replace(/'/g,'')}'`))[0];email=String(w?.fields['E-mail logowania']||'-')}else if(f.crewId){email=String(crews.find(x=>x.id===f.crewId)?.fields['E-mail brygadzisty']||'-')}
 const purchases=f.purchases?await purchasesFor(from,to,{siteId:f.siteId,email}):[],pAmount=round2(purchases.reduce((n,r)=>n+r.amount,0))
 const hours=wantHours?await hoursReport('investor',from,to,{siteId:f.siteId,workerId:f.workerId}):undefined
 const mAmount=round2(meterRows.reduce((n,r)=>n+r.amount,0)),hAmount=hours?.totals.amount||0
 return{from,to,scope:f.scope,
  site:site?String(site.fields['Nazwa budowy']||''):'Wszystkie budowy',
  investor:site?String(site.fields.Inwestor||site.fields['Klient / Generalny wykonawca']||''):'',
  crew:f.crewId?String(crews.find(x=>x.id===f.crewId)?.fields['Nazwa brygady']||''):'',
  worker:f.workerId&&hours?.rows[0]?hours.rows[0].worker:'',
  meters:{rows:meterRows,totals:{meters:meterRows.reduce((n,r)=>n+r.meters,0),amount:mAmount}},
  hours:{rows:hours?.rows||[],totals:hours?.totals||{hours:0,amount:0}},
  purchases:{rows:purchases,totals:{amount:pAmount}},
  total:round2(mAmount+hAmount+pAmount)}
}
