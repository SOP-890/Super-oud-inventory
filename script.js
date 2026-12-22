const categoryOrder = ["Perfume","Body Spray","Room Spray","Dukhoon","Mattar","Collections","Gift Boxes"];
const LOW_STOCK_LIMIT = 10;

const SUPER_OUD_BRANCHES = [
 {code:"0001",name:"Main Branch"},{code:"0002",name:"Al-Shamkha Mall"},
 {code:"0003",name:"Khalifa City"},{code:"0004",name:"Deer Fields Mall"},
 {code:"0005",name:"Qatar Branch"},{code:"0006",name:"Villa Baniyas"},
 {code:"0007",name:"Souk Baldiya"},{code:"0008",name:"Al-Shamkha Big Branch"},
 {code:"0009",name:"Store"},{code:"0010",name:"Kuwait Branch"},
 {code:"0011",name:"Expo"},{code:"0012",name:"Online Warehouse"}
];
let branchStockRows = [];
function branchStock(code, branchCode) {
 const row=branchStockRows.find(x=>x.product_code===code&&x.branch_code===branchCode);
 return row ? Number(row.stock)||0 : 0;
}

let activeCategory = "All";
let currentProducts = Object.values(products);
let selectedRack = null;
let warehouseRacks = Array.from({length:10},(_,i)=>String(i+1));
let warehouseRackFloors = Object.fromEntries(warehouseRacks.map(rack=>[rack,4]));
const STORAGE_KEY = "superOudWarehouseLocationsV1";
const STOCK_HISTORY_KEY = "superOudStockHistoryV1";
const STOCK_OVERRIDES_KEY = "superOudStockOverridesV1";
function readStockHistory(){try{return JSON.parse(localStorage.getItem(STOCK_HISTORY_KEY)||"[]")}catch(e){return []}}
function readStockOverrides(){try{return JSON.parse(localStorage.getItem(STOCK_OVERRIDES_KEY)||"{}")}catch(e){return {}}}
function applySavedStock(){const saved=readStockOverrides();currentProducts.forEach(p=>{if(Object.prototype.hasOwnProperty.call(saved,p.code))p.stock=saved[p.code]})}
applySavedStock();

function readSavedLocations() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
    catch (error) { return {}; }
}
function writeSavedLocations(data) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}
function getProductLocations(product) {
    const saved = readSavedLocations();
    if (Object.prototype.hasOwnProperty.call(saved, product.code)) return saved[product.code];
    if (Array.isArray(product.locations)) return product.locations;
    if (product.location && (product.location.floor || product.location.side || product.location.rack)) return [product.location];
    return [];
}
function setProductLocations(code, locations) {
    const saved = readSavedLocations();
    saved[code] = locations;
    writeSavedLocations(saved);
    const product = currentProducts.find(p => p.code === code);
    if (product) { product.locations = locations; delete product.location; syncProductToDatabase(product); }
}


async function exportInventoryToExcel() {
    const button = document.getElementById("exportExcelButton");
    const originalText = button ? button.textContent : "EXPORT EXCEL";
    if (button) { button.disabled = true; button.textContent = "PREPARING EXCEL..."; }
    try {
        const date = new Date().toISOString().slice(0,10);
        const locationsFor = product => {
            const locations = getProductLocations(product);
            return locations.length
                ? locations.map(loc => `Rack ${loc.rack || "-"} / Floor ${loc.floor || "-"} / ${loc.side || "-"}${loc.position ? " " + loc.position : ""}`).join(" | ")
                : "Not Assigned";
        };
        const locationRows = [];
        currentProducts.forEach(product => {
            const locations = getProductLocations(product);
            if (!locations.length) locationRows.push({"Item Code":product.code||"","Product Name":product.name||"","Rack":"","Floor":"","Side":"","Position":"","Location Status":"Not Assigned"});
            else locations.forEach(loc => locationRows.push({"Item Code":product.code||"","Product Name":product.name||"","Rack":loc.rack||"","Floor":loc.floor||"","Side":loc.side||"","Position":loc.position||"","Location Status":["full","all"].includes(String(loc.side||"").toLowerCase())?"Full Floor":"Assigned"}));
        });
        const historyRows = readStockHistory().map(e=>({"Date & Time":e.date,"Item Code":e.code,"Product Name":e.name,"Previous Stock":e.oldStock,"New Stock":e.newStock,"Change":e.change,"Reason":e.reason}));
        if (window.ExcelJS) {
            const workbook = new ExcelJS.Workbook();
            const sheet = workbook.addWorksheet("Inventory");
            sheet.columns = [
                {header:"Product Photo",key:"photo",width:18},
                {header:"Item Code",key:"code",width:16},
                {header:"Product Name",key:"name",width:34},
                {header:"Stock (PCS)",key:"stock",width:14},
                {header:"Price",key:"price",width:14},
                {header:"Warehouse",key:"warehouse",width:20},
                {header:"Status",key:"status",width:16},
                {header:"Category",key:"category",width:18},
                {header:"Storage Location",key:"location",width:48},
                {header:"Image URL",key:"imageUrl",width:45}
            ];
            sheet.getRow(1).font = {bold:true,color:{argb:"FFFFFFFF"}};
            sheet.getRow(1).fill = {type:"pattern",pattern:"solid",fgColor:{argb:"FF49351F"}};
            for (const product of currentProducts) {
                const row = sheet.addRow({
                    code:product.code||"", name:product.name||"", stock:Number(product.stock)||0,
                    price:product.price||"", warehouse:product.warehouse||"", status:product.status||"",
                    category:getCategory(product), location:locationsFor(product), imageUrl:product.image_url||""
                });
                row.height = 76;
                const imageSources = product.image_url ? [product.image_url] : imageCandidates(product.code||"");
                for (const src of imageSources) {
                    try {
                        const response = await fetch(src);
                        if (!response.ok) continue;
                        const blob = await response.blob();
                        if (!/^image\/(png|jpeg|jpg)$/i.test(blob.type)) continue;
                        const dataUrl = await new Promise((resolve,reject)=>{
                            const reader = new FileReader();
                            reader.onload = () => resolve(reader.result);
                            reader.onerror = reject;
                            reader.readAsDataURL(blob);
                        });
                        const extension = blob.type.toLowerCase().includes("png") ? "png" : "jpeg";
                        const imageId = workbook.addImage({base64:dataUrl,extension});
                        sheet.addImage(imageId,{tl:{col:0,row:row.number-1},br:{col:1,row:row.number},editAs:"oneCell"});
                        break;
                    } catch (imageError) { /* keep the product row even if an image cannot be fetched */ }
                }
            }
            const addTableSheet = (name, data, headers, widths) => {
                const ws = workbook.addWorksheet(name);
                ws.addRow(headers);
                ws.getRow(1).font = {bold:true,color:{argb:"FFFFFFFF"}};
                ws.getRow(1).fill = {type:"pattern",pattern:"solid",fgColor:{argb:"FF49351F"}};
                data.forEach(item => ws.addRow(headers.map(header=>item[header]??"")));
                ws.columns = headers.map((header,i)=>({header,width:widths[i]||18}));
                ws.views = [{state:"frozen",ySplit:1}];
                return ws;
            };
            sheet.views = [{state:"frozen",ySplit:1}];
            addTableSheet("Storage Locations",locationRows,["Item Code","Product Name","Rack","Floor","Side","Position","Location Status"],[16,34,10,10,14,12,18]);
            addTableSheet("Stock History",historyRows.length?historyRows:[{"Reason":"No stock changes recorded"}],["Date & Time","Item Code","Product Name","Previous Stock","New Stock","Change","Reason"],[22,16,34,16,14,12,32]);
            const buffer = await workbook.xlsx.writeBuffer();
            const blob = new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = `Super_Oud_Inventory_${date}.xlsx`;
            link.click();
            setTimeout(()=>URL.revokeObjectURL(url),1000);
        } else if (window.XLSX) {
            const rows = currentProducts.map(p=>({"Item Code":p.code||"","Product Name":p.name||"","Stock (PCS)":Number(p.stock)||0,"Price":p.price||"","Warehouse":p.warehouse||"","Status":p.status||"","Category":getCategory(p),"Storage Location":locationsFor(p),"Image URL":p.image_url||""}));
            const wb=XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),"Inventory");
            XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(locationRows),"Storage Locations");
            XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(historyRows.length?historyRows:[{"Reason":"No stock changes recorded"}]),"Stock History");
            XLSX.writeFile(wb,`Super_Oud_Inventory_${date}.xlsx`);
            alert("ExcelJS is not available, so photos are listed as image links instead of embedded.");
        } else {
            throw new Error("Excel export library did not load. Please refresh and try again.");
        }
    } catch (error) {
        console.error("Excel export failed:",error);
        alert("Excel export failed. Please refresh the page and try again.");
    } finally {
        if (button) { button.disabled = false; button.textContent = originalText; }
    }
}
function getCategory(product) {
    const name = (product.name || "").toUpperCase();
    if (name.includes("DHOKHUN") || name.includes("DHOOKHUN") || name.includes("DOKHUN")) return "Dukhoon";
    if (name.includes("MATTAR") || name.includes("ATTAR")) return "Mattar";
    if (name.includes("ROOM SPRAY")) return "Room Spray";
    if (name.includes("BODY SPRAY") || name.includes("HAIR MIST") || name.includes("SPRAY")) return "Body Spray";
    if (name.includes("COLLECTION")) return "Collections";
    if (name.includes("BOX")) return "Gift Boxes";
    return "Perfume";
}

