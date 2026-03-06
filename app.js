const TOKEN_KEY = "pos_api_token_v1";

const state = {
  token: localStorage.getItem(TOKEN_KEY) || "",
  currentUser: null,
  products: [],
  settings: { taxRate: 5 },
  dashboard: {
    todayRevenue: 0,
    todayTransactions: 0,
    avgTicket: 0,
    todayReturns: 0,
    todayNetRevenue: 0,
    sales: []
  },
  cart: [],
  discount: { type: "none", value: 0 },
  returnLookup: null,
  users: [],
  auditLogs: [],
  endOfDay: null,
  lastDocument: null,
  scannerMode: false,
  scannerFocusTimer: null,
  audioContext: null
};

const el = {
  loginScreen: document.getElementById("loginScreen"),
  appShell: document.getElementById("appShell"),
  sectionNav: document.getElementById("sectionNav"),
  sectionLinks: Array.from(document.querySelectorAll("#sectionNav .section-link")),
  loginForm: document.getElementById("loginForm"),
  loginUsername: document.getElementById("loginUsername"),
  loginPassword: document.getElementById("loginPassword"),
  logoutBtn: document.getElementById("logoutBtn"),
  sessionBadge: document.getElementById("sessionBadge"),
  clock: document.getElementById("clock"),
  productSearch: document.getElementById("productSearch"),
  barcodeScanInput: document.getElementById("barcodeScanInput"),
  barcodeAddBtn: document.getElementById("barcodeAddBtn"),
  scannerModeBtn: document.getElementById("scannerModeBtn"),
  productsGrid: document.getElementById("productsGrid"),
  cartBody: document.getElementById("cartBody"),
  taxRateInput: document.getElementById("taxRateInput"),
  discountTypeSelect: document.getElementById("discountTypeSelect"),
  discountValueInput: document.getElementById("discountValueInput"),
  subtotalValue: document.getElementById("subtotalValue"),
  discountAmountValue: document.getElementById("discountAmountValue"),
  netSubtotalValue: document.getElementById("netSubtotalValue"),
  taxValue: document.getElementById("taxValue"),
  totalValue: document.getElementById("totalValue"),
  cashInput: document.getElementById("cashInput"),
  checkoutBtn: document.getElementById("checkoutBtn"),
  printReceiptBtn: document.getElementById("printReceiptBtn"),
  receipt: document.getElementById("receipt"),
  returnsSection: document.getElementById("returnsSection"),
  returnInvoiceInput: document.getElementById("returnInvoiceInput"),
  loadReturnSaleBtn: document.getElementById("loadReturnSaleBtn"),
  returnSaleInfo: document.getElementById("returnSaleInfo"),
  returnItemsBody: document.getElementById("returnItemsBody"),
  returnReasonInput: document.getElementById("returnReasonInput"),
  processReturnBtn: document.getElementById("processReturnBtn"),
  adminInventorySection: document.getElementById("adminInventorySection"),
  addProductForm: document.getElementById("addProductForm"),
  nameInput: document.getElementById("nameInput"),
  barcodeInput: document.getElementById("barcodeInput"),
  categoryInput: document.getElementById("categoryInput"),
  priceInput: document.getElementById("priceInput"),
  stockInput: document.getElementById("stockInput"),
  inventoryBody: document.getElementById("inventoryBody"),
  userManagementSection: document.getElementById("userManagementSection"),
  createUserForm: document.getElementById("createUserForm"),
  newUsernameInput: document.getElementById("newUsernameInput"),
  newPasswordInput: document.getElementById("newPasswordInput"),
  newRoleInput: document.getElementById("newRoleInput"),
  usersBody: document.getElementById("usersBody"),
  endOfDaySection: document.getElementById("endOfDaySection"),
  reportDateInput: document.getElementById("reportDateInput"),
  loadReportBtn: document.getElementById("loadReportBtn"),
  closeNotesInput: document.getElementById("closeNotesInput"),
  closeDayBtn: document.getElementById("closeDayBtn"),
  downloadClosingPdfBtn: document.getElementById("downloadClosingPdfBtn"),
  downloadClosingPngBtn: document.getElementById("downloadClosingPngBtn"),
  closureStatus: document.getElementById("closureStatus"),
  eodGrossSales: document.getElementById("eodGrossSales"),
  eodDiscounts: document.getElementById("eodDiscounts"),
  eodSalesTotal: document.getElementById("eodSalesTotal"),
  eodReturnsTotal: document.getElementById("eodReturnsTotal"),
  eodNetRevenue: document.getElementById("eodNetRevenue"),
  eodTransactions: document.getElementById("eodTransactions"),
  eodSalesBody: document.getElementById("eodSalesBody"),
  eodReturnsBody: document.getElementById("eodReturnsBody"),
  auditSection: document.getElementById("auditSection"),
  auditLimitInput: document.getElementById("auditLimitInput"),
  loadAuditBtn: document.getElementById("loadAuditBtn"),
  auditBody: document.getElementById("auditBody"),
  todayRevenue: document.getElementById("todayRevenue"),
  todayTransactions: document.getElementById("todayTransactions"),
  avgTicket: document.getElementById("avgTicket"),
  todayReturns: document.getElementById("todayReturns"),
  todayNetRevenue: document.getElementById("todayNetRevenue"),
  salesHistoryBody: document.getElementById("salesHistoryBody")
};

const money = new Intl.NumberFormat("en-PK", {
  style: "currency",
  currency: "PKR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

let sectionObserver = null;
const ADMIN_SECTION_IDS = new Set([
  "adminInventorySection",
  "userManagementSection",
  "endOfDaySection",
  "auditSection"
]);
const RETURNS_SECTION_ID = "returnsSection";

async function initialize() {
  bindEvents();
  setupSectionNavigation();
  el.reportDateInput.value = localDateInputValue(new Date());
  renderClock();
  setInterval(renderClock, 1000);
  renderReturnLookup();
  renderEndOfDay();
  await restoreSession();
  renderAuthState();
  renderReceipt(null);
}

function bindEvents() {
  el.loginForm.addEventListener("submit", (event) => {
    void handleLogin(event);
  });

  el.logoutBtn.addEventListener("click", () => {
    void handleLogout();
  });

  el.productSearch.addEventListener("input", renderProducts);
  el.barcodeAddBtn.addEventListener("click", () => {
    void addByScannedBarcode();
  });
  el.barcodeScanInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void addByScannedBarcode();
    }
  });
  el.scannerModeBtn.addEventListener("click", () => {
    toggleScannerMode();
  });

  document.addEventListener("keydown", (event) => {
    handleScannerGlobalKeydown(event);
  });

  el.productsGrid.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action='add']");
    if (!button) {
      return;
    }
    addToCart(Number(button.dataset.id));
  });

  el.cartBody.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) {
      return;
    }

    const productId = Number(button.dataset.id);

    if (button.dataset.action === "inc") {
      changeQty(productId, 1);
    }
    if (button.dataset.action === "dec") {
      changeQty(productId, -1);
    }
    if (button.dataset.action === "remove") {
      removeFromCart(productId);
    }
  });

  el.taxRateInput.addEventListener("change", () => {
    void handleTaxChange();
  });

  el.discountTypeSelect.addEventListener("change", () => {
    state.discount.type = el.discountTypeSelect.value;
    if (state.discount.type === "none") {
      state.discount.value = 0;
      el.discountValueInput.value = "0";
    }
    renderCart();
  });

  el.discountValueInput.addEventListener("input", () => {
    state.discount.value = Math.max(0, Number(el.discountValueInput.value) || 0);
    renderCart();
  });

  el.checkoutBtn.addEventListener("click", () => {
    void checkout();
  });

  el.printReceiptBtn.addEventListener("click", printLastDocument);

  el.loadReturnSaleBtn.addEventListener("click", () => {
    void loadReturnSale();
  });

  el.processReturnBtn.addEventListener("click", () => {
    void processReturn();
  });

  el.addProductForm.addEventListener("submit", (event) => {
    void handleAddProduct(event);
  });

  el.inventoryBody.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) {
      return;
    }

    const productId = Number(button.dataset.id);

    if (button.dataset.action === "save-stock") {
      void saveStock(productId);
    }
    if (button.dataset.action === "delete-product") {
      void deleteProduct(productId);
    }
  });

  el.createUserForm.addEventListener("submit", (event) => {
    void createUser(event);
  });

  el.usersBody.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) {
      return;
    }

    const userId = Number(button.dataset.id);

    if (button.dataset.action === "save-user") {
      void updateUser(userId);
    }
    if (button.dataset.action === "reset-user-password") {
      void resetUserPassword(userId);
    }
    if (button.dataset.action === "delete-user") {
      void deleteUser(userId);
    }
  });

  el.loadAuditBtn.addEventListener("click", () => {
    void loadAudit();
  });

  el.loadReportBtn.addEventListener("click", () => {
    void loadEndOfDayReport();
  });

  el.closeDayBtn.addEventListener("click", () => {
    void closeDayReport();
  });

  el.downloadClosingPdfBtn.addEventListener("click", () => {
    void downloadClosingReport("pdf");
  });

  el.downloadClosingPngBtn.addEventListener("click", () => {
    void downloadClosingReport("png");
  });
}

