/* =========================================================
   The Roast & Crumb — Restaurant POS Client Application
   ========================================================= */

const state = {
    menu: [],
    tables: [],
    orders: [],
    cart: [],
    selectedCategory: "All",
    vegOnly: false,
    searchQuery: "",
    activeTab: "panel-pos",
    settleTargetOrderId: null,
};

let toastTimer = null;

// --- Utility Helpers ---
function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function formatMoney(amount) {
    const num = Number(amount || 0);
    return `₹${num.toFixed(2).replace(/\.00$/, "")}`;
}

function formatMoneyFixed(amount) {
    return `₹${Number(amount || 0).toFixed(2)}`;
}

function showToast(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.remove("is-visible");
    }, 3200);
}

async function apiJson(url, options = {}) {
    const response = await fetch(url, options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || `Request failed (${response.status})`);
    }
    return data;
}

// --- Live Clock & Theme ---
function initClock() {
    const el = document.getElementById("liveClock");
    const update = () => {
        const now = new Date();
        el.textContent = now.toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
        });
    };
    update();
    setInterval(update, 15000);
}

function initTheme() {
    const btn = document.getElementById("themeToggle");
    const saved = localStorage.getItem("cafe_pos_theme") || "light";
    if (saved === "dark") {
        document.documentElement.setAttribute("data-theme", "dark");
        btn.setAttribute("aria-pressed", "true");
    }

    btn.addEventListener("click", () => {
        const isDark = document.documentElement.getAttribute("data-theme") === "dark";
        if (isDark) {
            document.documentElement.removeAttribute("data-theme");
            localStorage.setItem("cafe_pos_theme", "light");
            btn.setAttribute("aria-pressed", "false");
        } else {
            document.documentElement.setAttribute("data-theme", "dark");
            localStorage.setItem("cafe_pos_theme", "dark");
            btn.setAttribute("aria-pressed", "true");
        }
    });
}

// --- Light-dismiss fallback for <dialog closedby="any"> ---
function initDialogFallbacks() {
    if (!("closedBy" in HTMLDialogElement.prototype)) {
        const isOutside = (e, dialog) => {
            const rect = dialog.getBoundingClientRect();
            return (
                e.clientX < rect.left ||
                e.clientX > rect.right ||
                e.clientY < rect.top ||
                e.clientY > rect.bottom
            );
        };
        for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
            let pressedOutside = false;
            dialog.addEventListener("pointerdown", (e) => {
                pressedOutside = isOutside(e, dialog);
            });
            dialog.addEventListener("pointerup", (e) => {
                if (pressedOutside && isOutside(e, dialog)) {
                    dialog.close();
                }
            });
        }
    }
}

// --- Accessible Tab Navigation ---
function switchTab(panelId) {
    state.activeTab = panelId;
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    const panels = [...document.querySelectorAll('[role="tabpanel"]')];

    for (const tab of tabs) {
        const selected = tab.dataset.panel === panelId;
        tab.setAttribute("aria-selected", String(selected));
    }

    for (const panel of panels) {
        panel.hidden = panel.id !== panelId;
    }

    if (panelId === "panel-tables") loadTables();
    if (panelId === "panel-kds") loadKds();
    if (panelId === "panel-orders") loadOrders();
    if (panelId === "panel-menu") renderMenuManager();
}

function initTabs() {
    const tablist = document.querySelector('[role="tablist"]');
    const tabs = [...tablist.querySelectorAll('[role="tab"]')];

    tabs.forEach((tab, index) => {
        tab.addEventListener("click", () => {
            switchTab(tab.dataset.panel);
        });

        tab.addEventListener("keydown", (e) => {
            let nextIdx = null;
            if (e.key === "ArrowRight") nextIdx = (index + 1) % tabs.length;
            else if (e.key === "ArrowLeft") nextIdx = (index - 1 + tabs.length) % tabs.length;
            else if (e.key === "Home") nextIdx = 0;
            else if (e.key === "End") nextIdx = tabs.length - 1;

            if (nextIdx !== null) {
                e.preventDefault();
                tabs[nextIdx].focus();
                switchTab(tabs[nextIdx].dataset.panel);
            }
        });
    });
}

// --- Dashboard Stats ---
async function loadStats() {
    try {
        const stats = await apiJson("/api/stats");
        document.getElementById("todayRevenue").textContent = formatMoney(stats.today_revenue);
        document.getElementById("allRevenueSub").textContent = `All-time: ${formatMoney(stats.revenue)}`;
        document.getElementById("todayOrders").textContent = stats.today_orders;
        document.getElementById("avgOrderSub").textContent = `Avg ticket: ${formatMoney(stats.avg_order_value)}`;
        document.getElementById("activeKitchen").textContent = stats.active_kitchen;
        document.getElementById("occupiedTables").textContent = `${stats.occupied_tables} / ${stats.total_tables}`;
        document.getElementById("unpaidTotal").textContent = formatMoney(stats.unpaid_total);

        const kdsBadge = document.getElementById("kdsBadge");
        if (stats.active_kitchen > 0) {
            kdsBadge.textContent = stats.active_kitchen;
            kdsBadge.hidden = false;
        } else {
            kdsBadge.hidden = true;
        }
    } catch (err) {
        console.error("Failed to load stats:", err);
    }
}

// --- Menu Loading & POS Grid ---
async function loadMenu() {
    try {
        state.menu = await apiJson("/api/menu?all=1");
        renderCategoryChips();
        renderPosProducts();
        if (state.activeTab === "panel-menu") {
            renderMenuManager();
        }
    } catch (err) {
        showToast(err.message);
    }
}

