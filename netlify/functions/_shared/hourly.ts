import {create,esc,list,listFresh,update,type RecordRow} from './airtable'
import {warsawDate} from './report-export'
import type {HoursReport,HoursRow} from '../../../src/types'

// Pracownicy rozliczani za godziny (bez brygady).
export const WORKERS='Pracownicy godzinowi'
export const WORKER_SHIFTS='Ewidencja godzinowa'
export const DAILY_BREAK=30 // minut, odejmowane raz dziennie tylko kontom z zaznaczonym polem BREAK_FIELD
export const BREAK_FIELD='Przerwa 30 min dziennie'
export const MAX_SHIFT_MIN=12*60
/** Koniec zmiany nie później niż 12 h od startu. */
export const capEnd=(startIso:string,end:Date)=>new Date(Math.min(end.getTime(),new Date(startIso).getTime()+MAX_SHIFT_MIN*60000))
export const SITE_INVESTOR_RATE='Stawka godzinowa inwestor zł/h'
/** Zaznaczone = pracownik ma tylko START/STOP, raporty i zgłoszenia; godziny i wpisy poprawia wyłącznie administrator. */
export const EDIT_LOCK='Blokada edycji godzin'
export {loginEmail} from '../../../src/login'

export type WorkerSession={email:string;name:string;workerId:string;hourlyRate:number;investorRate:number;dailyBreak?:number}
const links=(r:RecordRow,key:string)=>Array.isArray(r.fields[key])?r.fields[key] as string[]:[]
const num=(v:unknown)=>Number.isFinite(Number(v))?Number(v):0
const round2=(n:number)=>Math.round(n*100)/100
const siteOpen=(r:RecordRow)=>['','Planowana','W trakcie'].includes(String(r.fields.Status||'').trim())
const byEmail=(email:string)=>`LOWER({E-mail})='${esc(email.toLowerCase())}'`

/** Przerwa 30 min odejmowana raz dziennie: od zmiany zabiera tyle, ile jeszcze nie odjęto tego dnia. */
export function breakFor(grossMinutes:number,alreadyDeducted:number,dailyBreak=0){return Math.max(0,Math.min(dailyBreak-alreadyDeducted,grossMinutes))}

export function settle(startIso:string,end:Date,alreadyDeducted:number,rate:number,investorRate:number,dailyBreak=0){
 const gross=Math.min(MAX_SHIFT_MIN,Math.max(1,Math.round((capEnd(startIso,end).getTime()-new Date(startIso).getTime())/60000)))
 const pause=breakFor(gross,alreadyDeducted,dailyBreak),paid=gross-pause
 return {gross,pause,paid,amount:round2(paid/60*rate),investorAmount:round2(paid/60*investorRate)}
}

export const timeWarsaw=(iso:unknown)=>iso?new Intl.DateTimeFormat('pl-PL',{timeZone:'Europe/Warsaw',hour:'2-digit',minute:'2-digit'}).format(new Date(String(iso))):''

async function closeShift(row:RecordRow,email:string,description:string,fallbackRate:number,dailyBreak=0){
 const day=String(row.fields.Data||warsawDate()).slice(0,10)
 const sameDay=await listFresh(WORKER_SHIFTS,`AND(${byEmail(email)},DATETIME_FORMAT({Data},'YYYY-MM-DD')='${day}',{Status}='Zakończony')`)
 const used=sameDay.reduce((n,x)=>n+num(x.fields['Przerwa min']),0),start=String(row.fields.Start),end=capEnd(start,new Date())
 const r=settle(start,end,used,num(row.fields['Stawka godzinowa'])||fallbackRate,num(row.fields['Stawka inwestora']),dailyBreak)
 await update(WORKER_SHIFTS,row.id,{Koniec:end.toISOString(),'Minuty brutto':r.gross,'Przerwa min':r.pause,'Minuty płatne':r.paid,Kwota:r.amount,'Kwota inwestor':r.investorAmount,'Opis prac':description,Status:'Zakończony'})
 return r
}
/** Zmiana trwająca ponad 12 h zamyka się sama: czas zatrzymuje się na 12 h. */
async function activeShift(email:string,fallbackRate=0,dailyBreak=0){
 const row=(await listFresh(WORKER_SHIFTS,`AND(${byEmail(email)},{Status}='W toku')`))[0]
 if(row&&Date.now()-new Date(String(row.fields.Start)).getTime()>=MAX_SHIFT_MIN*60000){
  const old=String(row.fields['Opis prac']||'').trim()
  await closeShift(row,email,(old?old+'\n':'')+'[Automatycznie zakończone po 12 h – nie kliknięto STOP]',fallbackRate,dailyBreak)
  return undefined
 }
 return row
}
async function todayRows(email:string){const today=warsawDate();return listFresh(WORKER_SHIFTS,`AND(${byEmail(email)},DATETIME_FORMAT({Data},'YYYY-MM-DD')='${today}')`)}

