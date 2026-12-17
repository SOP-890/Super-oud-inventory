const categoryOrder = ["Perfume","Body Spray","Room Spray","Dukhoon","Mattar","Collections","Gift Boxes"];
const LOW_STOCK_LIMIT = 10;
let activeCategory = "All";
let currentProducts = Object.values(products);
let selectedRack = null;
const STORAGE_KEY = "superOudWarehouseLocationsV1";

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

function setProductImage(img, code) {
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

function renderCategories() {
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
    const locationCount = currentProducts.filter(p => {
        const list = Array.isArray(p.locations) ? p.locations : (p.location && (p.location.floor || p.location.side || p.location.rack) ? [p.location] : []);
        return list.length > 0;
    }).length;
    holder.innerHTML = `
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
    `;
    holder.querySelectorAll(".category-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            activeCategory = btn.dataset.category;
            if (activeCategory === "Storage Location") selectedRack = null;
            document.getElementById("search").value = "";
            renderCategories();
            renderProducts();
        });
    });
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
        </div>
      </article>`;
}

function renderStorageLocations() {
    const result = document.getElementById("result");
    const title = document.getElementById("catalogueTitle");
    const count = document.getElementById("productCount");
    const rackNumbers = Array.from({length: 10}, (_, i) => String(i + 1));
    const rackItems = rackNumbers.map(rack => ({
        rack,
        items: currentProducts.filter(p => getProductLocations(p).some(loc => String(loc.rack || "").trim() === rack))
    }));
    title.textContent = selectedRack ? "Rack " + selectedRack + " Storage Map" : "Warehouse Rack Map";
    count.textContent = selectedRack ? "4 floors · Left & Right" : "10 racks";

    const rackPanel = `
      <div class="rack-selector">
        <div class="rack-selector-title">SELECT RACK</div>
        <div class="rack-grid">
          ${rackItems.map(({rack, items}) => `
            <button type="button" class="rack-button ${selectedRack === rack ? "active" : ""}" data-rack="${rack}">
              <strong>RACK ${rack}</strong><span>${items.length} ${items.length === 1 ? "ITEM" : "ITEMS"} ASSIGNED</span>
            </button>`).join("")}
        </div>
      </div>`;

    if (!selectedRack) {
        result.innerHTML = rackPanel + '<div class="rack-hint">Choose a rack to see its 4 floors, Left and Right sides, occupied positions and available spaces.</div>';
    } else {
        const productOptions = currentProducts.map(p => `<option value="${p.code}">${p.code} — ${p.name}</option>`).join("");
        const floors = [4,3,2,1];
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
              <label>Floor<select name="floor" required><option value="">Select floor</option><option>1</option><option>2</option><option>3</option><option>4</option></select></label>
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
    result.querySelectorAll(".rack-button").forEach(button => {
        button.addEventListener("click", () => {
            selectedRack = button.dataset.rack;
            renderStorageLocations();
        });
    });
}

function renderProducts(list) {
    const result = document.getElementById("result");
    const title = document.getElementById("catalogueTitle");
    const count = document.getElementById("productCount");
    if (activeCategory === "Storage Location" && !list) { renderStorageLocations(); return; }
    const shown = list || getFilteredProducts();
    title.textContent = activeCategory === "All" ? "All Products" : activeCategory;
    count.textContent = shown.length + (shown.length === 1 ? " product" : " products");
    result.innerHTML = shown.length ? shown.map(productCard).join("") : '<div class="empty-state">No products found.</div>';
    result.querySelectorAll("img[data-product-image]").forEach(img => setProductImage(img, img.dataset.productImage));
    result.querySelectorAll(".product-card").forEach(card => {
        const open = () => window.location.href = "product.html?id=" + encodeURIComponent(card.dataset.code);
        card.addEventListener("click", open);
        card.addEventListener("keydown", e => { if (e.key === "Enter") open(); });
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

renderCategories();
renderProducts();
