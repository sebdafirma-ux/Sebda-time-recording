import {create,esc,list,listFresh,type RecordRow} from './airtable'
import {warsawDate} from './report-export'
import type {PurchaseRow} from '../../../src/types'

export const PURCHASES='Zakupy'
const PHOTO_FIELD_ID='fldjQys43wHNF1kIy' // Zakupy → Zdjęcie faktury
const links=(r:RecordRow,key:string)=>Array.isArray(r.fields[key])?r.fields[key] as string[]:[]
const num=(v:unknown)=>Number.isFinite(Number(v))?Number(v):0
type Viewer={email:string;name:string;admin?:boolean}
const daysAgo=(n:number)=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date(Date.now()-n*86400000))

async function uploadPhoto(recordId:string,b:Record<string,unknown>){
 const token=Netlify.env.get('AIRTABLE_TOKEN'),baseId=Netlify.env.get('AIRTABLE_BASE_ID');if(!token||!baseId)throw new Error('Brak konfiguracji Airtable')
 const up=await fetch(`https://content.airtable.com/v0/${baseId}/${recordId}/${PHOTO_FIELD_ID}/uploadAttachment`,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify({contentType:String(b.contentType||'image/jpeg'),file:String(b.base64||''),filename:String(b.filename||'faktura.jpg')})})
 if(!up.ok)console.error('Purchase photo upload failed',up.status,await up.text())
 return up.ok
}

export async function addPurchase(v:Viewer,b:Record<string,unknown>):Promise<[unknown,number]>{
 const siteId=String(b.siteId||''),buildingId=String(b.buildingId||''),description=String(b.description||'').trim(),base64=String(b.base64||'')
 const date=String(b.date||warsawDate()),amountRaw=b.amount===''||b.amount===undefined||b.amount===null?undefined:Number(b.amount)
 if(!siteId)return[{error:'Wybierz budowę'},400]
 if(!description&&!base64)return[{error:'Dodaj zdjęcie faktury albo wpisz, co było kupione'},400]
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>warsawDate())return[{error:'Nieprawidłowa data'},400]
 if(!v.admin&&date<daysAgo(7))return[{error:'Zakup można dodać najwyżej 7 dni wstecz'},400]
 if(amountRaw!==undefined&&(!Number.isFinite(amountRaw)||amountRaw<0))return[{error:'Nieprawidłowa kwota'},400]
 if(base64.length>7_000_000)return[{error:'Zdjęcie jest za duże'},413]
 const site=(await list('Budowy',`RECORD_ID()='${esc(siteId)}'`))[0];if(!site)return[{error:'Nieprawidłowa budowa'},403]
 if(buildingId){const bd=(await list('Budynki',`RECORD_ID()='${esc(buildingId)}'`))[0];if(!bd||!links(bd,'Powiązana budowa').includes(siteId))return[{error:'Budynek nie należy do wybranej budowy'},403]}
 const row=await create(PURCHASES,{Opis:description||'Faktura — zdjęcie',Data:date,...(amountRaw!==undefined?{Kwota:Math.round(amountRaw*100)/100}:{}),Budowa:[siteId],...(buildingId?{Budynek:[buildingId]}:{}),'Kto dodał':v.name,'E-mail':v.email})
 if(base64&&!await uploadPhoto(row.id,b))return[{error:'Zakup zapisany, ale zdjęcie nie doszło. Dodaj je jeszcze raz przy zakupie na liście.',id:row.id},502]
 return[{id:row.id},201]
}

function toRows(rows:RecordRow[],sites:RecordRow[],buildings:RecordRow[]):PurchaseRow[]{
 const nm=(t:RecordRow[],id:string,k:string)=>String(t.find(x=>x.id===id)?.fields[k]||'—')
 return rows.map(r=>({id:r.id,date:String(r.fields.Data||'').slice(0,10),site:nm(sites,links(r,'Budowa')[0],'Nazwa budowy'),building:links(r,'Budynek')[0]?nm(buildings,links(r,'Budynek')[0],'Nazwa / numer budynku'):'',
  description:String(r.fields.Opis||''),amount:num(r.fields.Kwota),who:String(r.fields['Kto dodał']||''),hasPhoto:Array.isArray(r.fields['Zdjęcie faktury'])&&(r.fields['Zdjęcie faktury'] as unknown[]).length>0}))
  .sort((a,b)=>b.date.localeCompare(a.date))
}

export async function addPurchasePhoto(v:Viewer,id:string,b:Record<string,unknown>):Promise<[unknown,number]>{
 const base64=String(b.base64||'');if(!base64)return[{error:'Wybierz zdjęcie'},400];if(base64.length>7_000_000)return[{error:'Zdjęcie jest za duże'},413]
 const row=(await listFresh(PURCHASES,`RECORD_ID()='${esc(id)}'`))[0]
 if(!row||(!v.admin&&String(row.fields['E-mail']||'').toLowerCase()!==v.email.toLowerCase()))return[{error:'To nie jest Twój zakup'},403]
 if(!await uploadPhoto(row.id,b))return[{error:'Nie udało się wysłać zdjęcia'},502]
 return[{ok:true},200]
}

export async function myPurchases(email:string,admin=false){
 const[rows,sites,buildings]=await Promise.all([admin?listFresh(PURCHASES):listFresh(PURCHASES,`LOWER({E-mail})='${esc(email.toLowerCase())}'`),list('Budowy'),list('Budynki')])
 const from=new Date(Date.now()-62*86400000).toISOString().slice(0,10)
 return{purchases:toRows(rows.filter(r=>String(r.fields.Data||'')>=from),sites,buildings)}
}

export async function purchasesFor(from:string,to:string,f:{siteId:string;email?:string}){
 const[rows,sites,buildings]=await Promise.all([listFresh(PURCHASES),list('Budowy'),list('Budynki')])
 const picked=rows.filter(r=>{const d=String(r.fields.Data||'').slice(0,10);return d>=from&&d<=to&&(!f.siteId||links(r,'Budowa').includes(f.siteId))&&(!f.email||String(r.fields['E-mail']||'').toLowerCase()===f.email.toLowerCase())})
 return toRows(picked,sites,buildings).sort((a,b)=>a.date.localeCompare(b.date))
}

/** Zdjęcie faktury przez serwer (linki Airtable wygasają i nie mają CORS), do wklejenia w PDF. */
export async function purchasePhoto(id:string):Promise<[unknown,number]>{
 const row=(await listFresh(PURCHASES,`RECORD_ID()='${esc(id)}'`))[0]
 const all=Array.isArray(row?.fields['Zdjęcie faktury'])?(row!.fields['Zdjęcie faktury'] as Array<{url:string;type?:string;thumbnails?:{large?:{url:string}}}>):[]
 const att=all.find(a=>String(a.type||'').startsWith('image/'))||all.find(a=>a.thumbnails?.large?.url)||all[0]
 if(!att)return[{error:'Brak zdjęcia'},404]
 const isImage=String(att.type||'image/jpeg').startsWith('image/')
 const src=isImage?att.url:att.thumbnails?.large?.url
 if(!src)return[{error:'Faktura PDF bez podglądu'},404]
 const res=await fetch(src);if(!res.ok)return[{error:'Nie udało się pobrać faktury'},502]
 const bytes=new Uint8Array(await res.arrayBuffer());let bin='';for(let i=0;i<bytes.length;i+=8192)bin+=String.fromCharCode(...bytes.subarray(i,i+8192))
 return[{contentType:res.headers.get('content-type')||att.type||'image/jpeg',base64:btoa(bin)},200]
}
