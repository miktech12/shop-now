/* ============================================================
   PUMEKA ADMIN — admin.js
   Uses the SHARED Supabase client created by auth-state.js
   (window.shopNowSupabase). Same login session as the storefront.
   ============================================================ */

if (!window.shopNowSupabase) {
  alert("Admin panel could not reach Supabase. Please reload the page.");
  throw new Error("window.shopNowSupabase is not defined — is auth-state.js loaded before admin.js?");
}

const supabase = window.shopNowSupabase;

/* ---------- STATE ---------- */
let currentUser = null;
let productsCache = [];
let editingId = null;
let selectedImageFile = null;
let adminVerified = false;

/* ---------- ORDER STATUSES ---------- */
const ORDER_STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled"];

/* ============================================================
   HELPERS
   ============================================================ */
const $ = (id) => document.getElementById(id);

function escapeHtml(s) {
  if (s === null || s === undefined) return "";
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function toast(message, isError = false) {
  const el = $("toast");
  el.textContent = message;
  el.classList.toggle("error-toast", isError);
  el.classList.remove("hidden");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add("hidden"), 2600);
}

function money(n) {
  const num = Number(n) || 0;
  return "UGX " + num.toLocaleString("en-UG");
}

function slugify(name) {
  return (
    String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "product"
  ) + "-" + Date.now().toString(36);
}

/* ============================================================
   AUTH  —  REWRITTEN for OAuth callback timing
   ============================================================ */

function setLoginStatus(text) {
  const el = $("login-status");
  if (!el) return;
  el.textContent = text || "";
}

async function boot() {
  console.log("[admin] boot start, url:", window.location.href);

  // 1) Listen FIRST, before calling getSession(). This catches:
  //    - SIGNED_IN when Google's code exchange completes after boot
  //    - INITIAL_SESSION when the client was already initialised
  //      before admin.js registered (common in OAuth returns)
  supabase.auth.onAuthStateChange(async (event, session) => {
    console.log("[admin] auth event:", event, session?.user?.email);
    if (adminVerified) return;
    if ((event === "SIGNED_IN" || event === "INITIAL_SESSION") && session?.user) {
      await verifyAdminAndShow(session.user);
    }
  });

  // 2) Check URL — did Google just send us back with a code or error?
  const params = new URLSearchParams(window.location.search);
  const hasCode  = params.has("code");
  const hasError = params.has("error");

  if (hasError) {
    setLoginStatus("");
    showLogin("Google sign-in was cancelled or failed: " + (params.get("error_description") || params.get("error")));
    // Clean the URL so a refresh doesn't re-trigger this
    window.history.replaceState({}, document.title, window.location.pathname);
    return;
  }

  // 3) Try getSession() first
  let { data: { session } } = await supabase.auth.getSession();
  console.log("[admin] initial getSession:", session?.user?.email || null);

  // 4) If URL has ?code= but no session yet → the code exchange is
  //    still running inside Supabase's auth client. Poll for up to
  //    ~6 seconds, letting INITIAL_SESSION/SIGNED_IN fire when ready.
  if (!session && hasCode) {
    setLoginStatus("Completing Google sign-in…");
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r, 300));
      ({ data: { session } } = await supabase.auth.getSession());
      if (session) break;
      console.log("[admin] waiting for code exchange, attempt", i + 1);
    }
    setLoginStatus("");
    // Remove ?code=... from URL once we've handled it (keeps things clean)
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  if (!session) {
    console.log("[admin] no session after boot");
    return showLogin();
  }

  await verifyAdminAndShow(session.user);
}

async function verifyAdminAndShow(user) {
  if (adminVerified) return;

  setLoginStatus("Verifying administrator access…");
  console.log("[admin] verifying is_shop_admin for", user.email, user.id);

  const { data, error } = await supabase.rpc("is_shop_admin");
  console.log("[admin] is_shop_admin →", { data, error });

  if (error || data !== true) {
    setLoginStatus("");
    await supabase.auth.signOut();
    adminVerified = false;
    showLogin("This account does not have administrator access.");
    return;
  }

  adminVerified = true;
  currentUser = user;
  setLoginStatus("");
  showDashboard();
}

