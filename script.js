const categoryOrder = ["Perfume","Body Spray","Room Spray","Dukhoon","Mattar","Collections","Gift Boxes"];
const LOW_STOCK_LIMIT = 10;
let activeCategory = "All";
let currentProducts = Object.values(products);
let selectedRack = null;

function getProductLocations(product) {
    if (Array.isArray(product.locations)) return product.locations;
    if (product.location && (product.location.floor || product.location.side || product.location.rack)) return [product.location];
    return [];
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

    title.textContent = selectedRack ? "Rack " + selectedRack + " Storage" : "Select a Rack";
    count.textContent = selectedRack
        ? (rackItems.find(x => x.rack === selectedRack)?.items.length || 0) + " items in this rack"
        : "10 racks";

    const rackPanel = `
      <div class="rack-selector">
        <div class="rack-selector-title">SELECT RACK</div>
        <div class="rack-grid">
          ${rackItems.map(({rack, items}) => `
            <button type="button" class="rack-button ${selectedRack === rack ? "active" : ""}" data-rack="${rack}">
              <strong>RACK ${rack}</strong><span>${items.length} ${items.length === 1 ? "ITEM" : "ITEMS"}</span>
            </button>`).join("")}
        </div>
      </div>`;

    if (!selectedRack) {
        result.innerHTML = rackPanel + '<div class="rack-hint">Choose a rack to see which products are stored there.</div>';
    } else {
        const items = rackItems.find(x => x.rack === selectedRack).items;
        const itemCards = items.length ? items.map(product => {
            const allLocations = getProductLocations(product);
            const matching = allLocations.filter(loc => String(loc.rack || "").trim() === selectedRack);
            return `
              <article class="location-card">
                <div class="location-card-head">
                  <div><h3>${product.name}</h3><p class="item-code">ITEM CODE: ${product.code}</p></div>
                  <span class="location-count">${matching.length} IN RACK ${selectedRack}</span>
                </div>
                <div class="location-list">
                  ${allLocations.map((loc, i) => `
                    <div class="location-row ${String(loc.rack || "").trim() === selectedRack ? "current-rack-location" : "other-rack-location"}">
                      <span class="location-index">${i + 1}</span>
                      <span><small>FLOOR</small><strong>${loc.floor || "—"}</strong></span>
                      <span><small>SIDE</small><strong>${loc.side || "—"}</strong></span>
                      <span><small>RACK</small><strong>${loc.rack || "—"}</strong></span>
                    </div>`).join("")}
                </div>
                ${allLocations.some(loc => String(loc.rack || "").trim() !== selectedRack) ? '<p class="other-location-note">This item is also stored in the other location(s) shown above.</p>' : ""}
              </article>`;
        }).join("") : '<div class="empty-state">No items assigned to Rack ' + selectedRack + ' yet.</div>';
        result.innerHTML = rackPanel + itemCards;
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