function imageCandidates(code) {
    return ["jpg","png","jpeg","webp"].map(ext => code + "." + ext);
}

function setProductImage(img, code, imageUrl) {
    if (imageUrl) { img.onerror = function(){ img.style.display = "none"; }; img.src = imageUrl; return; }
    const sources = imageCandidates(code);
    let i = 0;
    img.onerror = function() {
        i++;
        if (i < sources.length) img.src = sources[i];
        else img.style.display = "none";
    };
    img.src = sources[0];
}

function getFilteredProducts() {
    if (activeCategory === "In Stock") return currentProducts.filter(p => Number(p.stock) > 0);
    if (activeCategory === "Low Stock") return currentProducts.filter(p => Number(p.stock) > 0 && Number(p.stock) <= LOW_STOCK_LIMIT);
    if (activeCategory === "Out of Stock") return currentProducts.filter(p => Number(p.stock) <= 0);
    if (activeCategory === "All") return currentProducts;
    return currentProducts.filter(p => getCategory(p) === activeCategory);
}


function updateInventoryDashboard(){
 const totalProducts=currentProducts.length;
 const totalStock=currentProducts.reduce((sum,p)=>sum+Math.max(0,Number(p.stock)||0),0);
 const lowStock=currentProducts.filter(p=>Number(p.stock)>0&&Number(p.stock)<=LOW_STOCK_LIMIT).length;
 const outOfStock=currentProducts.filter(p=>Number(p.stock)<=0).length;
 const set=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=Number(value).toLocaleString();};
 set("dashTotalProducts",totalProducts);set("dashTotalStock",totalStock);set("dashLowStock",lowStock);set("dashOutStock",outOfStock);
}

function renderCategories() {
    updateInventoryDashboard();
    const holder = document.getElementById("categories");
    const counts = {};
    currentProducts.forEach(p => {
        const c = getCategory(p);
        counts[c] = (counts[c] || 0) + 1;
    });
    const inStockCount = currentProducts.filter(p => Number(p.stock) > 0).length;
    const lowStockCount = currentProducts.filter(p => Number(p.stock) > 0 && Number(p.stock) <= LOW_STOCK_LIMIT).length;
    const outOfStockCount = currentProducts.filter(p => Number(p.stock) <= 0).length;
    const available = categoryOrder.filter(c => counts[c]);
    const historyCount = readStockHistory().length;
    const locationCount = currentProducts.filter(p => {
        const list = Array.isArray(p.locations) ? p.locations : (p.location && (p.location.floor || p.location.side || p.location.rack) ? [p.location] : []);
        return list.length > 0;
    }).length;
    holder.innerHTML = `
      <button class="category-btn history-filter ${activeCategory === "Branch Transfer" ? "active" : ""}" data-category="Branch Transfer"><strong>BRANCH TRANSFER</strong><span>Move stock between 12 branches</span></button>
      <button class="category-btn history-filter ${activeCategory === "Stock History" ? "active" : ""}" data-category="Stock History"><strong>Stock In / Stock Out</strong><span>${historyCount} transactions recorded</span></button>
      <button class="category-btn location-filter ${activeCategory === "Storage Location" ? "active" : ""}" data-category="Storage Location">
        <strong>Storage Location</strong><span>${locationCount} items with locations</span>
      </button>
      <button class="category-btn ${activeCategory === "All" ? "active" : ""}" data-category="All">
        <strong>All Products</strong><span>${currentProducts.length} items</span>
      </button>
      <button class="category-btn stock-filter ${activeCategory === "In Stock" ? "active" : ""}" data-category="In Stock">
        <strong>In Stock</strong><span>${inStockCount} items</span>
      </button>
      <button class="category-btn low-filter ${activeCategory === "Low Stock" ? "active" : ""}" data-category="Low Stock">
        <strong>Low Stock</strong><span>${lowStockCount} items · 1–${LOW_STOCK_LIMIT} PCS</span>
      </button>
      <button class="category-btn out-filter ${activeCategory === "Out of Stock" ? "active" : ""}" data-category="Out of Stock">
        <strong>Out of Stock</strong><span>${outOfStockCount} items</span>
      </button>
      ${available.map(c => `
        <button class="category-btn ${activeCategory === c ? "active" : ""}" data-category="${c}">
          <strong>${c}</strong><span>${counts[c]} items</span>
        </button>`).join("")}
      ${sharedAdminUser ? `<button type="button" class="category-btn admin-tools-category" data-admin-action="add-item"><strong>＋ ADD NEW ITEM</strong><span>Create a product with photo and storage location</span></button>` : ""}
    `;
    holder.querySelectorAll(".category-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            if (btn.dataset.adminAction === "add-item") {
                const addSection = document.getElementById("addItemSection");
                if (addSection) {
                    const isHidden = addSection.style.display === "none" || getComputedStyle(addSection).display === "none";
                    addSection.style.display = isHidden ? "block" : "none";
                    if (isHidden) {
                        addSection.scrollIntoView({behavior:"smooth",block:"start"});
                        const firstField = addSection.querySelector('input[name="code"]');
                        if (firstField) firstField.focus({preventScroll:true});
                    }
                }
                return;
            }
            activeCategory = btn.dataset.category;
            if (activeCategory === "Storage Location") selectedRack = null;
            document.getElementById("search").value = "";
            renderCategories();
            renderProducts();
        });
    });
    applyLanguage();
}

function productCard(p) {
    const code = p.code;
    const stock = Number(p.stock);
    const stockText = stock <= 0 ? "Out of Stock" : stock <= LOW_STOCK_LIMIT ? `LOW STOCK · ${p.stock} PCS` : `${p.stock} PCS`;
    const stockClass = stock <= 0 ? "out" : stock <= LOW_STOCK_LIMIT ? "low" : "";
    return `
      <article class="product-card" data-code="${code}" tabindex="0" role="button" aria-label="View ${p.name}">
        <img data-product-image="${code}" alt="${p.name}" loading="lazy">
        <div class="product-info">
          <h3>${p.name}</h3>
          <p class="item-code">ITEM CODE: ${code}</p>
          <div class="product-meta"><span class="product-price">${p.price}</span><span class="stock-label ${stockClass}">${stockText}</span></div>
          <button type="button" class="edit-product-btn" data-edit-code="${code}">✎ EDIT ITEM</button>
        </div>
      </article>`;
}

