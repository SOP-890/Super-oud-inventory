(() => {
  let allProducts = Object.values(products || {});
  const $ = id => document.getElementById(id);
  const safe = value => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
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
  function render() {
    const q = $("publicSearch").value.trim().toLowerCase();
    const filtered = allProducts.filter(p => !q || String(p.code).toLowerCase().includes(q) || String(p.name).toLowerCase().includes(q));
    $("publicProducts").textContent = allProducts.length.toLocaleString();
    $("publicStock").textContent = allProducts.reduce((sum,p)=>sum + Math.max(0,Number(p.stock)||0),0).toLocaleString();
    $("publicLow").textContent = allProducts.filter(p => (Number(p.stock)||0) <= 10).length.toLocaleString();
    $("publicCount").textContent = filtered.length + " products";
    $("publicHeading").textContent = q ? "Search Results" : "All Products";
    $("publicResults").innerHTML = filtered.length ? filtered.map(p => {
      const stock = Number(p.stock)||0;
      const stockClass = stock <= 0 ? "out" : stock <= 10 ? "low" : "";
      const locs = getLocations(p);
      const locationsHTML = locs.length
        ? locs.map(loc => '<div class="public-location">'+safe(locationText(loc))+'</div>').join("")
        : '<div class="public-location none">Not Assigned</div>';
      return '<article class="public-product"><h3>'+safe(p.name)+'</h3><div class="public-code">ITEM CODE: '+safe(p.code)+'</div><div class="public-details"><div class="public-detail"><small>STOCK</small><strong class="public-stock '+stockClass+'">'+stock.toLocaleString()+' PCS</strong></div><div class="public-detail"><small>PRICE</small><strong>'+safe(p.price||"Not set")+'</strong></div><div class="public-detail"><small>WAREHOUSE</small><strong>'+safe(p.warehouse||"MAIN BRANCH")+'</strong></div><div class="public-detail"><small>STATUS</small><strong>'+safe(p.status|| (stock>0?"AVAILABLE":"NOT AVAILABLE"))+'</strong></div></div><div class="public-locations"><h4>STORAGE LOCATION</h4>'+locationsHTML+'</div></article>';
    }).join("") : '<div class="empty-state">No matching products found.</div>';
  }
  $("publicSearchButton").addEventListener("click",render);
  $("publicSearch").addEventListener("input",render);
  $("langEnglish").addEventListener("click",()=>setLanguage("en"));
  $("langArabic").addEventListener("click",()=>setLanguage("ar"));
  function setLanguage(lang){
    document.documentElement.lang=lang;document.documentElement.dir=lang==="ar"?"rtl":"ltr";
    $("langEnglish").classList.toggle("active",lang==="en");$("langArabic").classList.toggle("active",lang==="ar");
    $("publicSearch").placeholder=lang==="ar"?"ابحث باسم المنتج أو رمز الصنف...":"Search product name or item code...";
    render();
  }
  async function loadSharedInventory() {
    try {
      if (!window.supabase || !window.SUPER_OUD_SUPABASE_URL || !window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY) return;
      const client = window.supabase.createClient(window.SUPER_OUD_SUPABASE_URL, window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY);
      const { data, error } = await client.from("inventory_products").select("*").order("code");
      if (error) throw error;
      if (Array.isArray(data) && data.length) {
        allProducts = data.map(row => ({
          code: row.code, name: row.name, stock: row.stock, price: row.price,
          warehouse: row.warehouse, status: row.status, locations: row.locations || []
        }));
        render();
      }
    } catch (error) {
      console.error("Shared inventory could not be loaded; showing published catalogue.", error);
    }
  }
  render();
  loadSharedInventory();
})();