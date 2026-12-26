(()=>{
 const $=id=>document.getElementById(id);
 let db=null,current=null,scanner=null,cartons=[];
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const branchName=code=>({"0001":"Main Branch","0002":"Al-Shamkha Mall","0003":"Khalifa City","0004":"Deer Fields Mall","0005":"Qatar Branch","0006":"Villa Baniyas","0007":"Souk Baldiya","0008":"Al-Shamkha Big Branch","0009":"Store","0010":"Kuwait Branch","0011":"Expo","0012":"Online Warehouse"}[code]||code);
 const statusLabel=s=>({"PREPARING":"ORDER READY / PACKED","DISPATCHED":"PICKED UP","IN_TRANSIT":"IN TRANSIT","RECEIVED":"DELIVERED","ISSUE":"ISSUE / PROBLEM"}[s]||s);
 async function checkAdmin(user){
  const {data,error}=await db.from("inventory_admins").select("user_id").eq("user_id",user.id);
  if(error)throw error;if(!data?.length)throw new Error("This account is not approved as an inventory admin.");
 }
 async function start(){
  if(!window.supabase||!window.SUPER_OUD_SUPABASE_URL||!window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY){$("loginMessage").textContent="Supabase configuration is missing.";return;}
  db=window.supabase.createClient(window.SUPER_OUD_SUPABASE_URL,window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY);
  const {data:{session},error}=await db.auth.getSession();if(error)throw error;
  if(!session){$("loginMessage").textContent="Sign in on the Admin Website first, then reopen Tracking.";return;}
  await checkAdmin(session.user);$("loginPanel").hidden=true;$("trackingApp").hidden=false;await loadCartons();
 }
 async function loadCartons(){
  const holder=$("cartonList");holder.innerHTML='<p class="track-muted">Loading cartons...</p>';
  const {data,error}=await db.from("inventory_transfer_cartons").select("carton_code,receipt_no,carton_number,total_cartons,from_branch,to_branch,status,note,created_at,updated_at").order("updated_at",{ascending:false}).limit(500);
  if(error){holder.innerHTML='<p class="track-message">Could not load tracking records: '+esc(error.message)+'</p>';return;}
  cartons=data||[];renderList();
 }
 function renderList(){
  const q=$("listSearch").value.trim().toLowerCase(),status=$("statusFilter").value;
  const rows=cartons.filter(x=>(!status||x.status===status)&&(!q||[x.carton_code,x.receipt_no,x.from_branch,x.to_branch,branchName(x.from_branch),branchName(x.to_branch)].join(" ").toLowerCase().includes(q)));
  $("cartonList").innerHTML=rows.length?'<table class="track-table"><thead><tr><th>BARCODE ID</th><th>RECEIPT</th><th>ROUTE</th><th>CARTON</th><th>STATUS</th><th>UPDATED</th></tr></thead><tbody>'+rows.map(x=>'<tr><td><button type="button" class="open-carton" data-code="'+esc(x.carton_code)+'" style="border:0;background:none;color:#e3bd58;font-family:monospace;font-weight:bold;cursor:pointer">'+esc(x.carton_code)+'</button></td><td>'+esc(x.receipt_no)+'</td><td>'+esc(branchName(x.from_branch))+' → '+esc(branchName(x.to_branch))+'</td><td>'+x.carton_number+'/'+x.total_cartons+'</td><td><span class="track-status status-'+esc(x.status)+'">'+esc(statusLabel(x.status))+'</span></td><td>'+new Date(x.updated_at).toLocaleString()+'</td></tr>').join("")+'</tbody></table>':'<p class="track-muted">No cartons found. Generate an Air Waybill from Branch Transfer to register cartons.</p>';
 }
 async function findCarton(code){
  code=String(code||"").trim().toUpperCase();if(!code){$("scanMessage").textContent="Enter or scan a carton barcode.";return;}
  $("scanMessage").textContent="Searching...";
  const {data,error}=await db.from("inventory_transfer_cartons").select("*").eq("carton_code",code).maybeSingle();
  if(error){$("scanMessage").textContent="Lookup failed: "+error.message;return;}
  if(!data){$("scanMessage").textContent="Barcode not found. Make sure this receipt's carton labels were generated after Tracking setup.";return;}
  current=data;$("cartonPanel").hidden=false;
  $("cartonDetails").innerHTML='<div class="track-cards"><div class="track-card"><small>BARCODE ID</small><strong>'+esc(data.carton_code)+'</strong></div><div class="track-card"><small>RECEIPT</small><strong>'+esc(data.receipt_no)+'</strong></div><div class="track-card"><small>CARTON</small><strong>'+data.carton_number+' / '+data.total_cartons+'</strong></div><div class="track-card"><small>ROUTE</small><strong style="font-size:14px">'+esc(branchName(data.from_branch))+' → '+esc(branchName(data.to_branch))+'</strong></div><div class="track-card"><small>CURRENT STATUS</small><strong class="status-'+esc(data.status)+'">'+esc(statusLabel(data.status))+'</strong></div><div class="track-card"><small>LAST UPDATED</small><strong style="font-size:12px">'+new Date(data.updated_at).toLocaleString()+'</strong></div></div>';
  $("newStatus").value=data.status;$("statusNote").value=data.note||"";$("updateMessage").textContent="Carton loaded successfully.";$("eventHistory").innerHTML="";
 }
 async function saveStatus(){
  if(!current)return;
  const button=$("saveStatus");button.disabled=true;button.textContent="SAVING...";
  try{
   const {data,error}=await db.rpc("update_inventory_transfer_carton_status",{p_carton_code:current.carton_code,p_status:$("newStatus").value,p_note:$("statusNote").value.trim()||null});
   if(error)throw error;
   $("updateMessage").textContent="Tracking updated: "+statusLabel(data.status);
   await findCarton(current.carton_code);await loadCartons();
  }catch(e){$("updateMessage").textContent="Update failed: "+(e.message||String(e));}
  finally{button.disabled=false;button.textContent="SAVE TRACKING UPDATE";}
 }
 async function showEvents(){
  if(!current)return;
  const {data,error}=await db.from("inventory_transfer_carton_events").select("status,note,created_at").eq("carton_code",current.carton_code).order("created_at",{ascending:false}).limit(100);
  if(error){$("eventHistory").innerHTML='<p class="track-message">'+esc(error.message)+'</p>';return;}
  $("eventHistory").innerHTML='<h3 style="color:#d7b34b;margin:16px 0 6px">SCAN / STATUS HISTORY</h3>'+(data||[]).map(e=>'<div class="track-event"><b class="status-'+esc(e.status)+'">'+esc(statusLabel(e.status))+'</b> · '+new Date(e.created_at).toLocaleString()+(e.note?'<br><span class="track-muted">'+esc(e.note)+'</span>':'')+'</div>').join("")||'<p class="track-muted">No scan history yet.</p>';
 }
 async function startCamera(){
  if(!window.Html5Qrcode){$("scanMessage").textContent="Camera scanner library did not load. Use manual barcode entry.";return;}
  try{
   if(!scanner)scanner=new Html5Qrcode("reader",{formatsToSupport:[Html5QrcodeSupportedFormats.CODE_128]});
   const cameras=await Html5Qrcode.getCameras();if(!cameras.length)throw new Error("No camera found.");
   const cam=cameras.find(x=>/back|rear|environment/i.test(x.label))||cameras[0];
   await scanner.start(cam.id,{fps:10,qrbox:{width:300,height:120},aspectRatio:2.2},async decoded=>{
    $("barcodeInput").value=decoded;
    try{await scanner.stop();}catch(_){}
    await findCarton(decoded);
   },()=>{});
   $("scanMessage").textContent="Camera is active. Point it at the Code 128 barcode.";
  }catch(e){$("scanMessage").textContent="Camera could not start: "+(e.message||String(e))+". Allow camera permission or type the code manually.";}
 }
 async function stopCamera(){if(scanner){try{if(scanner.isScanning)await scanner.stop();}catch(_){}$("scanMessage").textContent="Camera stopped.";}}
 $("lookupBtn").addEventListener("click",()=>findCarton($("barcodeInput").value));
 $("barcodeInput").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();findCarton(e.currentTarget.value);}});
 $("saveStatus").addEventListener("click",saveStatus);$("viewEvents").addEventListener("click",showEvents);
 $("startCamera").addEventListener("click",startCamera);$("stopCamera").addEventListener("click",stopCamera);
 $("refreshList").addEventListener("click",loadCartons);$("listSearch").addEventListener("input",renderList);$("statusFilter").addEventListener("change",renderList);
 $("cartonList").addEventListener("click",e=>{const b=e.target.closest(".open-carton");if(b){$("barcodeInput").value=b.dataset.code;findCarton(b.dataset.code);}});
 start().catch(e=>{$("loginMessage").textContent="Admin session could not be verified: "+(e.message||String(e));});
})();