export async function workerBootstrap(s:WorkerSession){
 const active=await activeShift(s.email,s.hourlyRate,s.dailyBreak)
 const[sites,buildings,today]=await Promise.all([list('Budowy'),list('Budynki'),todayRows(s.email)])
 const open=sites.filter(siteOpen),ids=new Set(open.map(x=>x.id)),name=(rows:RecordRow[],id:string,key:string)=>String(rows.find(x=>x.id===id)?.fields[key]||'—')
 const finished=today.filter(x=>x.fields.Status==='Zakończony')
 return{
  sites:open.map(x=>({id:x.id,name:String(x.fields['Nazwa budowy']||'Bez nazwy')})),
  buildings:buildings.filter(x=>ids.has(links(x,'Powiązana budowa')[0])).map(x=>({id:x.id,name:String(x.fields['Nazwa / numer budynku']||'Bez nazwy'),parentId:links(x,'Powiązana budowa')[0]})),
  activeShift:active?{id:active.id,startedAt:String(active.fields.Start),siteId:links(active,'Budowa')[0],buildingId:links(active,'Budynek')[0]}:undefined,
  todayMinutes:finished.reduce((n,x)=>n+num(x.fields['Minuty płatne']),0),
  todayEntries:finished.sort((a,b)=>String(a.fields.Start).localeCompare(String(b.fields.Start))).map(x=>({site:name(sites,links(x,'Budowa')[0],'Nazwa budowy'),building:name(buildings,links(x,'Budynek')[0],'Nazwa / numer budynku'),start:timeWarsaw(x.fields.Start),end:timeWarsaw(x.fields.Koniec),minutes:num(x.fields['Minuty płatne']),description:String(x.fields['Opis prac']||'')}))
 }
}

export async function workerStart(s:WorkerSession,b:Record<string,unknown>):Promise<[unknown,number]>{
 const siteId=String(b.siteId||''),buildingId=String(b.buildingId||'')
 if(!siteId||!buildingId)return[{error:'Wybierz budowę i budynek'},400]
 const running=await activeShift(s.email,s.hourlyRate,s.dailyBreak)
 if(running)return[{error:'Najpierw zakończ pracę na obecnej budowie (STOP), potem rozpocznij na kolejnej.'},409]
 const[site,building]=await Promise.all([list('Budowy',`RECORD_ID()='${esc(siteId)}'`),list('Budynki',`RECORD_ID()='${esc(buildingId)}'`)])
 if(!site[0]||!siteOpen(site[0]))return[{error:'Ta budowa nie jest dostępna'},403]
 if(!building[0]||!links(building[0],'Powiązana budowa').includes(siteId))return[{error:'Budynek nie należy do wybranej budowy'},403]
 const now=new Date().toISOString(),today=warsawDate()
 const r=await create(WORKER_SHIFTS,{Dzień:`${today} — ${s.name} — ${site[0].fields['Nazwa budowy']||''}`,Data:today,Pracownik:[s.workerId],'E-mail':s.email,Budowa:[siteId],Budynek:[buildingId],Start:now,'Stawka godzinowa':s.hourlyRate,'Stawka inwestora':s.investorRate||num(site[0].fields[SITE_INVESTOR_RATE]),Status:'W toku'})
 return[{shift:{id:r.id,startedAt:now,siteId,buildingId}},201]
}

