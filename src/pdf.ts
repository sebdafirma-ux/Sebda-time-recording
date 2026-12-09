import {jsPDF} from 'jspdf'
import {autoTable} from 'jspdf-autotable'
import type {ExportReport,HoursReport,InvestorReport} from './types'
const decimal=(n:number)=>n.toLocaleString('pl-PL',{minimumFractionDigits:2,maximumFractionDigits:2}).replace(/\u00a0/g,' ')
const money=(n:number)=>`${decimal(n)} zł`
let fontPromise:Promise<string>|undefined
async function fontData(){
 if(!fontPromise)fontPromise=fetch('/fonts/DejaVuSans.ttf').then(async r=>{if(!r.ok)throw new Error('Nie udało się pobrać czcionki PDF. Spróbuj ponownie.');const bytes=new Uint8Array(await r.arrayBuffer());let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text)}).catch(e=>{fontPromise=undefined;throw e})
 return fontPromise
}
export function reportGroups(report:ExportReport,byBuilding:boolean){
 const groups=new Map<string,{site:string;building:string;meters:number;hours:number;earnings:number}>()
 for(const r of report.rows){const key=JSON.stringify([r.siteId||r.site,byBuilding?r.buildingId||r.building:'']);const g=groups.get(key)||{site:r.site,building:byBuilding?r.building:'',meters:0,hours:0,earnings:0};g.meters+=r.meters;g.hours+=r.hours;g.earnings+=r.earnings;groups.set(key,g)}
 return [...groups.values()].sort((a,b)=>a.site.localeCompare(b.site,'pl')||a.building.localeCompare(b.building,'pl'))
}
export async function makeExportPdf(report:ExportReport,byBuilding=false,font?:string){
 const doc=new jsPDF({unit:'mm',format:'a4',compress:true,putOnlyUsedFonts:true})
 doc.addFileToVFS('DejaVuSans.ttf',font||await fontData());doc.addFont('DejaVuSans.ttf','SEBDA','normal');doc.setFont('SEBDA')
 const width=182,margin=14;let y=20
 function heading(text:string,size=11){doc.setFontSize(size);const lines=doc.splitTextToSize(text,width);const h=lines.length*(size*0.42)+4;if(y+h>276){doc.addPage();y=20}doc.text(lines,margin,y);y+=h}
 heading('SEBDA | Raport wykonanych prac',17)
 heading(report.title,12)
 heading(`Okres: ${report.from} - ${report.to}`,10)
 heading(`Budowa: ${report.site}`,10)
 heading(report.kind==='hours'?`Czas płatny: ${decimal(report.totals.hours)} h | Kwota: ${money(report.totals.earnings)}`:`Wykonano: ${decimal(report.totals.meters)} m² | Zarobek brygad: ${money(report.totals.earnings)}`,11)
 const styles={font:'SEBDA',fontStyle:'normal' as const,fontSize:8,cellPadding:2.2,overflow:'linebreak' as const,textColor:30}
 const table=(head:string[],body:string[][],columnStyles:Record<number,{cellWidth:number;halign?:'left'|'right'}>)=>{
  autoTable(doc,{head:[head],body,startY:y,margin:{left:margin,right:margin,top:18,bottom:18},styles,headStyles:{fillColor:[0,91,131],textColor:255,fontStyle:'normal'},columnStyles,theme:'striped',rowPageBreak:'avoid'})
  y=(doc as jsPDF&{lastAutoTable:{finalY:number}}).lastAutoTable.finalY+10
 }
 if(!report.rows.length){heading('Brak wpisów w wybranym okresie i zakresie.',11)}else{
  heading(byBuilding?'Podsumowanie według budów i budynków':'Podsumowanie według budów',11)
  const groups=reportGroups(report,byBuilding)
  table(['Budowa / budynek',report.kind==='hours'?'Godziny':'Wykonano m²','Kwota'],groups.map(g=>[[g.site,g.building].filter(Boolean).join('\n'),decimal(report.kind==='hours'?g.hours:g.meters),money(g.earnings)]),{0:{cellWidth:113},1:{cellWidth:30,halign:'right'},2:{cellWidth:39,halign:'right'}})
  if(y>240){doc.addPage();y=20}
  heading('Szczegóły wpisów',11)
  table(['Data','Brygada','Miejsce / uwagi',report.kind==='hours'?'Godziny':'m²',report.kind==='hours'?'Stawka / h':'Stawka / m²','Kwota'],report.rows.map(r=>[
   r.date,r.crew,[r.site,report.kind==='meters'?r.building:'',r.zone,r.notes?`Uwagi: ${r.notes}`:''].filter(Boolean).join('\n'),decimal(report.kind==='hours'?r.hours:r.meters),money(r.rate),money(r.earnings)
  ]),{0:{cellWidth:22},1:{cellWidth:25},2:{cellWidth:65},3:{cellWidth:18,halign:'right'},4:{cellWidth:23,halign:'right'},5:{cellWidth:29,halign:'right'}})
 }
 const count=doc.getNumberOfPages()
 for(let page=1;page<=count;page++){doc.setPage(page);doc.setFontSize(8);doc.setTextColor(100);doc.text('SEBDA | Raport prac',margin,288);doc.text(`${page} / ${count}`,196,288,{align:'right'})}
 return doc.output('blob')
}
export async function makeHoursPdf(report:HoursReport,font?:string){
 const doc=new jsPDF({unit:'mm',format:'a4',orientation:'landscape',compress:true,putOnlyUsedFonts:true})
 doc.addFileToVFS('DejaVuSans.ttf',font||await fontData());doc.addFont('DejaVuSans.ttf','SEBDA','normal');doc.setFont('SEBDA')
 const margin=12,investor=report.kind==='investor';let y=16
 const line=(text:string,size=10)=>{doc.setFontSize(size);doc.text(text,margin,y);y+=size*0.45+2.5}
 line('SEBDA Tynki Maszynowe | Raport prac godzinowych',16)
 line(report.title,12)
 if(investor){if(report.investor)line(`Inwestor: ${report.investor}`);line(`Budowa: ${report.site}`)}
 line(`Okres: ${report.from} – ${report.to}`)
 line(`Razem: ${decimal(report.totals.hours)} h | Kwota: ${money(report.totals.amount)}`,11)
 y+=2
 if(!report.rows.length){line('Brak wpisów w wybranym okresie.',11)}else{
  const head=['Data','Od – do',...(investor?['Pracownik','Budynek']:['Budowa / budynek']),'Co było robione','Godz.','Stawka / h','Kwota']
  const body=report.rows.map(r=>[r.date,`${r.start} – ${r.end}`,...(investor?[r.worker,r.building]:[`${r.site}\n${r.building}`]),r.description,decimal(r.hours),money(r.rate),money(r.amount)])
  const cols:Record<number,{cellWidth:number;halign?:'right'}>=investor
   ?{0:{cellWidth:22},1:{cellWidth:24},2:{cellWidth:38},3:{cellWidth:32},4:{cellWidth:94},5:{cellWidth:18,halign:'right'},6:{cellWidth:22,halign:'right'},7:{cellWidth:23,halign:'right'}}
   :{0:{cellWidth:22},1:{cellWidth:24},2:{cellWidth:60},3:{cellWidth:104},4:{cellWidth:18,halign:'right'},5:{cellWidth:22,halign:'right'},6:{cellWidth:23,halign:'right'}}
  autoTable(doc,{head:[head],body,foot:[[{content:'Razem',colSpan:head.length-3},decimal(report.totals.hours),'',money(report.totals.amount)]],startY:y,margin:{left:margin,right:margin,top:14,bottom:14},
   styles:{font:'SEBDA',fontStyle:'normal',fontSize:8,cellPadding:2,overflow:'linebreak',textColor:30},headStyles:{fillColor:[0,91,131],textColor:255,fontStyle:'normal'},footStyles:{fillColor:[232,232,237],textColor:20,fontStyle:'normal',halign:'right'},columnStyles:cols,theme:'striped',rowPageBreak:'avoid',showFoot:'lastPage'})
 }
 const count=doc.getNumberOfPages()
 for(let page=1;page<=count;page++){doc.setPage(page);doc.setFontSize(8);doc.setTextColor(100);doc.text('SEBDA | Raport godzinowy',margin,203);doc.text(`${page} / ${count}`,285,203,{align:'right'})}
 return doc.output('blob')
}
export async function makeInvestorPdf(r:InvestorReport,photos:Record<string,{contentType:string;base64:string}>={},font?:string){
 const doc=new jsPDF({unit:'mm',format:'a4',orientation:'landscape',compress:true,putOnlyUsedFonts:true})
 doc.addFileToVFS('DejaVuSans.ttf',font||await fontData());doc.addFont('DejaVuSans.ttf','SEBDA','normal');doc.setFont('SEBDA')
 const margin=12;let y=16
 const line=(text:string,size=10)=>{doc.setFontSize(size);if(y>190){doc.addPage();y=16}doc.text(text,margin,y);y+=size*0.45+2.5}
 const styles={font:'SEBDA',fontStyle:'normal' as const,fontSize:8,cellPadding:2,overflow:'linebreak' as const,textColor:30}
 const table=(head:string[],body:string[][],foot:string[],cols:Record<number,{cellWidth:number;halign?:'right'}>)=>{autoTable(doc,{head:[head],body,foot:[foot],startY:y,margin:{left:margin,right:margin,top:14,bottom:14},styles,headStyles:{fillColor:[0,91,131],textColor:255,fontStyle:'normal'},footStyles:{fillColor:[232,232,237],textColor:20,fontStyle:'normal'},columnStyles:cols,theme:'striped',rowPageBreak:'avoid',showFoot:'lastPage'});y=(doc as jsPDF&{lastAutoTable:{finalY:number}}).lastAutoTable.finalY+9}
 line('SEBDA Tynki Maszynowe | Raport wykonanych prac',16)
 if(r.investor)line(`Inwestor: ${r.investor}`,11)
 line(`Budowa: ${r.site}`)
 if(r.crew)line(`Brygada: ${r.crew}`)
 if(r.worker)line(`Pracownik: ${r.worker}`)
 line(`Okres: ${r.from} – ${r.to}`)
 const uniq=(a:number[])=>[...new Set(a)].sort((x,z)=>x-z)
 const hRates=uniq(r.hours.rows.map(x=>x.rate)),mRates=uniq(r.meters.rows.map(x=>x.rate))
 if(hRates.length)line(`${hRates.length>1?'Stawki':'Stawka'} za roboczogodzinę: ${hRates.map(money).join(', ')}`,11)
 if(mRates.length)line(`${mRates.length>1?'Stawki':'Stawka'} za m²: ${mRates.map(money).join(', ')}`,11)
 y+=2
 const all=!r.investor&&r.site==='Wszystkie budowy'
 if(r.meters.rows.length){line('Roboty rozliczane za m²',12)
  table(['Data','Brygada','Budowa / budynek / strefa','Uwagi','m²','Stawka / m²','Kwota'],r.meters.rows.map(x=>[x.date,x.crew,[all?x.site:'',x.building,x.zone].filter(Boolean).join('\n'),x.notes,decimal(x.meters),money(x.rate),money(x.amount)]),['Razem m²','','','',decimal(r.meters.totals.meters),'',money(r.meters.totals.amount)],
   {0:{cellWidth:22},1:{cellWidth:40},2:{cellWidth:70},3:{cellWidth:73},4:{cellWidth:20,halign:'right'},5:{cellWidth:23,halign:'right'},6:{cellWidth:25,halign:'right'}})}
 if(r.hours.rows.length){line('Roboty rozliczane za godziny',12)
  table(['Data','Od – do','Pracownik','Budowa / budynek','Co było robione','Godz.','Stawka / h','Kwota'],r.hours.rows.map(x=>[x.date,`${x.start} – ${x.end}`,x.worker,[all?x.site:'',x.building].filter(Boolean).join('\n'),x.description,decimal(x.hours),money(x.rate),money(x.amount)]),['Razem godziny','','','','',decimal(r.hours.totals.hours),'',money(r.hours.totals.amount)],
   {0:{cellWidth:22},1:{cellWidth:24},2:{cellWidth:36},3:{cellWidth:40},4:{cellWidth:83},5:{cellWidth:20,halign:'right'},6:{cellWidth:23,halign:'right'},7:{cellWidth:25,halign:'right'}})}
 if(r.purchases.rows.length){line('Zakupy materiałów',12)
  table(['Data','Budowa / budynek','Co kupione','Dodał','Faktura','Kwota'],r.purchases.rows.map((x,i)=>[x.date,[all?x.site:'',x.building].filter(Boolean).join('\n')||x.site,x.description,x.who,x.hasPhoto&&photos[x.id]?`zał. ${i+1}`:'—',money(x.amount)]),['Razem zakupy','','','','',money(r.purchases.totals.amount)],
   {0:{cellWidth:22},1:{cellWidth:55},2:{cellWidth:100},3:{cellWidth:38},4:{cellWidth:25},5:{cellWidth:33,halign:'right'}})}
 if(!r.meters.rows.length&&!r.hours.rows.length&&!r.purchases.rows.length)line('Brak wpisów w wybranym okresie i zakresie.',11)
 else line(`Razem wartość prac: ${money(r.total)}`,13)
 if(y>150){doc.addPage();y=16}
 y+=8;doc.setFontSize(10);doc.text('Potwierdzam wykonanie prac i zakupów wyszczególnionych w niniejszym raporcie.',margin,y);y+=14
 const sig=(x:number,title:string,rows:string[])=>{doc.setFontSize(11);doc.text(title,x,y);doc.setFontSize(9);rows.forEach((t,i)=>{const yy=y+12+i*14;doc.text(t,x,yy);doc.setDrawColor(150);doc.line(x+38,yy+1,x+120,yy+1)})}
 sig(margin,'Wykonawca: SEBDA Tynki Maszynowe',['Imię i nazwisko','Data','Podpis'])
 sig(150,'Akceptacja kierownika budowy',['Imię i nazwisko','Data','Podpis i pieczątka'])
 y+=12+3*14
 r.purchases.rows.forEach((x,i)=>{const ph=photos[x.id];if(!x.hasPhoto||!ph)return
  doc.addPage();y=16;line(`Załącznik ${i+1}: ${x.date} · ${x.description} · ${money(x.amount)}`,11)
  try{const fmt=ph.contentType.includes('png')?'PNG':'JPEG',props=doc.getImageProperties(`data:${ph.contentType};base64,${ph.base64}`),maxW=273,maxH=170,sc=Math.min(maxW/props.width,maxH/props.height)
   doc.addImage(`data:${ph.contentType};base64,${ph.base64}`,fmt,margin,y,props.width*sc,props.height*sc)}catch{line('Nie udało się wstawić podglądu faktury.',10)}})
 const count=doc.getNumberOfPages()
 for(let page=1;page<=count;page++){doc.setPage(page);doc.setFontSize(8);doc.setTextColor(100);doc.text('SEBDA | Raport dla inwestora',margin,203);doc.text(`${page} / ${count}`,285,203,{align:'right'})}
 return doc.output('blob')
}
export function downloadPdf(blob:Blob,fileName:string){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=fileName;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
