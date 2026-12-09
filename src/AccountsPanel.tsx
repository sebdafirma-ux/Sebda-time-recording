import {useState} from 'react'
import {Plus,Save,Users,X} from 'lucide-react'
import {api} from './api'
import type {AdminRow,Option} from './types'
import {loginLabel} from './login'

type Kind='m2'|'hours'|''
type Draft={kind:Kind;id:string;[k:string]:unknown}
const money=(v:unknown)=>v===undefined||v===null||v===''?'—':`${Number(v).toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2})} zł`

export default function AccountsPanel({crews,workers,sites,onSaved,onMessage}:{crews:AdminRow[];workers:AdminRow[];sites:Option[];onSaved:()=>Promise<void>;onMessage:(s:string)=>void}){
 const [draft,setDraft]=useState<Draft>(),[busy,setBusy]=useState(false)
 type Row=AdminRow&{kind:Kind;him:unknown;me:unknown;unit:string}
 const rows:Row[]=[...crews.map((r):Row=>({...r,kind:'m2' as Kind,him:r.rate,me:r.investorRate,unit:'m²'})),...workers.map((r):Row=>({...r,kind:'hours' as Kind,him:r.hourlyRate,me:r.investorRate,unit:'h'}))]
  .sort((a,b)=>String(a.name||'').localeCompare(String(b.name||''),'pl'))
 const set=(k:string,v:unknown)=>setDraft(d=>d&&({...d,[k]:v}))
 async function save(){if(!draft)return;if(!draft.kind)return onMessage('Wybierz rozliczenie: za m² albo za godzinę.');const{kind,id,...body}=draft;delete body.him;delete body.me;delete body.unit
  setBusy(true);try{await api.adminSave(kind==='m2'?'crews':'workers',body,id||undefined);onMessage('Konto zapisane.');setDraft(undefined);await onSaved()}catch(e){onMessage((e as Error).message)}finally{setBusy(false)}}
 const m2=draft?.kind==='m2',unit=m2?'zł/m²':'zł/h'
 const input=(k:string,label:string,type='text',hint?:string)=><label>{label}<input type={type} value={draft?.[k]===undefined||draft?.[k]===null?'':String(draft[k])} onChange={e=>set(k,type==='number'?(e.target.value===''?'':Number(e.target.value)):e.target.value)}/>{hint&&<small>{hint}</small>}</label>
 return <div className="reports-box">
  <div className="reports-head"><div><p className="eyebrow">Loginy i stawki</p><h3><Users/>Konta pracowników</h3></div><button className="primary" onClick={()=>setDraft({kind:'',id:''})}><Plus size={17}/>Dodaj konto</button></div>
  <p className="account-note">„Ile on” widzi tylko ten pracownik / brygada. „Ile ja” (stawka dla inwestora) widzisz tylko Ty i trafia do raportów dla inwestora.</p>
  <div className="admin-table-wrap"><table><thead><tr><th>Nazwa</th><th>Rozliczenie</th><th>Login</th><th>Ile on</th><th>Ile ja</th><th>Konto</th><th></th></tr></thead><tbody>
   {rows.map(r=><tr key={r.id}><td>{String(r.name||'—')}</td><td>{r.kind==='m2'?'za m²':'za godzinę'}</td><td>{loginLabel(r.email)||'—'}</td><td>{money(r.him)}/{r.unit}</td><td>{money(r.me)}/{r.unit}</td><td>{r.blocked?'Zablokowane':r.accountExists?'Aktywne':'Brak konta'}</td><td><button className="table-action" onClick={()=>setDraft({...r,email:loginLabel(r.email),kind:r.kind,id:r.id})}>Edytuj</button></td></tr>)}
  </tbody></table></div>
  {draft&&<div className="editor"><div className="editor-head"><div><p className="eyebrow">{draft.id?'Edycja konta':'Nowe konto'}</p><h3>{!draft.kind?'Wybierz rozliczenie':m2?'Brygada / osoba za m²':'Pracownik za godzinę'}</h3></div><button className="iconbtn" onClick={()=>setDraft(undefined)}><X/></button></div>
   <div className="editor-grid">
    <label className="kind-pick">Rozliczenie<select disabled={Boolean(draft.id)} value={draft.kind} onChange={e=>setDraft({kind:e.target.value as Kind,id:'',name:draft.name,email:draft.email,password:draft.password,phone:draft.phone})}><option value="">Wybierz rozliczenie…</option><option value="m2">Za m² (brygada lub osoba)</option><option value="hours">Za godzinę</option></select>{draft.id&&<small>Typu rozliczenia istniejącego konta nie zmienisz — załóż nowe konto.</small>}</label>
    {draft.kind&&<>{input('name',m2?'Nazwa brygady / osoby':'Imię i nazwisko')}
    {m2&&input('foreman','Brygadzista / osoba odpowiedzialna')}
    {input('email','Login (e-mail lub nr telefonu)','text','Nr telefonu: 9 cyfr, np. 880425643.')}
    {input('password',draft.id?'Nowe hasło (puste = bez zmian)':'Hasło początkowe (min. 10 znaków)','password')}
    {input(m2?'rate':'hourlyRate',`Ile on — ${unit}`,'number','Widzi to pracownik / brygada.')}
    {input('investorRate',`Ile ja (dla inwestora) — ${unit}`,'number',`Niewidoczne dla pracownika. Puste = stawka z budowy.`)}
    {input('phone','Telefon')}
    {m2&&input('people','Liczba osób','number')}
    {m2?input('status','Status'):<label>Status<select value={String(draft.status||'Aktywny')} onChange={e=>set('status',e.target.value)}><option>Aktywny</option><option>Nieaktywny</option></select></label>}
    {m2&&<label>Przypisane budowy<select multiple value={Array.isArray(draft.siteIds)?draft.siteIds as string[]:[]} onChange={e=>set('siteIds',Array.from(e.target.selectedOptions,x=>x.value))}>{sites.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select><small>Możesz zaznaczyć kilka pozycji.</small></label>}
    {!m2&&<label className="check"><input type="checkbox" checked={Boolean(draft.dailyBreak)} onChange={e=>set('dailyBreak',e.target.checked)}/>Odejmuj 30 min przerwy raz dziennie</label>}
    {!m2&&<label className="check"><input type="checkbox" checked={Boolean(draft.editLocked)} onChange={e=>set('editLocked',e.target.checked)}/>Blokada edycji godzin — pracownik ma tylko START/STOP, budowę, raporty i zgłoszenia; poprawki robi admin</label>}
    {draft.id&&<label className="check"><input type="checkbox" checked={Boolean(draft.blocked)} onChange={e=>set('blocked',e.target.checked)}/>Konto zablokowane</label>}
    <label>Uwagi<textarea value={String(draft.notes||'')} onChange={e=>set('notes',e.target.value)}/></label></>}
   </div>
   <button className="primary wide" disabled={busy||!draft.kind} onClick={save}><Save size={18}/>Zapisz konto</button></div>}
 </div>
}