export async function workerStop(s:WorkerSession,b:Record<string,unknown>):Promise<[unknown,number]>{
 const description=String(b.description||'').trim()||'(brak opisu – uzupełnij w Notatkach do dni pracy)'
 const row=(await listFresh(WORKER_SHIFTS,`AND(${byEmail(s.email)},{Status}='W toku')`))[0]
 if(!row)return[{error:'Brak rozpoczętej pracy — zmiana mogła zostać zamknięta automatycznie po 12 h. Odśwież stronę.'},409]
 const r=await closeShift(row,s.email,description,s.hourlyRate,s.dailyBreak)
 return[{minutes:r.paid,grossMinutes:r.gross,breakMinutes:r.pause,capped:r.gross>=MAX_SHIFT_MIN},200]
}

/** kind 'worker' = stawka i kwota pracownika; 'investor' = stawka i kwota dla inwestora. */
export async function hoursReport(kind:'worker'|'investor',from:string,to:string,filter:{email?:string;workerId?:string;siteId?:string}):Promise<HoursReport>{
 const[rows,sites,buildings,workers]=await Promise.all([listFresh(WORKER_SHIFTS),list('Budowy'),list('Budynki'),list(WORKERS)])
 const nm=(t:RecordRow[],id:string,k:string)=>String(t.find(x=>x.id===id)?.fields[k]||'—')
 const picked=rows.filter(r=>{const d=String(r.fields.Data||'').slice(0,10);return r.fields.Status==='Zakończony'&&d>=from&&d<=to
  &&(!filter.email||String(r.fields['E-mail']||'').toLowerCase()===filter.email.toLowerCase())
  &&(!filter.workerId||links(r,'Pracownik').includes(filter.workerId))
  &&(!filter.siteId||links(r,'Budowa').includes(filter.siteId))})
 const out:HoursRow[]=picked.map(r=>{const hours=num(r.fields['Minuty płatne'])/60,inv=kind==='investor';return{
  date:String(r.fields.Data||'').slice(0,10),worker:nm(workers,links(r,'Pracownik')[0],'Imię i nazwisko'),
  site:nm(sites,links(r,'Budowa')[0],'Nazwa budowy'),building:nm(buildings,links(r,'Budynek')[0],'Nazwa / numer budynku'),
  start:timeWarsaw(r.fields.Start),end:timeWarsaw(r.fields.Koniec),hours,description:String(r.fields['Opis prac']||''),
  rate:num(r.fields[inv?'Stawka inwestora':'Stawka godzinowa']),amount:num(r.fields[inv?'Kwota inwestor':'Kwota'])}})
  .sort((a,b)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start))
 const siteRow=filter.siteId?sites.find(x=>x.id===filter.siteId):undefined
 const workerName=filter.workerId?nm(workers,filter.workerId,'Imię i nazwisko'):out[0]?.worker||''
 return{kind,from,to,
  title:kind==='investor'?`Raport godzinowy dla inwestora`:`Raport pracownika: ${workerName}`,
  site:siteRow?String(siteRow.fields['Nazwa budowy']||''):'Wszystkie budowy',
  investor:siteRow?String(siteRow.fields.Inwestor||siteRow.fields['Klient / Generalny wykonawca']||''):'',
  rows:out,totals:{hours:out.reduce((n,r)=>n+r.hours,0),amount:round2(out.reduce((n,r)=>n+r.amount,0))}}
}

const fmtDate=(d:string)=>d.slice(8,10)+'.'+d.slice(5,7)