function setupSectionNavigation() {
  if (!el.sectionNav || !el.sectionLinks.length) {
    return;
  }

  el.sectionLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      if (!state.currentUser) {
        event.preventDefault();
        return;
      }

      const targetId = link.dataset.target;
      if (!targetId) {
        return;
      }

      if (ADMIN_SECTION_IDS.has(targetId)) {
        if (!isAdmin()) {
          event.preventDefault();
          return;
        }
        setAdminSectionVisibility(targetId);
      } else {
        setAdminSectionVisibility(null);
      }
      setReturnsSectionVisibility(targetId === RETURNS_SECTION_ID);
      refreshSectionObserver();

      const targetSection = document.getElementById(targetId);
      if (!targetSection || targetSection.classList.contains("hidden")) {
        event.preventDefault();
        return;
      }

      event.preventDefault();
      setActiveSectionLink(targetId);
      targetSection.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

function setActiveSectionLink(sectionId) {
  el.sectionLinks.forEach((link) => {
    const active = link.dataset.target === sectionId;
    link.classList.toggle("active", active);

    if (active) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
}

function setAdminSectionVisibility(activeSectionId) {
  const canViewAdminSections = isAdmin();
  const adminSections = [
    el.adminInventorySection,
    el.userManagementSection,
    el.endOfDaySection,
    el.auditSection
  ];

  adminSections.forEach((section) => {
    if (!section) {
      return;
    }

    const showSection = canViewAdminSections && section.id === activeSectionId;
    section.classList.toggle("hidden", !showSection);
  });
}

function setReturnsSectionVisibility(show) {
  if (!el.returnsSection) {
    return;
  }
  el.returnsSection.classList.toggle("hidden", !show);
}

function disconnectSectionObserver() {
  if (!sectionObserver) {
    return;
  }

  sectionObserver.disconnect();
  sectionObserver = null;
}

function handleSectionIntersections(entries) {
  const visibleEntries = entries
    .filter((entry) => entry.isIntersecting && !entry.target.classList.contains("hidden"))
    .sort((a, b) => b.intersectionRatio - a.intersectionRatio);

  if (!visibleEntries.length) {
    return;
  }

  setActiveSectionLink(visibleEntries[0].target.id);
}

function refreshSectionObserver() {
  disconnectSectionObserver();

  if (!state.currentUser || !el.sectionLinks.length) {
    return;
  }

  const sectionsToObserve = [];
  const seen = new Set();

  for (const link of el.sectionLinks) {
    if (link.classList.contains("hidden")) {
      continue;
    }

    const sectionId = link.dataset.target;
    if (!sectionId || seen.has(sectionId)) {
      continue;
    }

    const section = document.getElementById(sectionId);
    if (!section || section.classList.contains("hidden")) {
      continue;
    }

    seen.add(sectionId);
    sectionsToObserve.push(section);
  }

  if (!sectionsToObserve.length) {
    return;
  }

  sectionObserver = new IntersectionObserver(handleSectionIntersections, {
    threshold: [0.22, 0.4, 0.65],
    rootMargin: "-18% 0px -50% 0px"
  });

  sectionsToObserve.forEach((section) => {
    sectionObserver.observe(section);
  });

  const activeLink = el.sectionLinks.find((link) => link.classList.contains("active") && !link.classList.contains("hidden"));
  const hasValidActiveLink =
    Boolean(activeLink) && sectionsToObserve.some((section) => section.id === activeLink.dataset.target);

  if (!hasValidActiveLink) {
    setActiveSectionLink(sectionsToObserve[0].id);
  }
}

function renderClock() {
  el.clock.textContent = new Date().toLocaleString("en-PK", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

function localDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function restoreSession() {
  if (!state.token) {
    return;
  }

  try {
    const result = await api("/api/session");
    state.currentUser = result.user;
    await loadAllData();
  } catch {
    clearAuth();
  }
}

async function handleLogin(event) {
  event.preventDefault();

  const username = el.loginUsername.value.trim();
  const password = el.loginPassword.value;

  if (!username || !password) {
    alert("Enter username and password.");
    return;
  }

  try {
    const result = await api("/api/login", {
      method: "POST",
      body: JSON.stringify({ username, password })
    });

    state.token = result.token;
    localStorage.setItem(TOKEN_KEY, state.token);
    state.currentUser = result.user;
    state.cart = [];
    state.lastDocument = null;
    el.loginForm.reset();

    await loadAllData();
    renderReceipt(null);
    renderAuthState();
  } catch (error) {
    alert(error.message);
  }
}

async function handleLogout() {
  try {
    if (state.token) {
      await api("/api/logout", { method: "POST" });
    }
  } catch {
    // ignore logout failures
  }

  clearAuth();
  renderReceipt(null);
  renderAuthState();
}

function clearAuth() {
  state.token = "";
  state.currentUser = null;
  state.products = [];
  state.users = [];
  state.auditLogs = [];
  state.endOfDay = null;
  state.returnLookup = null;
  state.cart = [];
  state.lastDocument = null;
  state.discount = { type: "none", value: 0 };
  state.dashboard = {
    todayRevenue: 0,
    todayTransactions: 0,
    avgTicket: 0,
    todayReturns: 0,
    todayNetRevenue: 0,
    sales: []
  };

  localStorage.removeItem(TOKEN_KEY);
  setScannerMode(false);
}

function renderAuthState() {
  const isLoggedIn = Boolean(state.currentUser);
  const adminMode = isLoggedIn && isAdmin();

  el.loginScreen.classList.toggle("hidden", isLoggedIn);
  el.appShell.classList.toggle("hidden", !isLoggedIn);
  el.sectionLinks.forEach((link) => {
    if (link.dataset.adminLink === "true") {
      link.classList.toggle("hidden", !adminMode);
    }
  });

  if (!isLoggedIn) {
    disconnectSectionObserver();
    setAdminSectionVisibility(null);
    setReturnsSectionVisibility(false);
    setActiveSectionLink("productsSection");
    renderAll();
    return;
  }

  el.sessionBadge.textContent = `${state.currentUser.username} (${adminMode ? "Admin" : "Cashier"})`;

  setAdminSectionVisibility(null);
  setReturnsSectionVisibility(false);

  el.taxRateInput.disabled = !adminMode;

  setActiveSectionLink("productsSection");
  renderAll();
  refreshSectionObserver();
}

async function loadAllData() {
  const [productsResult, settingsResult, dashboardResult] = await Promise.all([
    api("/api/products"),
    api("/api/settings"),
    api("/api/dashboard?limit=12")
  ]);

  state.products = productsResult.products || [];
  state.settings.taxRate = Number(settingsResult.taxRate || 0);
  state.dashboard = dashboardResult || state.dashboard;

  el.taxRateInput.value = Number(state.settings.taxRate).toFixed(1);

  if (isAdmin()) {
    await Promise.all([loadUsers(), loadAudit(), loadEndOfDayReport(true)]);
  }

  renderAll();
}

function renderAll() {
  renderProducts();
  renderCart();
  renderReturnLookup();
  renderInventory();
  renderUsers();
  renderAudit();
  renderEndOfDay();
  renderDashboard();
}

function renderProducts() {
  const query = el.productSearch.value.trim().toLowerCase();

  const filtered = state.products.filter((item) => {
    if (!query) {
      return true;
    }

    return (
      item.name.toLowerCase().includes(query) ||
      item.category.toLowerCase().includes(query) ||
      item.barcode.toLowerCase().includes(query)
    );
  });

  if (!filtered.length) {
    el.productsGrid.innerHTML = "<p>No products match your search.</p>";
    return;
  }

  el.productsGrid.innerHTML = filtered
    .map((item) => {
      const outOfStock = item.stock <= 0;
      const lowStock = item.stock > 0 && item.stock <= 5;

      return `
        <article class="product-card">
          <h4>${escapeHtml(item.name)}</h4>
          <p class="product-meta">${escapeHtml(item.category)}</p>
          <p class="product-meta">Barcode: ${escapeHtml(item.barcode)}</p>
          <p class="product-meta ${lowStock ? "low-stock" : ""}">Stock: ${item.stock}</p>
          <div class="product-footer">
            <span class="price">${money.format(item.price)}</span>
            <button type="button" data-action="add" data-id="${item.id}" ${outOfStock ? "disabled" : ""}>Add</button>
          </div>
        </article>
      `;
    })
    .join("");
}

async function addByScannedBarcode() {
  const barcode = el.barcodeScanInput.value.trim();
  if (!barcode) {
    return;
  }

  const product = state.products.find((item) => item.barcode === barcode);
  if (!product) {
    await playBeep(false);
    alert("No product found for this barcode.");
    return;
  }

  addToCart(product.id);
  el.barcodeScanInput.value = "";
  el.barcodeScanInput.focus();
  await playBeep(true);
}

function toggleScannerMode() {
  if (!state.currentUser) {
    return;
  }
  setScannerMode(!state.scannerMode);
}

function setScannerMode(enabled) {
  state.scannerMode = enabled;
  el.scannerModeBtn.textContent = enabled ? "Scanner Mode: On" : "Scanner Mode: Off";
  el.scannerModeBtn.classList.toggle("scanner-on", enabled);

  if (state.scannerFocusTimer) {
    clearInterval(state.scannerFocusTimer);
    state.scannerFocusTimer = null;
  }

  if (!enabled) {
    return;
  }

  el.barcodeScanInput.focus();
  state.scannerFocusTimer = setInterval(() => {
    if (!state.scannerMode || !state.currentUser) {
      return;
    }

    if (document.activeElement !== el.barcodeScanInput) {
      el.barcodeScanInput.focus();
    }
  }, 700);
}

function handleScannerGlobalKeydown(event) {
  if (!state.scannerMode || !state.currentUser) {
    return;
  }

  if (event.key === "Escape") {
    setScannerMode(false);
    return;
  }

  const active = document.activeElement;
  const inEditable =
    Boolean(active) &&
    (active.tagName === "INPUT" ||
      active.tagName === "TEXTAREA" ||
      active.tagName === "SELECT" ||
      active.isContentEditable);

  if (event.key === "Enter") {
    if (!inEditable && el.barcodeScanInput.value.trim()) {
      event.preventDefault();
      void addByScannedBarcode();
    }
    return;
  }

  if (
    event.key.length === 1 &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.metaKey &&
    !inEditable
  ) {
    event.preventDefault();
    el.barcodeScanInput.value += event.key;
  }
}

function sanitizeCart() {
  state.cart = state.cart
    .filter((entry) => state.products.some((product) => product.id === entry.productId))
    .map((entry) => {
      const product = state.products.find((item) => item.id === entry.productId);
      return {
        productId: entry.productId,
        qty: Math.min(entry.qty, product.stock)
      };
    })
    .filter((entry) => entry.qty > 0);
}

function addToCart(productId) {
  const product = state.products.find((item) => item.id === productId);
  if (!product || product.stock <= 0) {
    return;
  }

  const current = state.cart.find((item) => item.productId === productId);
  if (!current) {
    state.cart.push({ productId, qty: 1 });
  } else if (current.qty < product.stock) {
    current.qty += 1;
  } else {
    alert("No more stock available for this product.");
  }

  renderCart();
}

function changeQty(productId, delta) {
  const entry = state.cart.find((item) => item.productId === productId);
  const product = state.products.find((item) => item.id === productId);

  if (!entry || !product) {
    return;
  }

  const nextQty = entry.qty + delta;

  if (nextQty <= 0) {
    state.cart = state.cart.filter((item) => item.productId !== productId);
  } else if (nextQty <= product.stock) {
    entry.qty = nextQty;
  }

  renderCart();
}

function removeFromCart(productId) {
  state.cart = state.cart.filter((item) => item.productId !== productId);
  renderCart();
}

function calculateDiscountAmount(rawSubtotal) {
  const value = Math.max(0, Number(state.discount.value) || 0);

  if (state.discount.type === "percent") {
    const percent = Math.min(100, value);
    return rawSubtotal * percent / 100;
  }

  if (state.discount.type === "fixed") {
    return Math.min(value, rawSubtotal);
  }

  return 0;
}

function calculateTotals() {
  const subtotal = state.cart.reduce((sum, entry) => {
    const product = state.products.find((item) => item.id === entry.productId);
    if (!product) {
      return sum;
    }
    return sum + product.price * entry.qty;
  }, 0);

  const discountAmount = calculateDiscountAmount(subtotal);
  const netSubtotal = subtotal - discountAmount;
  const tax = netSubtotal * state.settings.taxRate / 100;
  const total = netSubtotal + tax;

  return { subtotal, discountAmount, netSubtotal, tax, total };
}

function updateTotalsUI(totals) {
  el.subtotalValue.textContent = money.format(totals.subtotal);
  el.discountAmountValue.textContent = money.format(totals.discountAmount);
  el.netSubtotalValue.textContent = money.format(totals.netSubtotal);
  el.taxValue.textContent = money.format(totals.tax);
  el.totalValue.textContent = money.format(totals.total);
}

function renderCart() {
  sanitizeCart();

  if (!state.cart.length) {
    el.cartBody.innerHTML = '<tr><td colspan="5">Cart is empty.</td></tr>';
    updateTotalsUI({ subtotal: 0, discountAmount: 0, netSubtotal: 0, tax: 0, total: 0 });
    return;
  }

  el.cartBody.innerHTML = state.cart
    .map((entry) => {
      const product = state.products.find((item) => item.id === entry.productId);
      if (!product) {
        return "";
      }

      const lineTotal = product.price * entry.qty;

      return `
        <tr>
          <td>${escapeHtml(product.name)}</td>
          <td>
            <div class="qty-controls">
              <button type="button" data-action="dec" data-id="${product.id}">-</button>
              <span>${entry.qty}</span>
              <button type="button" data-action="inc" data-id="${product.id}">+</button>
            </div>
          </td>
          <td>${money.format(product.price)}</td>
          <td>${money.format(lineTotal)}</td>
          <td><button type="button" class="remove-btn" data-action="remove" data-id="${product.id}">X</button></td>
        </tr>
      `;
    })
    .join("");

  updateTotalsUI(calculateTotals());
}

async function handleTaxChange() {
  if (!isAdmin()) {
    el.taxRateInput.value = Number(state.settings.taxRate).toFixed(1);
    return;
  }

  const taxRate = Math.max(0, Number(el.taxRateInput.value) || 0);

  try {
    const result = await api("/api/settings", {
      method: "PATCH",
      body: JSON.stringify({ taxRate })
    });

    state.settings.taxRate = Number(result.taxRate || 0);
    updateTotalsUI(calculateTotals());

    if (isAdmin()) {
      await loadAudit();
    }
  } catch (error) {
    alert(error.message);
    el.taxRateInput.value = Number(state.settings.taxRate).toFixed(1);
  }
}

async function checkout() {
  const totals = calculateTotals();
  if (totals.total <= 0) {
    alert("Cart is empty.");
    return;
  }

  const cash = Number(el.cashInput.value);
  if (Number.isNaN(cash) || cash < totals.total) {
    alert("Cash received must be greater than or equal to grand total.");
    return;
  }

  try {
    const result = await api("/api/sales", {
      method: "POST",
      body: JSON.stringify({
        cart: state.cart.map((entry) => ({ productId: entry.productId, qty: entry.qty })),
        cash,
        discountType: state.discount.type,
        discountValue: state.discount.value
      })
    });

    state.lastDocument = { kind: "sale", data: result.sale };
    state.cart = [];
    state.discount = { type: "none", value: 0 };
    el.discountTypeSelect.value = "none";
    el.discountValueInput.value = "0";
    el.cashInput.value = "";

    renderReceipt(state.lastDocument);

    await loadAllData();
    await playBeep(true);
  } catch (error) {
    await playBeep(false);
    alert(error.message);
  }
}

async function loadReturnSale(silent = false) {
  const invoice = el.returnInvoiceInput.value.trim();
  if (!invoice) {
    if (!silent) {
      alert("Enter invoice number first.");
    }
    return;
  }

  try {
    const result = await api(`/api/sales/${encodeURIComponent(invoice)}`);
    state.returnLookup = result.sale;
    renderReturnLookup();
  } catch (error) {
    state.returnLookup = null;
    renderReturnLookup();
    if (!silent) {
      alert(error.message);
    }
  }
}

function renderReturnLookup() {
  if (!state.returnLookup) {
    el.returnSaleInfo.textContent = "Load a sale to process return.";
    el.returnItemsBody.innerHTML = '<tr><td colspan="5">No sale loaded.</td></tr>';
    return;
  }

  const sale = state.returnLookup;
  el.returnSaleInfo.textContent = `${sale.invoice} | Cashier: ${sale.cashier} | Date: ${new Date(sale.date).toLocaleString("en-PK")}`;

  el.returnItemsBody.innerHTML = sale.items.length
    ? sale.items
        .map((item) => {
          return `
            <tr>
              <td>${escapeHtml(item.name)}</td>
              <td>${item.soldQty}</td>
              <td>${item.returnedQty}</td>
              <td>${item.remainingQty}</td>
              <td>
                <input
                  type="number"
                  min="0"
                  max="${item.remainingQty}"
                  step="1"
                  value="0"
                  data-return-qty="${item.saleItemId}"
                  ${item.remainingQty <= 0 ? "disabled" : ""}
                />
              </td>
            </tr>
          `;
        })
        .join("")
    : '<tr><td colspan="5">No items in this sale.</td></tr>';
}

async function processReturn() {
  if (!state.returnLookup) {
    alert("Load a sale first.");
    return;
  }

  const reason = el.returnReasonInput.value.trim();

  const itemInputs = [...el.returnItemsBody.querySelectorAll("input[data-return-qty]")];
  const items = itemInputs
    .map((input) => ({
      saleItemId: Number(input.dataset.returnQty),
      qty: Math.floor(Number(input.value) || 0)
    }))
    .filter((entry) => entry.qty > 0);

  if (!items.length) {
    alert("Enter return quantity for at least one item.");
    return;
  }

  try {
    const result = await api("/api/returns", {
      method: "POST",
      body: JSON.stringify({
        invoice: state.returnLookup.invoice,
        reason,
        items
      })
    });

    state.lastDocument = { kind: "return", data: result.return };
    renderReceipt(state.lastDocument);

    const invoice = state.returnLookup.invoice;

    el.returnReasonInput.value = "";
    await loadAllData();
    el.returnInvoiceInput.value = invoice;
    await loadReturnSale(true);

    await playBeep(true);
  } catch (error) {
    await playBeep(false);
    alert(error.message);
  }
}

function renderReceipt(documentObj) {
  if (!documentObj) {
    el.receipt.classList.add("empty");
    el.receipt.textContent = "No transaction yet.";
    el.printReceiptBtn.disabled = true;
    return;
  }

  if (documentObj.kind === "sale") {
    const sale = documentObj.data;
    const itemLines = sale.items
      .map((item) => `${item.name} x${item.qty}  ${money.format(item.lineTotal)}`)
      .join("\n");

    const lines = [
      `Invoice: ${sale.invoice}`,
      `Date: ${new Date(sale.date).toLocaleString("en-PK")}`,
      `Cashier: ${sale.cashier}`,
      "",
      itemLines,
      "",
      `Subtotal: ${money.format(sale.subtotal)}`,
      `Discount: -${money.format(sale.discountAmount || 0)}`,
      `Net Subtotal: ${money.format(sale.netSubtotal || 0)}`,
      `Tax (${sale.taxRate}%): ${money.format(sale.tax)}`,
      `Total: ${money.format(sale.total)}`,
      `Cash: ${money.format(sale.cash)}`,
      `Change: ${money.format(sale.change)}`
    ];

    el.receipt.classList.remove("empty");
    el.receipt.textContent = lines.join("\n");
    el.printReceiptBtn.disabled = false;
    return;
  }

  const ret = documentObj.data;
  const itemLines = ret.items
    .map((item) => `${item.name} x${item.qty}  ${money.format(item.lineTotal)}`)
    .join("\n");

  const lines = [
    `Return Invoice: ${ret.returnInvoice}`,
    `Original Invoice: ${ret.originalInvoice}`,
    `Date: ${new Date(ret.date).toLocaleString("en-PK")}`,
    `Cashier: ${ret.cashier}`,
    `Reason: ${ret.reason}`,
    "",
    itemLines,
    "",
    `Raw Subtotal: ${money.format(ret.rawSubtotal)}`,
    `Discount Share: -${money.format(ret.discountAmount || 0)}`,
    `Net Subtotal: ${money.format(ret.netSubtotal || 0)}`,
    `Tax (${ret.taxRate}%): ${money.format(ret.tax)}`,
    `Refund Total: ${money.format(ret.totalRefund)}`
  ];

  el.receipt.classList.remove("empty");
  el.receipt.textContent = lines.join("\n");
  el.printReceiptBtn.disabled = false;
}

function printLastDocument() {
  if (!state.lastDocument) {
    alert("No transaction available for print.");
    return;
  }

  if (state.lastDocument.kind === "sale") {
    printSaleReceipt(state.lastDocument.data);
    return;
  }

  printReturnReceipt(state.lastDocument.data);
}

function printSaleReceipt(sale) {
  const itemRows = sale.items
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.name)}</td>
        <td>${item.qty}</td>
        <td>${money.format(item.lineTotal)}</td>
      </tr>
    `
    )
    .join("");

  const html = `
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(sale.invoice)}</title>
        <style>
          @page { size: 80mm auto; margin: 4mm; }
          body { margin: 0; font-family: "Courier New", monospace; width: 72mm; font-size: 12px; }
          .center { text-align: center; }
          .line { border-top: 1px dashed #000; margin: 6px 0; }
          table { width: 100%; border-collapse: collapse; }
          td { padding: 2px 0; vertical-align: top; }
          td:nth-child(2), td:nth-child(3) { text-align: right; white-space: nowrap; }
        </style>
      </head>
      <body>
        <div class="center"><strong>Retail Desk Pakistan</strong><br/>Thermal Receipt</div>
        <div class="line"></div>
        <div>Invoice: ${escapeHtml(sale.invoice)}</div>
        <div>Date: ${escapeHtml(new Date(sale.date).toLocaleString("en-PK"))}</div>
        <div>Cashier: ${escapeHtml(sale.cashier)}</div>
        <div class="line"></div>
        <table><tbody>${itemRows}</tbody></table>
        <div class="line"></div>
        <table>
          <tr><td>Subtotal</td><td style="text-align:right">${money.format(sale.subtotal)}</td></tr>
          <tr><td>Discount</td><td style="text-align:right">-${money.format(sale.discountAmount || 0)}</td></tr>
          <tr><td>Net Subtotal</td><td style="text-align:right">${money.format(sale.netSubtotal || 0)}</td></tr>
          <tr><td>Tax (${sale.taxRate}%)</td><td style="text-align:right">${money.format(sale.tax)}</td></tr>
          <tr><td><strong>Total</strong></td><td style="text-align:right"><strong>${money.format(sale.total)}</strong></td></tr>
          <tr><td>Cash</td><td style="text-align:right">${money.format(sale.cash)}</td></tr>
          <tr><td>Change</td><td style="text-align:right">${money.format(sale.change)}</td></tr>
        </table>
      </body>
    </html>
  `;

  openPrintWindow(html);
}

function printReturnReceipt(ret) {
  const itemRows = ret.items
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(item.name)}</td>
        <td>${item.qty}</td>
        <td>${money.format(item.lineTotal)}</td>
      </tr>
    `
    )
    .join("");

  const html = `
    <!doctype html>
    <html>
      <head>
        <meta charset="utf-8" />
        <title>${escapeHtml(ret.returnInvoice)}</title>
        <style>
          @page { size: 80mm auto; margin: 4mm; }
          body { margin: 0; font-family: "Courier New", monospace; width: 72mm; font-size: 12px; }
          .center { text-align: center; }
          .line { border-top: 1px dashed #000; margin: 6px 0; }
          table { width: 100%; border-collapse: collapse; }
          td { padding: 2px 0; vertical-align: top; }
          td:nth-child(2), td:nth-child(3) { text-align: right; white-space: nowrap; }
        </style>
      </head>
      <body>
        <div class="center"><strong>Retail Desk Pakistan</strong><br/>Return Receipt</div>
        <div class="line"></div>
        <div>Return: ${escapeHtml(ret.returnInvoice)}</div>
        <div>Original: ${escapeHtml(ret.originalInvoice)}</div>
        <div>Date: ${escapeHtml(new Date(ret.date).toLocaleString("en-PK"))}</div>
        <div>Cashier: ${escapeHtml(ret.cashier)}</div>
        <div>Reason: ${escapeHtml(ret.reason)}</div>
        <div class="line"></div>
        <table><tbody>${itemRows}</tbody></table>
        <div class="line"></div>
        <table>
          <tr><td>Raw Subtotal</td><td style="text-align:right">${money.format(ret.rawSubtotal)}</td></tr>
          <tr><td>Discount Share</td><td style="text-align:right">-${money.format(ret.discountAmount || 0)}</td></tr>
          <tr><td>Net Subtotal</td><td style="text-align:right">${money.format(ret.netSubtotal || 0)}</td></tr>
          <tr><td>Tax (${ret.taxRate}%)</td><td style="text-align:right">${money.format(ret.tax)}</td></tr>
          <tr><td><strong>Refund</strong></td><td style="text-align:right"><strong>${money.format(ret.totalRefund)}</strong></td></tr>
        </table>
      </body>
    </html>
  `;

  openPrintWindow(html);
}

function openPrintWindow(html) {
  const win = window.open("", "print-receipt", "width=420,height=760");
  if (!win) {
    alert("Allow popups to print receipt.");
    return;
  }

  win.document.open();
  win.document.write(html);
  win.document.close();

  setTimeout(() => {
    win.focus();
    win.print();
  }, 250);
}

function renderDashboard() {
  el.todayRevenue.textContent = money.format(Number(state.dashboard.todayRevenue || 0));
  el.todayTransactions.textContent = String(Number(state.dashboard.todayTransactions || 0));
  el.avgTicket.textContent = money.format(Number(state.dashboard.avgTicket || 0));
  el.todayReturns.textContent = money.format(Number(state.dashboard.todayReturns || 0));
  el.todayNetRevenue.textContent = money.format(Number(state.dashboard.todayNetRevenue || 0));

  const sales = Array.isArray(state.dashboard.sales) ? state.dashboard.sales : [];
  el.salesHistoryBody.innerHTML = sales.length
    ? sales
        .map(
          (sale) => `
            <tr>
              <td>${escapeHtml(sale.invoice)}</td>
              <td>${new Date(sale.date).toLocaleString("en-PK")}</td>
              <td>${escapeHtml(sale.cashier || "-")}</td>
              <td>${Number(sale.itemCount || 0)}</td>
              <td>${money.format(Number(sale.total || 0))}</td>
            </tr>
          `
        )
        .join("")
    : '<tr><td colspan="5">No sales yet.</td></tr>';
}

function renderInventory() {
  if (!isAdmin()) {
    el.inventoryBody.innerHTML = "";
    return;
  }

  el.inventoryBody.innerHTML = state.products.length
    ? state.products
        .map(
          (item) => `
            <tr>
              <td>${escapeHtml(item.name)}</td>
              <td>${escapeHtml(item.barcode)}</td>
              <td>${escapeHtml(item.category)}</td>
              <td>${money.format(item.price)}</td>
              <td>${item.stock}</td>
              <td>
                <div class="stock-controls">
                  <input type="number" min="0" step="1" value="${item.stock}" data-stock-input="${item.id}" />
                  <button type="button" data-action="save-stock" data-id="${item.id}">Save</button>
                </div>
              </td>
              <td>
                <button type="button" class="danger-btn" data-action="delete-product" data-id="${item.id}">Delete</button>
              </td>
            </tr>
          `
        )
        .join("")
    : '<tr><td colspan="7">No inventory items.</td></tr>';
}

async function handleAddProduct(event) {
  event.preventDefault();

  if (!isAdmin()) {
    alert("Only admin can add products.");
    return;
  }

  const name = el.nameInput.value.trim();
  const barcode = el.barcodeInput.value.trim();
  const category = el.categoryInput.value.trim();
  const price = Number(el.priceInput.value);
  const stock = Number(el.stockInput.value);

  if (!name || !barcode || !category || Number.isNaN(price) || Number.isNaN(stock)) {
    alert("Please complete all product fields.");
    return;
  }

  if (price <= 0 || stock < 0) {
    alert("Price must be greater than 0 and stock cannot be negative.");
    return;
  }

  try {
    await api("/api/products", {
      method: "POST",
      body: JSON.stringify({
        name,
        barcode,
        category,
        price,
        stock: Math.floor(stock)
      })
    });

    el.addProductForm.reset();
    await loadAllData();
  } catch (error) {
    alert(error.message);
  }
}

async function saveStock(productId) {
  if (!isAdmin()) {
    alert("Only admin can manage stock.");
    return;
  }

  const input = el.inventoryBody.querySelector(`input[data-stock-input='${productId}']`);
  if (!input) {
    return;
  }

  const stock = Math.floor(Number(input.value));
  if (Number.isNaN(stock) || stock < 0) {
    alert("Stock must be a valid non-negative number.");
    return;
  }

  try {
    await api(`/api/products/${productId}/stock`, {
      method: "PATCH",
      body: JSON.stringify({ stock })
    });

    await loadAllData();
  } catch (error) {
    alert(error.message);
  }
}

async function deleteProduct(productId) {
  if (!isAdmin()) {
    alert("Only admin can delete products.");
    return;
  }

  const product = state.products.find((item) => item.id === productId);
  if (!product) {
    return;
  }

  if (!confirm(`Delete product '${product.name}'?`)) {
    return;
  }

  try {
    await api(`/api/products/${productId}`, { method: "DELETE" });
    state.cart = state.cart.filter((entry) => entry.productId !== productId);
    await loadAllData();
  } catch (error) {
    alert(error.message);
  }
}

async function loadUsers() {
  if (!isAdmin()) {
    state.users = [];
    return;
  }

  const result = await api("/api/users");
  state.users = result.users || [];
}

function renderUsers() {
  if (!isAdmin()) {
    el.usersBody.innerHTML = "";
    return;
  }

  el.usersBody.innerHTML = state.users.length
    ? state.users
        .map(
          (user) => `
            <tr>
              <td>${escapeHtml(user.username)}</td>
              <td>
                <select data-user-role="${user.id}">
                  <option value="cashier" ${user.role === "cashier" ? "selected" : ""}>Cashier</option>
                  <option value="admin" ${user.role === "admin" ? "selected" : ""}>Admin</option>
                </select>
              </td>
              <td>
                <input type="checkbox" data-user-active="${user.id}" ${user.isActive ? "checked" : ""} />
              </td>
              <td>${new Date(user.createdAt).toLocaleString("en-PK")}</td>
              <td>
                <button type="button" data-action="save-user" data-id="${user.id}">Save</button>
                <button type="button" class="secondary-btn" data-action="reset-user-password" data-id="${user.id}">Reset Password</button>
                <button type="button" class="danger-btn" data-action="delete-user" data-id="${user.id}">Delete</button>
              </td>
            </tr>
          `
        )
        .join("")
    : '<tr><td colspan="5">No users found.</td></tr>';
}

async function createUser(event) {
  event.preventDefault();

  if (!isAdmin()) {
    alert("Admin only.");
    return;
  }

  const username = el.newUsernameInput.value.trim();
  const password = el.newPasswordInput.value;
  const role = el.newRoleInput.value;

  if (!username || !password) {
    alert("Username and password are required.");
    return;
  }

  try {
    await api("/api/users", {
      method: "POST",
      body: JSON.stringify({ username, password, role })
    });

    el.createUserForm.reset();
    el.newRoleInput.value = "cashier";

    await Promise.all([loadUsers(), loadAudit()]);
    renderUsers();
    renderAudit();
  } catch (error) {
    alert(error.message);
  }
}

async function updateUser(userId) {
  const roleSelect = el.usersBody.querySelector(`select[data-user-role='${userId}']`);
  const activeInput = el.usersBody.querySelector(`input[data-user-active='${userId}']`);

  if (!roleSelect || !activeInput) {
    return;
  }

  try {
    await api(`/api/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify({
        role: roleSelect.value,
        isActive: activeInput.checked
      })
    });

    await Promise.all([loadUsers(), loadAudit()]);
    renderUsers();
    renderAudit();
  } catch (error) {
    alert(error.message);
  }
}

async function resetUserPassword(userId) {
  const user = state.users.find((item) => item.id === userId);
  if (!user) {
    return;
  }

  const password = prompt(`Set new password for ${user.username} (min 6 chars):`);
  if (!password) {
    return;
  }

  try {
    await api(`/api/users/${userId}/password`, {
      method: "PATCH",
      body: JSON.stringify({ password })
    });

    await loadAudit();
    renderAudit();
    alert("Password reset successful.");
  } catch (error) {
    alert(error.message);
  }
}

async function deleteUser(userId) {
  const user = state.users.find((item) => item.id === userId);
  if (!user) {
    return;
  }

  if (!confirm(`Delete user '${user.username}'?`)) {
    return;
  }

  try {
    await api(`/api/users/${userId}`, { method: "DELETE" });
    await Promise.all([loadUsers(), loadAudit()]);
    renderUsers();
    renderAudit();
  } catch (error) {
    alert(error.message);
  }
}

async function loadAudit() {
  if (!isAdmin()) {
    state.auditLogs = [];
    return;
  }

  const limit = Math.min(300, Math.max(1, Number(el.auditLimitInput.value) || 50));
  el.auditLimitInput.value = String(limit);

  const result = await api(`/api/audit?limit=${limit}`);
  state.auditLogs = result.logs || [];
  renderAudit();
}

function renderAudit() {
  if (!isAdmin()) {
    el.auditBody.innerHTML = "";
    return;
  }

  el.auditBody.innerHTML = state.auditLogs.length
    ? state.auditLogs
        .map((log) => {
          const target = `${log.targetType || "-"}${log.targetId ? `:${log.targetId}` : ""}`;
          const details = JSON.stringify(log.details || {});

          return `
            <tr>
              <td>${new Date(log.createdAt).toLocaleString("en-PK")}</td>
              <td>${escapeHtml(log.actorUsername || "system")}</td>
              <td>${escapeHtml(log.action)}</td>
              <td>${escapeHtml(target)}</td>
              <td>${escapeHtml(details.length > 140 ? `${details.slice(0, 140)}...` : details)}</td>
            </tr>
          `;
        })
        .join("")
    : '<tr><td colspan="5">No audit logs.</td></tr>';
}

async function loadEndOfDayReport(silent = false) {
  if (!isAdmin()) {
    state.endOfDay = null;
    return;
  }

  const date = el.reportDateInput.value || localDateInputValue(new Date());

  try {
    const result = await api(`/api/reports/end-of-day?date=${encodeURIComponent(date)}`);
    state.endOfDay = result.report || null;
    renderEndOfDay();
  } catch (error) {
    state.endOfDay = null;
    renderEndOfDay();
    if (!silent) {
      alert(error.message);
    }
  }
}

function renderEndOfDay() {
  if (!isAdmin() || !state.endOfDay) {
    el.downloadClosingPdfBtn.disabled = true;
    el.downloadClosingPngBtn.disabled = true;
    el.eodGrossSales.textContent = money.format(0);
    el.eodDiscounts.textContent = money.format(0);
    el.eodSalesTotal.textContent = money.format(0);
    el.eodReturnsTotal.textContent = money.format(0);
    el.eodNetRevenue.textContent = money.format(0);
    el.eodTransactions.textContent = "0 / 0";
    el.closureStatus.textContent = "No closure status loaded.";
    el.eodSalesBody.innerHTML = '<tr><td colspan="5">No report data.</td></tr>';
    el.eodReturnsBody.innerHTML = '<tr><td colspan="5">No report data.</td></tr>';
    return;
  }

  const report = state.endOfDay;
  const summary = report.summary || {};
  el.downloadClosingPdfBtn.disabled = false;
  el.downloadClosingPngBtn.disabled = false;

  el.eodGrossSales.textContent = money.format(Number(summary.grossSales || 0));
  el.eodDiscounts.textContent = money.format(Number(summary.discounts || 0));
  el.eodSalesTotal.textContent = money.format(Number(summary.salesTotal || 0));
  el.eodReturnsTotal.textContent = money.format(Number(summary.returnsTotalRefund || 0));
  el.eodNetRevenue.textContent = money.format(Number(summary.netRevenue || 0));
  el.eodTransactions.textContent = `${Number(summary.salesCount || 0)} / ${Number(summary.returnCount || 0)}`;

  if (report.closure) {
    el.closureStatus.textContent = `Closed by ${report.closure.closedBy} at ${new Date(report.closure.closedAt).toLocaleString("en-PK")}${report.closure.notes ? ` | ${report.closure.notes}` : ""}`;
  } else {
    el.closureStatus.textContent = "Day not closed yet.";
  }

  el.eodSalesBody.innerHTML = (report.sales || []).length
    ? report.sales
        .map(
          (sale) => `
            <tr>
              <td>${escapeHtml(sale.invoice)}</td>
              <td>${new Date(sale.date).toLocaleString("en-PK")}</td>
              <td>${escapeHtml(sale.cashier)}</td>
              <td>${Number(sale.itemCount || 0)}</td>
              <td>${money.format(Number(sale.total || 0))}</td>
            </tr>
          `
        )
        .join("")
    : '<tr><td colspan="5">No sales for this date.</td></tr>';

  el.eodReturnsBody.innerHTML = (report.returns || []).length
    ? report.returns
        .map(
          (ret) => `
            <tr>
              <td>${escapeHtml(ret.returnInvoice)}</td>
              <td>${escapeHtml(ret.originalInvoice)}</td>
              <td>${new Date(ret.date).toLocaleString("en-PK")}</td>
              <td>${escapeHtml(ret.reason)}</td>
              <td>${money.format(Number(ret.totalRefund || 0))}</td>
            </tr>
          `
        )
        .join("")
    : '<tr><td colspan="5">No returns for this date.</td></tr>';
}

async function closeDayReport() {
  if (!isAdmin()) {
    alert("Admin only.");
    return;
  }

  const date = el.reportDateInput.value || localDateInputValue(new Date());
  const notes = el.closeNotesInput.value.trim();

  if (!confirm(`Close report for ${date}?`)) {
    return;
  }

  try {
    await api("/api/reports/end-of-day/close", {
      method: "POST",
      body: JSON.stringify({ date, notes })
    });

    await Promise.all([loadEndOfDayReport(true), loadAudit()]);
    renderEndOfDay();
    renderAudit();
    alert("Day closed successfully.");
  } catch (error) {
    alert(error.message);
  }
}

async function downloadClosingReport(format) {
  if (!isAdmin()) {
    alert("Admin only.");
    return;
  }

  const payload = buildClosingExportPayload();
  if (!payload) {
    return;
  }

  const baseName = `closing-report-${sanitizeFilePart(payload.date)}`;

  try {
    if (format === "png") {
      const pngBlob = await buildClosingReportPngBlob(payload);
      triggerBlobDownload(pngBlob, `${baseName}.png`);
      return;
    }

    if (format === "pdf") {
      const pdfLines = buildClosingReportLines(payload)
        .map(normalizePdfText)
        .flatMap((line) => wrapTextForPdf(line, 94));
      const pdfBlob = createPdfBlobFromLines(pdfLines);
      triggerBlobDownload(pdfBlob, `${baseName}.pdf`);
      return;
    }

    alert("Unsupported export format.");
  } catch (error) {
    alert(error.message || "Unable to export closing report.");
  }
}

function buildClosingExportPayload() {
  if (!state.endOfDay) {
    alert("Load the closing report first.");
    return null;
  }

  const report = state.endOfDay;
  const summary = report.summary || {};

  let closureText = "Day not closed yet.";
  if (report.closure) {
    closureText = `Closed by ${report.closure.closedBy} at ${formatClosingDateTime(report.closure.closedAt)}${report.closure.notes ? ` | ${report.closure.notes}` : ""}`;
  }

  return {
    date: el.reportDateInput.value || localDateInputValue(new Date()),
    generatedAt: new Date().toLocaleString("en-PK"),
    closureText,
    summary: {
      grossSales: Number(summary.grossSales || 0),
      discounts: Number(summary.discounts || 0),
      salesTotal: Number(summary.salesTotal || 0),
      returnsTotalRefund: Number(summary.returnsTotalRefund || 0),
      netRevenue: Number(summary.netRevenue || 0),
      salesCount: Number(summary.salesCount || 0),
      returnCount: Number(summary.returnCount || 0)
    },
    sales: Array.isArray(report.sales) ? report.sales : [],
    returns: Array.isArray(report.returns) ? report.returns : []
  };
}

function buildClosingReportLines(payload) {
  const lines = [
    "Retail Desk Pakistan",
    "End of Day Closing Report",
    `Report Date: ${payload.date}`,
    `Generated At: ${payload.generatedAt}`,
    `Status: ${compactExportText(payload.closureText, 110)}`,
    "",
    "Summary",
    `Gross Sales: ${toExportMoney(payload.summary.grossSales)}`,
    `Discounts: ${toExportMoney(payload.summary.discounts)}`,
    `Sales Total: ${toExportMoney(payload.summary.salesTotal)}`,
    `Refund Total: ${toExportMoney(payload.summary.returnsTotalRefund)}`,
    `Net Revenue: ${toExportMoney(payload.summary.netRevenue)}`,
    `Transactions (Sales / Returns): ${payload.summary.salesCount} / ${payload.summary.returnCount}`,
    "",
    `Sales (${payload.sales.length})`,
    "Invoice | Date | Cashier | Items | Total"
  ];

  if (!payload.sales.length) {
    lines.push("No sales for this date.");
  } else {
    payload.sales.forEach((sale) => {
      lines.push(
        `${compactExportText(sale.invoice, 18)} | ${compactExportText(formatClosingDateTime(sale.date), 22)} | ${compactExportText(sale.cashier || "-", 12)} | ${Number(sale.itemCount || 0)} | ${toExportMoney(sale.total)}`
      );
    });
  }

  lines.push("");
  lines.push(`Returns (${payload.returns.length})`);
  lines.push("Return Invoice | Original | Date | Reason | Refund");

  if (!payload.returns.length) {
    lines.push("No returns for this date.");
  } else {
    payload.returns.forEach((ret) => {
      lines.push(
        `${compactExportText(ret.returnInvoice, 16)} | ${compactExportText(ret.originalInvoice, 16)} | ${compactExportText(formatClosingDateTime(ret.date), 22)} | ${compactExportText(ret.reason || "-", 26)} | ${toExportMoney(ret.totalRefund)}`
      );
    });
  }

  return lines;
}

async function buildClosingReportPngBlob(payload) {
  const lines = buildClosingReportLines(payload);
  const width = 1400;
  const paddingX = 48;
  const paddingY = 40;
  const lineHeight = 26;
  const contentHeight = lines.length * lineHeight;
  const height = Math.max(900, paddingY * 2 + contentHeight + 20);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas is not supported in this browser.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#edf4ff";
  ctx.fillRect(0, 0, width, 118);
  ctx.fillStyle = "#153455";
  ctx.font = '700 36px "Sora", "Segoe UI", sans-serif';
  ctx.fillText(lines[0], paddingX, 58);
  ctx.font = '600 22px "Sora", "Segoe UI", sans-serif';
  ctx.fillText(lines[1], paddingX, 92);

  let y = 150;
  lines.slice(2).forEach((line) => {
    if (!line) {
      y += 14;
      return;
    }

    const isSection = line === "Summary" || line.startsWith("Sales (") || line.startsWith("Returns (");
    const isHeader = line.includes(" | ") && (line.startsWith("Invoice") || line.startsWith("Return Invoice"));

    if (isSection) {
      ctx.fillStyle = "#0f3d69";
      ctx.font = '700 20px "Sora", "Segoe UI", sans-serif';
      ctx.fillText(line, paddingX, y);
      ctx.strokeStyle = "#c8d9ee";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(paddingX, y + 8);
      ctx.lineTo(width - paddingX, y + 8);
      ctx.stroke();
    } else if (isHeader) {
      ctx.fillStyle = "#133250";
      ctx.font = '700 15px "Space Mono", monospace';
      ctx.fillText(line, paddingX, y);
    } else {
      ctx.fillStyle = "#1f2f44";
      ctx.font = '400 15px "Space Mono", monospace';
      ctx.fillText(line, paddingX, y);
    }

    y += lineHeight;
  });

  const blob = await new Promise((resolve) => {
    canvas.toBlob(resolve, "image/png");
  });

  if (!blob) {
    throw new Error("Unable to create PNG file.");
  }

  return blob;
}

function createPdfBlobFromLines(lines) {
  const pageWidth = 595;
  const pageHeight = 842;
  const topMargin = 56;
  const bottomMargin = 48;
  const lineHeight = 14;
  const maxLinesPerPage = Math.max(1, Math.floor((pageHeight - topMargin - bottomMargin) / lineHeight));
  const safeLines = lines.length ? lines : ["No report data."];
  const pages = [];

  for (let index = 0; index < safeLines.length; index += maxLinesPerPage) {
    pages.push(safeLines.slice(index, index + maxLinesPerPage));
  }

  const objects = [""];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = "";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";

  const pageRefParts = [];
  let nextObjectNumber = 4;

  pages.forEach((pageLines) => {
    const pageObjectNumber = nextObjectNumber;
    const contentObjectNumber = nextObjectNumber + 1;
    nextObjectNumber += 2;
    pageRefParts.push(`${pageObjectNumber} 0 R`);

    const commands = [
      "BT",
      "/F1 10 Tf",
      `46 ${pageHeight - topMargin} Td`
    ];

    pageLines.forEach((line, idx) => {
      commands.push(`(${escapePdfText(line)}) Tj`);
      if (idx < pageLines.length - 1) {
        commands.push(`0 -${lineHeight} Td`);
      }
    });

    commands.push("ET");
    const stream = commands.join("\n");

    objects[pageObjectNumber] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjectNumber} 0 R >>`;
    objects[contentObjectNumber] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
  });

  objects[2] = `<< /Type /Pages /Kids [${pageRefParts.join(" ")}] /Count ${pages.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];

  for (let objNum = 1; objNum < objects.length; objNum += 1) {
    offsets[objNum] = pdf.length;
    pdf += `${objNum} 0 obj\n${objects[objNum]}\nendobj\n`;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += "0000000000 65535 f \n";

  for (let objNum = 1; objNum < objects.length; objNum += 1) {
    pdf += `${String(offsets[objNum]).padStart(10, "0")} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  const bytes = new Uint8Array(pdf.length);
  for (let index = 0; index < pdf.length; index += 1) {
    bytes[index] = pdf.charCodeAt(index);
  }

  return new Blob([bytes], { type: "application/pdf" });
}

function escapePdfText(value) {
  return String(value)
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function normalizePdfText(value) {
  return String(value)
    .replaceAll("\t", " ")
    .replaceAll("\r", "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wrapTextForPdf(value, maxChars) {
  const text = String(value);
  if (!text) {
    return [""];
  }

  const words = text.split(" ");
  const lines = [];
  let current = "";

  words.forEach((word) => {
    const next = current ? `${current} ${word}` : word;

    if (next.length <= maxChars) {
      current = next;
      return;
    }

    if (current) {
      lines.push(current);
      current = "";
    }

    if (word.length <= maxChars) {
      current = word;
      return;
    }

    for (let index = 0; index < word.length; index += maxChars) {
      lines.push(word.slice(index, index + maxChars));
    }
  });

  if (current) {
    lines.push(current);
  }

  return lines.length ? lines : [""];
}

function formatClosingDateTime(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return String(value || "-");
  }
  return parsed.toLocaleString("en-PK");
}

function compactExportText(value, maxLength) {
  const text = String(value || "-").replace(/\s+/g, " ").trim();
  if (text.length <= maxLength) {
    return text;
  }
  return `${text.slice(0, Math.max(0, maxLength - 3))}...`;
}

function toExportMoney(value) {
  return money.format(Number(value || 0)).replace(/\s+/g, " ").trim();
}

function sanitizeFilePart(value) {
  const sanitized = String(value || "")
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return sanitized || localDateInputValue(new Date());
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 500);
}

function isAdmin() {
  return Boolean(state.currentUser && state.currentUser.role === "admin");
}

async function playBeep(success) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return;
  }

  try {
    if (!state.audioContext) {
      state.audioContext = new AudioCtx();
    }

    if (state.audioContext.state === "suspended") {
      await state.audioContext.resume();
    }

    const osc = state.audioContext.createOscillator();
    const gain = state.audioContext.createGain();

    osc.type = "sine";
    osc.frequency.value = success ? 900 : 220;

    gain.gain.value = 0.0001;
    osc.connect(gain);
    gain.connect(state.audioContext.destination);

    const now = state.audioContext.currentTime;
    gain.gain.exponentialRampToValueAtTime(0.11, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.start(now);
    osc.stop(now + 0.14);
  } catch {
    // Ignore audio errors.
  }
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };

  if (options.body && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  if (state.token) {
    headers.Authorization = `Bearer ${state.token}`;
  }

  const response = await fetch(path, {
    ...options,
    headers
  });

  const text = await response.text();
  let data = {};

  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }

  if (!response.ok) {
    if (response.status === 401 && state.token) {
      clearAuth();
      renderAuthState();
    }

    throw new Error(data.error || `Request failed (${response.status})`);
  }

  return data;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

void initialize();
