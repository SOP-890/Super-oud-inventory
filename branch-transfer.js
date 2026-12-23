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
let transferHistoryGroups=[];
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
 holder.innerHTML=groups.length?'<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;color:inherit"><thead><tr><th>Receipt No.</th><th>Route</th><th>Items / Qty</th><th>Date</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+groups.map((g,index)=>'<tr style="border-top:1px solid #51452a"><td>'+esc(g.receipt_no)+'</td><td>'+esc(branchName(g.from_branch))+' to '+esc(branchName(g.to_branch))+'</td><td>'+g.items.length+' / '+g.items.reduce((sum,x)=>sum+Number(x.quantity),0)+' PCS</td><td>'+new Date(g.created_at).toLocaleString()+'</td><td>'+esc(g.status||'COMPLETED')+'</td><td><button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-view-index="'+index+'">👁 VIEW</button> <button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-print-index="'+index+'">PRINT / PDF</button> <button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-edit-index="'+index+'" '+(g.status==='CANCELLED'?'disabled':'')+'>EDIT</button> <button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-cancel-index="'+index+'" '+(g.status==='CANCELLED'?'disabled':'')+'>CANCEL</button> <button class="history-view" data-receipt-no="'+esc(g.receipt_no)+'" data-delete-index="'+index+'" '+(g.status!=='CANCELLED'?'disabled':'')+'>DELETE</button></td></tr>').join('')+'</tbody></table></div>':'<p>No matching transfer receipts found.</p>';
}
async function loadHistory(){
 const holder=$('transferHistory');
 const {data,error}=await db.from('inventory_branch_transfers').select('id,created_at,product_code,product_name,from_branch,to_branch,quantity,note,receipt_no,shipper,deliver_by,status,cancelled_at').order('created_at',{ascending:false}).limit(500);
 if(error){holder.textContent='Could not load records: '+error.message;return;}
 transferHistoryGroups=groupTransfers(data||[]);renderHistory();
}
function showReceipt(receipt){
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
 if(!confirm('Cancel '+receipt.receipt_no+'? Stock will be returned to the source branch.'))return;
 const {error}=await db.rpc('cancel_inventory_transfer_receipt',{p_receipt_no:receipt.receipt_no});
 if(error){alert('Could not cancel: '+error.message);return;}
 await loadHistory();alert('Receipt cancelled. Stock returned to source branch.');
}
async function editReceipt(receipt){
 if(!confirm('Edit receipt '+receipt.receipt_no+'? You can add/remove items and change quantities.'))return;
 const items=receipt.items.map(x=>({code:x.product_code,quantity:Number(x.quantity)}));
 while(true){
  const list=items.map((x,i)=>(i+1)+'. '+x.code+' — '+x.quantity+' PCS').join('\n');
  const cmd=prompt('EDIT ITEMS\n'+list+'\n\nType ADD, REMOVE, QTY, or DONE');
  if(cmd===null)return;
  const action=cmd.trim().toUpperCase();
  if(action==='DONE')break;
  if(action==='ADD'){
   const code=prompt('Enter product item code');if(code===null)return;
   const product=productsList.find(p=>p.code===code.trim());if(!product){alert('Product code not found.');continue;}
   if(items.some(x=>x.code===product.code)){alert('Item already exists in this receipt.');continue;}
   const qty=Number(prompt('Quantity in PCS'));if(!Number.isInteger(qty)||qty<1){alert('Enter a valid whole quantity.');continue;}
   items.push({code:product.code,quantity:qty});
  }else if(action==='REMOVE'||action==='QTY'){
   const n=Number(prompt('Enter item line number (1-'+items.length+')'));
   if(!Number.isInteger(n)||n<1||n>items.length){alert('Invalid line number.');continue;}
   if(action==='REMOVE')items.splice(n-1,1);
   else{const qty=Number(prompt('New quantity in PCS'));if(!Number.isInteger(qty)||qty<1){alert('Enter a valid whole quantity.');continue;}items[n-1].quantity=qty;}
  }else alert('Type ADD, REMOVE, QTY, or DONE.');
 }
 if(!items.length){alert('A receipt must contain at least one item. Cancel it if all items should be removed.');return;}
 const note=prompt('Transfer note',receipt.note||'');if(note===null)return;
 const shipper=prompt('Shipper',receipt.shipper||'');if(shipper===null)return;
 const deliverBy=prompt('Deliver By',receipt.deliver_by||'');if(deliverBy===null)return;
 const {error}=await db.rpc('edit_inventory_transfer_receipt',{p_receipt_no:receipt.receipt_no,p_items:items,p_note:note,p_shipper:shipper,p_deliver_by:deliverBy});
 if(error){alert('Could not edit receipt: '+error.message);return;}
 await loadHistory();const updated=transferHistoryGroups.find(x=>x.receipt_no===receipt.receipt_no);if(updated)showReceipt(updated);alert('Receipt updated.');
}
async function deleteReceipt(receipt){
 if(receipt.status!=='CANCELLED'){alert('First cancel this receipt. Only cancelled receipts can be permanently deleted.');return;}
 if(!confirm('PERMANENTLY DELETE '+receipt.receipt_no+'? This cannot be undone.'))return;
 const {error}=await db.rpc('delete_cancelled_inventory_transfer_receipt',{p_receipt_no:receipt.receipt_no});
 if(error){alert('Could not delete receipt: '+error.message);return;}
 await loadHistory();alert('Cancelled receipt permanently deleted.');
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
$("printReceipt").addEventListener("click",()=>window.print());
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
 const view=event.target.closest("[data-view-index]"),print=event.target.closest("[data-print-index]"),edit=event.target.closest("[data-edit-index]"),cancel=event.target.closest("[data-cancel-index]"),del=event.target.closest("[data-delete-index]");
 if(!view&&!print&&!edit&&!cancel&&!del)return;
 const button=view||print||edit||cancel||del;
 const receipt=transferHistoryGroups.find(g=>g.receipt_no===button.dataset.receiptNo);
 if(!receipt)return;
 if(cancel){await cancelReceipt(receipt);return;}
 if(edit){await editReceipt(receipt);return;}
 if(del){await deleteReceipt(receipt);return;}
 showReceipt(receipt);if(print)window.setTimeout(()=>window.print(),250);
});
start().catch(e=>{$("loginMessage").textContent=e.message;});
})();