function renderCategoryChips() {
    const container = document.getElementById("categoryChips");
    const categories = ["All", ...new Set(state.menu.filter((i) => i.available).map((i) => i.category))];

    if (!categories.includes(state.selectedCategory)) {
        state.selectedCategory = "All";
    }

    container.innerHTML = categories
        .map(
            (cat) => `
            <button type="button" class="chip-btn" data-category="${escapeHtml(cat)}"
                aria-pressed="${state.selectedCategory === cat}">
                ${escapeHtml(cat)}
            </button>
        `
        )
        .join("");

    container.querySelectorAll(".chip-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            state.selectedCategory = btn.dataset.category;
            renderCategoryChips();
            renderPosProducts();
        });
    });
}

const FALLBACK_IMAGES = {
    Coffee: "/static/images/products/classic-cappuccino.jpg",
    Beverages: "/static/images/products/masala-chai.jpg",
    "Snacks & Burgers": "/static/images/products/crispy-veg-burger.jpg",
    "Pizza & Mains": "/static/images/products/margherita-woodfire-pizza.jpg",
    Desserts: "/static/images/products/tiramisu-cup.jpg",
};

function getProductImage(item) {
    return item.image_url || FALLBACK_IMAGES[item.category] || "/static/images/products/classic-cappuccino.jpg";
}

function renderPosProducts() {
    const container = document.getElementById("products");
    const q = state.searchQuery.trim().toLowerCase();

    const filtered = state.menu.filter((item) => {
        if (!item.available) return false;
        if (state.vegOnly && !item.is_veg) return false;
        if (state.selectedCategory !== "All" && item.category !== state.selectedCategory) return false;
        if (
            q &&
            !item.name.toLowerCase().includes(q) &&
            !item.category.toLowerCase().includes(q) &&
            !(item.description || "").toLowerCase().includes(q)
        ) {
            return false;
        }
        return true;
    });

    if (filtered.length === 0) {
        container.innerHTML = `<p class="cart-empty">No matching menu items found.</p>`;
        return;
    }

    container.innerHTML = filtered
        .map((product, index) => {
            const cartItem = state.cart.find((c) => c.id === product.id);
            const dietClass = product.is_veg ? "veg-mark" : "nonveg-mark";
            const dietLabel = product.is_veg ? "Vegetarian" : "Non-vegetarian";
            const imgSrc = getProductImage(product);
            const fallbackSrc = FALLBACK_IMAGES[product.category] || "/static/images/products/classic-cappuccino.jpg";
            const lazyAttr = index >= 4 ? 'loading="lazy"' : "";

            return `
                <article class="product-card ${cartItem ? "is-in-cart" : ""}">
                    <img class="product-bg-img"
                         src="${escapeHtml(imgSrc)}"
                         alt=""
                         ${lazyAttr}
                         decoding="async"
                         data-fallback="${escapeHtml(fallbackSrc)}">
                    <div class="product-scrim" aria-hidden="true"></div>
                    <div class="product-content">
                        <div>
                            <div class="product-top">
                                <div class="product-title-row">
                                    <span class="${dietClass}" title="${dietLabel}" aria-label="${dietLabel}"></span>
                                    <h3>${escapeHtml(product.name)}</h3>
                                </div>
                            </div>
                            <span class="product-cat-pill">${escapeHtml(product.category)} · ${product.prep_mins}m</span>
                            ${product.description ? `<p class="product-desc">${escapeHtml(product.description)}</p>` : ""}
                        </div>
                        <div class="product-footer">
                            <span class="product-price mono">${formatMoney(product.price)}</span>
                            ${
                                cartItem
                                    ? `<div class="qty-stepper">
                                        <button type="button" class="qty-btn" data-qty-id="${product.id}" data-delta="-1" aria-label="Decrease quantity of ${escapeHtml(product.name)}">-</button>
                                        <span class="qty-val mono">${cartItem.quantity}</span>
                                        <button type="button" class="qty-btn" data-qty-id="${product.id}" data-delta="1" aria-label="Increase quantity of ${escapeHtml(product.name)}">+</button>
                                       </div>`
                                    : `<button type="button" class="btn-add-item" data-add-id="${product.id}">+ Add</button>`
                            }
                        </div>
                    </div>
                </article>
            `;
        })
        .join("");

    container.querySelectorAll(".product-bg-img").forEach((img) => {
        img.addEventListener("error", () => {
            if (img.dataset.fallbackApplied) return;
            img.dataset.fallbackApplied = "1";
            img.src = img.dataset.fallback;
        });
    });

    container.querySelectorAll("[data-add-id]").forEach((btn) => {
        btn.addEventListener("click", () => addToCart(Number(btn.dataset.addId)));
    });
    container.querySelectorAll("[data-qty-id]").forEach((btn) => {
        btn.addEventListener("click", () =>
            changeQuantity(Number(btn.dataset.qtyId), Number(btn.dataset.delta))
        );
    });
}

// --- Cart & Totals ---
function addToCart(id) {
    const existing = state.cart.find((c) => c.id === id);
    if (existing) {
        existing.quantity += 1;
    } else {
        state.cart.push({ id, quantity: 1, notes: "" });
    }
    renderCart();
    renderPosProducts();
}

function changeQuantity(id, delta) {
    const item = state.cart.find((c) => c.id === id);
    if (!item) return;
    item.quantity += delta;
    if (item.quantity <= 0) {
        state.cart = state.cart.filter((c) => c.id !== id);
    }
    renderCart();
    renderPosProducts();
}