function showLogin(message) {
  $("login-screen").classList.remove("hidden");
  $("dashboard").classList.add("hidden");
  $("login-error").textContent = message || "";
  $("login-btn").disabled = false;
  $("login-btn").textContent = "Sign In";

  const gbtn = $("google-login-btn");
  if (gbtn) {
    gbtn.disabled = false;
    gbtn.innerHTML = '<span class="g-icon">G</span> Sign in with Google';
  }
}

function showDashboard() {
  $("login-screen").classList.add("hidden");
  $("dashboard").classList.remove("hidden");
  switchToSection("overview");
  loadStats();
  loadProducts();
}

/* ---------- Login form ---------- */
$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("login-btn");
  const email = $("login-email").value.trim();
  const password = $("login-password").value;

  $("login-error").textContent = "";
  btn.disabled = true;
  btn.textContent = "Signing in…";

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    $("login-error").textContent = error.message || "Sign in failed.";
    btn.disabled = false;
    btn.textContent = "Sign In";
    return;
  }

  await verifyAdminAndShow(data.user);
});

/* ---------- Google sign-in ---------- */
async function googleLogin() {
  $("login-error").textContent = "";
  const btn = $("google-login-btn");
  btn.disabled = true;
  btn.innerHTML = '<span class="g-icon">G</span> Redirecting…';

  const redirectTo = window.location.origin + window.location.pathname;

  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo },
  });

  if (error) {
    $("login-error").textContent = error.message || "Google sign-in failed.";
    btn.disabled = false;
    btn.innerHTML = '<span class="g-icon">G</span> Sign in with Google';
    return;
  }
}

$("google-login-btn").addEventListener("click", googleLogin);

/* ---------- Logout ---------- */
$("logout-btn").addEventListener("click", async () => {
  await supabase.auth.signOut();
  currentUser = null;
  adminVerified = false;
  showLogin();
});

/* ============================================================
   NAVIGATION
   ============================================================ */
function switchToSection(name) {
  document.querySelectorAll(".admin-nav button").forEach((b) => {
    b.classList.toggle("active", b.dataset.section === name);
  });
  document.querySelectorAll(".admin-section").forEach((s) => s.classList.add("hidden"));
  const target = $("section-" + name);
  if (target) target.classList.remove("hidden");

  if (name === "overview") loadStats();
  if (name === "products") loadProducts();
  if (name === "orders") loadOrders();
  if (name === "add-product" && !editingId) resetForm();

  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.querySelectorAll(".admin-nav button").forEach((btn) => {
  btn.addEventListener("click", () => switchToSection(btn.dataset.section));
});

/* ============================================================
   OVERVIEW STATS
   ============================================================ */
async function loadStats() {
  const grid = $("stats-grid");
  grid.innerHTML = '<div class="stat-card"><div class="stat-value">…</div><div class="stat-label">Loading</div></div>';

  try {
    const [total, published, draft, archived, ordersTotal, ordersPending] = await Promise.all([
      supabase.from("products").select("id", { count: "exact", head: true }),
      supabase.from("products").select("id", { count: "exact", head: true }).eq("status", "published"),
      supabase.from("products").select("id", { count: "exact", head: true }).eq("status", "draft"),
      supabase.from("products").select("id", { count: "exact", head: true }).eq("status", "archived"),
      supabase.from("orders").select("id", { count: "exact", head: true }),
      supabase.from("orders").select("id", { count: "exact", head: true }).eq("status", "pending"),
    ]);

    const cards = [
      ["Total Products", total.count ?? 0],
      ["Published", published.count ?? 0],
      ["Drafts", draft.count ?? 0],
      ["Archived", archived.count ?? 0],
      ["Total Orders", ordersTotal.count ?? 0],
      ["Pending Orders", ordersPending.count ?? 0],
    ];

    grid.innerHTML = cards
      .map(([label, value]) =>
        `<div class="stat-card"><div class="stat-value">${value}</div><div class="stat-label">${label}</div></div>`
      )
      .join("");
  } catch (err) {
    grid.innerHTML = '<div class="stat-card"><div class="stat-label">Failed to load stats</div></div>';
    console.error(err);
  }
}

/* ============================================================
   PRODUCTS LIST
   ============================================================ */
let searchDebounce;
$("product-search").addEventListener("input", () => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(loadProducts, 300);
});
$("product-filter").addEventListener("change", loadProducts);

