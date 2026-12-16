// Warstwa danych na Supabase (Postgres). Zastępuje Airtable REST API, zachowując ten sam interfejs:
// list / listFresh / create / update / esc oraz kształt rekordów {id, fields, createdTime}.
// Rekordy wszystkich tabel trzymamy w jednej tabeli `records` (kolumna `tbl` = nazwa tabeli z Airtable,
// `fields` = pola jak w Airtable REST: linki jako tablice ID, select jako nazwa, załączniki jako tablice obiektów).
// Pola wyliczane (formuły, lookupy) liczy computed.ts przy odczycie, a filtry `filterByFormula` — formula.ts.
import {matches} from './formula'
import {computeAll,COMPUTED_FIELDS,linkTarget} from './computed'

export type RecordRow={id:string;fields:Record<string,unknown>;createdTime:string}
type DbRow={id:string;tbl:string;fields:Record<string,unknown>;created_time:string}

const url=()=>Netlify.env.get('SUPABASE_URL')
const key=()=>Netlify.env.get('SUPABASE_SECRET_KEY')
export const BUCKET='zalaczniki'

async function rest(path:string,init?:RequestInit){
 if(!url()||!key())throw new Error('Brak konfiguracji bazy danych')
 const res=await fetch(`${url()}${path}`,{...init,headers:{apikey:key()!,authorization:`Bearer ${key()}`,'content-type':'application/json',...init?.headers}})
 if(!res.ok){console.error('Supabase request failed',res.status,await res.text());throw new Error('Operacja na bazie danych nie powiodła się')}
 const text=await res.text();return text?JSON.parse(text):null
}

const empty=(v:unknown)=>v===null||v===undefined||v===''||v===false||(Array.isArray(v)&&v.length===0)
/** Airtable nie zwraca pustych pól — robimy tak samo, żeby kod `fields.X||…` działał bez zmian. */
function clean(fields:Record<string,unknown>){const out:Record<string,unknown>={};for(const[k,v]of Object.entries(fields||{}))if(!empty(v))out[k]=v;return out}
const toRow=(r:DbRow):RecordRow=>({id:r.id,fields:clean(r.fields),createdTime:r.created_time})

// Krótki cache jak wcześniej (60 s), czyszczony przy zapisie. listFresh omija cache.
type CacheEntry={expires:number;rows:RecordRow[]}
const CACHE_TTL_MS=60_000
const cache=new Map<string,CacheEntry>()
const pending=new Map<string,Promise<RecordRow[]>>()
function invalidateAll(){cache.clear()}

async function rawTable(table:string):Promise<RecordRow[]>{
 const rows=await rest(`/rest/v1/records?tbl=eq.${encodeURIComponent(table)}&select=id,tbl,fields,created_time&order=created_time.asc`) as DbRow[]
 return rows.map(toRow)
}

/** Ładuje tabelę razem z polami wyliczanymi (te mogą potrzebować innych tabel). */
async function loadTable(table:string,fresh:boolean):Promise<RecordRow[]>{
 if(!fresh){const now=Date.now(),hit=cache.get(table);if(hit&&hit.expires>now)return hit.rows;const inFlight=pending.get(table);if(inFlight)return inFlight}
 const promise=(async()=>{const rows=await rawTable(table);await computeAll(table,rows,(t:string)=>t===table?Promise.resolve(rows):loadTable(t,fresh));await signAttachments(rows);return rows})()
 if(fresh)return promise
 pending.set(table,promise)
 try{const rows=await promise;cache.set(table,{expires:Date.now()+CACHE_TTL_MS,rows});return rows}finally{pending.delete(table)}
}

const filter=(rows:RecordRow[],formula?:string)=>formula?rows.filter(r=>matches(formula,r)):rows
export async function list(table:string,formula?:string){return filter(await loadTable(table,false),formula)}
/** Bez cache — dla danych, które muszą być aktualne między instancjami funkcji (start/stop). */
export async function listFresh(table:string,formula?:string){return filter(await loadTable(table,true),formula)}

const ALNUM='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
export function newId(prefix='rec'){const b=crypto.getRandomValues(new Uint8Array(14));return prefix+Array.from(b,x=>ALNUM[x%ALNUM.length]).join('')}

async function getOne(table:string,id:string){const rows=await listFresh(table,`RECORD_ID()='${esc(id)}'`);if(!rows[0])throw new Error('Nie znaleziono rekordu');return rows[0]}