function calculateBillTotals() {
    let subtotal = 0;
    for (const item of state.cart) {
        const product = state.menu.find((p) => p.id === item.id);
        if (product) subtotal += product.price * item.quantity;
    }
    const discountPct = Math.min(50, Math.max(0, Number(document.getElementById("discountInput").value || 0)));
    const applyGst = document.getElementById("applyGst").checked;

    const discountAmt = subtotal * (discountPct / 100);
    const taxable = Math.max(0, subtotal - discountAmt);
    const taxAmt = applyGst ? taxable * 0.05 : 0;
    const grandTotal = taxable + taxAmt;

    return { subtotal, discountPct, discountAmt, taxAmt, grandTotal };
}

function updateSummaryDisplay() {
    const { subtotal, discountAmt, taxAmt, grandTotal } = calculateBillTotals();
    document.getElementById("summarySubtotal").textContent = formatMoneyFixed(subtotal);
    document.getElementById("summaryDiscount").textContent = `-${formatMoneyFixed(discountAmt)}`;
    document.getElementById("summaryTax").textContent = formatMoneyFixed(taxAmt);
    document.getElementById("total").textContent = formatMoneyFixed(grandTotal);
    document.getElementById("upiPayableAmount").textContent = formatMoneyFixed(grandTotal);
    document.getElementById("modalUpiAmount").textContent = formatMoneyFixed(grandTotal);
}

function renderCart() {
    const container = document.getElementById("cart");
    const countEl = document.getElementById("cartCount");

    const totalItems = state.cart.reduce((sum, i) => sum + i.quantity, 0);
    countEl.textContent = totalItems;

    if (state.cart.length === 0) {
        container.innerHTML = `<p class="cart-empty">No items added yet. Tap a dish from the menu.</p>`;
        updateSummaryDisplay();
        return;
    }

    container.innerHTML = state.cart
        .map((item) => {
            const product = state.menu.find((p) => p.id === item.id);
            if (!product) return "";
            const lineSub = product.price * item.quantity;

            return `
                <div class="cart-item">
                    <div class="cart-item-main">
                        <div class="cart-item-info">
                            <strong>${escapeHtml(product.name)}</strong>
                            <span>${formatMoney(product.price)} × ${item.quantity} = <b class="mono">${formatMoney(lineSub)}</b></span>
                        </div>
                        <div class="qty-stepper">
                            <button type="button" class="qty-btn" data-cart-qty="${product.id}" data-delta="-1" aria-label="Decrease ${escapeHtml(product.name)}">-</button>
                            <span class="qty-val mono">${item.quantity}</span>
                            <button type="button" class="qty-btn" data-cart-qty="${product.id}" data-delta="1" aria-label="Increase ${escapeHtml(product.name)}">+</button>
                        </div>
                    </div>
                    <input type="text" class="cart-note-input" data-cart-note="${product.id}"
                        value="${escapeHtml(item.notes)}" placeholder="Add kitchen note (e.g. less ice, extra cheese)"
                        aria-label="Kitchen note for ${escapeHtml(product.name)}" maxlength="80">
                </div>
            `;
        })
        .join("");

    container.querySelectorAll("[data-cart-qty]").forEach((btn) => {
        btn.addEventListener("click", () => {
            changeQuantity(Number(btn.dataset.cartQty), Number(btn.dataset.delta));
        });
    });

    container.querySelectorAll("[data-cart-note]").forEach((input) => {
        input.addEventListener("input", () => {
            const id = Number(input.dataset.cartNote);
            const target = state.cart.find((c) => c.id === id);
            if (target) target.notes = input.value;
        });
    });

    updateSummaryDisplay();
}

// --- Tables Management ---
async function loadTables() {
    try {
        state.tables = await apiJson("/api/tables");
        populateTableDropdown();
        renderTablesGrid();
    } catch (err) {
        showToast(err.message);
    }
}

function populateTableDropdown() {
    const select = document.getElementById("tableSelect");
    const current = select.value;

    const options = [
        `<option value="">Walk-in / Counter (No table)</option>`,
        ...state.tables.map((t) => {
            const disabled = t.status !== "Available" ? "disabled" : "";
            const statusText = t.status === "Available" ? `${t.capacity} seats` : `Occupied (${t.invoice_no || "Active"})`;
            return `<option value="${t.id}" ${disabled}>${escapeHtml(t.code)} — ${escapeHtml(t.label)} (${escapeHtml(statusText)})</option>`;
        }),
    ];
    select.innerHTML = options.join("");
    if (current && select.querySelector(`option[value="${CSS.escape(current)}"]:not(:disabled)`)) {
        select.value = current;
    }
}