/** Wpisy pracownika z ostatnich dni — do dopisywania notatek. */
export async function myShifts(s:WorkerSession,days=31){
 const[rows,sites,buildings]=await Promise.all([listFresh(WORKER_SHIFTS,byEmail(s.email)),list('Budowy'),list('Budynki')])
 const from=new Date(Date.now()-days*86400000).toISOString().slice(0,10)
 const nm=(t:RecordRow[],id:string,k:string)=>String(t.find(x=>x.id===id)?.fields[k]||'—')
 return{entries:rows.filter(r=>String(r.fields.Data||'')>=from).sort((a,b)=>String(b.fields.Start||'').localeCompare(String(a.fields.Start||''))).map(r=>({
  id:r.id,date:String(r.fields.Data||'').slice(0,10),site:nm(sites,links(r,'Budowa')[0],'Nazwa budowy'),building:nm(buildings,links(r,'Budynek')[0],'Nazwa / numer budynku'),
  start:timeWarsaw(r.fields.Start),end:timeWarsaw(r.fields.Koniec),active:r.fields.Status==='W toku',description:String(r.fields['Opis prac']||''),siteId:links(r,'Budowa')[0]||'',buildingId:links(r,'Budynek')[0]||'',minutes:num(r.fields['Minuty płatne'])}))}
}

export async function appendNote(s:WorkerSession,id:string,b:Record<string,unknown>):Promise<[unknown,number]>{
 const text=String(b.text??'').trim()
 const row=(await listFresh(WORKER_SHIFTS,`RECORD_ID()='${esc(id)}'`))[0]
 if(!row||String(row.fields['E-mail']||'').toLowerCase()!==s.email.toLowerCase())return[{error:'To nie jest Twój wpis'},403]
 if(!text&&row.fields.Status==='Zakończony')return[{error:'Opis prac nie może być pusty'},400]
 await update(WORKER_SHIFTS,row.id,{'Opis prac':text})
 return[{description:text},200]
}

export async function reportProblem(s:WorkerSession,b:Record<string,unknown>):Promise<[unknown,number]>{
 const siteId=String(b.siteId||''),buildingId=String(b.buildingId||''),text=String(b.description||'').trim()
 if(!siteId||!text)return[{error:'Wybierz budowę i opisz problem'},400]
 const site=(await list('Budowy',`RECORD_ID()='${esc(siteId)}'`))[0];if(!site)return[{error:'Nieprawidłowa budowa'},403]
 if(buildingId){const bd=(await list('Budynki',`RECORD_ID()='${esc(buildingId)}'`))[0];if(!bd||!links(bd,'Powiązana budowa').includes(siteId))return[{error:'Budynek nie należy do wybranej budowy'},403]}
 const today=warsawDate()
 const r=await create('Problemy i dokumentacja',{Temat:`Zgłoszenie ${fmtDate(today)} — ${s.name}`,'Data zgłoszenia':today,Opis:`${text}\n\nZgłosił: ${s.name} (${s.email})`,'Powiązana budowa':[siteId],...(buildingId?{Budynek:[buildingId]}:{})})
 return[{id:r.id},201]
}

