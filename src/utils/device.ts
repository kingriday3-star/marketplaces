export function getDeviceIdentity(){
  try{
    let id=localStorage.getItem('mp_device_id')||'';
    if(!id){id=(crypto as any).randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem('mp_device_id',id);}
    const n:any=navigator; const s:any=window.screen||{};
    const fingerprint=[n.userAgent,n.language,s.width,s.height,s.colorDepth,n.hardwareConcurrency||'',n.maxTouchPoints||'',Intl.DateTimeFormat().resolvedOptions().timeZone].join('|');
    return {deviceId:id,fingerprint};
  }catch{return {deviceId:'',fingerprint:''}}
}
