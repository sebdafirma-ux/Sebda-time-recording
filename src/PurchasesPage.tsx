import {useEffect,useMemo,useState} from 'react'
import {Camera,ShoppingCart} from 'lucide-react'
import {api} from './api'
import type {Bootstrap,PurchaseRow} from './types'

const day=(n=0)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date(Date.now()-n*86400000))
const today=()=>day()
const money=(n:number)=>`${n.toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})} zł`
async function photoData(file:File){const img=await createImageBitmap(file),max=1600,scale=Math.min(1,max/Math.max(img.width,img.height)),canvas=document.createElement('canvas');canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height);img.close();return canvas.toDataURL('image/jpeg',.82).split(',')[1]}

export default function PurchasesPage({data,onMessage}:{data:Bootstrap;onMessage:(s:string)=>void}){
 const [date,setDate]=useState(today()),[siteId,setSiteId]=useState(''),[buildingId,setBuildingId]=useState(''),[description,setDescription]=useState(''),[amount,setAmount]=useState(''),[file,setFile]=useState<File>(),[busy,setBusy]=useState(false),[list,setList]=useState<PurchaseRow[]>([]),[fileKey,setFileKey]=useState(0)
 const admin=data.user.role==='admin'
 async function addPhoto(id:string,f?:File){if(!f)return;setBusy(true);try{await api.addPurchasePhoto(id,{base64:await photoData(f),contentType:'image/jpeg',filename:`faktura-${Date.now()}.jpg`});await load();onMessage('Zdjęcie faktury dodane.')}catch(err){onMessage((err as Error).message)}finally{setBusy(false)}}
 const buildings=useMemo(()=>data.buildings.filter(x=>x.parentId===siteId),[data,siteId])
 const load=()=>api.purchases().then(r=>setList(r.purchases)).catch(e=>onMessage((e as Error).message))
 useEffect(()=>{load()},[])
 async function submit(e:React.FormEvent){e.preventDefault()
  if(!siteId)return onMessage('Wybierz budowę.');if(!file&&!description.trim())return onMessage('Zrób zdjęcie faktury albo wpisz, co było kupione.')
  setBusy(true);try{const base64=file?await photoData(file):''
   await api.addPurchase({date,siteId,buildingId,description,amount:amount===''?'':Number(amount.replace(',','.')),base64,contentType:'image/jpeg',filename:`faktura-${date}-${Date.now()}.jpg`})
   setDescription('');setAmount('');setFile(undefined);setFileKey(k=>k+1);await load();onMessage('Zakup zapisany.')}catch(err){onMessage((err as Error).message)}finally{setBusy(false)}}
 return <section className="content narrow">
  <div className="section-title"><p className="eyebrow">Materiał kupiony na budowę</p><h2>Zakupy</h2><p>Zrób zdjęcie faktury lub paragonu albo wpisz zakup ręcznie{admin?'':' (do 7 dni wstecz)'}. Zdjęcie możesz też dodać później przy zakupie na liście. Zakupy trafiają do raportu dla inwestora.</p></div>
  <form onSubmit={submit}>
   <div className="row"><label>Data zakupu<input type="date" required min={admin?undefined:day(7)} max={today()} value={date} onChange={e=>setDate(e.target.value)}/></label><label>Kwota zł<input inputMode="decimal" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="np. 349,90"/></label></div>
   <label>Budowa<select required value={siteId} onChange={e=>{setSiteId(e.target.value);setBuildingId('')}}><option value="">Wybierz budowę…</option>{data.sites.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label>Budynek (opcjonalnie)<select value={buildingId} disabled={!siteId} onChange={e=>setBuildingId(e.target.value)}><option value="">—</option>{buildings.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
   <label>Co było kupione<input value={description} onChange={e=>setDescription(e.target.value)} placeholder="np. 10 worków Baumit MPI 30, narożniki"/></label>
   <label><span><Camera size={14}/> Zdjęcie faktury / paragonu</span><input key={fileKey} type="file" accept="image/*" capture="environment" onChange={e=>setFile(e.target.files?.[0])}/></label>
   <button className="primary wide" disabled={busy}><ShoppingCart size={18}/>{busy?'Zapisywanie…':'Zapisz zakup'}</button>
  </form>
  <div className="reports-box" style={{marginTop:22}}>
   <div className="reports-head"><div><p className="eyebrow">Ostatnie 2 miesiące</p><h3>{admin?'Wszystkie zakupy':'Moje zakupy'}</h3></div></div>
   {list.length?<div className="admin-table-wrap"><table><thead><tr><th>Data</th><th>Budowa</th><th>Co</th>{admin&&<th>Dodał</th>}<th>Kwota</th><th>Faktura</th></tr></thead><tbody>{list.map(p=><tr key={p.id}><td>{p.date}</td><td>{p.site}{p.building?` · ${p.building}`:''}</td><td>{p.description}</td>{admin&&<td>{p.who}</td>}<td>{p.amount?money(p.amount):'—'}</td><td><label className="table-action file-pick">{p.hasPhoto?'✓ dodaj kolejne':'Dodaj zdjęcie'}<input hidden type="file" accept="image/*" capture="environment" disabled={busy} onChange={e=>addPhoto(p.id,e.target.files?.[0])}/></label></td></tr>)}</tbody></table></div>:<p className="account-note">Brak zakupów.</p>}
  </div>
 </section>
}