/** Godzina „HH:MM” danego dnia w czasie polskim → ISO (UTC). */
export function warsawIso(date:string,time:string){
 const [y,m,d]=date.split('-').map(Number),[hh,mm]=time.split(':').map(Number),guess=Date.UTC(y,m-1,d,hh,mm)
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Warsaw',hourCycle:'h23',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).formatToParts(new Date(guess)).map(p=>[p.type,p.value]))
 const asWarsaw=Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute)
 return new Date(guess-(asWarsaw-guess)).toISOString()
}
const daysAgoW=(n:number)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date(Date.now()-n*86400000))
const stampW=()=>new Intl.DateTimeFormat('pl-PL',{timeZone:'Europe/Warsaw',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date())

/** Pracownik poprawia własny wpis (id) albo dopisuje brakujący dzień (id pusty). Kwoty liczone od nowa, zmiana zapisana w „Zmiany”. */
export async function saveOwnShift(s:WorkerSession,id:string,b:Record<string,unknown>):Promise<[unknown,number]>{
 const date=String(b.date||''),startT=String(b.start||''),endT=String(b.end||''),siteId=String(b.siteId||''),buildingId=String(b.buildingId||''),description=String(b.description??'').trim()
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>warsawDate()||date<daysAgoW(31))return[{error:'Data musi być z ostatnich 31 dni'},400]
 if(!/^\d{2}:\d{2}$/.test(startT)||(endT&&!/^\d{2}:\d{2}$/.test(endT)))return[{error:'Podaj godziny w formacie GG:MM'},400]
 if(!siteId)return[{error:'Wybierz budowę'},400]
 const site=(await list('Budowy',`RECORD_ID()='${esc(siteId)}'`))[0];if(!site)return[{error:'Nieprawidłowa budowa'},403]
 if(buildingId){const bd=(await list('Budynki',`RECORD_ID()='${esc(buildingId)}'`))[0];if(!bd||!links(bd,'Powiązana budowa').includes(siteId))return[{error:'Budynek nie należy do wybranej budowy'},403]}
 const start=warsawIso(date,startT)
 let row:RecordRow|undefined
 if(id){row=(await listFresh(WORKER_SHIFTS,`RECORD_ID()='${esc(id)}'`))[0];if(!row||String(row.fields['E-mail']||'').toLowerCase()!==s.email.toLowerCase())return[{error:'To nie jest Twój wpis'},403]}
 if(!endT&&!(row&&row.fields.Status==='W toku'))return[{error:'Podaj godzinę zakończenia'},400]
 const fields:Record<string,unknown>={Data:date,Start:start,Budowa:[siteId],Budynek:buildingId?[buildingId]:[]}
 if(description||row?.fields.Status!=='W toku')fields['Opis prac']=description||'(brak opisu)'
 const rate=num(row?.fields['Stawka godzinowa'])||s.hourlyRate,invRate=num(row?.fields['Stawka inwestora'])||s.investorRate||num(site.fields[SITE_INVESTOR_RATE])
 let note=''
 if(endT){
  let end=new Date(warsawIso(date,endT));if(end.getTime()<=new Date(start).getTime())end=new Date(end.getTime()+86400000)
  if(end.getTime()>Date.now()+5*60000)return[{error:'Godzina zakończenia nie może być w przyszłości'},400]
  const sameDay=await listFresh(WORKER_SHIFTS,`AND(${byEmail(s.email)},DATETIME_FORMAT({Data},'YYYY-MM-DD')='${date}',{Status}='Zakończony')`)
  const used=sameDay.filter(x=>x.id!==id).reduce((n,x)=>n+num(x.fields['Przerwa min']),0)
  const r=settle(start,end,used,rate,invRate,s.dailyBreak)
  Object.assign(fields,{Koniec:capEnd(start,end).toISOString(),'Minuty brutto':r.gross,'Przerwa min':r.pause,'Minuty płatne':r.paid,'Stawka godzinowa':rate,Kwota:r.amount,'Stawka inwestora':invRate,'Kwota inwestor':r.investorAmount,Status:'Zakończony'})
  note=`${date} ${startT}–${endT}`
 }else note=`${date} start ${startT} (w toku)`
 if(row){
  const was=`${String(row.fields.Data||'').slice(0,10)} ${timeWarsaw(row.fields.Start)}–${row.fields.Koniec?timeWarsaw(row.fields.Koniec):'w toku'}`
  fields.Zmiany=(String(row.fields.Zmiany||'')+(row.fields.Zmiany?'\n':'')+`[${stampW()}] ${s.name} poprawił: ${was} → ${note}`)
  await update(WORKER_SHIFTS,row.id,fields)
  return[{id:row.id},200]
 }
 const created=await create(WORKER_SHIFTS,{...fields,Dzień:`${date} — ${s.name} — ${site.fields['Nazwa budowy']||''}`,Pracownik:[s.workerId],'E-mail':s.email,Zmiany:`[${stampW()}] ${s.name} dopisał ręcznie: ${note}`})
 return[{id:created.id},201]
}