function renderStorageLocations() {
    const result = document.getElementById("result");
    const title = document.getElementById("catalogueTitle");
    const count = document.getElementById("productCount");
    const rackNumbers = warehouseRacks.slice();
    const rackItems = rackNumbers.map(rack => ({
        rack,
        items: currentProducts.filter(p => getProductLocations(p).some(loc => String(loc.rack || "").trim() === rack))
    }));
    title.textContent = selectedRack ? "Rack " + selectedRack + " Storage Map" : "Warehouse Rack Map";
    const selectedFloorCount = Number(warehouseRackFloors[selectedRack] || 4);
    count.textContent = selectedRack ? selectedFloorCount + " floors · Left & Right" : rackNumbers.length + " racks";

    const rackPanel = `
      <div class="rack-selector">
        <form id="addRackForm" class="add-rack-form"><label>NEW RACK NUMBER<input name="rack" type="number" min="1" step="1" placeholder="e.g. 11" required></label><label>FLOORS<select name="floors" required><option value="4">4 Floors</option><option value="3">3 Floors</option></select></label><button type="submit" class="save-location-btn">＋ ADD NEW RACK</button></form>
        <div class="rack-selector-title">SELECT RACK</div>
        <div class="rack-grid">
          ${rackItems.map(({rack, items}) => `
            <div class="rack-admin-tile" style="display:flex;gap:6px;align-items:stretch">
              <button type="button" class="rack-button ${selectedRack === rack ? "active" : ""}" data-rack="${rack}" style="flex:1">
                <strong>RACK ${rack}</strong><span>${items.length} ${items.length === 1 ? "ITEM" : "ITEMS"} · ${warehouseRackFloors[rack] || 4} FLOORS</span>
              </button>
              <div style="display:flex;flex-direction:column;gap:4px"><select data-rack-floors="${rack}" aria-label="Floor count for rack ${rack}" style="max-width:82px"><option value="3" ${(warehouseRackFloors[rack]||4)===3?"selected":""}>3 floors</option><option value="4" ${(warehouseRackFloors[rack]||4)===4?"selected":""}>4 floors</option></select><button type="button" class="save-rack-floors-btn" data-save-rack-floors="${rack}" style="border:1px solid #8d7840;background:#302817;color:#f2d58b;border-radius:7px;padding:5px;cursor:pointer">SAVE</button><button type="button" class="remove-rack-btn" data-remove-rack="${rack}" title="Remove empty rack" style="border:1px solid #9b5548;background:#321d19;color:#ffd4c9;border-radius:7px;padding:5px;cursor:pointer">✕</button></div>
            </div>`).join("")}
        </div>
      </div>`;

    if (!selectedRack) {
        result.innerHTML = rackPanel + '<div class="rack-hint">Choose a rack to see its floors, Left and Right sides, occupied positions and available spaces.</div>';
    } else {
        const productOptions = currentProducts.map(p => `<option value="${p.code}">${p.code} — ${p.name}</option>`).join("");
        const floors = Array.from({length:selectedFloorCount},(_,i)=>selectedFloorCount-i);
        const fullFloorEntries = floor => {
            const entries = [];
            currentProducts.forEach(product => getProductLocations(product).forEach((loc, idx) => {
                const side = String(loc.side || "").toLowerCase();
                if (String(loc.rack || "").trim() === selectedRack && String(loc.floor || "").trim() === String(floor) && (side === "full" || side === "all")) entries.push({product, loc, idx});
            }));
            return entries;
        };
        const sideHtml = (floor, side) => {
            const entries = [];
            currentProducts.forEach(product => getProductLocations(product).forEach((loc, idx) => {
                if (String(loc.rack || "").trim() !== selectedRack || String(loc.floor || "").trim() !== String(floor)) return;
                const rawSide = String(loc.side || "").toLowerCase();
                if (rawSide !== "full" && rawSide !== "all" && rawSide.includes(side.toLowerCase())) entries.push({product, loc, idx});
            }));
            const unique = entries.filter((entry, i, arr) => arr.findIndex(x => x.product.code === entry.product.code && x.idx === entry.idx) === i);
            return `
              <div class="rack-side ${unique.length ? "occupied" : "empty"}">
                <div class="rack-side-heading"><strong>${side.toUpperCase()}</strong><span>${unique.length ? "OCCUPIED" : "EMPTY"}</span></div>
                ${unique.length ? unique.map(entry => `
                  <div class="rack-slot-item">
                    <strong>${entry.product.name}</strong>
                    <small>${entry.product.code} · ${side} ${entry.loc.position || "POSITION NOT SET"}</small>
                    <button type="button" class="remove-location-btn" data-code="${entry.product.code}" data-index="${entry.idx}">Remove from this place</button>
                  </div>`).join("") : '<p class="empty-place">No item recorded here</p>'}
                <div class="space-status">${unique.length ? "Another numbered position may be used if there is physical space" : "No assigned item — available to assign"}</div>
              </div>`;
        };
        const fullFloorHtml = floor => {
            const entries = fullFloorEntries(floor);
            return entries.length ? `
              <div class="full-floor-slot">
                <strong>FULL FLOOR — ENTIRE FLOOR OCCUPIED</strong>
                ${entries.map(entry => `<div class="rack-slot-item"><strong>${entry.product.name}</strong><small>${entry.product.code} · FULL FLOOR</small><button type="button" class="remove-location-btn" data-code="${entry.product.code}" data-index="${entry.idx}">Remove from this place</button></div>`).join("")}
              </div>` : "";
        };
        const mapHtml = `
          <div class="warehouse-map">
            ${floors.map(floor => `
              <section class="warehouse-floor">
                <h3>FLOOR ${floor}${floor === 4 ? ' <small>· TOP LEVEL</small>' : ''}</h3>
                ${fullFloorEntries(floor).length ? fullFloorHtml(floor) : `<div class="rack-sides">${sideHtml(floor,"Left")}${sideHtml(floor,"Right")}</div>`}
              </section>`).join("")}
          </div>`;
        const addForm = `
          <form id="addLocationForm" class="add-location-form">
            <h3>ADD ITEM TO RACK ${selectedRack}</h3>
            <label>Item<select name="code" required><option value="">Select item</option>${productOptions}</select></label>
            <div class="location-form-grid">
              <label>Floor<select name="floor" required><option value="">Select floor</option>${Array.from({length:selectedFloorCount},(_,i)=>`<option>${i+1}</option>`).join("")}</select></label>
              <label>Storage Type<select name="storageType" required><option value="Side" selected>One Side only</option><option value="Full">Full Floor (one item fills whole floor)</option></select></label>
              <label class="side-field">Side<select name="side"><option value="Left">Left</option><option value="Right">Right</option></select></label>
              <label class="position-field">Position<input name="position" type="number" min="1" step="1" placeholder="e.g. 1 or 2"></label>
            </div>
            <button type="submit" class="save-location-btn">SAVE LOCATION</button>
            <p class="storage-save-note">Saved in this browser on this device only. For shared saving across devices, a secure online database connection is required.</p>
          </form>`;
        result.innerHTML = rackPanel + mapHtml + addForm;
        const form = document.getElementById("addLocationForm");
        const storageTypeSelect = form.elements.storageType;
        const sideField = form.querySelector(".side-field");
        const positionField = form.querySelector(".position-field");
        const updateStorageTypeFields = () => {
            const sideMode = storageTypeSelect.value === "Side";
            sideField.hidden = !sideMode;
            positionField.hidden = !sideMode;
            form.elements.side.required = sideMode;
            form.elements.position.required = sideMode;
        };
        storageTypeSelect.addEventListener("change", updateStorageTypeFields);
        updateStorageTypeFields();
        form.addEventListener("submit", event => {
            event.preventDefault();
            const code = form.elements.code.value;
            const floor = form.elements.floor.value;
            const storageType = form.elements.storageType.value;
            const side = storageType === "Full" ? "Full" : form.elements.side.value;
            const position = storageType === "Full" ? "" : form.elements.position.value.trim();
            const product = currentProducts.find(p => p.code === code);
            if (!product) return;
            if (storageType === "Side" && !position) { alert("Please enter the position number, e.g. 1 or 2."); return; }
            const locations = getProductLocations(product).slice();
            const floorLocations = currentProducts.flatMap(p => getProductLocations(p).map(loc => ({p,loc}))).filter(x => String(x.loc.rack) === selectedRack && String(x.loc.floor) === floor);
            const floorIsFull = floorLocations.some(x => ["full", "all"].includes(String(x.loc.side || "").toLowerCase()));
            if (floorIsFull) { alert("This floor is already FULL. Remove its full-floor item before adding anything else."); return; }
            if (storageType === "Full" && floorLocations.length) { alert("This floor already has item locations. Choose an empty floor or remove those locations first."); return; }
            const duplicate = locations.some(loc => String(loc.rack) === selectedRack && String(loc.floor) === floor && String(loc.side).toLowerCase() === side.toLowerCase() && String(loc.position || "") === position);
            if (duplicate) { alert("This exact position is already assigned to this item."); return; }
            const occupied = storageType === "Side" && currentProducts.some(p => getProductLocations(p).some(loc =>
                String(loc.rack) === selectedRack && String(loc.floor) === floor &&
                String(loc.side).toLowerCase() === side.toLowerCase() &&
                String(loc.position || "") === position
            ));
            if (occupied) { alert("This position is already assigned. Choose another position."); return; }
            locations.push({floor, side, position, rack: selectedRack});
            setProductLocations(code, locations);
            renderStorageLocations();
        });
        result.querySelectorAll(".remove-location-btn").forEach(button => {
            button.addEventListener("click", () => {
                const product = currentProducts.find(p => p.code === button.dataset.code);
                if (!product || !confirm("Remove this item's location?")) return;
                const locations = getProductLocations(product).slice();
                locations.splice(Number(button.dataset.index), 1);
                setProductLocations(product.code, locations);
                renderStorageLocations();
            });
        });
    }
    const addRackForm=document.getElementById("addRackForm");
    if(addRackForm)addRackForm.addEventListener("submit",async event=>{
        event.preventDefault();
        const rack=String(Number(addRackForm.elements.rack.value));
        if(warehouseRacks.includes(rack)){alert("This rack already exists.");return;}
        if(!sharedDb||!sharedAdminUser){alert("Admin sign-in required.");return;}
        const floors=Number(addRackForm.elements.floors.value)||4;
        const {error}=await sharedDb.from("inventory_racks").insert({rack_number:Number(rack),floors_count:floors});
        if(error){alert("Could not add rack: "+error.message);return;}
        warehouseRacks.push(rack);warehouseRacks.sort((a,b)=>Number(a)-Number(b));warehouseRackFloors[rack]=floors;selectedRack=rack;renderStorageLocations();
    });
    result.querySelectorAll("[data-save-rack-floors]").forEach(button=>button.addEventListener("click",async()=>{
        const rack=button.dataset.saveRackFloors;
        const select=result.querySelector('[data-rack-floors="'+rack+'"]');
        const floors=Number(select.value);
        const hasHigherFloor=currentProducts.some(p=>getProductLocations(p).some(loc=>String(loc.rack||"").trim()===rack&&Number(loc.floor)>floors));
        if(hasHigherFloor){alert("This rack still has item locations above Floor "+floors+". Move or remove those locations before reducing its floors.");return;}
        if(!sharedDb||!sharedAdminUser){alert("Admin sign-in required.");return;}
        const {error}=await sharedDb.from("inventory_racks").update({floors_count:floors}).eq("rack_number",Number(rack));
        if(error){alert("Could not update rack floors: "+error.message);return;}
        warehouseRackFloors[rack]=floors;
        renderStorageLocations();
    }));
    const removeRackButtons=result.querySelectorAll("[data-remove-rack]");
    removeRackButtons.forEach(button=>button.addEventListener("click",async()=>{
        const rack=button.dataset.removeRack;
        const assigned=currentProducts.some(p=>getProductLocations(p).some(loc=>String(loc.rack||"").trim()===rack));
        if(assigned){alert("This rack still has item locations. Move or remove every item location from this rack first.");return;}
        if(!sharedDb||!sharedAdminUser){alert("Admin sign-in required.");return;}
        if(!confirm("Remove Rack "+rack+"? This only removes the empty rack from the rack list."))return;
        const {error}=await sharedDb.from("inventory_racks").delete().eq("rack_number",Number(rack));
        if(error){alert("Could not remove rack: "+error.message);return;}
        warehouseRacks=warehouseRacks.filter(x=>x!==rack);delete warehouseRackFloors[rack];
        if(selectedRack===rack)selectedRack=null;
        renderStorageLocations();
    }));
    applyLanguage();
    result.querySelectorAll(".rack-button").forEach(button => {
        button.addEventListener("click", () => {
            selectedRack = button.dataset.rack;
            renderStorageLocations();
        });
    });
}


