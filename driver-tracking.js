(()=>{
 const $=id=>document.getElementById(id);let db=null,scanner=null,current=null,lookupBusy=false,lastLookupKey="";
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const branch=c=>({"0001":"Main Branch","0002":"Al-Shamkha Mall","0003":"Khalifa City","0004":"Deer Fields Mall","0005":"Qatar Branch","0006":"Villa Baniyas","0007":"Souk Baldiya","0008":"Al-Shamkha Big Branch","0009":"Store","0010":"Kuwait Branch","0011":"Expo","0012":"Online Warehouse"}[c]||c);
 const label=s=>({"PREPARING":"ORDER READY / PACKED","DISPATCHED":"PICKED UP","IN_TRANSIT":"IN TRANSIT","RECEIVED":"DELIVERED"}[s]||s);
 function init(){
  if(!window.supabase||!window.SUPER_OUD_SUPABASE_URL||!window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY){$("scanMsg").textContent="Supabase configuration is missing.";return;}
  db=window.supabase.createClient(window.SUPER_OUD_SUPABASE_URL,window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY);
  const c=new URLSearchParams(location.search).get("code");if(c){$("code").value=c;}
 }
 async function lookup(){
  const code=$("code").value.trim().toUpperCase(),pin=$("pin").value.trim();
  if(!code){$("scanMsg").textContent="Tap SCAN BARCODE and scan the carton label.";return;}
  if(!/^\d{4,8}$/.test(pin)){$("scanMsg").textContent="Enter the 4–8 digit Driver PIN, then press FIND CARTON."; $("pin").focus();return;}
  $("scanMsg").textContent="Verifying PIN and loading carton...";$("find").disabled=true;
  try{
   const {data,error}=await db.rpc("driver_get_inventory_carton",{p_carton_code:code,p_pin:pin});
   if(error)throw error;if(data?.error)throw new Error(data.error);
   current=data;render();$("scanMsg").textContent="Carton loaded. Select the next delivery step.";
  }catch(e){$("scanMsg").textContent=e.message||"Could not load carton.";current=null;$("cartonPanel").hidden=true;}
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
  if(!current)return;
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
  if(!window.Html5Qrcode||!window.Html5QrcodeSupportedFormats){$("scanMsg").textContent="Camera library did not load. Enter the printed barcode number manually.";return;}
  try{
   scanner=new Html5Qrcode("reader",{formatsToSupport:[Html5QrcodeSupportedFormats.CODE_128],verbose:false});
   const cams=await Html5Qrcode.getCameras();if(!cams.length)throw Error("No camera found");
   const cam=cams.find(x=>/back|rear|environment/i.test(x.label))||cams[0];
   await scanner.start(cam.id,{fps:12,qrbox:(w,h)=>({width:Math.max(220,Math.min(w-16,Math.floor(w*.96))),height:Math.max(110,Math.min(h-16,Math.floor(w*.30)))}),aspectRatio:1.777,disableFlip:true},async decoded=>{
    $("code").value=String(decoded).trim().toUpperCase();await stopCamera();
    $("scanMsg").textContent="Barcode scanned: "+$("code").value+". Enter PIN and press FIND CARTON.";
    if(/^\d{4,8}$/.test($("pin").value.trim()))lookup();else $("pin").focus();
   },()=>{});
   $("camera").hidden=true;$("stop").hidden=false;$("scanMsg").textContent="Camera active. Hold the long Code 128 barcode inside the scan frame.";
  }catch(e){$("scanMsg").textContent="Camera could not start: "+(e.message||String(e))+". Allow camera permission or type the printed code manually.";}
 }
 async function stopCamera(){if(scanner){try{if(scanner.isScanning)await scanner.stop();}catch(_){}try{await scanner.clear();}catch(_){}scanner=null;}$("camera").hidden=false;$("stop").hidden=true;}
 $("pin").addEventListener("input",()=>{if($("code").value.trim()&&/^\\d{4,8}$/.test($("pin").value.trim())){const key=$("code").value.trim().toUpperCase()+"|"+$("pin").value.trim();if(key!==lastLookupKey)lookup();}});
 $("save").addEventListener("click",save);$("camera").addEventListener("click",startCamera);$("stop").addEventListener("click",stopCamera);
 init();
})();