async function loadProducts() {
  const list = $("products-list");
  list.innerHTML = '<div class="loading">Loading products…</div>';

  const search = $("product-search").value.trim();
  const category = $("product-filter").value;

  let query = supabase
    .from("products")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(500);

  if (category) query = query.eq("category", category);
  if (search) query = query.ilike("name", `%${search}%`);

  const { data, error } = await query;

  if (error) {
    list.innerHTML = `<div class="error">Could not load products: ${escapeHtml(error.message)}</div>`;
    return;
  }

  productsCache = data || [];
  refreshCategoryOptions(productsCache);

  if (productsCache.length === 0) {
    list.innerHTML = '<div class="empty">No products found.</div>';
    return;
  }

  list.innerHTML = productsCache.map(renderProductCard).join("");
}

function refreshCategoryOptions(items) {
  const datalist = $("category-list");
  const filter = $("product-filter");
  const existing = new Set(Array.from(filter.options).map((o) => o.value));

  items.forEach((p) => {
    if (p.category && !existing.has(p.category)) {
      existing.add(p.category);
      const opt = document.createElement("option");
      opt.value = p.category;
      opt.textContent = p.category;
      filter.appendChild(opt);
    }
  });

  datalist.innerHTML = Array.from(existing)
    .filter((v) => v)
    .map((v) => `<option value="${escapeHtml(v)}"></option>`)
    .join("");
}

function renderProductCard(p) {
  const thumb = p.image_url
    ? `<div class="thumb"><img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" /></div>`
    : `<div class="thumb">No image</div>`;

  const badges = [
    `<span class="badge badge-${escapeHtml(p.status)}">${escapeHtml(p.status)}</span>`,
    p.featured ? `<span class="badge badge-featured">Featured</span>` : "",
  ].join("");

  return `
    <div class="product-card" data-id="${escapeHtml(p.id)}">
      ${thumb}
      <div class="product-info">
        <h3>${escapeHtml(p.name)}</h3>
        <div class="badges">${badges}</div>
        <div class="product-meta"><strong>Retail:</strong> ${money(p.price)}</div>
        <div class="product-meta"><strong>Wholesale:</strong> ${money(p.wholesale_price)}</div>
        <div class="product-meta"><strong>Stock:</strong> ${p.stock_quantity ?? 0}</div>
        <div class="product-meta"><strong>Category:</strong> ${escapeHtml(p.category || "—")}</div>
      </div>
      <div class="product-actions">
        <button type="button" data-action="edit">Edit</button>
        <button type="button" data-action="toggle">${p.status === "published" ? "Unpublish" : "Publish"}</button>
        <button type="button" data-action="archive">Archive</button>
        <button type="button" data-action="delete" class="danger">Delete</button>
      </div>
    </div>
  `;
}

$("products-list").addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const card = btn.closest(".product-card");
  if (!card) return;
  const id = card.dataset.id;
  const action = btn.dataset.action;

  const product = productsCache.find((x) => x.id === id);
  if (!product) return;

  if (action === "edit") {
    openProductForEdit(product);
    return;
  }

  if (action === "toggle") {
    const nextStatus = product.status === "published" ? "draft" : "published";
    const { error } = await supabase.from("products").update({ status: nextStatus }).eq("id", id);
    if (error) return toast(error.message, true);
    toast(nextStatus === "published" ? "Product published" : "Product unpublished");
    loadProducts();
    return;
  }

  if (action === "archive") {
    const { error } = await supabase.from("products").update({ status: "archived" }).eq("id", id);
    if (error) return toast(error.message, true);
    toast("Product archived");
    loadProducts();
    return;
  }

  if (action === "delete") {
    const ok = window.confirm(`Delete "${product.name}" permanently? This cannot be undone.`);
    if (!ok) return;
    const { error } = await supabase.from("products").delete().eq("id", id);
    if (error) return toast(error.message, true);
    toast("Product deleted");
    loadProducts();
  }
});