function renderTablesGrid() {
    const grid = document.getElementById("tablesGrid");
    grid.innerHTML = state.tables
        .map((table) => {
            const isAvailable = table.status === "Available";
            return `
                <article class="table-card ${isAvailable ? "is-available" : "is-occupied"}">
                    <div class="table-card-head">
                        <div>
                            <div class="table-code">${escapeHtml(table.code)}</div>
                            <p class="muted-text">${escapeHtml(table.label)} · ${table.capacity} Seats</p>
                        </div>
                        <span class="badge ${isAvailable ? "badge-success" : "badge-warn"}">
                            ${escapeHtml(table.status)}
                        </span>
                    </div>

                    ${
                        isAvailable
                            ? `<p class="muted-text">Ready for new guests.</p>
                               <div class="table-actions">
                                   <button type="button" class="btn-primary-sm" data-assign-table="${table.id}">Start Dine-In Order</button>
                               </div>`
                            : `<div>
                                   <p><strong>${escapeHtml(table.customer_name || "Guest")}</strong> · <span class="mono">${escapeHtml(table.invoice_no || "")}</span></p>
                                   <p class="muted-text">Bill: <strong class="mono">${formatMoneyFixed(table.order_total || 0)}</strong> (${escapeHtml(table.payment_status || "Unpaid")})</p>
                               </div>
                               <div class="table-actions">
                                   ${
                                       table.current_order_id
                                           ? `<button type="button" class="btn-secondary-sm" data-view-order="${table.current_order_id}">View Bill</button>`
                                           : ""
                                   }
                                   ${
                                       table.payment_status === "Unpaid" && table.current_order_id
                                           ? `<button type="button" class="btn-primary-sm" data-settle-order="${table.current_order_id}">Settle Payment</button>`
                                           : `<button type="button" class="btn-primary-sm" data-free-table="${table.id}">Clear Table</button>`
                                   }
                               </div>`
                    }
                </article>
            `;
        })
        .join("");

    grid.querySelectorAll("[data-assign-table]").forEach((btn) => {
        btn.addEventListener("click", () => {
            const tableId = btn.dataset.assignTable;
            document.querySelector('input[name="orderType"][value="Dine-In"]').checked = true;
            syncOrderTypeControls();
            document.getElementById("tableSelect").value = tableId;
            switchTab("panel-pos");
            showToast("Table selected for Dine-In order");
        });
    });

    grid.querySelectorAll("[data-view-order]").forEach((btn) => {
        btn.addEventListener("click", () => openReceiptModal(Number(btn.dataset.viewOrder)));
    });

    grid.querySelectorAll("[data-settle-order]").forEach((btn) => {
        btn.addEventListener("click", () => openSettleModal(Number(btn.dataset.settleOrder)));
    });

    grid.querySelectorAll("[data-free-table]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            try {
                const res = await apiJson(`/api/tables/${btn.dataset.freeTable}/free`, { method: "POST" });
                showToast(res.message);
                await Promise.all([loadTables(), loadStats()]);
            } catch (err) {
                showToast(err.message);
            }
        });
    });
}

// --- Kitchen Display System (KDS) ---
async function loadKds() {
    try {
        const allOrders = await apiJson("/api/orders");
        const active = allOrders.filter((o) =>
            ["Pending", "Preparing", "Ready"].includes(o.kitchen_status)
        );

        const grid = document.getElementById("kdsGrid");
        if (active.length === 0) {
            grid.innerHTML = `<p class="cart-empty">All kitchen tickets are served. No pending orders.</p>`;
            return;
        }

        grid.innerHTML = active
            .map((order) => {
                const badgeClass =
                    order.kitchen_status === "Ready"
                        ? "badge-success"
                        : order.kitchen_status === "Preparing"
                        ? "badge-info"
                        : "badge-warn";

                const nextAction =
                    order.kitchen_status === "Pending"
                        ? { next: "Preparing", label: "Start Preparing" }
                        : order.kitchen_status === "Preparing"
                        ? { next: "Ready", label: "Mark Ready" }
                        : { next: "Served", label: "Mark Served" };

                return `
                    <article class="kds-ticket status-${escapeHtml(order.kitchen_status)}">
                        <div class="kds-head">
                            <div>
                                <strong class="mono">${escapeHtml(order.invoice_no || "#" + order.id)}</strong>
                                <p class="muted-text">${escapeHtml(order.order_type)}${order.table_label ? " · Table " + escapeHtml(order.table_label) : ""} · ${escapeHtml(order.customer_name)}</p>
                            </div>
                            <span class="badge ${badgeClass}">${escapeHtml(order.kitchen_status)}</span>
                        </div>

                        <ul class="kds-items">
                            ${(order.items || [])
                                .map(
                                    (it) => `
                                    <li>
                                        <span><strong>${it.quantity}×</strong> ${escapeHtml(it.product_name)}${it.notes ? ` <em class="kds-note">(${escapeHtml(it.notes)})</em>` : ""}</span>
                                    </li>
                                `
                                )
                                .join("")}
                        </ul>

                        ${order.notes ? `<p class="kds-note">Order Note: ${escapeHtml(order.notes)}</p>` : ""}

                        <div class="kds-footer">
                            <button type="button" class="btn-primary-sm" data-kds-id="${order.id}" data-kds-next="${nextAction.next}">
                                ${nextAction.label}
                            </button>
                            <button type="button" class="btn-xs btn-xs-danger" data-kds-id="${order.id}" data-kds-next="Cancelled">
                                Cancel
                            </button>
                        </div>
                    </article>
                `;
            })
            .join("");

        grid.querySelectorAll("[data-kds-id]").forEach((btn) => {
            btn.addEventListener("click", async () => {
                await updateKitchenStatus(Number(btn.dataset.kdsId), btn.dataset.kdsNext);
            });
        });
    } catch (err) {
        showToast(err.message);
    }
}

async function updateKitchenStatus(orderId, kitchenStatus) {
    try {
        const res = await apiJson(`/api/orders/${orderId}/kitchen`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ kitchen_status: kitchenStatus }),
        });
        showToast(res.message);
        await Promise.all([loadKds(), loadStats(), loadTables(), loadOrders()]);
    } catch (err) {
        showToast(err.message);
    }
}