function renderStockHistory(){
 const result=document.getElementById("result"),title=document.getElementById("catalogueTitle"),count=document.getElementById("productCount");
 title.textContent="Stock In / Stock Out";const history=readStockHistory();count.textContent=history.length+" transactions";
 const options=currentProducts.slice().sort((a,b)=>String(a.code).localeCompare(String(b.code))).map(p=>`<option value="${p.code}">${p.code} — ${p.name}</option>`).join("");
 result.innerHTML=`<section class="stock-history-panel"><h3>RECORD STOCK MOVEMENT</h3><p class="stock-history-note">Choose Stock In to add received items or Stock Out to record items leaving the warehouse. The system will calculate the new stock automatically.</p>
 <form id="stockChangeForm" class="stock-change-form">
 <label>Item<select name="code" required><option value="">Select item</option>${options}</select></label>
 <label>Branch<select name="branch" required>${SUPER_OUD_BRANCHES.map(b=>'<option value="'+b.code+'">'+b.code+' — '+b.name+'</option>').join("")}</select></label>
 <label>Movement Type<select name="movement" required><option value="in">Stock In (+)</option><option value="out">Stock Out (−)</option></select></label>
 <div class="stock-current-box"><span>Selected Branch Stock</span><strong id="currentStockValue">—</strong></div>
 <label>Quantity (PCS)<input name="quantity" type="number" min="1" step="1" required placeholder="Enter quantity"></label>
 <div class="stock-current-box"><span>Total Stock After Movement (All Branches)</span><strong id="newStockValue">—</strong></div>
 <label>Reason<select name="reason" required><option value="">Select reason</option><option>New Stock Received</option><option>Sales / Order</option><option>Customer Return</option><option>Damage / Loss</option><option>Warehouse Use</option><option>Other</option></select></label>
 <button type="submit" class="save-stock-btn">SAVE STOCK MOVEMENT</button></form></section>
 <section class="stock-history-list"><div class="stock-history-list-heading"><h3>STOCK MOVEMENT RECORDS</h3><span>${history.length} records</span></div>
 ${history.length?history.slice().reverse().map(e=>`<article class="stock-history-entry"><div class="stock-history-entry-top"><strong>${e.name}</strong><span>${e.code}</span></div><div class="stock-history-values"><span>OLD: <b>${e.oldStock} PCS</b></span><span>NEW: <b>${e.newStock} PCS</b></span><span class="${e.change>=0?"stock-increase":"stock-decrease"}">${e.change>0?"+":""}${e.change} PCS</span></div><div class="stock-history-meta">${e.reason} · ${e.date}</div></article>`).join(""):'<div class="empty-state">No stock movements recorded yet.</div>'}</section>`;
 const form=document.getElementById("stockChangeForm"),current=document.getElementById("currentStockValue"),next=document.getElementById("newStockValue"),quantity=form.elements.quantity;
 const update=()=>{const p=currentProducts.find(x=>x.code===form.elements.code.value),qty=Number(quantity.value),movement=form.elements.movement.value,branch=form.elements.branch.value;const old=p?Number(p.stock)||0:0,branchOld=p?branchStock(p.code,branch):0;current.textContent=p?branchOld+" PCS":"—";next.textContent=p&&Number.isInteger(qty)&&qty>0?(movement==="in"?old+qty:old-qty)+" PCS":"—";next.style.color=p&&Number.isInteger(qty)&&qty>0&&movement==="out"&&qty>branchOld?"#ffaaa0":"#9fe0a6"};
 form.elements.code.addEventListener("change",update);form.elements.branch.addEventListener("change",update);form.elements.movement.addEventListener("change",update);quantity.addEventListener("input",update);
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  const p=currentProducts.find(x=>x.code===form.elements.code.value),qty=Number(quantity.value),movement=form.elements.movement.value,reason=form.elements.reason.value;
  if(!p||!Number.isInteger(qty)||qty<=0||!reason)return;
  const old=Number(p.stock)||0,newStock=movement==="in"?old+qty:old-qty;
  const branch=form.elements.branch.value,branchOld=branchStock(p.code,branch);if(movement==="out"&&qty>branchOld){alert("Stock Out quantity cannot be greater than stock available at the selected branch.");return;}
  const change=newStock-old,entry={date:new Date().toISOString(),code:p.code,name:p.name,oldStock:old,newStock,change,reason:(movement==="in"?"Stock In":"Stock Out")+" — "+reason};
  const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent="SAVING...";
  try{
   const {data,error}=await sharedDb.rpc("adjust_inventory_branch_stock",{p_product_code:p.code,p_branch_code:branch,p_quantity:qty,p_movement:movement,p_reason:reason});if(error)throw error;p.stock=Number(data.total_stock);const refreshed=await sharedDb.from("inventory_branch_stock").select("product_code,branch_code,stock");if(refreshed.error)throw refreshed.error;branchStockRows=refreshed.data||[];
   p.stock=newStock;
   const rows=readStockHistory();rows.push(entry);localStorage.setItem(STOCK_HISTORY_KEY,JSON.stringify(rows));
   const saved=readStockOverrides();saved[p.code]=newStock;localStorage.setItem(STOCK_OVERRIDES_KEY,JSON.stringify(saved));
   renderCategories();renderStockHistory();
  }catch(error){alert("Could not save stock movement: "+error.message);button.disabled=false;button.textContent="SAVE STOCK MOVEMENT";}
 });
 applyLanguage();
}