/* ============================================================
   ADD / EDIT PRODUCT
   ============================================================ */
$("new-product-btn").addEventListener("click", () => {
  resetForm();
  switchToSection("add-product");
});

$("cancel-edit-btn").addEventListener("click", () => {
  resetForm();
  switchToSection("products");
});

function resetForm() {
  editingId = null;
  selectedImageFile = null;
  $("product-id").value = "";
  $("product-form").reset();
  $("product-form-title").textContent = "Add Product";
  $("cancel-edit-btn").classList.add("hidden");
  $("image-preview").innerHTML = "";
  $("product-form-error").textContent = "";
  $("product-stock").value = "0";
}

function openProductForEdit(p) {
  editingId = p.id;
  selectedImageFile = null;

  $("product-id").value = p.id;
  $("product-name").value = p.name || "";
  $("product-description").value = p.description || "";
  $("product-category").value = p.category || "";
  $("product-wholesale").value = p.wholesale_price ?? "";
  $("product-price").value = p.price ?? "";
  $("product-stock").value = p.stock_quantity ?? 0;
  $("product-featured").checked = !!p.featured;

  $("image-preview").innerHTML = p.image_url
    ? `<img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" />`
    : "";

  $("product-form-title").textContent = "Edit Product";
  $("cancel-edit-btn").classList.remove("hidden");
  $("product-form-error").textContent = "";

  switchToSection("add-product");
}

$("product-image").addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) {
    selectedImageFile = null;
    return;
  }
  if (!file.type.startsWith("image/")) {
    toast("Please select an image file", true);
    e.target.value = "";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    toast("Image is larger than 5 MB", true);
    e.target.value = "";
    return;
  }

  selectedImageFile = file;

  const reader = new FileReader();
  reader.onload = () => {
    $("image-preview").innerHTML = `<img src="${reader.result}" alt="Preview" />`;
  };
  reader.readAsDataURL(file);
});

$("save-draft-btn").addEventListener("click", () => submitProductForm("draft"));
$("product-form").addEventListener("submit", (e) => {
  e.preventDefault();
  submitProductForm("published");
});

async function submitProductForm(targetStatus) {
  const errEl = $("product-form-error");
  errEl.textContent = "";

  const name = $("product-name").value.trim();
  const description = $("product-description").value.trim();
  const category = $("product-category").value.trim();
  const wholesaleRaw = $("product-wholesale").value;
  const priceRaw = $("product-price").value;
  const stockRaw = $("product-stock").value;
  const featured = $("product-featured").checked;

  if (!name) return showFormError("Product name is required.");
  if (!category) return showFormError("Category is required.");
  if (priceRaw === "" || isNaN(Number(priceRaw)) || Number(priceRaw) < 0) {
    return showFormError("Retail price must be a number ≥ 0.");
  }

  const payload = {
    name,
    description: description || null,
    category,
    wholesale_price: wholesaleRaw === "" ? null : Number(wholesaleRaw),
    price: Number(priceRaw),
    stock_quantity: stockRaw === "" ? 0 : Math.max(0, parseInt(stockRaw, 10) || 0),
    featured,
    status: targetStatus,
  };

  setFormBusy(true);

  try {
    if (editingId) {
      if (selectedImageFile) {
        const url = await uploadProductImage(selectedImageFile, editingId);
        payload.image_url = url;
      }
      const { error } = await supabase.from("products").update(payload).eq("id", editingId);
      if (error) throw error;
      toast(targetStatus === "published" ? "Product updated & published" : "Draft saved");
    } else {
      payload.slug = slugify(name);
      const { data, error } = await supabase.from("products").insert(payload).select("id").single();
      if (error) throw error;

      if (selectedImageFile) {
        const url = await uploadProductImage(selectedImageFile, data.id);
        await supabase.from("products").update({ image_url: url }).eq("id", data.id);
      }

      toast(targetStatus === "published" ? "Product published" : "Draft saved");
    }

    resetForm();
    switchToSection("products");
  } catch (err) {
    console.error(err);
    showFormError(err.message || "Could not save product.");
  } finally {
    setFormBusy(false);
  }
}