// --- Orders & Bills History ---
async function loadOrders() {
    try {
        const params = new URLSearchParams();
        const q = document.getElementById("orderSearch").value.trim();
        const type = document.getElementById("filterOrderType").value;
        const pay = document.getElementById("filterPaymentStatus").value;
        if (q) params.set("q", q);
        if (type) params.set("order_type", type);
        if (pay) params.set("payment_status", pay);

        const orders = await apiJson(`/api/orders?${params.toString()}`);
        state.orders = orders;

        const tbody = document.getElementById("ordersBody");
        if (orders.length === 0) {
            tbody.innerHTML = `<tr><td colspan="9" class="cart-empty">No matching orders found.</td></tr>`;
            return;
        }

        tbody.innerHTML = orders
            .map((order) => {
                const itemsSummary = (order.items || [])
                    .map((i) => `${i.quantity}× ${i.product_name}`)
                    .join(", ");

                const payBadge =
                    order.payment_status === "Paid"
                        ? "badge-success"
                        : order.payment_status === "Refunded"
                        ? "badge-danger"
                        : "badge-warn";

                const kBadge =
                    order.kitchen_status === "Served"
                        ? "badge-success"
                        : order.kitchen_status === "Cancelled"
                        ? "badge-danger"
                        : order.kitchen_status === "Ready"
                        ? "badge-info"
                        : "badge-warn";

                return `
                    <tr>
                        <td data-label="Invoice" class="mono"><strong>${escapeHtml(order.invoice_no || "#" + order.id)}</strong></td>
                        <td data-label="Customer">
                            <div>${escapeHtml(order.customer_name)}</div>
                            ${order.phone ? `<small class="muted-text mono">${escapeHtml(order.phone)}</small>` : ""}
                        </td>
                        <td data-label="Type / Table">${escapeHtml(order.order_type)}${order.table_label ? ` (${escapeHtml(order.table_label)})` : ""}</td>
                        <td data-label="Items">${escapeHtml(itemsSummary || "—")}</td>
                        <td data-label="Kitchen"><span class="badge ${kBadge}">${escapeHtml(order.kitchen_status)}</span></td>
                        <td data-label="Payment">
                            <span class="badge ${payBadge}">${escapeHtml(order.payment_status)}</span>
                            <small class="muted-text"> ${escapeHtml(order.payment_method)}</small>
                        </td>
                        <td data-label="Total" class="mono"><strong>${formatMoneyFixed(order.total)}</strong></td>
                        <td data-label="Date & Time" class="mono">${escapeHtml(order.order_date)}</td>
                        <td data-label="Actions">
                            <div class="table-row-actions">
                                <button type="button" class="btn-xs" data-bill-id="${order.id}">Bill</button>
                                ${
                                    order.payment_status === "Unpaid" && order.kitchen_status !== "Cancelled"
                                        ? `<button type="button" class="btn-xs" data-pay-id="${order.id}">Settle</button>`
                                        : ""
                                }
                                ${
                                    order.kitchen_status !== "Cancelled" && order.kitchen_status !== "Served"
                                        ? `<button type="button" class="btn-xs btn-xs-danger" data-cancel-id="${order.id}">Cancel</button>`
                                        : ""
                                }
                            </div>
                        </td>
                    </tr>
                `;
            })
            .join("");

        tbody.querySelectorAll("[data-bill-id]").forEach((btn) => {
            btn.addEventListener("click", () => openReceiptModal(Number(btn.dataset.billId)));
        });
        tbody.querySelectorAll("[data-pay-id]").forEach((btn) => {
            btn.addEventListener("click", () => openSettleModal(Number(btn.dataset.payId)));
        });
        tbody.querySelectorAll("[data-cancel-id]").forEach((btn) => {
            btn.addEventListener("click", () => updateKitchenStatus(Number(btn.dataset.cancelId), "Cancelled"));
        });
    } catch (err) {
        showToast(err.message);
    }
}

// --- Receipt Modal & Settle Modal ---
async function openReceiptModal(orderId) {
    try {
        const order = await apiJson(`/api/orders/${orderId}`);
        const halfTax = Number(order.tax_amount || 0) / 2;
        const halfPct = Number(order.tax_percent || 0) / 2;

        document.getElementById("receiptContent").innerHTML = `
            <div class="receipt-center">
                <strong>THE ROAST &amp; CRUMB CAFE</strong><br>
                <span>MG Road, Artisan Square</span><br>
                <span>GSTIN: 29ABCDE1234F1Z5 · FSSAI: 1122334455</span>
            </div>
            <hr class="receipt-divider">
            <div class="receipt-meta-grid">
                <div><strong>Inv:</strong> ${escapeHtml(order.invoice_no || "#" + order.id)}</div>
                <div><strong>KOT:</strong> #${order.id}</div>
                <div><strong>Type:</strong> ${escapeHtml(order.order_type)}${order.table_label ? " (" + escapeHtml(order.table_label) + ")" : ""}</div>
                <div><strong>Date:</strong> ${escapeHtml(order.order_date)}</div>
                <div><strong>Guest:</strong> ${escapeHtml(order.customer_name)}</div>
                <div><strong>Pay:</strong> ${escapeHtml(order.payment_method)} (${escapeHtml(order.payment_status)})</div>
                ${order.upi_ref ? `<div style="grid-column: 1 / -1;"><strong>UPI Ref:</strong> ${escapeHtml(order.upi_ref)}</div>` : ""}
            </div>
            <hr class="receipt-divider">
            <table class="receipt-items-table">
                <thead>
                    <tr>
                        <th>Item</th>
                        <th>Qty</th>
                        <th>Rate</th>
                        <th>Amt</th>
                    </tr>
                </thead>
                <tbody>
                    ${(order.items || [])
                        .map(
                            (it) => `
                            <tr>
                                <td>${escapeHtml(it.product_name)}${it.notes ? `<br><small>(${escapeHtml(it.notes)})</small>` : ""}</td>
                                <td>${it.quantity}</td>
                                <td>${Number(it.price).toFixed(0)}</td>
                                <td>${Number(it.subtotal).toFixed(2)}</td>
                            </tr>
                        `
                        )
                        .join("")}
                </tbody>
            </table>
            <hr class="receipt-divider">
            <div class="receipt-totals">
                <div><span>Subtotal</span><span>${formatMoneyFixed(order.subtotal || order.total)}</span></div>
                ${
                    Number(order.discount_amount) > 0
                        ? `<div><span>Discount (${order.discount_percent}%)</span><span>-${formatMoneyFixed(order.discount_amount)}</span></div>`
                        : ""
                }
                ${
                    Number(order.tax_amount) > 0
                        ? `<div><span>CGST (${halfPct}%)</span><span>${formatMoneyFixed(halfTax)}</span></div>
                           <div><span>SGST (${halfPct}%)</span><span>${formatMoneyFixed(halfTax)}</span></div>`
                        : ""
                }
                <div class="receipt-grand"><span>GRAND TOTAL</span><span>${formatMoneyFixed(order.total)}</span></div>
            </div>
            <hr class="receipt-divider">
            <p class="receipt-center">Thank you for dining with us!</p>
        `;

        document.getElementById("receiptDialog").showModal();
    } catch (err) {
        showToast(err.message);
    }
}

