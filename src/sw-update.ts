/** PWA trzymała starą wersję aplikacji. Sprawdzaj aktualizację przy starcie i po powrocie do aplikacji,
 *  a nową wersję wczytuj od razu przy starcie albo gdy aplikacja jest w tle (żeby nie skasować wpisywanego tekstu). */
export function keepAppFresh(){
  if(!('serviceWorker' in navigator))return
  const started=Date.now();let pending=false,reloaded=false
  const reload=()=>{if(reloaded)return;reloaded=true;location.reload()}
  const check=()=>navigator.serviceWorker.getRegistration().then(r=>r?.update()).catch(()=>{})
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(Date.now()-started<20000||document.visibilityState==='hidden')reload();else pending=true})
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&pending)reload();if(document.visibilityState==='visible')check()})
  check();setInterval(check,30*60*1000)
}
