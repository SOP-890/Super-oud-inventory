(() => {
const BRANCHES=[
 {code:"0001",name:"Main Branch"},{code:"0002",name:"Al-Shamkha Mall"},
 {code:"0003",name:"Khalifa City"},{code:"0004",name:"Deer Fields Mall"},
 {code:"0005",name:"Qatar Branch"},{code:"0006",name:"Villa Baniyas"},
 {code:"0007",name:"Souk Baldiya"},{code:"0008",name:"Al-Shamkha Big Branch"},
 {code:"0009",name:"Store"},{code:"0010",name:"Kuwait Branch"},
 {code:"0011",name:"Expo"},{code:"0012",name:"Online Warehouse"}
];
let db=null,admin=null,productsList=[],stockRows=[];
const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
const branchName=code=>(BRANCHES.find(b=>b.code===code)||{name:code}).name;
const stock=(code,branch)=>{const row=stockRows.find(x=>x.product_code===code&&x.branch_code===branch);return row?Number(row.stock)||0:0;};
function showApp(){ $("loginPanel").hidden=true;$("transferApp").hidden=false; }
async function checkAdmin(user){
 const {data,error}=await db.from("inventory_admins").select("user_id").eq("user_id",user.id);
 if(error)throw error;if(!data?.length)throw new Error("This account is not approved as an inventory admin.");admin=user;
}
async function loadData(){
 const [{data:items,error:itemError},{data:branches,error:branchError},{data:rows,error:stockError}]=await Promise.all([
  db.from("inventory_products").select("code,name,stock").order("code"),
  db.from("inventory_branches").select("code,name").order("code"),
  db.from("inventory_branch_stock").select("product_code,branch_code,stock")
 ]);
 if(itemError)throw itemError;if(branchError)throw branchError;if(stockError)throw stockError;
 productsList=items||[];stockRows=rows||[];
 const form=$("transferForm");
 fillProductSelect(form.querySelector(".item-code-select"));
 const branchList=(branches?.length?branches:BRANCHES);
 form.elements.from.innerHTML=branchList.map(b=>'<option value="'+esc(b.code)+'">'+esc(b.code)+' — '+esc(b.name)+'</option>').join("");
 form.elements.to.innerHTML='<option value="">Select destination branch</option>'+branchList.map(b=>'<option value="'+esc(b.code)+'">'+esc(b.code)+' — '+esc(b.name)+'</option>').join("");
 form.elements.from.value="0001";
 updateBalances();await loadHistory();
}
function fillProductSelect(select){
 select.innerHTML='<option value="">Select product</option>'+productsList.map(p=>'<option value="'+esc(p.code)+'">'+esc(p.code)+' — '+esc(p.name)+'</option>').join("");
}
function updateBalances(){
 const f=$("transferForm"),from=f.elements.from.value,to=f.elements.to.value;
 $("fromBranchName").textContent=branchName(from);
 $("toBranchName").textContent=to?branchName(to):"Select destination";
 $("transferItems").querySelectorAll(".transfer-line").forEach(line=>{
  const code=line.querySelector(".item-code-select").value;
  line.querySelector(".line-stock").textContent=code?"Available at source: "+stock(code,from).toLocaleString()+" PCS":"Select a product to see source stock.";
 });
}
function addTransferLine(){
 const holder=$("transferItems"),line=document.createElement("div");
 line.className="transfer-line";
 line.style.cssText="display:grid;grid-template-columns:minmax(0,2fr) minmax(100px,1fr) auto;gap:10px;align-items:end;padding:13px;border:1px solid #66552c;border-radius:9px";
 line.innerHTML='<label>Product / Item Code<select class="item-code-select" required></select></label><label>Quantity (PCS)<input class="item-quantity" type="number" min="1" step="1" placeholder="Quantity" required></label><button type="button" class="branch-action remove-line">REMOVE</button><div class="line-stock" style="grid-column:1/-1;color:#c3b99f;font-size:12px">Select a product to see source stock.</div>';
 fillProductSelect(line.querySelector(".item-code-select"));holder.appendChild(line);updateBalances();
}
let transferHistoryGroups=[];let currentReceiptForLabel=null;
function groupTransfers(rows){
 const map=new Map();
 for(const row of rows||[]){
  const key=row.receipt_no||('LEGACY-'+row.id);
  if(!map.has(key))map.set(key,{id:row.id,receipt_no:row.receipt_no||('BTR-'+String(row.id).padStart(6,'0')),created_at:row.created_at,from_branch:row.from_branch,to_branch:row.to_branch,note:row.note||'',shipper:row.shipper||'',deliver_by:row.deliver_by||'',status:row.status||'COMPLETED',items:[]});
  map.get(key).items.push({id:row.id,product_code:row.product_code,product_name:row.product_name,quantity:row.quantity});
 }
 return [...map.values()];
}
function renderHistory(){
 const holder=$('transferHistory'),term=($('transferSearch').value||'').trim().toLowerCase(),mode=$('transferSearchMode').value;
 const groups=transferHistoryGroups.filter(g=>{const d=new Date(g.created_at),date=d.toLocaleDateString('en-GB'),iso=d.toISOString().slice(0,10),no=(g.receipt_no||'').toLowerCase();if(!term)return true;if(mode==='date')return date.includes(term)||iso.includes(term);if(mode==='receipt')return no.includes(term);return no.includes(term)||date.includes(term)||iso.includes(term);});
 holder.innerHTML=groups.length?'<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;color:inherit"><thead><tr><th>Receipt No.</th><th>Route</th><th>Items / Qty</th><th>Date</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+groups.map((g,index)=>'<tr style="border-top:1px solid #51452a"><td>'+esc(g.receipt_no)+'</td><td>'+esc(branchName(g.from_branch))+' to '+esc(branchName(g.to_branch))+'</td><td>'+g.items.length+' / '+g.items.reduce((sum,x)=>sum+Number(x.quantity),0)+' PCS</td><td>'+new Date(g.created_at).toLocaleString()+'</td><td>'+esc(g.status||'COMPLETED')+'</td><td><button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-view-index="'+index+'">👁 VIEW</button> <button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-print-index="'+index+'">PRINT / PDF</button> <button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-label-index="'+index+'">AIR WAYBILL</button> <button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-edit-index="'+index+'" '+(g.status==='CANCELLED'?'disabled':'')+'>EDIT</button> <button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-cancel-index="'+index+'" '+(g.status==='CANCELLED'?'disabled':'')+'>CANCEL</button> <button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-delete-index="'+index+'" '+(g.status!=='CANCELLED'?'disabled':'')+'>DELETE</button></td></tr>').join('')+'</tbody></table></div>':'<p>No matching transfer receipts found.</p>';
}
async function loadHistory(){
 const holder=$('transferHistory');
 const {data,error}=await db.from('inventory_branch_transfers').select('id,created_at,product_code,product_name,from_branch,to_branch,quantity,note,receipt_no,shipper,deliver_by,status,cancelled_at').order('created_at',{ascending:false}).limit(500);
 if(error){holder.textContent='Could not load records: '+error.message;return;}
 transferHistoryGroups=groupTransfers(data||[]);renderHistory();
}

function openAirwaybillDialog(receipt){
 closeEditReceipt();
 const old=$('airwaybillDialog');if(old)old.remove();
 const modal=document.createElement('div');modal.id='airwaybillDialog';
 modal.style.cssText='position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;padding:16px';
 modal.innerHTML='<section style="background:#171717;color:#f7f2e6;border:1px solid #b9984d;border-radius:12px;padding:22px;width:min(480px,100%)"><h2 style="color:#d8b65d;margin:0 0 8px">ZEBRA AIR WAYBILL LABEL</h2><p>Receipt: <b>'+esc(receipt.receipt_no)+'</b></p><label style="display:block;margin:16px 0">Number of Cartons<input id="airwaybillCartons" type="number" min="1" max="100" value="1" style="display:block;width:100%;box-sizing:border-box;padding:12px;margin-top:7px"></label><p style="font-size:13px;color:#c9c0aa">Each carton receives one 4 × 6 inch label. The QR code opens the transfer contents and carton number.</p><p id="airwaybillError" style="color:#ff9999"></p><div style="display:flex;gap:10px;justify-content:flex-end"><button id="airwaybillClose" type="button" style="padding:11px 18px">CLOSE</button><button id="airwaybillGenerate" type="button" style="padding:11px 18px;background:#b9984d;color:#111;border:0;border-radius:6px;font-weight:bold">GENERATE & PRINT</button></div></section>';
 document.body.appendChild(modal);
 modal.querySelector('#airwaybillClose').onclick=()=>modal.remove();
 modal.addEventListener('click',e=>{if(e.target===modal)modal.remove();});
 modal.querySelector('#airwaybillGenerate').onclick=()=>{
  const count=Number(modal.querySelector('#airwaybillCartons').value),err=modal.querySelector('#airwaybillError');
  if(!Number.isInteger(count)||count<1||count>100){err.textContent='Enter carton count from 1 to 100.';return;}
  const payload={receipt_no:receipt.receipt_no,date:receipt.created_at||new Date().toISOString(),from_branch:branchName(receipt.from_branch),to_branch:branchName(receipt.to_branch),shipper:receipt.shipper||'',deliver_by:receipt.deliver_by||'',note:receipt.note||'',items:(receipt.items||[]).map(x=>({code:x.product_code,name:x.product_name,quantity:Number(x.quantity)}))};
  const data=btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const printWin=window.open('','_blank');
  if(!printWin){err.textContent='Allow pop-ups for this website, then try again.';return;}
  const labels=Array.from({length:count},(_,i)=>{const carton=String(i+1).padStart(3,'0')+'/'+String(count).padStart(3,'0');const url='https://sop-890.github.io/Super-oud-inventory/transfer-label.html?data='+encodeURIComponent(data)+'&carton='+encodeURIComponent(carton);const rows=payload.items.map(x=>'<tr><td>'+esc(x.code)+'</td><td>'+esc(x.name)+'</td><td>'+x.quantity.toLocaleString()+'</td></tr>').join('');return '<article class="label"><header><div class="brand">SUPER OUD<br>PERFUME</div><div class="label-title">INTERNAL TRANSFER / AIR WAYBILL<br><small>(OWN BRANCH / EXHIBITION)</small></div></header><div class="notice">INTERNAL LOGISTICS LABEL | NOT FOR EXTERNAL SHIPPING</div><table class="meta"><tr><th>FROM BRANCH</th><td>'+esc(payload.from_branch)+'</td></tr><tr><th>TO BRANCH</th><td>'+esc(payload.to_branch)+'</td></tr><tr><th>TRANSFER DATE</th><td>'+new Date(payload.date).toLocaleDateString('en-GB')+'</td></tr><tr><th>INTERNAL AWB NO.</th><td>'+esc(payload.receipt_no)+'</td></tr><tr><th>CARTON NO.</th><td>'+carton+'</td></tr><tr><th>ITEMS INSIDE</th><td>'+payload.items.length+' product types</td></tr><tr><th>QUANTITY</th><td>'+payload.items.reduce((s,x)=>s+x.quantity,0).toLocaleString()+' PCS (TRANSFER TOTAL)</td></tr></table><div class="contents"><b>TRANSFER CONTENTS</b><table><thead><tr><th>CODE</th><th>ITEM NAME</th><th>QTY</th></tr></thead><tbody>'+rows+'</tbody></table></div><div class="scan"><div class="qr" id="qr'+i+'"></div><div class="scantext"><b>SCAN TO VIEW CONTENTS DETAILS</b><br>'+esc(payload.receipt_no)+'<br><small>Carton '+carton+'</small><br><svg id="bar'+i+'" style="width:170px;height:34px"></svg></div></div><footer><span>REMARKS / HANDLE WITH CARE</span><span>SUPER OUD PERFUME · UAE</span></footer></article>';}).join('');
  printWin.document.open();printWin.document.write('<!doctype html><html><head><meta charset="utf-8"><title>Air Waybill Labels</title><script src="https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js"><\/script><script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script><style>@page{size:4in 6in;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;font-family:Arial,sans-serif;color:#111}.label{width:4in;height:6in;padding:.12in .14in;page-break-after:always;break-after:page;overflow:hidden;display:flex;flex-direction:column}.label:last-child{page-break-after:auto;break-after:auto}header{height:.66in;display:flex;background:#111;color:#fff;border:2px solid #111}.brand{width:45%;font-weight:800;font-size:18px;padding:8px;display:flex;align-items:center}.label-title{width:55%;font-size:13px;font-weight:800;text-align:center;display:flex;flex-direction:column;justify-content:center;padding:4px}.label-title small{font-size:10px}.notice{text-align:center;font-size:7px;font-weight:bold;letter-spacing:.4px;padding:3px;border-bottom:1px solid #111}.meta{border-collapse:collapse;width:100%;margin-top:5px}.meta th,.meta td{border:1px solid #111;padding:4px 5px;font-size:9px;text-align:left}.meta th{width:39%;background:#111;color:#fff;font-size:8px}.contents{margin-top:6px;flex:1;min-height:0;overflow:hidden;font-size:9px}.contents>b{display:block;background:#eee;padding:4px}.contents table{width:100%;border-collapse:collapse}.contents th,.contents td{border:1px solid #777;padding:3px;font-size:8px;text-align:left}.contents th{background:#ddd}.contents td:last-child,.contents th:last-child{text-align:center;width:13%}.scan{height:.82in;display:flex;align-items:center;justify-content:center;gap:12px;border-top:1px solid #777;margin-top:5px}.qr{width:76px;height:76px}.scantext svg{max-width:170px;height:34px}.qr img,.qr canvas{width:76px!important;height:76px!important}.scantext{font-size:9px;text-align:center;line-height:1.5}.scantext b{font-size:10px}footer{border:1px solid #111;display:flex;justify-content:space-between;padding:5px;font-size:7px;font-weight:bold;margin-top:5px}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body>'+labels+'<script>window.onload=function(){const d='+JSON.stringify(data)+';const base="https://sop-890.github.io/Super-oud-inventory/transfer-label.html?data="+encodeURIComponent(d);'+Array.from({length:count},(_,i)=>'new QRCode(document.getElementById("qr'+i+'"),{text:base+"&carton="+encodeURIComponent("'+String(i+1).padStart(3,'0')+'/'+String(count).padStart(3,'0')+'"),width:76,height:76});').join('')+'Array.from({length:count},(_,i)=>{if(window.JsBarcode)JsBarcode("#bar"+i,payload.receipt_no,{format:"CODE128",displayValue:false,height:28,margin:0});});setTimeout(()=>window.print(),1100)};<\\/script></body></html>');
  printWin.document.close();modal.remove();
 };
}

function showReceipt(receipt){
 currentReceiptForLabel=receipt;
 const when=new Date(receipt.created_at||Date.now()),lines=receipt.items||[];
 const dateText=[String(when.getDate()).padStart(2,'0'),String(when.getMonth()+1).padStart(2,'0'),when.getFullYear()].join('-');
 const total=lines.reduce((sum,x)=>sum+Number(x.quantity),0);
 const pages=[];
 for(let offset=0;offset<lines.length;offset+=20)pages.push(lines.slice(offset,offset+20));
 if(!pages.length)pages.push([]);
 const transferNo=receipt.receipt_no||receipt.transfer_no||('BTR-'+String(receipt.id).padStart(6,'0'));
 $('receiptPaper').innerHTML=pages.map((page,pageIndex)=>{
  const body=page.map((item,index)=>'<tr><td>'+(pageIndex*20+index+1)+'</td><td>'+esc(item.product_code)+'</td><td>'+esc(item.product_name)+'</td><td>'+Number(item.quantity).toLocaleString()+'</td></tr>').join('');
  const pageQty=page.reduce((sum,x)=>sum+Number(x.quantity),0);
  const isLast=pageIndex===pages.length-1;
  const totalBlock=isLast
   ?'<tfoot><tr><th colspan="2">TOTAL ITEMS: '+lines.length+'</th><th>TOTAL QUANTITY</th><th>'+total.toLocaleString()+' PCS</th></tr></tfoot>'
   :'<tfoot><tr><th colspan="3">PAGE '+(pageIndex+1)+' SUBTOTAL ('+page.length+' ITEMS)</th><th>'+pageQty.toLocaleString()+' PCS</th></tr></tfoot>';
  return '<section class="receipt-paper"><div class="receipt-page-inner">'
   +'<header class="receipt-head"><div><h2>SUPER OUD</h2><p>PERFUME</p></div><img src="./logo.png" alt="Super Oud logo"></header>'
   +'<h3 class="receipt-title">STOCK TRANSFER NOTE</h3>'
   +'<table class="receipt-meta"><tr><td>DATE:</td><td>'+dateText+'</td><td>FROM:</td><td>'+esc(branchName(receipt.from_branch))+'</td></tr><tr><td>TO:</td><td>'+esc(branchName(receipt.to_branch))+'</td><td>SHIPPER:</td><td>'+esc(receipt.shipper||'')+'</td></tr><tr><td>DELIVER BY:</td><td>'+esc(receipt.deliver_by||'')+'</td><td>TRANSFER NO.:</td><td>'+esc(transferNo)+'</td></tr></table>'
   +'<table class="receipt-details"><thead><tr><th style="width:8%">SL</th><th style="width:22%">CODE</th><th>ITEM NAME</th><th style="width:20%">QUANTITY</th></tr></thead><tbody>'+body+'</tbody>'+totalBlock+'</table>'
   +(isLast?'<p class="receipt-warning">Please verify all item codes and quantities upon delivery.</p><div class="receipt-signatures"><div><strong>PREPARED BY</strong>'+esc(receipt.shipper||'')+'<span>(Shipper)</span><span>Signature: __________________</span><span>Date: ______________</span></div><div><strong>DELIVERED BY</strong>'+esc(receipt.deliver_by||'')+'<span>(Deliver By)</span><span>Signature: __________________</span><span>Date: ______________</span></div><div><strong>APPROVED BY</strong>Branch Manager<span>&nbsp;</span><span>Signature: __________________</span><span>Date: ______________</span></div></div><footer class="receipt-footer">SUPER OUD PERFUME&nbsp; | &nbsp;QUALITY • TRADITION • EXCELLENCE</footer>':'<footer class="receipt-footer">SUPER OUD PERFUME&nbsp; | &nbsp;STOCK TRANSFER NOTE · PAGE '+(pageIndex+1)+' OF '+pages.length+'</footer>')
   +'</div></section>';
 }).join('');
 $('receiptWrap').style.display='block';$('receiptWrap').scrollIntoView({behavior:'smooth',block:'start'});
}
async function submitTransfer(event){
 event.preventDefault();const f=event.currentTarget,from=f.elements.from.value,to=f.elements.to.value,note=f.elements.note.value.trim(),shipper=f.elements.shipper.value.trim(),deliverBy=f.elements.deliverBy.value.trim(),msg=$('transferMessage'),button=f.querySelector('button[type="submit"]');
 msg.textContent='';
 const lines=[...$('transferItems').querySelectorAll('.transfer-line')].map(line=>({code:line.querySelector('.item-code-select').value,quantity:Number(line.querySelector('.item-quantity').value)}));
 if(!from||!to||from===to){msg.textContent='Choose two different branches.';return;}
 if(!shipper||!deliverBy){msg.textContent='Enter Shipper and Deliver By names.';return;}
 if(!lines.length||lines.some(x=>!x.code||!Number.isInteger(x.quantity)||x.quantity<1)){msg.textContent='Select a product and enter a valid quantity for every row.';return;}
 if(new Set(lines.map(x=>x.code)).size!==lines.length){msg.textContent='Each product can appear only once.';return;}
 button.disabled=true;button.textContent='TRANSFERRING ITEMS...';
 try{
  const {data:receiptNo,error}=await db.rpc('create_inventory_transfer_receipt',{p_from_branch:from,p_to_branch:to,p_items:lines,p_note:note||null,p_shipper:shipper,p_deliver_by:deliverBy});
  if(error)throw error;
  const {data:updated,error:refreshError}=await db.from('inventory_branch_stock').select('product_code,branch_code,stock');if(refreshError)throw refreshError;stockRows=updated||[];
  const items=lines.map(line=>{const p=productsList.find(x=>x.code===line.code);return {product_code:line.code,product_name:p?.name||line.code,quantity:line.quantity};});
  msg.textContent='All '+lines.length+' item(s) transferred. Receipt '+receiptNo+' created.';
  $('transferItems').innerHTML='';addTransferLine();f.elements.note.value='';updateBalances();
  showReceipt({id:receiptNo,receipt_no:receiptNo,created_at:new Date().toISOString(),from_branch:from,to_branch:to,items,note,shipper,deliver_by:deliverBy});await loadHistory();
 }catch(error){msg.textContent='Transfer failed: '+(error.message||'Please try again.');}
 finally{button.disabled=false;button.textContent='CONFIRM ALL ITEMS & CREATE RECEIPT';}
}
async function cancelReceipt(receipt){
 if(!window.confirm('Cancel '+receipt.receipt_no+'? Stock will be returned to the source branch.'))return;
 try{const {error}=await db.rpc('cancel_inventory_transfer_receipt',{p_receipt_no:receipt.receipt_no});if(error)throw error;await loadHistory();window.alert('Receipt cancelled. Stock returned to source branch.');}
 catch(error){window.alert('CANCEL FAILED: '+(error.message||'Check whether the receipt-management SQL has been run in Supabase.'));}
}
function closeEditReceipt(){const modal=$('receiptEditModal');if(modal)modal.remove();}
async function editReceipt(receipt){
 closeEditReceipt();
 const modal=document.createElement('div');modal.id='receiptEditModal';
 modal.style.cssText='position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.82);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto';
 const productOptions=productsList.map(p=>'<option value="'+esc(p.code)+'">'+esc(p.code)+' — '+esc(p.name)+'</option>').join('');
 modal.innerHTML='<section style="background:#171717;color:#f7f2e6;border:1px solid #b9984d;border-radius:12px;padding:20px;width:min(900px,100%);max-height:92vh;overflow:auto"><h2 style="margin:0 0 6px;color:#d8b65d">EDIT TRANSFER RECEIPT</h2><p>'+esc(receipt.receipt_no)+' · '+esc(branchName(receipt.from_branch))+' → '+esc(branchName(receipt.to_branch))+'</p><div id="editReceiptLines"></div><button type="button" id="editAddLine" style="padding:10px 14px;margin:12px 0;background:#b9984d;color:#111;border:0;border-radius:6px;font-weight:bold">＋ ADD ITEM</button><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px"><label>Transfer Note<input id="editReceiptNote" style="display:block;width:100%;padding:10px;box-sizing:border-box" value="'+esc(receipt.note||'')+'"></label><label>Shipper<input id="editReceiptShipper" style="display:block;width:100%;padding:10px;box-sizing:border-box" value="'+esc(receipt.shipper||'')+'"></label><label>Deliver By<input id="editReceiptDeliver" style="display:block;width:100%;padding:10px;box-sizing:border-box" value="'+esc(receipt.deliver_by||'')+'"></label></div><p id="editReceiptError" style="color:#ff9999"></p><div style="display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;margin-top:14px"><button type="button" id="editReceiptClose" style="padding:11px 18px">CLOSE</button><button type="button" id="editReceiptSave" style="padding:11px 18px;background:#b9984d;color:#111;border:0;border-radius:6px;font-weight:bold">SAVE CHANGES</button></div></section>';
 document.body.appendChild(modal);
 const lines=modal.querySelector('#editReceiptLines');
 const addLine=(code='',quantity=1)=>{const row=document.createElement('div');row.className='edit-receipt-row';row.style.cssText='display:grid;grid-template-columns:minmax(180px,2fr) minmax(100px,1fr) auto;gap:9px;align-items:center;margin:8px 0';row.innerHTML='<select class="edit-item-code" style="min-width:0;padding:11px;background:#fff;color:#111"><option value="">Select item code</option>'+productOptions+'</select><input class="edit-item-qty" type="number" min="1" step="1" value="'+Number(quantity)+'" style="width:100%;box-sizing:border-box;padding:11px"><button type="button" class="edit-remove-line" style="padding:10px">REMOVE</button>';lines.appendChild(row);row.querySelector('select').value=code;};
 (receipt.items||[]).forEach(x=>addLine(x.product_code,x.quantity));
 modal.querySelector('#editAddLine').addEventListener('click',()=>addLine());
 modal.querySelector('#editReceiptClose').addEventListener('click',closeEditReceipt);
 modal.addEventListener('click',e=>{if(e.target===modal)closeEditReceipt();});
 lines.addEventListener('click',e=>{const b=e.target.closest('.edit-remove-line');if(b)b.closest('.edit-receipt-row').remove();});
 modal.querySelector('#editReceiptSave').addEventListener('click',async()=>{
  const errorBox=modal.querySelector('#editReceiptError'),save=modal.querySelector('#editReceiptSave');
  const items=[...lines.querySelectorAll('.edit-receipt-row')].map(row=>({code:row.querySelector('.edit-item-code').value,quantity:Number(row.querySelector('.edit-item-qty').value)}));
  if(!items.length){errorBox.textContent='Add at least one item. To remove the whole transfer, use CANCEL.';return;}
  if(items.some(x=>!x.code||!Number.isInteger(x.quantity)||x.quantity<1)){errorBox.textContent='Select an item and enter a whole quantity of at least 1 for every row.';return;}
  if(new Set(items.map(x=>x.code)).size!==items.length){errorBox.textContent='Duplicate item codes are not allowed. Combine quantities.';return;}
  save.disabled=true;save.textContent='SAVING...';errorBox.textContent='';
  try{const {error}=await db.rpc('edit_inventory_transfer_receipt',{p_receipt_no:receipt.receipt_no,p_items:items,p_note:modal.querySelector('#editReceiptNote').value,p_shipper:modal.querySelector('#editReceiptShipper').value,p_deliver_by:modal.querySelector('#editReceiptDeliver').value});if(error)throw error;closeEditReceipt();await loadHistory();const updated=transferHistoryGroups.find(x=>x.receipt_no===receipt.receipt_no);if(updated)showReceipt(updated);window.alert('Receipt updated successfully.');}
  catch(error){errorBox.textContent='SAVE FAILED: '+(error.message||'Check receipt-management SQL in Supabase.');}
  finally{if(save.isConnected){save.disabled=false;save.textContent='SAVE CHANGES';}}
 });
}
async function deleteReceipt(receipt){
 if(receipt.status!=='CANCELLED'){window.alert('First cancel this receipt. Only cancelled receipts can be permanently deleted.');return;}
 if(!window.confirm('PERMANENTLY DELETE '+receipt.receipt_no+'? This cannot be undone.'))return;
 try{const {error}=await db.rpc('delete_cancelled_inventory_transfer_receipt',{p_receipt_no:receipt.receipt_no});if(error)throw error;await loadHistory();window.alert('Cancelled receipt permanently deleted.');}
 catch(error){window.alert('DELETE FAILED: '+(error.message||'Check whether the receipt-management SQL has been run in Supabase.'));}
}
async function start(){
 if(!window.supabase||!window.SUPER_OUD_SUPABASE_URL||!window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY){$("loginMessage").textContent="Supabase configuration is missing.";return;}
 db=window.supabase.createClient(window.SUPER_OUD_SUPABASE_URL,window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY);
 const {data:{session}}=await db.auth.getSession();
 if(session){try{await checkAdmin(session.user);showApp();await loadData();}catch(e){$("loginMessage").textContent=e.message;$("loginPanel").hidden=false;}}
}
$("loginForm").addEventListener("submit",async e=>{
 e.preventDefault();const f=e.currentTarget,button=f.querySelector("button"),msg=$("loginMessage");button.disabled=true;msg.textContent="Signing in...";
 try{const {data,error}=await db.auth.signInWithPassword({email:f.elements.email.value.trim(),password:f.elements.password.value});if(error)throw error;await checkAdmin(data.user);showApp();await loadData();}
 catch(error){msg.textContent=error.message;}
 finally{button.disabled=false;}
});
$("transferForm").addEventListener("change",updateBalances);
$("transferForm").addEventListener("submit",submitTransfer);
$("addTransferItem").addEventListener("click",addTransferLine);
$("transferItems").addEventListener("click",event=>{
 const button=event.target.closest(".remove-line");if(!button)return;
 if($("transferItems").querySelectorAll(".transfer-line").length>1)button.closest(".transfer-line").remove();
 updateBalances();
});
$("printReceipt").addEventListener("click",()=>window.print());\n$("printAirwaybill").addEventListener("click",()=>{if(currentReceiptForLabel)openAirwaybillDialog(currentReceiptForLabel);});
$("hideReceipt").addEventListener("click",()=>{$("receiptWrap").style.display="none";});
$("transferSearch").addEventListener("input",renderHistory);
$("transferSearchMode").addEventListener("change",()=>{
 const mode=$("transferSearchMode").value,input=$("transferSearch");
 input.type=mode==="date"?"date":"search";
 input.placeholder=mode==="receipt"?"Enter receipt number (BTR-...)":mode==="date"?"Select transfer date":"Enter date or receipt number";
 input.value="";renderHistory();
});
$("clearTransferSearch").addEventListener("click",()=>{$("transferSearch").value="";renderHistory();});
$("transferHistory").addEventListener("click",async event=>{
 const view=event.target.closest("[data-view-index]"),print=event.target.closest("[data-print-index]"),label=event.target.closest("[data-label-index]"),edit=event.target.closest("[data-edit-index]"),cancel=event.target.closest("[data-cancel-index]"),del=event.target.closest("[data-delete-index]");
 if(!view&&!print&&!label&&!edit&&!cancel&&!del)return;
 const button=view||print||label||edit||cancel||del;
 const receipt=transferHistoryGroups.find(g=>g.receipt_no===button.dataset.receiptNo);
 if(!receipt)return;
 if(cancel){await cancelReceipt(receipt);return;}
 if(edit){await editReceipt(receipt);return;}
 if(del){await deleteReceipt(receipt);return;}
 if(label){openAirwaybillDialog(receipt);return;}
 showReceipt(receipt);if(print)window.setTimeout(()=>window.print(),250);
});
start().catch(e=>{$("loginMessage").textContent=e.message;});
})();