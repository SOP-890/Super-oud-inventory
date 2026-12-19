(() => {
  let allProducts = Object.values(products || {});
  let activeCategory = "all";
  let publicRackNumbers = Array.from({length:10},(_,i)=>String(i+1));
  let publicRackFloors = Object.fromEntries(publicRackNumbers.map(rack=>[rack,4]));
  const $ = id => document.getElementById(id);
  const safe = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));

  let currentLanguage = localStorage.getItem("superOudPublicLanguage") || "en";
  const publicTranslations = {
    "SUPER OUD PERFUMES":"عطور سوبر عود","INVENTORY":"المخزون","Product stock details and storage locations":"تفاصيل مخزون المنتجات ومواقع التخزين",
    "Search":"بحث","TOTAL PRODUCTS":"إجمالي المنتجات","TOTAL STOCK (PCS)":"إجمالي المخزون (قطعة)","LOW / OUT OF STOCK":"مخزون منخفض / نفد المخزون",
    "EXPLORE":"استكشف","Product Categories":"فئات المنتجات","VIEW ONLY":"عرض فقط","All Products":"كل المنتجات",
    "In Stock":"متوفر في المخزون","Out of Stock":"غير متوفر","Perfume":"عطر","Body Spray":"بخاخ للجسم",
    "Room Spray":"معطر الغرف","Dukhoon":"دخون","Mattar":"مطر","Collections":"المجموعات","Gift Boxes":"علب الهدايا",
    "Storage Location":"موقع التخزين","STORAGE LOCATION":"موقع التخزين","STOCK":"المخزون","PRICE":"السعر","WAREHOUSE":"المستودع","STATUS":"الحالة",
    "ITEM CODE:":"رمز الصنف:","AVAILABLE":"متوفر","NOT AVAILABLE":"غير متوفر","Not Assigned":"غير محدد","Not set":"غير محدد",
    "SELECT RACK":"اختر الرف","Choose a rack to view its configured floors, Left and Right sides, occupied positions and available spaces.":"اختر رفاً لعرض الطوابق الأربعة والجهتين اليمنى واليسرى والأماكن المشغولة والفارغة.",
    "LEFT":"يسار","RIGHT":"يمين","FULL":"كامل","OCCUPIED":"مشغول","EMPTY":"فارغ","FLOOR":"الطابق",
    "FULL FLOOR — ENTIRE FLOOR OCCUPIED":"الطابق ممتلئ بالكامل","No item recorded here":"لا يوجد صنف مسجل هنا",
    "No matching products found.":"لم يتم العثور على منتجات.","Public Inventory · Read Only":"المخزون العام · للعرض فقط"
  };
  const publicEnglish = Object.fromEntries(Object.entries(publicTranslations).map(([en,ar])=>[ar,en]));
  function translatePublicText(value) {
    const trimmed=value.trim();
    if(!trimmed) return value;
    const dictionary=currentLanguage==="ar"?publicTranslations:publicEnglish;
    let translated=dictionary[trimmed];
    if(!translated) {
      const patterns=[
        [/^RACK (\\d+)$/i,"الرف $1"],[/^RACK (\\d+) STORAGE MAP$/i,"خريطة تخزين الرف $1"],
        [/^FLOOR (\\d+)(.*)$/i,"الطابق $1$2"],[/^(\\d+) ITEMS ASSIGNED$/i,"$1 أصناف مسجلة"],
        [/^(\\d+) ITEM ASSIGNED$/i,"$1 صنف مسجل"],[/^(\\d+) products$/i,"$1 منتجات"],
        [/^(\\d+) product$/i,"$1 منتج"],[/^(\\d+) PCS$/i,"$1 قطعة"]
      ];
      for(const [pattern,replacement] of patterns) if(pattern.test(trimmed)){translated=trimmed.replace(pattern,replacement);break;}
    }
    return translated ? value.replace(trimmed,translated) : value;
  }
  function applyPublicLanguage() {
    document.documentElement.lang=currentLanguage;
    document.documentElement.dir=currentLanguage==="ar"?"rtl":"ltr";
    document.body.dir=currentLanguage==="ar"?"rtl":"ltr";
    document.querySelectorAll("body *").forEach(el=>{
      if(el.children.length===0 && el.tagName!=="SCRIPT" && el.tagName!=="STYLE") {
        for(const node of el.childNodes) if(node.nodeType===Node.TEXT_NODE) node.nodeValue=translatePublicText(node.nodeValue);
      }
    });
    const search=$("publicSearch");
    if(search) search.placeholder=currentLanguage==="ar"?"ابحث باسم المنتج أو رمز الصنف...":"Search product name or item code...";
    $("langEnglish").classList.toggle("active",currentLanguage==="en");
    $("langArabic").classList.toggle("active",currentLanguage==="ar");
  }
  const getLocations = p => {
    if (Array.isArray(p.locations) && p.locations.length) return p.locations;
    if (p.location && (p.location.rack || p.location.floor || p.location.side)) return [p.location];
    return [];
  };
  const locationText = loc => {
    const parts = [];
    if (loc.rack) parts.push("Rack " + loc.rack);
    if (loc.floor) parts.push("Floor " + loc.floor);
    if (loc.side) parts.push(loc.side);
    if (loc.position) parts.push("Position " + loc.position);
    return parts.join(" · ") || "Not Assigned";
  };
  const categoryOf = p => {
    if (p.category) { const map={"Perfume":"perfume","Body Spray":"body-spray","Room Spray":"room-spray","Dukhoon":"dhokun","Mattar":"mattar","Collections":"collections","Gift Boxes":"gift-boxes"}; if(map[p.category]) return map[p.category]; }
    const n = String(p.name || "").toUpperCase();
    if (n.includes("ROOM SPRAY") || n.includes("ROOM SPTAY")) return "room-spray";
    if (n.includes("BODY SPRAY") || (n.includes("SPRAY") && !n.includes("ROOM"))) return "body-spray";
    if (n.includes("DHOKHUN") || n.includes("DHOOK") || n.includes("DHUK")) return "dhokun";
    if (n.includes("MATTAR")) return "mattar";
    if (n.includes("COLLECTION")) return "collections";
    if (n.includes("BOX")) return "gift-boxes";
    if (n.includes("PERFUME") || n.includes("OUD") || n.includes("MUSK") || n.includes("HINAN")) return "perfume";
    return "perfume";
  };
  const categories = [
    ["all","All Products",p=>true],
    ["in-stock","In Stock",p=>(Number(p.stock)||0)>0],
    ["out-of-stock","Out of Stock",p=>(Number(p.stock)||0)<=0],
    ["perfume","Perfume",p=>categoryOf(p)==="perfume"],
    ["body-spray","Body Spray",p=>categoryOf(p)==="body-spray"],
    ["room-spray","Room Spray",p=>categoryOf(p)==="room-spray"],
    ["dhokun","Dukhoon",p=>categoryOf(p)==="dhokun"],
    ["mattar","Mattar",p=>categoryOf(p)==="mattar"],
    ["collections","Collections",p=>categoryOf(p)==="collections"],
    ["gift-boxes","Gift Boxes",p=>categoryOf(p)==="gift-boxes"],
    ["storage-location","Storage Location",p=>getLocations(p).length>0]
  ];
  function renderCategories(){
    const target=$("publicCategories");
    target.innerHTML=categories.map(([key,label,test])=>{
      const count=allProducts.filter(test).length;
      return '<button type="button" class="public-category '+(activeCategory===key?'active':'')+'" data-category="'+key+'"><strong>'+label+'</strong><span>'+count+' items</span></button>';
    }).join("");
    applyPublicLanguage();
    target.querySelectorAll("[data-category]").forEach(button=>button.addEventListener("click",()=>{
      activeCategory=button.dataset.category;
      if(activeCategory!=="storage-location") activePublicRack="";
      renderCategories();render();
      $("publicResults").scrollIntoView({behavior:"smooth",block:"start"});
    }));
  }
  let activePublicRack = "";
  function renderPublicStorageMap(q=""){
    const rackNumbers=publicRackNumbers.slice();
    const rackItems=rackNumbers.map(rack=>({rack,items:allProducts.filter(p=>getLocations(p).some(loc=>String(loc.rack||"").trim()===rack))}));
    const rackPanel='<div class="rack-selector"><div class="rack-selector-title">SELECT RACK</div><div class="rack-grid">'+rackItems.map(({rack,items})=>'<button type="button" class="rack-button '+(activePublicRack===rack?'active':'')+'" data-public-rack="'+rack+'"><strong>RACK '+rack+'</strong><span>'+items.length+' '+(items.length===1?'ITEM':'ITEMS')+' · '+(publicRackFloors[rack]||4)+' FLOORS</span></button>').join("")+'</div></div>';
    if(!activePublicRack){
      $("publicResults").innerHTML=rackPanel+'<div class="rack-hint">Choose a rack to view its 4 floors, Left and Right sides, occupied positions and available spaces.</div>';
      applyPublicLanguage();
    } else {
      const floorCount=Number(publicRackFloors[activePublicRack]||4);
      const floors=Array.from({length:floorCount},(_,i)=>floorCount-i);
      const entriesFor=(floor,side)=>{
        const entries=[];
        allProducts.forEach(product=>getLocations(product).forEach(loc=>{
          if(String(loc.rack||"").trim()!==activePublicRack||String(loc.floor||"").trim()!==String(floor))return;
          const raw=String(loc.side||"").toLowerCase();
          if(side==="Full" ? (raw==="full"||raw==="all") : (raw!=="full"&&raw!=="all"&&raw.includes(side.toLowerCase()))) entries.push({product,loc});
        }));
        return entries.filter((e,i,arr)=>arr.findIndex(x=>x.product.code===e.product.code&&x.loc===e.loc)===i);
      };
      const slot=e=>'<div class="rack-slot-item"><strong>'+safe(e.product.name)+'</strong><small>'+safe(e.product.code)+' · '+safe(e.loc.side||"")+(e.loc.position?' '+safe(e.loc.position):'')+'</small></div>';
      const map=floors.map(floor=>{
        const full=entriesFor(floor,"Full");
        const sideHtml=side=>{const entries=entriesFor(floor,side);return '<div class="rack-side '+(entries.length?'occupied':'empty')+'"><div class="rack-side-heading"><strong>'+side.toUpperCase()+'</strong><span>'+(entries.length?'OCCUPIED':'EMPTY')+'</span></div>'+(entries.length?entries.map(slot).join(""):'<p class="empty-place">No item recorded here</p>')+'</div>';};
        return '<section class="warehouse-floor"><h3>FLOOR '+floor+(floor===4?' <small>· TOP LEVEL</small>':'')+'</h3>'+(full.length?'<div class="full-floor-slot"><strong>FULL FLOOR — ENTIRE FLOOR OCCUPIED</strong>'+full.map(slot).join("")+'</div>':'<div class="rack-sides">'+sideHtml("Left")+sideHtml("Right")+'</div>')+'</section>';
      }).join("");
      $("publicResults").innerHTML=rackPanel+'<div class="warehouse-map">'+map+'</div>';
      applyPublicLanguage();
    }
    $("publicResults").querySelectorAll("[data-public-rack]").forEach(btn=>btn.addEventListener("click",()=>{activePublicRack=btn.dataset.publicRack;renderPublicStorageMap(q);}));
  }
  function render() {
    const q = $("publicSearch").value.trim().toLowerCase();
    const selected=categories.find(c=>c[0]===activeCategory);
    const filtered = allProducts.filter(p => selected[2](p) && (!q || String(p.code).toLowerCase().includes(q) || String(p.name).toLowerCase().includes(q)));
    $("publicProducts").textContent = allProducts.length.toLocaleString();
    $("publicStock").textContent = allProducts.reduce((sum,p)=>sum + Math.max(0,Number(p.stock)||0),0).toLocaleString();
    $("publicLow").textContent = allProducts.filter(p => (Number(p.stock)||0) <= 10).length.toLocaleString();
    $("publicCount").textContent = activeCategory==="storage-location" ? (activePublicRack ? "Rack "+activePublicRack+" · "+(publicRackFloors[activePublicRack]||4)+" floors" : publicRackNumbers.length+" racks") : filtered.length + " products";
    $("publicHeading").textContent = selected[1];
    if(activeCategory==="storage-location"){renderPublicStorageMap(q);return;}
    $("publicResults").innerHTML = filtered.length ? filtered.map(p => {
      const stock = Number(p.stock)||0;
      const stockClass = stock <= 0 ? "out" : stock <= 10 ? "low" : "";
      const locs = getLocations(p);
      const locationsHTML = locs.length
        ? locs.map(loc => '<div class="public-location">'+safe(locationText(loc))+'</div>').join("")
        : '<div class="public-location none">Not Assigned</div>';
      const photo = p.image_url ? '<img class="public-product-photo" src="'+safe(p.image_url)+'" alt="'+safe(p.name)+'" loading="lazy">' : '<img class="public-product-photo" src="'+encodeURIComponent(p.code)+'.jpg" alt="'+safe(p.name)+'" loading="lazy" onerror="if(!this.dataset.png){this.dataset.png=\'1\';this.src=\''+encodeURIComponent(p.code)+'.png\';}else if(!this.dataset.webp){this.dataset.webp=\'1\';this.src=\''+encodeURIComponent(p.code)+'.webp\';}else{this.style.display=\'none\';}">';
      return '<article class="public-product">'+photo+'<h3>'+safe(p.name)+'</h3><div class="public-code">ITEM CODE: '+safe(p.code)+'</div><div class="public-details"><div class="public-detail"><small>STOCK</small><strong class="public-stock '+stockClass+'">'+stock.toLocaleString()+' PCS</strong></div><div class="public-detail"><small>PRICE</small><strong>'+safe(p.price||"Not set")+'</strong></div><div class="public-detail"><small>WAREHOUSE</small><strong>'+safe(p.warehouse||"MAIN BRANCH")+'</strong></div><div class="public-detail"><small>STATUS</small><strong>'+safe(p.status|| (stock>0?"AVAILABLE":"NOT AVAILABLE"))+'</strong></div></div><div class="public-locations"><h4>STORAGE LOCATION</h4>'+locationsHTML+'</div></article>';
    }).join("") : '<div class="empty-state">No matching products found.</div>';
    applyPublicLanguage();
  }
  $("publicSearchButton").addEventListener("click",render);
  $("publicSearch").addEventListener("input",render);
  $("langEnglish").addEventListener("click",()=>setLanguage("en"));
  $("langArabic").addEventListener("click",()=>setLanguage("ar"));
  function setLanguage(lang){
    currentLanguage=lang;localStorage.setItem("superOudPublicLanguage",lang);
    renderCategories();render();applyPublicLanguage();
  }
  async function loadSharedInventory() {
    try {
      if (!window.supabase || !window.SUPER_OUD_SUPABASE_URL || !window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY) return;
      const client = window.supabase.createClient(window.SUPER_OUD_SUPABASE_URL, window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY);
      const { data, error } = await client.from("inventory_products").select("*").order("code");
      if (error) throw error;
      const {data:racks}=await client.from("inventory_racks").select("rack_number,floors_count").order("rack_number");
      if(Array.isArray(racks)&&racks.length) {
        racks.length ? publicRackNumbers=racks.map(row=>String(row.rack_number)).sort((a,b)=>Number(a)-Number(b)) : publicRackNumbers=[];
        publicRackFloors=Object.fromEntries(publicRackNumbers.map(rack=>[rack,4]));
        racks.forEach(row=>publicRackFloors[String(row.rack_number)]=Number(row.floors_count)||4);
      }
      if (Array.isArray(data) && data.length) {
        allProducts = data.map(row => ({
          code: row.code, name: row.name, stock: row.stock, price: row.price,
          warehouse: row.warehouse, status: row.status, category: row.category || null, image_url: row.image_url || null, locations: row.locations || []
        }));
        renderCategories();render();
      }
    } catch (error) {
      console.error("Shared inventory could not be loaded; showing published catalogue.", error);
    }
  }
  renderCategories();render();applyPublicLanguage();
  loadSharedInventory();
})();