export async function create(table:string,fields:Record<string,unknown>){
 const id=newId(),data=typecast(table,fields)
 await rest('/rest/v1/records',{method:'POST',headers:{prefer:'return=minimal'},body:JSON.stringify({id,tbl:table,fields:data})})
 await syncLinks(table,id,{},data)
 invalidateAll();return getOne(table,id)
}
export async function update(table:string,id:string,fields:Record<string,unknown>){
 const data=typecast(table,fields),before=(await rawTable(table)).find(r=>r.id===id)
 if(!before)throw new Error('Nie znaleziono rekordu')
 await rest('/rest/v1/rpc/merge_record_fields',{method:'POST',body:JSON.stringify({p_id:id,p_tbl:table,p_fields:data})})
 await syncLinks(table,id,before.fields,data)
 invalidateAll();return getOne(table,id)
}
/** Jak `typecast:true` w Airtable: wartości przychodzą w formacie REST; pusty string/null czyści pole; pól wyliczanych nie zapisujemy. */
function typecast(table:string,fields:Record<string,unknown>){
 const out:Record<string,unknown>={}
 for(const[k,v]of Object.entries(fields)){if(COMPUTED_FIELDS.has(`${table}\n${k}`))continue;out[k]=v===undefined?null:linkTarget(table,k)?ids(v):v}
 return out
}
const ids=(v:unknown)=>Array.isArray(v)?[...new Set(v.map(x=>typeof x==='object'&&x?String((x as {id?:string}).id||''):String(x)).filter(Boolean))]:v?[String(v)]:[]

/** Airtable sam uzupełniał drugą stronę powiązania (np. Zakupy.Budowa ↔ Budowy.Zakupy) — robimy to samo. */
async function syncLinks(table:string,id:string,before:Record<string,unknown>,after:Record<string,unknown>){
 for(const[field,value]of Object.entries(after)){
  const t=linkTarget(table,field);if(!t)continue
  const now=ids(value) as string[],old=ids(before[field]) as string[]
  for(const x of now.filter(x=>!old.includes(x)))await rest('/rest/v1/rpc/link_add',{method:'POST',body:JSON.stringify({p_tbl:t.table,p_id:x,p_field:t.field,p_link:id})})
  for(const x of old.filter(x=>!now.includes(x)))await rest('/rest/v1/rpc/link_remove',{method:'POST',body:JSON.stringify({p_tbl:t.table,p_id:x,p_field:t.field,p_link:id})})
 }
}

export const esc=(value:string)=>value.replace(/['\\]/g,'\\$&')

// ---------- Załączniki (Supabase Storage, prywatny bucket, linki podpisane na 7 dni) ----------
type Attachment={id:string;path:string;url?:string;filename:string;type:string;size:number;thumbnails?:{large?:{url:string}}}
const isAttachment=(v:unknown):v is Attachment=>!!v&&typeof v==='object'&&typeof (v as Attachment).path==='string'&&String((v as Attachment).id||'').startsWith('att')

async function signAttachments(rows:RecordRow[]){
 const items:Attachment[]=[]
 for(const r of rows)for(const v of Object.values(r.fields))if(Array.isArray(v))for(const a of v)if(isAttachment(a))items.push(a)
 if(!items.length)return
 const signed=await rest(`/storage/v1/object/sign/${BUCKET}`,{method:'POST',body:JSON.stringify({expiresIn:7*86400,paths:items.map(a=>a.path)})}) as Array<{path:string;signedURL?:string;error?:string}>
 const byPath=new Map(signed.filter(s=>s.signedURL).map(s=>[s.path,`${url()}/storage/v1${s.signedURL}`]))
 for(const a of items){const u=byPath.get(a.path);if(u){a.url=u;if(a.type.startsWith('image/'))a.thumbnails={large:{url:u}}}}
}

/** Odpowiednik Airtable `uploadAttachment`: zapisuje plik w Storage i dopisuje go do pola załączników rekordu. */
export async function uploadAttachment(table:string,recordId:string,field:string,file:{contentType:string;base64:string;filename:string}){
 const bytes=Uint8Array.from(atob(file.base64.replace(/^data:[^,]*,/,'')),c=>c.charCodeAt(0))
 const safe=file.filename.normalize('NFKD').replace(/[^\w.\-]+/g,'_').slice(-80)||'plik'
 const path=`${table.normalize('NFKD').replace(/[^\w]+/g,'_')}/${recordId}/${Date.now()}-${safe}`
 if(!url()||!key())throw new Error('Brak konfiguracji bazy danych')
 const res=await fetch(`${url()}/storage/v1/object/${BUCKET}/${path}`,{method:'POST',headers:{apikey:key()!,authorization:`Bearer ${key()}`,'content-type':file.contentType||'application/octet-stream','x-upsert':'false'},body:bytes})
 if(!res.ok){console.error('Attachment upload failed',res.status,await res.text());return false}
 const current=(await rawTable(table)).find(r=>r.id===recordId)
 const prev=Array.isArray(current?.fields[field])?(current!.fields[field] as Attachment[]).map(({url:_u,thumbnails:_t,...a})=>a):[]
 const att:Attachment={id:newId('att'),path,filename:file.filename,type:file.contentType,size:bytes.length}
 await rest('/rest/v1/rpc/merge_record_fields',{method:'POST',body:JSON.stringify({p_id:recordId,p_tbl:table,p_fields:{[field]:[...prev,att]}})})
 invalidateAll();return true
}