async function openSettleModal(orderId) {
    try {
        const order = await apiJson(`/api/orders/${orderId}`);
        state.settleTargetOrderId = orderId;
        document.getElementById("settleSummary").textContent =
            `${order.invoice_no} — ${order.customer_name}${order.table_label ? ` (Table ${order.table_label})` : ""} · Amount Due: ${formatMoneyFixed(order.total)}`;
        document.getElementById("settleUpiAmount").textContent = formatMoneyFixed(order.total);
        document.getElementById("settleUpiRef").value = "";
        document.querySelector('input[name="settleMethod"][value="Cash"]').checked = true;
        document.getElementById("settleUpiBox").hidden = true;
        document.getElementById("releaseTableCheck").checked = Boolean(order.table_id);
        document.getElementById("releaseTableCheck").parentElement.hidden = !order.table_id;
        document.getElementById("settleDialog").showModal();
    } catch (err) {
        showToast(err.message);
    }
}

function syncCheckoutPaymentUI() {
    const selected = document.querySelector('input[name="paymentMethod"]:checked');
    const isUpi = selected && selected.value === "UPI";
    document.getElementById("checkoutUpiBox").hidden = !isUpi;
}

// --- Checkout & Form Validation ---
function syncOrderTypeControls() {
    const orderType = document.querySelector('input[name="orderType"]:checked').value;
    const isDineIn = orderType === "Dine-In";
    const isDelivery = orderType === "Delivery";

    document.getElementById("tableSelectField").hidden = !isDineIn;
    document.getElementById("payLaterOption").hidden = !isDineIn;

    if (!isDineIn && document.querySelector('input[name="paymentMethod"]:checked').value === "Pending") {
        document.querySelector('input[name="paymentMethod"][value="Cash"]').checked = true;
    }
    syncCheckoutPaymentUI();

    const phoneInput = document.getElementById("phone");
    const phoneReqBadge = document.getElementById("phoneReqBadge");
    phoneInput.required = isDelivery;
    phoneReqBadge.textContent = isDelivery ? "(Required for Delivery)" : "(Optional)";
}

function validatePhoneField() {
    const phoneInput = document.getElementById("phone");
    const errorEl = document.getElementById("phoneError");
    const val = phoneInput.value.trim();

    if (phoneInput.required && !val) {
        phoneInput.setAttribute("aria-invalid", "true");
        errorEl.textContent = "Phone number is required for delivery orders.";
        return false;
    }
    if (val && !/^[0-9+\s-]{7,15}$/.test(val)) {
        phoneInput.setAttribute("aria-invalid", "true");
        errorEl.textContent = "Enter a valid 7–15 digit phone number.";
        return false;
    }
    phoneInput.removeAttribute("aria-invalid");
    errorEl.textContent = "";
    return true;
}