function renderBranchTransfer(){
 const result=document.getElementById("result"),title=document.getElementById("catalogueTitle"),count=document.getElementById("productCount");
 title.textContent="Branch Transfer";count.textContent="12 branches";
 const branchOptions=SUPER_OUD_BRANCHES.map(b=>'<option value="'+b.code+'">'+b.code+' — '+b.name+'</option>').join("");
 const itemOptions=currentProducts.slice().sort((a,b)=>String(a.code).localeCompare(String(b.code))).map(p=>'<option value="'+String(p.code).replace(/"/g,'&quot;')+'">'+p.code+' — '+p.name+'</option>').join("");
 result.innerHTML=`
 <section class="stock-history-panel">
  <h3>TRANSFER STOCK BETWEEN BRANCHES</h3>
  <p class="stock-history-note">Select the source and destination branches. Stock will be deducted from the source and added to the destination after the transfer is confirmed.</p>
  <form id="branchTransferForm" class="stock-change-form">
   <label>Item<select name="code" required><option value="">Select item</option>${itemOptions}</select></label>
   <label>From Branch<select name="from" required>${branchOptions}</select></label>
   <div class="stock-current-box"><span>Available at Source</span><strong id="branchSourceStock">—</strong></div>
   <label>To Branch<select name="to" required><option value="">Select destination</option>${branchOptions}</select></label>
   <div class="stock-current-box"><span>Current at Destination</span><strong id="branchDestinationStock">—</strong></div>
   <label>Transfer Quantity (PCS)<input name="quantity" type="number" min="1" step="1" required placeholder="Enter quantity"></label>
   <label>Note (optional)<input name="note" maxlength="200" placeholder="e.g. Branch replenishment"></label>
   <button type="submit" class="save-stock-btn">CONFIRM STOCK TRANSFER</button>
  </form>
 </section>
 <section class="stock-history-list"><div class="stock-history-list-heading"><h3>BRANCH STOCK SUMMARY</h3></div>
 <div class="stock-history-list-heading" style="display:block">${SUPER_OUD_BRANCHES.map(b=>'<p style="margin:8px 0"><strong>'+b.code+' — '+b.name+'</strong> <span style="float:right">'+branchStockRows.filter(x=>x.branch_code===b.code).reduce((s,x)=>s+(Number(x.stock)||0),0).toLocaleString()+' PCS</span></p>').join("")}</div></section>
 <section class="stock-history-list"><div class="stock-history-list-heading"><h3>RECENT TRANSFERS</h3><span>Latest 30</span></div><div id="branchTransferHistory">Loading...</div></section>`;
 const form=document.getElementById("branchTransferForm"),source=document.getElementById("branchSourceStock"),destination=document.getElementById("branchDestinationStock");
 const update=()=>{const code=form.elements.code.value,from=form.elements.from.value,to=form.elements.to.value;source.textContent=code?branchStock(code,from)+" PCS":"—";destination.textContent=code?branchStock(code,to)+" PCS":"—";};
 form.elements.code.addEventListener("change",update);form.elements.from.addEventListener("change",update);form.elements.to.addEventListener("change",update);
 form.elements.from.value="0001";update();
 form.addEventListener("submit",async event=>{
  event.preventDefault();
  const code=form.elements.code.value,from=form.elements.from.value,to=form.elements.to.value,quantity=Number(form.elements.quantity.value),note=form.elements.note.value.trim();
  if(!code||!from||!to||from===to||!Number.isInteger(quantity)||quantity<1){alert("Select an item, two different branches, and a valid quantity.");return;}
  if(quantity>branchStock(code,from)){alert("Transfer quantity is greater than the available stock at the source branch.");return;}
  const button=form.querySelector('button[type="submit"]');button.disabled=true;button.textContent="TRANSFERRING...";
  try{
   const {data,error}=await sharedDb.rpc("transfer_inventory_between_branches",{p_product_code:code,p_from_branch:from,p_to_branch:to,p_quantity:quantity,p_note:note||null});
   if(error)throw error;
   const refreshed=await sharedDb.from("inventory_branch_stock").select("product_code,branch_code,stock");
   if(refreshed.error)throw refreshed.error;
   branchStockRows=refreshed.data||[];
   update();renderCategories();renderBranchTransfer();
  }catch(error){alert("Transfer failed: "+(error.message||"Please try again."));button.disabled=false;button.textContent="CONFIRM STOCK TRANSFER";}
 });
 sharedDb.from("inventory_branch_transfers").select("id,created_at,product_code,product_name,from_branch,to_branch,quantity,note").order("created_at",{ascending:false}).limit(30).then(({data,error})=>{
  const holder=document.getElementById("branchTransferHistory");if(!holder)return;
  if(error){holder.textContent="Could not load transfer history: "+error.message;return;}
  holder.innerHTML=data&&data.length?data.map(t=>{
   const from=SUPER_OUD_BRANCHES.find(b=>b.code===t.from_branch),to=SUPER_OUD_BRANCHES.find(b=>b.code===t.to_branch);
   return '<article class="stock-history-entry"><div class="stock-history-entry-top"><strong>'+t.product_name+'</strong><span>'+t.product_code+'</span></div><div class="stock-history-values"><span>'+(from?from.name:t.from_branch)+'</span><span>→ '+(to?to.name:t.to_branch)+'</span><span class="stock-increase">'+t.quantity+' PCS</span></div><div class="stock-history-meta">'+new Date(t.created_at).toLocaleString()+(t.note?' · '+t.note:'')+'</div></article>';
  }).join(""):'<div class="empty-state">No transfers recorded yet.</div>';
 });
}

function renderProducts(list) {
    const result = document.getElementById("result");
    const title = document.getElementById("catalogueTitle");
    const count = document.getElementById("productCount");
    if (activeCategory === "Storage Location" && !list) { renderStorageLocations(); return; }
    if (activeCategory === "Branch Transfer" && !list) { renderBranchTransfer(); return; }
    if (activeCategory === "Stock History" && !list) { renderStockHistory(); return; }
    const shown = list || getFilteredProducts();
    title.textContent = activeCategory === "All" ? "All Products" : activeCategory;
    count.textContent = shown.length + (shown.length === 1 ? " product" : " products");
    result.innerHTML = shown.length ? shown.map(productCard).join("") : '<div class="empty-state">No products found.</div>';
    result.querySelectorAll("img[data-product-image]").forEach(img => { const p=currentProducts.find(item=>item.code===img.dataset.productImage); setProductImage(img, img.dataset.productImage, p && p.image_url); });
    applyLanguage();
    result.querySelectorAll(".edit-product-btn").forEach(button=>button.addEventListener("click",event=>{event.stopPropagation();openEditProduct(button.dataset.editCode);}));
    result.querySelectorAll(".product-card").forEach(card => {
        const open = () => window.location.href = "product.html?id=" + encodeURIComponent(card.dataset.code);
        card.addEventListener("click", open);
        card.addEventListener("keydown", e => { if (e.key === "Enter") open(); });
    });
}


function openEditProduct(code) {
    const product=currentProducts.find(item=>item.code===code);
    if(!product || !sharedDb || !sharedAdminUser){alert("Admin sign-in required.");return;}
    document.getElementById("editProductModal")?.remove();
    const modal=document.createElement("div");modal.id="editProductModal";modal.className="edit-product-modal";
    const form=document.createElement("form");form.className="edit-product-dialog";
    form.innerHTML='<div class="edit-product-head"><div><p class="eyebrow">ADMIN TOOLS</p><h2>Edit Existing Item</h2></div><button type="button" class="close-edit-btn">×</button></div><p class="edit-code">ITEM CODE: '+product.code+'</p><label>Product Name<input name="name" required></label><label>Stock (PCS)<input name="stock" type="number" min="0" step="1" required></label><label>Price<input name="price" required></label><label>Category<select name="category"></select></label><label>Warehouse<input name="warehouse" required></label><p class="edit-product-message" role="status"></p><button class="save-location-btn" type="submit">SAVE CHANGES</button>';
    form.elements.name.value=product.name||"";
    form.elements.stock.value=Number(product.stock)||0;
    form.elements.price.value=product.price||"";
    form.elements.warehouse.value=product.warehouse||"MAIN BRANCH";
    categoryOrder.forEach(category=>{const option=document.createElement("option");option.value=category;option.textContent=category;form.elements.category.appendChild(option);});
    form.elements.category.value=getCategory(product);
    modal.appendChild(form);document.body.appendChild(modal);
    form.querySelector(".close-edit-btn").onclick=()=>modal.remove();
    form.addEventListener("submit",async event=>{
        event.preventDefault();
        const message=form.querySelector(".edit-product-message"),button=form.querySelector('button[type="submit"]');
        button.disabled=true;button.textContent="SAVING...";
        const updated={...product,name:form.elements.name.value.trim(),stock:Number(form.elements.stock.value)||0,price:form.elements.price.value.trim(),category:form.elements.category.value,warehouse:form.elements.warehouse.value.trim(),status:Number(form.elements.stock.value)>0?"AVAILABLE":"NOT AVAILABLE"};
        try {
            const {error}=await sharedDb.from("inventory_products").upsert(productRow(updated),{onConflict:"code"});
            if(error)throw error;
            Object.assign(product,updated);renderCategories();renderProducts();modal.remove();
        } catch(error) {
            message.textContent="Could not save changes: "+(error.message||"Please try again.");
            button.disabled=false;button.textContent="SAVE CHANGES";
        }
    });
}

function searchProduct() {
    const query = document.getElementById("search").value.trim().toLowerCase();
    if (!query) {
        activeCategory = "All";
        renderCategories();
        renderProducts();
        return;
    }
    const found = currentProducts.filter(p =>
        String(p.code).toLowerCase().includes(query) ||
        String(p.name).toLowerCase().includes(query)
    );
    activeCategory = "All";
    renderCategories();
    renderProducts(found);
    document.getElementById("catalogueTitle").textContent = "Search Results";
}

document.getElementById("search").addEventListener("input", function() {
    if (!this.value.trim()) {
        activeCategory = "All";
        renderCategories();
        renderProducts();
    }
});
document.getElementById("search").addEventListener("keypress", function(e) {
    if (e.key === "Enter") searchProduct();
});


/* English / Arabic language switch */
const UI_TRANSLATIONS = {
"INVENTORY":"المخزون","OVERVIEW":"نظرة عامة","Inventory Dashboard":"لوحة تحكم المخزون","LIVE SUMMARY":"ملخص مباشر","TOTAL PRODUCTS":"إجمالي المنتجات","TOTAL STOCK":"إجمالي المخزون","LOW STOCK":"مخزون منخفض","OUT OF STOCK":"نفد المخزون","Products":"منتجات","PCS":"قطعة","SUPER OUD PERFUMES":"عطور سوبر عود","Discover our collection · Search by name or item code · Scan to view":"اكتشف مجموعتنا · ابحث باسم المنتج أو رقمه · امسح الرمز للعرض",
"Search product name or item code...":"ابحث باسم المنتج أو رقم الصنف...","Search":"بحث","Live product catalogue":"كتالوج المنتجات المباشر",
"EXPLORE":"استكشف","Product Categories":"فئات المنتجات","THE COLLECTION":"المجموعة","All Products":"كل المنتجات",
"Storage Location":"موقع التخزين","In Stock":"متوفر في المخزون","Low Stock":"مخزون منخفض","Out of Stock":"غير متوفر",
"Perfume":"عطر","Body Spray":"بخاخ للجسم","Room Spray":"معطر الغرف","Dukhoon":"دخون","Mattar":"مطر","Collections":"المجموعات","Gift Boxes":"علب الهدايا",
"SELECT RACK":"اختر الرف","Warehouse Rack Map":"خريطة رفوف المستودع","Select a Rack":"اختر رفاً",
"Choose a rack to see its 4 floors, Left and Right sides, occupied positions and available spaces.":"اختر رفاً لعرض الطوابق الأربعة والجهتين اليمنى واليسرى والأماكن المشغولة والفارغة.",
"Left":"يسار","Right":"يمين","FLOOR":"الطابق","SIDE":"الجهة","POSITION":"الموقع","RACK":"الرف",
"EMPTY":"فارغ","OCCUPIED":"مشغول","No item recorded here":"لا يوجد صنف مسجل هنا","No assigned item — available to assign":"لا يوجد صنف — المكان متاح",
"Another numbered position may be used if there is physical space":"يمكن استخدام موقع برقم آخر إذا توفرت مساحة فعلية",
"FULL FLOOR — ENTIRE FLOOR OCCUPIED":"الطابق ممتلئ بالكامل","FULL FLOOR":"الطابق ممتلئ",
"ADD ITEM TO RACK":"إضافة صنف إلى الرف","Select item":"اختر الصنف","Select floor":"اختر الطابق",
"Storage Type":"نوع التخزين","One Side only":"جهة واحدة فقط","Full Floor (one item fills whole floor)":"الطابق بالكامل (صنف واحد يملأ الطابق)",
"Select side":"اختر الجهة","Position":"الموقع","e.g. 1 or 2":"مثال: 1 أو 2","SAVE LOCATION":"حفظ الموقع",
"Saved in this browser on this device only. For shared saving across devices, a secure online database connection is required.":"يتم الحفظ في هذا المتصفح وعلى هذا الجهاز فقط. للمشاركة بين الأجهزة، يلزم ربط قاعدة بيانات آمنة.",
"Remove from this place":"إزالة من هذا الموقع","No products found.":"لم يتم العثور على منتجات.",
"Search Results":"نتائج البحث","EXPORT EXCEL":"تصدير إلى Excel","Stock History":"سجل حركة المخزون","Stock In / Stock Out":"إضافة / صرف المخزون","RECORD STOCK MOVEMENT":"تسجيل حركة المخزون","STOCK MOVEMENT RECORDS":"سجلات حركة المخزون","Movement Type":"نوع الحركة","Stock In (+)":"إضافة مخزون (+)","Stock Out (−)":"صرف مخزون (−)","Quantity (PCS)":"الكمية (قطعة)","New Stock After Movement":"المخزون بعد الحركة","Customer Return":"مرتجع عميل","Warehouse Use":"استخدام المستودع","SAVE STOCK MOVEMENT":"حفظ حركة المخزون","transactions":"حركات","transactions recorded":"حركات مسجلة","records":"سجلات","Stock In":"إضافة مخزون","Stock Out":"صرف مخزون","RECORD STOCK CHANGE":"تسجيل تغيير المخزون","Enter the new physical stock quantity. Previous quantity, new quantity, date and reason will be saved.":"أدخل الكمية الفعلية الجديدة. سيتم حفظ الكمية السابقة والجديدة والتاريخ والسبب.","Important:":"مهم:","Changes are saved only in this browser and device. They do not update SMACC or other devices.":"يتم حفظ التغييرات في هذا المتصفح والجهاز فقط. لا يتم تحديث SMACC أو الأجهزة الأخرى.","Current Stock":"المخزون الحالي","New Stock Quantity (PCS)":"الكمية الجديدة (قطعة)","Select reason":"اختر السبب","New Stock Received":"استلام مخزون جديد","Sales / Stock Out":"مبيعات / صرف مخزون","Stock Correction":"تصحيح المخزون","Return":"مرتجع","Damage / Loss":"تالف / فقدان","Transfer":"تحويل","Other":"أخرى","SAVE STOCK CHANGE":"حفظ تغيير المخزون","STOCK CHANGE RECORDS":"سجلات تغييرات المخزون","OLD:":"السابق:","NEW:":"الجديد:","No stock changes recorded yet.":"لا توجد تغييرات مخزون مسجلة بعد.","stock changes recorded":"تغييرات مخزون مسجلة","New stock is the same as current stock. No change was recorded.":"الكمية الجديدة هي نفس الكمية الحالية. لم يتم تسجيل أي تغيير.","product":"منتج","products":"منتجات","items":"أصناف","item":"صنف",
"ITEM CODE:":"رمز الصنف:","LOW STOCK":"مخزون منخفض","Out of Stock":"غير متوفر",
"Please enter the position number, e.g. 1 or 2.":"يرجى إدخال رقم الموقع، مثال: 1 أو 2.",
"This floor is already FULL. Remove its full-floor item before adding anything else.":"هذا الطابق ممتلئ بالفعل. أزل الصنف الذي يشغل الطابق بالكامل قبل إضافة أي صنف آخر.",
"This floor already has item locations. Choose an empty floor or remove those locations first.":"هذا الطابق يحتوي على أصناف بالفعل. اختر طابقاً فارغاً أو أزل المواقع الحالية أولاً.",
"This exact position is already assigned to this item.":"هذا الموقع مخصص بالفعل لهذا الصنف.",
"This position is already assigned. Choose another position.":"هذا الموقع مخصص بالفعل. اختر موقعاً آخر.",
"Remove this item's location?":"هل تريد إزالة موقع هذا الصنف؟"
};
const UI_ENGLISH = Object.fromEntries(Object.entries(UI_TRANSLATIONS).map(([en,ar])=>[ar,en]));
let currentLanguage = localStorage.getItem("superOudLanguage") || "en";
function translateUiText(value) {
    const dict = currentLanguage === "ar" ? UI_TRANSLATIONS : UI_ENGLISH;
    const original = value;
    const trimmed = value.trim();
    if (dict[trimmed]) return value.replace(trimmed, dict[trimmed]);
    let translated = trimmed;
    const patterns = currentLanguage === "ar" ? [
      [/^RACK (\d+)$/i, "الرف $1"], [/^RACK (\d+) STORAGE MAP$/i, "خريطة تخزين الرف $1"], [/^FLOOR (\d+)$/i, "الطابق $1"], [/^FLOOR (\d+) · TOP LEVEL$/i, "الطابق $1 · المستوى العلوي"],
      [/^(\d+) ITEMS ASSIGNED$/, "$1 أصناف مسجلة"], [/^(\d+) ITEM ASSIGNED$/, "$1 صنف مسجل"],
      [/^(\d+) items in this rack$/, "$1 أصناف في هذا الرف"],
      [/^(\d+) items with locations$/, "$1 أصناف لها مواقع"],
      [/^(\d+) items$/, "$1 أصناف"], [/^(\d+) item$/, "$1 صنف"],
      [/^(\d+) products$/, "$1 منتجات"], [/^(\d+) product$/, "$1 منتج"],
      [/^ITEM CODE: (.+)$/i, "رمز الصنف: $1"], [/^LOW STOCK · (.+)$/i, "مخزون منخفض · $1"],
      [/^(.+) PCS$/, "$1 قطعة"], [/^4 floors · Left & Right$/, "٤ طوابق · يسار ويمين"],
      [/^10 racks$/, "١٠ رفوف"]
    ] : [
      [/^الرف (\d+)$/, "RACK $1"], [/^خريطة تخزين الرف (\d+)$/, "RACK $1 STORAGE MAP"], [/^الطابق (\d+)$/, "FLOOR $1"], [/^الطابق (\d+) · المستوى العلوي$/, "FLOOR $1 · TOP LEVEL"],
      [/^(\d+) أصناف مسجلة$/, "$1 ITEMS ASSIGNED"], [/^(\d+) صنف مسجل$/, "$1 ITEM ASSIGNED"],
      [/^(\d+) أصناف في هذا الرف$/, "$1 items in this rack"],
      [/^(\d+) أصناف لها مواقع$/, "$1 items with locations"],
      [/^(\d+) أصناف$/, "$1 items"], [/^(\d+) صنف$/, "$1 item"],
      [/^(\d+) منتجات$/, "$1 products"], [/^(\d+) منتج$/, "$1 product"],
      [/^رمز الصنف: (.+)$/i, "ITEM CODE: $1"], [/^مخزون منخفض · (.+)$/i, "LOW STOCK · $1"],
      [/^(.+) قطعة$/, "$1 PCS"], [/^٤ طوابق · يسار ويمين$/, "4 floors · Left & Right"],
      [/^١٠ رفوف$/, "10 racks"]
    ];
    for (const [pattern, replacement] of patterns) {
        if (pattern.test(translated)) { translated = translated.replace(pattern, replacement); break; }
    }
    return value.replace(trimmed, translated);
}
function applyLanguage() {
    document.documentElement.lang = currentLanguage === "ar" ? "ar" : "en";
    document.documentElement.dir = currentLanguage === "ar" ? "rtl" : "ltr";
    document.body.dir = currentLanguage === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("body *").forEach(el => {
        if (el.children.length === 0 && el.tagName !== "SCRIPT" && el.tagName !== "STYLE") {
            if (el.childNodes.length && el.childNodes[0].nodeType === Node.TEXT_NODE) {
                el.childNodes[0].nodeValue = translateUiText(el.childNodes[0].nodeValue);
            }
        }
    });
    const search = document.getElementById("search");
    if (search) search.placeholder = currentLanguage === "ar" ? "ابحث باسم المنتج أو رقم الصنف..." : "Search product name or item code...";
    document.querySelectorAll(".lang-btn").forEach(btn => btn.classList.toggle("active", btn.id === (currentLanguage === "ar" ? "langArabic" : "langEnglish")));
}
document.getElementById("langEnglish").addEventListener("click", () => { currentLanguage="en"; localStorage.setItem("superOudLanguage","en"); renderCategories(); renderProducts(); applyLanguage(); });
document.getElementById("langArabic").addEventListener("click", () => { currentLanguage="ar"; localStorage.setItem("superOudLanguage","ar"); renderCategories(); renderProducts(); applyLanguage(); });


const exportButton = document.getElementById("exportExcelButton");
if (exportButton) exportButton.addEventListener("click", exportInventoryToExcel);


document.querySelectorAll("[data-dashboard-filter]").forEach(card=>card.addEventListener("click",()=>{
 activeCategory=card.dataset.dashboardFilter;
 document.getElementById("search").value="";
 renderCategories();renderProducts();
 document.querySelector(".products-section").scrollIntoView({behavior:"smooth",block:"start"});
}));

/* Shared Supabase inventory + protected admin sign-in */
let sharedDb = null;
let sharedAdminUser = null;
function productRow(p) {
    const locations = Array.isArray(p.locations) ? p.locations : (p.location && (p.location.rack || p.location.floor || p.location.side) ? [p.location] : []);
    return {code:p.code,name:p.name,stock:Number(p.stock)||0,price:p.price||"",warehouse:p.warehouse||"MAIN BRANCH",status:p.status||"AVAILABLE",category:p.category||getCategory(p),image_url:p.image_url||null,locations};
}
async function syncProductToDatabase(product) {
    if (!sharedDb || !sharedAdminUser) return;
    const {error} = await sharedDb.from("inventory_products").upsert(productRow(product),{onConflict:"code"});
    if (error) { alert("Could not save storage location: "+error.message); throw error; }
}
async function saveStockChangeToDatabase(product, entry) {
    if (!sharedDb || !sharedAdminUser) throw new Error("Admin is not signed in.");
    const {error: productError} = await sharedDb.from("inventory_products").upsert(productRow(product),{onConflict:"code"});
    if (productError) throw productError;
    const {error: historyError} = await sharedDb.from("inventory_stock_history").insert({
        code:entry.code,name:entry.name,old_stock:entry.oldStock,new_stock:entry.newStock,
        change:entry.change,reason:entry.reason,created_by:sharedAdminUser.id
    });
    if (historyError) throw historyError;
}
function showAdminLogin() {
    const overlay=document.createElement("div");
    overlay.id="adminLoginOverlay";
    overlay.style.cssText="position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.94);display:grid;place-items:center;padding:20px";
    overlay.innerHTML='<form id="adminLoginForm" style="width:min(420px,100%);background:#17150f;border:1px solid #b99a48;border-radius:16px;padding:28px;color:#f5edda"><h2 style="color:#d7b34b;margin:0 0 8px">SUPER OUD · ADMIN LOGIN</h2><p style="color:#b8ae98;margin:0 0 20px">Sign in to manage shared inventory.</p><label style="display:block;margin:12px 0 6px">Email</label><input name="email" type="email" required autocomplete="username" style="width:100%;padding:12px;border-radius:7px;border:1px solid #76653a;background:#0c0c0b;color:white"><label style="display:block;margin:12px 0 6px">Password</label><input name="password" type="password" required autocomplete="current-password" style="width:100%;padding:12px;border-radius:7px;border:1px solid #76653a;background:#0c0c0b;color:white"><button type="submit" style="width:100%;margin-top:18px;padding:13px;background:#d7b34b;color:#17130a;border:0;border-radius:7px;font-weight:bold;cursor:pointer">SIGN IN</button><p id="adminLoginMessage" style="color:#ffb0a6;min-height:20px;margin:12px 0 0"></p></form>';
    document.body.appendChild(overlay);
    document.getElementById("adminLoginForm").addEventListener("submit",async event=>{
        event.preventDefault();
        const form=event.currentTarget, message=document.getElementById("adminLoginMessage"),button=form.querySelector("button");
        button.disabled=true;button.textContent="PLEASE WAIT...";message.textContent="";
        const {data,error}=await sharedDb.auth.signInWithPassword({email:form.elements.email.value.trim(),password:form.elements.password.value});
        if(error){message.textContent=error.message;button.disabled=false;button.textContent="SIGN IN";return;}
        const user=data.user;
        const {data:adminRows,error:adminError}=await sharedDb.from("inventory_admins").select("user_id").eq("user_id",user.id);
        if(adminError || !adminRows || !adminRows.length){
            await sharedDb.auth.signOut();message.textContent="This account is not approved as an inventory admin.";button.disabled=false;button.textContent="SIGN IN";return;
        }
        sharedAdminUser=user;
        try { await loadAdminInventory(); overlay.remove(); }
        catch(loadError){await sharedDb.auth.signOut();sharedAdminUser=null;message.textContent=loadError.message;button.disabled=false;button.textContent="SIGN IN";}
    });
}
async function loadAdminInventory() {
    const {data,error}=await sharedDb.from("inventory_products").select("*").order("code");
    if(error) throw error;
    if(!data || !data.length){
        const initial=Object.values(products).map(productRow);
        const {error:seedError}=await sharedDb.from("inventory_products").upsert(initial,{onConflict:"code"});
        if(seedError) throw seedError;
        currentProducts=initial.map(row=>({...row}));
    } else {
        // If Supabase contains rows but every stock value is zero, show the
        // original catalogue stock as a read-only fallback. Never write this
        // fallback back to Supabase.
        const normalizeCode = value => String(value ?? "").replace(/\D/g, "").padStart(6, "0");
        const originalProducts = Object.values(products);
        const originalByCode = new Map(originalProducts.map(p => [normalizeCode(p.code), p]));
        const databaseStockTotal = data.reduce((sum, row) => sum + Math.max(0, Number(row.stock) || 0), 0);
        const originalStockTotal = originalProducts.reduce((sum, p) => sum + Math.max(0, Number(p.stock) || 0), 0);
        const useOriginalStockFallback = databaseStockTotal === 0 && originalStockTotal > 0;
        const seenCodes = new Set();
        currentProducts = data.map(row => {
            const normalizedCode = normalizeCode(row.code);
            const original = originalByCode.get(normalizedCode);
            seenCodes.add(normalizedCode);
            const stock = useOriginalStockFallback && original
                ? Number(original.stock) || 0
                : Number(row.stock) || 0;
            return {
                code: row.code || (original && original.code) || "",
                name: row.name || (original && original.name) || "",
                stock,
                price: row.price || (original && original.price) || "",
                warehouse: row.warehouse || (original && original.warehouse) || "MAIN BRANCH",
                status: stock > 0 ? "AVAILABLE" : "NOT AVAILABLE",
                category: row.category || (original && original.category) || null,
                image_url: row.image_url || null,
                locations: Array.isArray(row.locations) && row.locations.length
                    ? row.locations
                    : (original ? (Array.isArray(original.locations) ? original.locations : (original.location && original.location.rack ? [original.location] : [])) : [])
            };
        });
        // Keep any original catalogue item missing from the shared table visible
        // during the all-zero fallback, without changing any database records.
        if (useOriginalStockFallback) {
            originalProducts.forEach(original => {
                const key = normalizeCode(original.code);
                if (!seenCodes.has(key)) {
                    currentProducts.push({
                        ...original,
                        locations: Array.isArray(original.locations) ? original.locations : (original.location && original.location.rack ? [original.location] : [])
                    });
                }
            });
            console.warn("Supabase returned zero stock for all rows. Showing original catalogue stock temporarily; database was not changed.");
            const warning = document.createElement("div");
            warning.id = "inventoryDataWarning";
            warning.textContent = "NOTICE: Shared database stock is zero for all items. Original catalogue stock is shown temporarily. Database records have NOT been changed.";
            warning.style.cssText = "margin:12px 0;padding:12px 16px;border:1px solid #c58b32;border-radius:8px;background:#fff5df;color:#684510;font-weight:600;font-size:13px";
            const dashboard = document.querySelector(".inventory-dashboard");
            if (dashboard && !document.getElementById("inventoryDataWarning")) dashboard.insertAdjacentElement("afterend", warning);
        }
    }
    const {data:branchRows,error:branchError}=await sharedDb.from("inventory_branch_stock").select("product_code,branch_code,stock");
    if(branchError) throw new Error("Branch stock setup is missing. Run supabase-branch-transfer.sql in Supabase SQL Editor. "+branchError.message);
    branchStockRows=branchRows||[];
    if(!branchStockRows.length){
        const initialBranchRows=currentProducts.filter(p=>Number(p.stock)>0).map(p=>({product_code:p.code,branch_code:"0001",stock:Number(p.stock)||0}));
        if(initialBranchRows.length){
            const {error:seedBranchError}=await sharedDb.from("inventory_branch_stock").upsert(initialBranchRows,{onConflict:"product_code,branch_code"});
            if(seedBranchError) throw seedBranchError;
            branchStockRows=initialBranchRows;
        }
    }
    localStorage.removeItem(STOCK_OVERRIDES_KEY);
    const {data:rackRows,error:rackError}=await sharedDb.from("inventory_racks").select("rack_number").order("rack_number");
    if(!rackError && Array.isArray(rackRows) && rackRows.length) warehouseRacks=rackRows.map(row=>String(row.rack_number)).sort((a,b)=>Number(a)-Number(b));
    const {data:history,error:historyError}=await sharedDb.from("inventory_stock_history").select("*").order("date",{ascending:true});
    if(!historyError && Array.isArray(history)){
        localStorage.setItem(STOCK_HISTORY_KEY,JSON.stringify(history.map(row=>({date:new Date(row.date).toLocaleString(),code:row.code,name:row.name,oldStock:row.old_stock,newStock:row.new_stock,change:row.change,reason:row.reason}))));
    }
    renderCategories();renderProducts();applyLanguage();
    const signOut=document.createElement("button");
    signOut.textContent="ADMIN SIGN OUT";
    signOut.style.cssText="position:fixed;right:14px;bottom:14px;z-index:1000;padding:10px 14px;background:#d7b34b;color:#17130a;border:0;border-radius:7px;font-weight:bold;cursor:pointer";
    signOut.onclick=async()=>{await sharedDb.auth.signOut();location.reload();};
    document.body.appendChild(signOut);
    setupAddItemForm();
}
async function initializeSharedInventory() {
    try {
        if(!window.supabase || !window.SUPER_OUD_SUPABASE_URL || !window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY) throw new Error("Supabase configuration is missing.");
        sharedDb=window.supabase.createClient(window.SUPER_OUD_SUPABASE_URL,window.SUPER_OUD_SUPABASE_PUBLISHABLE_KEY);
        showAdminLogin();
    } catch(error) {
        console.error(error);
        alert("Shared inventory setup error: "+error.message);
    }
}

initializeSharedInventory();



function setupAddItemForm(){
    const section=document.getElementById("addItemSection");
    const form=document.getElementById("addItemForm");
    if(!section||!form||form.dataset.ready==="1")return;
    form.dataset.ready="1";
    const photo=form.elements.photo, preview=document.getElementById("addItemPreview"), message=document.getElementById("addItemMessage"), submit=document.getElementById("addItemSubmit");
    photo.addEventListener("change",()=>{
      const file=photo.files[0]; preview.innerHTML="";
      if(!file){preview.textContent="Photo preview will appear here";return;}
      if(!["image/jpeg","image/png","image/webp"].includes(file.type)){photo.value="";preview.textContent="Please choose JPG, PNG or WEBP.";return;}
      if(file.size>5*1024*1024){photo.value="";preview.textContent="Photo must be 5 MB or smaller.";return;}
      const img=document.createElement("img");img.alt="Product photo preview";img.src=URL.createObjectURL(file);preview.appendChild(img);
    });
    form.addEventListener("submit",async event=>{
      event.preventDefault(); message.textContent="";
      if(!sharedDb||!sharedAdminUser){message.textContent="Admin sign-in required.";return;}
      const data=new FormData(form),code=String(data.get("code")).trim(),name=String(data.get("name")).trim(),file=photo.files[0];
      const rack=String(data.get("rack")||"").trim(),floor=String(data.get("floor")||"").trim(),side=String(data.get("side")||"").trim();
      if(currentProducts.some(p=>p.code.toLowerCase()===code.toLowerCase())){message.textContent="This Item Code already exists.";return;}
      if((rack||floor||side)&&!(rack&&floor&&side)){message.textContent="For a storage location, enter Rack, Floor and Side together.";return;}
      if(rack&&(!warehouseRacks.includes(rack)||Number(floor)>(warehouseRackFloors[rack]||4))){message.textContent="This rack does not exist or the selected floor is not available on this rack.";return;}
      if(!file){message.textContent="Please select a product photo.";return;}
      submit.disabled=true;submit.textContent="SAVING...";
      let uploadedPath=null;
      try{
        const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
        const path=code+"."+ext;
        const {error:uploadError}=await sharedDb.storage.from("product-images").upload(path,file,{upsert:false,contentType:file.type});
        if(uploadError)throw uploadError;
        uploadedPath=path;
        const {data:publicData}=sharedDb.storage.from("product-images").getPublicUrl(path);
        const locations=rack?[{rack,floor,side}]:[];
        const product={code,name,stock:Number(data.get("stock"))||0,price:String(data.get("price")).trim(),warehouse:String(data.get("warehouse")).trim()||"MAIN BRANCH",status:(Number(data.get("stock"))||0)>0?"AVAILABLE":"NOT AVAILABLE",category:String(data.get("category")),image_url:publicData.publicUrl,locations};
        const {error:insertError}=await sharedDb.from("inventory_products").insert(productRow(product));
        if(insertError)throw insertError;
        currentProducts.push(product);currentProducts.sort((a,b)=>a.code.localeCompare(b.code));
        if(rack){const saved=readSavedLocations();saved[code]=locations;writeSavedLocations(saved);}
        renderCategories();renderProducts();form.reset();form.elements.warehouse.value="MAIN BRANCH";preview.textContent="Photo preview will appear here";message.textContent="Item added successfully. It is now available on the Public Website.";
      }catch(error){
        if(uploadedPath)await sharedDb.storage.from("product-images").remove([uploadedPath]);
        message.textContent="Could not add item: "+(error.message||"Please try again.");
      }finally{submit.disabled=false;submit.textContent="SAVE NEW ITEM";}
    });
}
