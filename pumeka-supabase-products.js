/* =====================================================
   PUMEKA — STOREFRONT AUTO-RENDER (AliExpress-style)
   v3 — self-contained client fallback + debug banner
   ===================================================== */

(function () {
  "use strict";

  if (window.__pumekaStorefrontProductsLoaded) return;
  window.__pumekaStorefrontProductsLoaded = true;

  /* ---- Supabase config (same as auth-state.js / admin.js) ---- */
  const SUPABASE_URL = "https://dawbweoeilojcrnbvnjz.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_OT_KESJmwBFXiDcd--lnxw_IO7Nzf61";
  const PROJECT_REF = "dawbweoeilojcrnbvnjz";

  const storageAdapter = {
    getItem(key) {
      const candidateKeys = [key, "shopnow-auth", `sb-${PROJECT_REF}-auth-token`];
      for (const k of candidateKeys) {
        try {
          const value = localStorage.getItem(k) ?? sessionStorage.getItem(k);
          if (value) return value;
        } catch (_) {}
      }
      return null;
    },
    setItem(key, value) {
      try { localStorage.setItem(key, value); } catch (_) {}
    },
    removeItem(key) {
      [key, "shopnow-auth", `sb-${PROJECT_REF}-auth-token`].forEach((k) => {
        try { localStorage.removeItem(k); } catch (_) {}
        try { sessionStorage.removeItem(k); } catch (_) {}
      });
    }
  };

  /* ---- Debug banner ---- */
  function debugBanner(msg, type) {
    let b = document.getElementById("pumekaProductsDebug");
    if (!b) {
      b = document.createElement("div");
      b.id = "pumekaProductsDebug";
      b.style.cssText = `
        position: fixed; top: 0; left: 0; right: 0; z-index: 99999;
        background: #dfff00; color: #000;
        padding: 8px 12px; font-size: 12px; font-weight: 700;
        font-family: -apple-system, sans-serif; text-align: center;
        box-shadow: 0 2px 8px rgba(0,0,0,0.3);
        white-space: pre-wrap; word-break: break-word;
      `;
      document.body.appendChild(b);
    }
    b.style.background = type === "error" ? "#ff4d4d" : "#dfff00";
    b.style.color = type === "error" ? "#fff" : "#000";
    b.textContent = msg;
    clearTimeout(b._t);
    b._t = setTimeout(() => { if (b.parentNode) b.parentNode.removeChild(b); }, 12000);
  }

  /* ---- CSS injection ---- */
  const style = document.createElement("style");
  style.id = "pumeka-ali-cards-css";
  style.textContent = `
    .ali-price-wrap { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .ali-meta-row { display: flex; align-items: center; gap: 8px; margin-top: 4px; font-size: 11px; color: #7a7a7a; letter-spacing: 0.2px; }
    .ali-sold { font-weight: 600; }
    .ali-rating { color: #ffffff; font-weight: 700; }
    .ali-old-price { font-size: 11px; color: #7a7a7a; text-decoration: line-through; font-weight: 500; }
    .ali-sale-line { display: flex; align-items: center; gap: 6px; margin-top: 4px; font-size: 11px; }
    .ali-sale-tag { background: #dfff00; color: #000; font-weight: 800; font-size: 10px; padding: 2px 6px; border-radius: 4px; letter-spacing: 0.3px; text-transform: uppercase; }
    .ali-sale-pct-text { color: #dfff00; font-weight: 700; }
    .ali-delivery { margin-top: 6px; font-size: 11px; font-weight: 700; color: #dfff00; letter-spacing: 0.3px; }
    .ali-noimage { width: 100%; aspect-ratio: 1 / 1; background: #1a1a1a; color: #dfff00; display: grid; place-items: center; font-size: 32px; font-weight: 900; border-radius: 12px; }
    .badge.badge-choice { background: #dfff00; color: #000; font-weight: 800; }
  `;
  document.head.appendChild(style);

  /* ---- Page detection ---- */
  function currentPageKey() {
    let p = decodeURIComponent(window.location.pathname).replace(/^\/+/, "");
    if (p === "") p = "index.html";
    if (!p.endsWith(".html")) p = p + ".html";
    return p;
  }

  /* ---- Helpers ---- */
  function escapeHTML(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function formatMoney(n) {
    return "UGX " + Number(n || 0).toLocaleString("en-UG");
  }

  function formatSold(n) {
    n = Number(n || 0);
    if (n >= 1000) return Math.floor(n / 1000) + "k+ sold";
    if (n >= 100) return n + "+ sold";
    return n + " sold";
  }

  function salePct(price, original) {
    if (!original || original <= 0 || original <= price) return null;
    return Math.round((1 - price / original) * 100);
  }

  /* ---- Card builder ---- */
  function buildCard(product) {
    const price = Number(product.price || 0);
    const original = product.original_price ? Number(product.original_price) : null;
    const pct = salePct(price, original);
    const badge = product.badge || "";
    const badgeClass = badge ? "badge-" + badge.toLowerCase().replace(/\s+/g, "-") : "";
    const rating = product.rating ? Number(product.rating) : null;
    const soldCount = Number(product.sold_count || 0);
    const freeShipping = product.free_shipping !== false;
    const categoryFilter = product.category_filter || "";
    const categoryUpper = (product.category || "").toUpperCase();

    const card = document.createElement("article");
    card.className = "product";
    card.setAttribute("data-category", categoryFilter);
    card.setAttribute("data-name", String(product.name || "").toLowerCase());

    const metaRows = [];
    if (soldCount > 0) metaRows.push(`<span class="ali-sold">${formatSold(soldCount)}</span>`);
    if (rating) metaRows.push(`<span class="ali-rating">★ ${rating.toFixed(1)}</span>`);
    const metaRow = metaRows.length ? `<div class="ali-meta-row">${metaRows.join("")}</div>` : "";

    const saleLine = pct
      ? `<div class="ali-sale-line"><span class="ali-sale-tag">Sale</span><span class="ali-sale-pct-text">-${pct}% now</span></div>`
      : "";

    const deliveryLine = freeShipping
      ? `<div class="ali-delivery">🚚 Free delivery in Uganda</div>`
      : "";

    card.innerHTML = `
      <div class="product-image">
        ${product.image_url
          ? `<img src="${escapeHTML(product.image_url)}" alt="${escapeHTML(product.name)}" loading="lazy">`
          : `<div class="ali-noimage">P</div>`}
        ${badge ? `<span class="badge ${badgeClass}">${escapeHTML(badge)}</span>` : ""}
        <button type="button" class="wishlist" aria-label="Add to wishlist">♡</button>
      </div>
      <div class="product-info">
        <span class="product-category">${escapeHTML(categoryUpper)}</span>
        <h3 class="product-name">${escapeHTML(product.name)}</h3>
        ${metaRow}
        <div class="product-bottom">
          <div class="ali-price-wrap">
            <strong class="price">${formatMoney(price)}</strong>
            ${pct && original ? `<del class="ali-old-price">${formatMoney(original)}</del>` : ""}
          </div>
          <button type="button" class="add-cart" aria-label="Add to cart">+</button>
        </div>
        ${saleLine}
        ${deliveryLine}
      </div>
    `;

    const wishlistBtn = card.querySelector(".wishlist");
    if (typeof window.wishlist === "function") {
      wishlistBtn.addEventListener("click", function () { window.wishlist(this); });
    } else if (typeof window.toast === "function") {
      wishlistBtn.addEventListener("click", function () { window.toast("Wishlist coming soon ❤️"); });
    }

    return card;
  }

  /* ---- Client resolver (with self-contained fallback) ---- */
  async function waitForClient() {
    // Try window.shopNowSupabase first (auth-state.js)
    for (let i = 0; i < 50; i++) {
      if (window.shopNowSupabase) {
        console.log("[PumekaProducts] using window.shopNowSupabase");
        return window.shopNowSupabase;
      }
      // Also check if raw supabase CDN is ready and build our own
      if (window.supabase && typeof window.supabase.createClient === "function") {
        try {
          console.log("[PumekaProducts] building fallback Supabase client");
          const client = window.supabase.createClient(
            SUPABASE_URL,
            SUPABASE_PUBLISHABLE_KEY,
            {
              auth: {
                storage: storageAdapter,
                storageKey: "shopnow-auth",
                persistSession: true,
                autoRefreshToken: true,
                detectSessionInUrl: true
              }
            }
          );
          return client;
        } catch (err) {
          console.warn("[PumekaProducts] fallback client build error:", err);
        }
      }
      await new Promise(r => setTimeout(r, 100));
    }
    return null;
  }

  /* ---- Main render ---- */
  async function renderForCurrentPage() {
    const supabase = await waitForClient();
    if (!supabase) {
      console.warn("[PumekaProducts] no Supabase client available.");
      debugBanner("Debug: Supabase client missing (window.supabase also undefined)", "error");
      return;
    }

    const grid = document.getElementById("productGrid");
    if (!grid) {
      console.warn("[PumekaProducts] #productGrid not found.");
      debugBanner("Debug: #productGrid missing", "error");
      return;
    }

    const pageKey = currentPageKey();
    debugBanner("Debug: fetching for " + pageKey + " …", "info");

    try {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("status", "published")
        .order("created_at", { ascending: false });

      if (error) {
        console.warn("[PumekaProducts] fetch error:", error);
        debugBanner("Debug error: " + (error.message || "unknown"), "error");
        return;
      }

      const allPublished = data || [];
      debugBanner("Debug: " + allPublished.length + " published products in DB", "info");

      const matching = allPublished.filter(p =>
        Array.isArray(p.target_pages) && p.target_pages.includes(pageKey)
      );

      if (matching.length === 0) {
        console.log("[PumekaProducts] no products for this page.");
        debugBanner("Debug: 0 match page " + pageKey, "info");
        return;
      }

      matching.forEach((product) => grid.appendChild(buildCard(product)));

      if (typeof window.fixProductButtons === "function") {
        window.fixProductButtons();
      } else {
        grid.querySelectorAll(".product .add-cart").forEach((btn) => {
          if (btn.dataset.aliBound === "true") return;
          btn.dataset.aliBound = "true";
          btn.addEventListener("click", () => {
            const card = btn.closest(".product");
            const nameEl = card?.querySelector(".product-name");
            const priceEl = card?.querySelector(".price");
            if (!nameEl || !priceEl) return;
            const name = nameEl.textContent.trim();
            const price = Number(priceEl.textContent.replace(/[^0-9]/g, ""));
            if (typeof window.addCart === "function") window.addCart(name, price);
          });
        });
      }

      debugBanner("✅ Loaded " + matching.length + " product(s) for " + pageKey, "info");

    } catch (err) {
      console.error("[PumekaProducts] exception:", err);
      debugBanner("Debug exception: " + (err.message || err), "error");
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", renderForCurrentPage);
  } else {
    renderForCurrentPage();
  }
})();