function showFormError(msg) {
  $("product-form-error").textContent = msg;
}

function setFormBusy(busy) {
  $("save-draft-btn").disabled = busy;
  $("publish-btn").disabled = busy;
  $("save-draft-btn").textContent = busy ? "Saving…" : "Save as Draft";
  $("publish-btn").textContent = busy ? "Saving…" : "Publish";
}

async function uploadProductImage(file, productId) {
  const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `${productId}/${Date.now()}.${ext}`;

  const { error } = await supabase.storage
    .from("product-images")
    .upload(path, file, { upsert: true, cacheControl: "3600" });

  if (error) throw error;

  const { data } = supabase.storage.from("product-images").getPublicUrl(path);
  return data.publicUrl;
}

/* ============================================================
   ORDERS
   ============================================================ */
async function loadOrders() {
  const list = $("orders-list");
  list.innerHTML = '<div class="loading">Loading orders…</div>';

  const { data, error } = await supabase
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    list.innerHTML = `<div class="error">Could not load orders: ${escapeHtml(error.message)}</div>`;
    return;
  }

  if (!data || data.length === 0) {
    list.innerHTML = '<div class="empty">No orders yet.</div>';
    return;
  }

  list.innerHTML = data.map(renderOrderCard).join("");
}

function renderOrderCard(o) {
  const statusClass = "badge-" + escapeHtml(o.status || "pending");
  const itemsJson = escapeHtml(JSON.stringify(o.items || [], null, 2));

  const statusOptions = ORDER_STATUSES.map(
    (s) => `<option value="${s}" ${o.status === s ? "selected" : ""}>${s}</option>`
  ).join("");

  return `
    <div class="order-card" data-order-id="${escapeHtml(o.id)}">
      <div class="order-header">
        <strong>Order #${escapeHtml(o.order_number ?? "—")}</strong>
        <span class="badge ${statusClass}">${escapeHtml(o.status || "pending")}</span>
      </div>
      <div class="order-body">
        <div><strong>Customer:</strong> ${escapeHtml(o.customer_name || "—")}</div>
        <div><strong>Phone:</strong> ${escapeHtml(o.phone || "—")}</div>
        <div><strong>WhatsApp:</strong> ${escapeHtml(o.whatsapp || "—")}</div>
        <div><strong>Location:</strong> ${escapeHtml(o.delivery_location || "—")}</div>
        <div><strong>Notes:</strong> ${escapeHtml(o.notes || "—")}</div>
        <div><strong>Total:</strong> ${money(o.total)}</div>
        <div><strong>Placed:</strong> ${escapeHtml(o.created_at || "—")}</div>

        <details>
          <summary>View purchased items (${Array.isArray(o.items) ? o.items.length : 0})</summary>
          <pre>${itemsJson}</pre>
        </details>
      </div>
      <div class="order-actions">
        <select data-status-select aria-label="Update order status">
          ${statusOptions}
        </select>
      </div>
    </div>
  `;
}

$("orders-list").addEventListener("change", async (e) => {
  const select = e.target.closest("select[data-status-select]");
  if (!select) return;

  const card = select.closest(".order-card");
  if (!card) return;

  const id = card.dataset.orderId;
  const newStatus = select.value;

  select.disabled = true;
  const { error } = await supabase.from("orders").update({ status: newStatus }).eq("id", id);
  select.disabled = false;

  if (error) {
    toast("Could not update status: " + error.message, true);
    return;
  }

  const badge = card.querySelector(".order-header .badge");
  if (badge) {
    badge.className = "badge badge-" + newStatus;
    badge.textContent = newStatus;
  }
  toast("Order status updated");
});

/* ============================================================
   START
   ============================================================ */
boot();
