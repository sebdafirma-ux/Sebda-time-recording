// Pola, które w Airtable były wyliczane (formuły) oraz mapa dwustronnych powiązań między tabelami.
// Schemat przepisany 1:1 z bazy Airtable appbxC8Ique8Uxqh6 (eksport 16.12.2026).
import type {RecordRow} from './db'

const num=(v:unknown)=>Number.isFinite(Number(v))?Number(v):0

/** Formuły: tabela → pole → funkcja liczona z pól tego samego rekordu. */
const FORMULAS:Record<string,Record<string,(f:Record<string,unknown>)=>unknown>>={
 'Postęp robót':{
  // Airtable: {Wykonano m²} * {Stawka brygady zł/m²}
  'Wartość robót brygady':f=>num(f['Wykonano m²'])*num(f['Stawka brygady zł/m²']),
 },
}
export const COMPUTED_FIELDS=new Set(Object.entries(FORMULAS).flatMap(([t,fs])=>Object.keys(fs).map(f=>`${t}\n${f}`)))

export async function computeAll(table:string,rows:RecordRow[],_load:(t:string)=>Promise<RecordRow[]>){
 const fs=FORMULAS[table];if(!fs)return
 for(const r of rows)for(const[name,fn]of Object.entries(fs)){const v=fn(r.fields);if(v!==null&&v!==undefined&&v!=='')r.fields[name]=v;else delete r.fields[name]}
}

/** Dwustronne powiązania (Airtable sam aktualizował drugą stronę). [tabela, pole] ↔ [tabela, pole] */
const PAIRS:Array<[string,string,string,string]>=[
 ['Brygady','Dokumentacja zdjęciowa','Dokumentacja zdjęciowa','Brygada'],
 ['Brygady','Ewidencja czasu pracy','Ewidencja czasu pracy','Brygada'],
 ['Brygady','Ewidencja pomocników','Ewidencja pomocników','Brygada'],
 ['Brygady','Pomocnicy','Pomocnicy','Brygady'],
 ['Brygady','Postęp robót','Postęp robót','Brygada'],
 ['Brygady','Powiązane budowy','Budowy','Brygady'],
 ['Brygady','Problemy i dokumentacja','Problemy i dokumentacja','Brygada'],
 ['Budowy','Budynki','Budynki','Powiązana budowa'],
 ['Budowy','Dokumentacja zdjęciowa','Dokumentacja zdjęciowa','Budowa'],
 ['Budowy','Ewidencja godzinowa','Ewidencja godzinowa','Budowa'],
 ['Budowy','Ewidencja pomocników','Ewidencja pomocników','Budowa'],
 ['Budowy','Faktury','Faktury','Powiązana budowa'],
 ['Budowy','Koszty','Koszty','Powiązana budowa'],
 ['Budowy','Postęp robót','Postęp robót','Powiązana budowa'],
 ['Budowy','Problemy i dokumentacja','Problemy i dokumentacja','Powiązana budowa'],
 ['Budowy','Zakupy','Zakupy','Budowa'],
 ['Budynki','Dokumentacja zdjęciowa','Dokumentacja zdjęciowa','Budynek'],
 ['Budynki','Ewidencja godzinowa','Ewidencja godzinowa','Budynek'],
 ['Budynki','Postęp robót','Postęp robót','Budynek'],
 ['Budynki','Problemy i dokumentacja','Problemy i dokumentacja','Budynek'],
 ['Budynki','Zakupy','Zakupy','Budynek'],
 ['Pomocnicy','Ewidencja pomocników','Ewidencja pomocników','Pomocnik'],
 ['Pracownicy godzinowi','Ewidencja godzinowa','Ewidencja godzinowa','Pracownik'],
]
const LINKS=new Map<string,{table:string;field:string}>()
for(const[a,af,b,bf]of PAIRS){LINKS.set(`${a}\n${af}`,{table:b,field:bf});LINKS.set(`${b}\n${bf}`,{table:a,field:af})}
/** Zwraca drugą stronę powiązania albo undefined, jeśli pole nie jest polem powiązania. */
export const linkTarget=(table:string,field:string)=>LINKS.get(`${table}\n${field}`)