function initCheckoutForm() {
    const form = document.getElementById("checkoutForm");
    const phoneInput = document.getElementById("phone");
    const errorAlert = document.getElementById("checkoutError");
    const discountInput = document.getElementById("discountInput");

    document.querySelectorAll('input[name="orderType"]').forEach((radio) => {
        radio.addEventListener("change", () => {
            syncOrderTypeControls();
            validatePhoneField();
        });
    });

    document.querySelectorAll('input[name="paymentMethod"]').forEach((radio) => {
        radio.addEventListener("change", syncCheckoutPaymentUI);
    });

    phoneInput.addEventListener("blur", validatePhoneField);
    phoneInput.addEventListener("input", () => {
        phoneInput.removeAttribute("aria-invalid");
        document.getElementById("phoneError").textContent = "";
    });

    document.querySelectorAll(".preset-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
            discountInput.value = btn.dataset.discount;
            document.querySelectorAll(".preset-btn").forEach((b) => b.classList.remove("is-active"));
            btn.classList.add("is-active");
            updateSummaryDisplay();
        });
    });

    discountInput.addEventListener("input", () => {
        document.querySelectorAll(".preset-btn").forEach((b) => {
            b.classList.toggle("is-active", b.dataset.discount === discountInput.value);
        });
        updateSummaryDisplay();
    });

    document.getElementById("applyGst").addEventListener("change", updateSummaryDisplay);

    document.getElementById("clearCartBtn").addEventListener("click", () => {
        state.cart = [];
        renderCart();
        renderPosProducts();
        errorAlert.hidden = true;
    });

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        errorAlert.hidden = true;

        if (!validatePhoneField()) {
            phoneInput.focus();
            return;
        }

        if (state.cart.length === 0) {
            errorAlert.textContent = "Please add at least one menu item before placing an order.";
            errorAlert.hidden = false;
            return;
        }

        const submitBtn = document.getElementById("placeOrderBtn");
        submitBtn.disabled = true;
        submitBtn.textContent = "Saving Order...";

        try {
            const orderType = document.querySelector('input[name="orderType"]:checked').value;
            const paymentMethod = document.querySelector('input[name="paymentMethod"]:checked').value;
            const payload = {
                customer: document.getElementById("customer").value.trim(),
                phone: phoneInput.value.trim(),
                order_type: orderType,
                table_id: orderType === "Dine-In" ? document.getElementById("tableSelect").value : null,
                payment_method: paymentMethod,
                upi_ref: paymentMethod === "UPI" ? document.getElementById("checkoutUpiRef").value.trim() : "",
                discount_percent: Number(discountInput.value || 0),
                apply_gst: document.getElementById("applyGst").checked,
                notes: document.getElementById("orderNotes").value.trim(),
                cart: state.cart,
            };

            const res = await apiJson("/api/orders", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });

            showToast(`Order ${res.invoice_no} placed (${formatMoneyFixed(res.total)})`);

            state.cart = [];
            form.reset();
            discountInput.value = "0";
            document.querySelectorAll(".preset-btn").forEach((b) =>
                b.classList.toggle("is-active", b.dataset.discount === "0")
            );
            syncOrderTypeControls();
            renderCart();
            renderPosProducts();

            await Promise.all([loadStats(), loadTables(), loadOrders(), loadKds()]);
            await openReceiptModal(res.order_id);
        } catch (err) {
            errorAlert.textContent = err.message;
            errorAlert.hidden = false;
        } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = "Place Order & Generate Bill";
        }
    });
}

// --- Menu Manager (CRUD) ---
function renderMenuManager() {
    const container = document.getElementById("menuManagerList");
    if (state.menu.length === 0) {
        container.innerHTML = `<p class="cart-empty">No menu items yet.</p>`;
        return;
    }

    container.innerHTML = state.menu
        .map((item) => {
            const dietClass = item.is_veg ? "veg-mark" : "nonveg-mark";
            return `
                <div class="menu-manage-row">
                    <div class="menu-manage-item-info">
                        <img src="${escapeHtml(getProductImage(item))}" alt="" class="menu-manage-thumb" loading="lazy" decoding="async">
                        <div>
                            <div class="product-title-row">
                                <span class="${dietClass}" aria-hidden="true"></span>
                                <strong>${escapeHtml(item.name)}</strong>
                                <span class="badge ${item.available ? "badge-success" : "badge-danger"}">
                                    ${item.available ? "In Stock" : "Out of Stock"}
                                </span>
                            </div>
                            <small class="muted-text">${escapeHtml(item.category)} · ${item.prep_mins}m prep</small>
                        </div>
                    </div>
                    <div class="menu-manage-actions">
                        <label class="visually-hidden" for="price-${item.id}">Price for ${escapeHtml(item.name)}</label>
                        <input type="number" id="price-${item.id}" class="price-inline-input mono"
                            min="1" step="0.5" value="${item.price}" data-price-id="${item.id}">
                        <button type="button" class="btn-xs" data-save-price="${item.id}">Save ₹</button>
                        <button type="button" class="btn-xs" data-toggle-avail="${item.id}" data-avail="${item.available ? 0 : 1}">
                            ${item.available ? "Mark Unavailable" : "Mark Available"}
                        </button>
                        <button type="button" class="btn-xs btn-xs-danger" data-delete-item="${item.id}">Delete</button>
                    </div>
                </div>
            `;
        })
        .join("");

    container.querySelectorAll("[data-save-price]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.savePrice;
            const input = container.querySelector(`[data-price-id="${id}"]`);
            try {
                await apiJson(`/api/menu/${id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ price: Number(input.value) }),
                });
                showToast("Price updated");
                await loadMenu();
            } catch (err) {
                showToast(err.message);
            }
        });
    });

    container.querySelectorAll("[data-toggle-avail]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.toggleAvail;
            const available = btn.dataset.avail === "1";
            try {
                await apiJson(`/api/menu/${id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ available }),
                });
                showToast(available ? "Item marked In Stock" : "Item marked Out of Stock");
                await loadMenu();
            } catch (err) {
                showToast(err.message);
            }
        });
    });

    container.querySelectorAll("[data-delete-item]").forEach((btn) => {
        btn.addEventListener("click", async () => {
            const id = btn.dataset.deleteItem;
            try {
                await apiJson(`/api/menu/${id}`, { method: "DELETE" });
                state.cart = state.cart.filter((c) => c.id !== Number(id));
                renderCart();
                showToast("Menu item deleted");
                await loadMenu();
            } catch (err) {
                showToast(err.message);
            }
        });
    });
}

