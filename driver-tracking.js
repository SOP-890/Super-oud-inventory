(()=>{
 const $=id=>document.getElementById(id);
 let db=null,scanner=null,current=null,lookupBusy=false,loggedIn=false;
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const branch=c=>({"0001":"Main Branch","0002":"Al-Shamkha Mall","0003":"Khalifa City","0004":"Deer Fields Mall","0005":"Qatar Branch","0006":"Villa Baniyas","0007":"Souk Baldiya","0008":"Al-Shamkha Big Branch","0009":"Store","0010":"Kuwait Branch","0011":"Expo","0012":"Online Warehouse"}[c]||c);
 const label=s=>({"PREPARING":"ORDER READY / PACKED","DISPATCHED":"PICKED UP","IN_TRANSIT":"IN TRANSIT","RECEIVED":"DELIVERED"}[s]||s);
 window.addEventListener("error",e=>{const m=$("scanMsg");if(m)m.textContent="Page script error: "+(e.message||"Unknown JavaScript error");});
 function init(){
  if(!window.supabase||!window.SUPER_OUD_SUPABASE_URL||!window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY){$("loginMsg").textContent="Supabase configuration is missing.";return;}
  db=window.supabase.createClient(window.SUPER_OUD_SUPABASE_URL,window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY);
 }
 function setAccess(on){
  loggedIn=on;
  $("camera").disabled=!on;$("code").disabled=!on;$("find").disabled=!on;
  $("login").textContent=on?"LOGGED IN ✓":"LOGIN";
  $("login").disabled=on;
  $("accessState").textContent=on?"PIN verified. You can scan a carton now.":"Login required before scanning.";
  $("scanMsg").textContent=on?"Ready. Tap SCAN BARCODE or enter the barcode below.":"";
 }
 async function login(){
  const pin=$("pin").value.trim();
  if(!/^\d{4,8}$/.test(pin)){$("loginMsg").textContent="Enter a 4–8 digit PIN.";return;}
  if(!db){$("loginMsg").textContent="Supabase is not connected. Refresh the page.";return;}
  $("login").disabled=true;$("login").textContent="CHECKING...";
  try{
   const {data,error}=await db.rpc("driver_verify_inventory_pin",{p_pin:pin});
   if(error)throw error;
   if(data?.error)throw new Error(data.error);
   if(data?.success!==true)throw new Error("PIN verification failed. Please try again.");
   setAccess(true);$("loginMsg").textContent="Login successful.";
  }catch(e){$("loginMsg").textContent=e.message||"Login failed. Check PIN and try again.";setAccess(false);}
  finally{$("login").disabled=loggedIn;}
 }
 async function lookup(){
  const code=$("code").value.trim().toUpperCase(),pin=$("pin").value.trim();
  if(!loggedIn){$("scanMsg").textContent="Please LOGIN with Driver PIN first.";return;}
  if(!code){$("scanMsg").textContent="Barcode not detected. Scan again or type the barcode code.";return;}
  $("code").value=code;
  if(lookupBusy)return;lookupBusy=true;
  $("scanMsg").textContent="Barcode read: "+code+". Loading carton...";
  try{
   const {data,error}=await db.rpc("driver_get_inventory_carton",{p_carton_code:code,p_pin:pin});
   if(error)throw error;if(data?.error)throw new Error(data.error);
   current=data;render();$("scanMsg").textContent="Carton loaded successfully. Choose the next status and save.";
  }catch(e){$("scanMsg").textContent=e.message||"Could not load carton. Check the barcode and try again.";current=null;$("cartonPanel").hidden=true;}
  finally{lookupBusy=false;}
 }
 function render(){
  const d=current;$("cartonPanel").hidden=false;
  $("details").innerHTML=[["BARCODE ID",d.carton_code],["RECEIPT",d.receipt_no],["CARTON",d.carton_number+" / "+d.total_cartons],["FROM",branch(d.from_branch)],["TO",branch(d.to_branch)],["CURRENT STATUS",label(d.status)],["LAST UPDATED",new Date(d.updated_at).toLocaleString()]].map(([k,v])=>'<div class="detail"><small>'+esc(k)+'</small><b>'+esc(v)+'</b></div>').join("");
  const rank={PREPARING:1,DISPATCHED:2,IN_TRANSIT:3,RECEIVED:4};
  for(let i=1;i<=4;i++)$("s"+i).className="step"+(rank[d.status]>=i?" done":"")+(rank[d.status]===i?" active":"");
  const next={PREPARING:"DISPATCHED",DISPATCHED:"IN_TRANSIT",IN_TRANSIT:"RECEIVED"}[d.status];
  $("nextStatus").value=next||"RECEIVED";$("nextStatus").disabled=!next;$("save").disabled=!next;
  $("save").textContent=next?"SAVE STATUS UPDATE":"DELIVERED — NO FURTHER UPDATE";$("note").value=d.note||"";
 }
 async function save(){
  if(!current||!loggedIn)return;
  const pin=$("pin").value.trim(),status=$("nextStatus").value;
  $("save").disabled=true;$("save").textContent="SAVING...";
  try{
   const {data,error}=await db.rpc("driver_update_inventory_carton_status",{p_carton_code:current.carton_code,p_pin:pin,p_status:status,p_note:$("note").value.trim()||null});
   if(error)throw error;if(data?.error)throw new Error(data.error);
   current=data;render();$("updateMsg").textContent="Updated successfully: "+label(data.status);
  }catch(e){$("updateMsg").textContent=e.message||"Update failed.";}
  finally{$("save").disabled=false;if(current)render();}
 }
 async function startCamera(){
  if(!loggedIn){$("scanMsg").textContent="Please LOGIN first.";return;}
  if(!window.isSecureContext){$("scanMsg").textContent="Camera needs HTTPS. Open the GitHub Pages https:// link.";return;}
  if(!window.Html5Qrcode||!window.Html5QrcodeSupportedFormats){$("scanMsg").textContent="Barcode scanner library did not load. Check internet and refresh.";return;}
  $("camera").disabled=true;$("scanMsg").textContent="Starting camera...";
  let lastError=null,scanHandled=false;
  const onScan=async decoded=>{
   if(scanHandled)return;
   const value=String(decoded||"").replace(/\s+/g,"").trim().toUpperCase();
   if(!value)return;
   scanHandled=true;$("code").value=value;
   $("scanMsg").textContent="Barcode detected: "+value+". Loading carton...";
   await stopCamera();await lookup();
  };
  const config={fps:20,qrbox:(w,h)=>{const s=Math.max(160,Math.min(w-24,h-24,Math.floor(Math.min(w,h)*.78)));return {width:s,height:s};},aspectRatio:1.777,disableFlip:true};
  try{
   scanner=new Html5Qrcode("reader",{formatsToSupport:[Html5QrcodeSupportedFormats.QR_CODE,Html5QrcodeSupportedFormats.CODE_128],verbose:false});
   let started=false;
   try{
    const cameras=await Html5Qrcode.getCameras();
    if(cameras&&cameras.length){
     const cam=cameras.find(x=>/back|rear|environment|world/i.test(x.label))||cameras[cameras.length-1];
     await scanner.start(cam.id,config,onScan,()=>{});started=true;
    }
   }catch(e){lastError=e;}
   if(!started){
    try{await scanner.start({facingMode:"environment"},config,onScan,()=>{});started=true;}
    catch(e){lastError=e;}
   }
   if(!started)throw lastError||new Error("No camera could be started.");
   $("camera").hidden=true;$("stop").hidden=false;
   $("scanMsg").textContent="Camera is ON — hold the QR code inside the square frame. It will scan automatically.";
  }catch(e){
   if(scanner){try{if(scanner.isScanning)await scanner.stop();}catch(_){}try{await scanner.clear();}catch(_){}scanner=null;}
   const name=e&&e.name?e.name:"";let reason=e&&e.message?e.message:String(e);
   if(name==="NotAllowedError"||/permission|denied/i.test(reason))reason="Camera permission blocked. Allow Camera for this site in browser settings.";
   else if(name==="NotFoundError"||/no camera/i.test(reason))reason="No camera was found on this device.";
   else if(name==="NotReadableError"||/could not start video source/i.test(reason))reason="Camera is busy in another app. Close other camera apps/tabs and try again.";
   else if(name==="OverconstrainedError")reason="This camera does not support the requested setting. Try the other camera.";
   $("scanMsg").textContent="Camera could not start: "+reason;
  }finally{$("camera").disabled=false;}
 }
 async function stopCamera(){
  if(scanner){try{if(scanner.isScanning)await scanner.stop();}catch(_){}try{await scanner.clear();}catch(_){}scanner=null;}
  $("camera").hidden=false;$("stop").hidden=true;
 }
 $("login").addEventListener("click",login);
 $("pin").addEventListener("keydown",e=>{if(e.key==="Enter")login();});
 $("find").addEventListener("click",lookup);
 $("code").addEventListener("keydown",e=>{if(e.key==="Enter")lookup();});
 $("save").addEventListener("click",save);$("camera").addEventListener("click",startCamera);$("stop").addEventListener("click",stopCamera);
 setAccess(false);init();
})();