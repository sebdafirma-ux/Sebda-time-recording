// Minimalny interpreter formuł Airtable `filterByFormula` — tylko to, czego używa aplikacja:
// AND, OR, NOT, LOWER, TODAY, RECORD_ID, DATETIME_FORMAT(x,'YYYY-MM-DD'), {Pole}, 'tekst', liczby, = i !=.
type Rec={id:string;fields:Record<string,unknown>}
type Node={t:'str';v:string}|{t:'num';v:number}|{t:'field';v:string}|{t:'call';f:string;a:Node[]}|{t:'cmp';op:string;l:Node;r:Node}

function parse(src:string):Node{
 let i=0
 const ws=()=>{while(i<src.length&&/\s/.test(src[i]))i++}
 function primary():Node{
  ws();const c=src[i]
  if(c==="'"||c==='"'){const q=c;i++;let s='';while(i<src.length&&src[i]!==q){if(src[i]==='\\'){i++;s+=src[i++]}else s+=src[i++]}i++;return{t:'str',v:s}}
  if(c==='{'){const e=src.indexOf('}',i);const v=src.slice(i+1,e);i=e+1;return{t:'field',v}}
  if(/[0-9.\-]/.test(c)){const m=/^-?[0-9.]+/.exec(src.slice(i))!;i+=m[0].length;return{t:'num',v:Number(m[0])}}
  const m=/^[A-Z_]+/i.exec(src.slice(i));if(!m)throw new Error(`Nieobsługiwana formuła: ${src}`)
  i+=m[0].length;ws();if(src[i]!=='(')throw new Error(`Nieobsługiwana formuła: ${src}`);i++
  const a:Node[]=[];ws();if(src[i]===')'){i++;return{t:'call',f:m[0].toUpperCase(),a}}
  for(;;){a.push(expr());ws();if(src[i]===','){i++;continue}if(src[i]===')'){i++;break}throw new Error(`Nieobsługiwana formuła: ${src}`)}
  return{t:'call',f:m[0].toUpperCase(),a}
 }
 function expr():Node{const l=primary();ws();if(src.startsWith('!=',i)){i+=2;return{t:'cmp',op:'!=',l,r:primary()}}if(src[i]==='='){i++;return{t:'cmp',op:'=',l,r:primary()}}return l}
 const n=expr();ws();if(i<src.length)throw new Error(`Nieobsługiwana formuła: ${src}`);return n
}

const text=(v:unknown):string=>v===null||v===undefined?'':Array.isArray(v)?v.map(text).join(', '):typeof v==='object'?String((v as {name?:string}).name??''):String(v)
const utcToday=()=>new Date().toISOString().slice(0,10)
const isDay=(s:string)=>/^\d{4}-\d{2}-\d{2}/.test(s)

type Val=string|number|boolean|{day:string}
function ev(n:Node,r:Rec):Val{
 switch(n.t){
  case'str':return n.v
  case'num':return n.v
  case'field':{const v=r.fields[n.v];return typeof v==='number'||typeof v==='boolean'?v:text(v)}
  case'cmp':{const l=ev(n.l,r),rr=ev(n.r,r);let eq:boolean
   if(typeof l==='object'||typeof rr==='object'){const a=typeof l==='object'?l.day:String(l).slice(0,10),b=typeof rr==='object'?rr.day:String(rr).slice(0,10);eq=a===b&&isDay(a)}
   else if(typeof l==='number'||typeof rr==='number')eq=Number(l)===Number(rr)
   else eq=String(l)===String(rr)
   return n.op==='='?eq:!eq}
  case'call':{const a=n.a
   switch(n.f){
    case'AND':return a.every(x=>truthy(ev(x,r)))
    case'OR':return a.some(x=>truthy(ev(x,r)))
    case'NOT':return!truthy(ev(a[0],r))
    case'LOWER':return String(str(ev(a[0],r))).toLowerCase()
    case'TODAY':return{day:utcToday()}
    case'RECORD_ID':return r.id
    case'DATETIME_FORMAT':{const v=str(ev(a[0],r)),f=str(ev(a[1],r));if(f!=='YYYY-MM-DD')throw new Error(`Nieobsługiwany format daty: ${f}`);return isDay(v)?v.slice(0,10):''}
    default:throw new Error(`Nieobsługiwana funkcja formuły: ${n.f}`)}}
 }
}
const str=(v:Val)=>typeof v==='object'?v.day:String(v)
const truthy=(v:Val)=>typeof v==='object'?!!v.day:!!v&&v!=='0'

const parsed=new Map<string,Node>()
export function matches(formula:string,r:Rec){let n=parsed.get(formula);if(!n){n=parse(formula);parsed.set(formula,n)}return truthy(ev(n,r))}