function initMenuManagerForm() {
    const form = document.getElementById("menuItemForm");
    const nameInput = document.getElementById("newItemName");
    const priceInput = document.getElementById("newItemPrice");
    const nameErr = document.getElementById("newItemNameErr");
    const priceErr = document.getElementById("newItemPriceErr");

    const validateName = () => {
        if (!nameInput.value.trim()) {
            nameInput.setAttribute("aria-invalid", "true");
            nameErr.textContent = "Item name is required.";
            return false;
        }
        nameInput.removeAttribute("aria-invalid");
        nameErr.textContent = "";
        return true;
    };

    const validatePrice = () => {
        if (!priceInput.value || Number(priceInput.value) <= 0) {
            priceInput.setAttribute("aria-invalid", "true");
            priceErr.textContent = "Enter a price greater than ₹0.";
            return false;
        }
        priceInput.removeAttribute("aria-invalid");
        priceErr.textContent = "";
        return true;
    };

    nameInput.addEventListener("blur", validateName);
    nameInput.addEventListener("input", () => {
        nameInput.removeAttribute("aria-invalid");
        nameErr.textContent = "";
    });
    priceInput.addEventListener("blur", validatePrice);
    priceInput.addEventListener("input", () => {
        priceInput.removeAttribute("aria-invalid");
        priceErr.textContent = "";
    });

    form.addEventListener("submit", async (e) => {
        e.preventDefault();
        const okName = validateName();
        const okPrice = validatePrice();
        if (!okName) {
            nameInput.focus();
            return;
        }
        if (!okPrice) {
            priceInput.focus();
            return;
        }

        try {
            const payload = {
                name: nameInput.value.trim(),
                category: document.getElementById("newItemCategory").value,
                price: Number(priceInput.value),
                prep_mins: Number(document.getElementById("newItemPrep").value || 5),
                is_veg: document.querySelector('input[name="is_veg"]:checked').value === "1",
                description: document.getElementById("newItemDesc").value.trim(),
                image_url: document.getElementById("newItemImage").value.trim(),
            };
            await apiJson("/api/menu", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
            });
            form.reset();
            showToast(`${payload.name} added to live menu`);
            await loadMenu();
        } catch (err) {
            showToast(err.message);
        }
    });
}

// --- Modal Controls & Filter Listeners ---
function initControls() {
    document.getElementById("menuSearchForm").addEventListener("submit", (e) => e.preventDefault());
    document.getElementById("menuSearch").addEventListener("input", (e) => {
        state.searchQuery = e.target.value;
        renderPosProducts();
    });

    const vegBtn = document.getElementById("vegOnlyBtn");
    vegBtn.addEventListener("click", () => {
        state.vegOnly = !state.vegOnly;
        vegBtn.setAttribute("aria-pressed", String(state.vegOnly));
        renderPosProducts();
    });

    document.getElementById("ordersFilterForm").addEventListener("submit", (e) => {
        e.preventDefault();
        loadOrders();
    });
    document.getElementById("filterOrderType").addEventListener("change", loadOrders);
    document.getElementById("filterPaymentStatus").addEventListener("change", loadOrders);

    document.getElementById("refreshTablesBtn").addEventListener("click", loadTables);
    document.getElementById("refreshKdsBtn").addEventListener("click", loadKds);
    document.getElementById("refreshOrdersBtn").addEventListener("click", loadOrders);

    const receiptDialog = document.getElementById("receiptDialog");
    document.getElementById("closeReceiptBtn").addEventListener("click", () => receiptDialog.close());
    document.getElementById("doneReceiptBtn").addEventListener("click", () => receiptDialog.close());
    document.getElementById("printReceiptBtn").addEventListener("click", () => window.print());

    const settleDialog = document.getElementById("settleDialog");
    document.getElementById("closeSettleBtn").addEventListener("click", () => settleDialog.close());
    document.getElementById("cancelSettleBtn").addEventListener("click", () => settleDialog.close());

    document.querySelectorAll('input[name="settleMethod"]').forEach((radio) => {
        radio.addEventListener("change", () => {
            document.getElementById("settleUpiBox").hidden = radio.value !== "UPI" || !radio.checked;
        });
    });

    const upiQrDialog = document.getElementById("upiQrDialog");
    document.getElementById("openUpiModalBtn").addEventListener("click", () => {
        updateSummaryDisplay();
        upiQrDialog.showModal();
    });
    document.getElementById("closeUpiQrBtn").addEventListener("click", () => upiQrDialog.close());
    document.getElementById("cancelUpiQrBtn").addEventListener("click", () => upiQrDialog.close());
    document.getElementById("confirmUpiOrderBtn").addEventListener("click", () => {
        upiQrDialog.close();
        document.getElementById("checkoutForm").requestSubmit();
    });

    document.getElementById("settleForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!state.settleTargetOrderId) return;
        const paymentMethod = document.querySelector('input[name="settleMethod"]:checked').value;
        const releaseTable = document.getElementById("releaseTableCheck").checked;
        const upiRef = paymentMethod === "UPI" ? document.getElementById("settleUpiRef").value.trim() : "";

        try {
            const res = await apiJson(`/api/orders/${state.settleTargetOrderId}/settle`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    payment_method: paymentMethod,
                    release_table: releaseTable,
                    upi_ref: upiRef,
                }),
            });
            settleDialog.close();
            showToast(res.message);
            await Promise.all([loadStats(), loadTables(), loadOrders(), loadKds()]);
        } catch (err) {
            showToast(err.message);
        }
    });
}

// --- App Bootstrap ---
async function bootstrap() {
    initClock();
    initTheme();
    initDialogFallbacks();
    initTabs();
    initCheckoutForm();
    initMenuManagerForm();
    initControls();
    syncOrderTypeControls();
    renderCart();

    await Promise.all([loadMenu(), loadTables(), loadStats(), loadOrders(), loadKds()]);

    // Periodic live refresh for Kitchen & Tables
    setInterval(() => {
        loadStats();
        if (state.activeTab === "panel-kds") loadKds();
        if (state.activeTab === "panel-tables") loadTables();
    }, 15000);
}

bootstrap();
