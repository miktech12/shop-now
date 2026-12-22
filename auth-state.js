/* =====================================================
PUMEKA SHOP — ADMIN DASHBOARD
Authentication, products, inventory and supplier costs
===================================================== */

(() => {
"use strict";

const supabase = window.shopNowSupabase;

const LOW_STOCK_LIMIT = 5;
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

if (!supabase) {
document.addEventListener("DOMContentLoaded", () => {
const status = document.getElementById("adminStatus");

  if (status) {
    status.textContent = "Connection error";
  }

  alert(
    "Pumeka Supabase connection was not initialized. Please refresh."
  );
});

return;

}

/* =====================================================
ELEMENTS
===================================================== */

const el = (id) => document.getElementById(id);

const adminStatus = el("adminStatus");
const messageBox = el("messageBox");

const totalProducts = el("totalProducts");
const publishedProducts = el("publishedProducts");
const draftProducts = el("draftProducts");
const lowStockProducts = el("lowStockProducts");

const productsList = el("productsList");
const productsLoading = el("productsLoading");
const productsEmpty = el("productsEmpty");

const productEditor = el("productEditor");
const productForm = el("productForm");

const addProductButton = el("addProductButton");
const closeEditorButton = el("closeEditorButton");
const cancelEditorButton = el("cancelEditorButton");

const productSearch = el("productSearch");
const statusFilter = el("statusFilter");

const productImage = el("productImage");
const imagePreview = el("imagePreview");
const imagePreviewText = el("imagePreviewText");

const saveProductButton = el("saveProductButton");

/* =====================================================
STATE
===================================================== */

let products = [];
let supplierCosts = {};
let currentUser = null;
let currentImageUrl = null;
let selectedImageFile = null;

/* =====================================================
GENERAL HELPERS
===================================================== */

function escapeHTML(value) {
return String(value ?? "").replace(/[&<>"']/g, (character) => {
const entities = {
"&": "&",
"<": "<",
">": ">",
'"': """,
"'": "'"
};

  return entities[character];
});

}

function formatMoney(value) {
return "UGX " + Number(value || 0).toLocaleString("en-UG");
}

function getErrorMessage(error) {
return error?.message || "An unexpected error occurred.";
}

function createSlug(value) {
return String(value)
.toLowerCase()
.trim()
.replace(/[^a-z0-9]+/g, "-")
.replace(/^-+|-+$/g, "");
}

function showMessage(message, type = "success") {
messageBox.textContent = message;
messageBox.className = "message-box ${type}";
messageBox.hidden = false;

messageBox.scrollIntoView({
  behavior: "smooth",
  block: "nearest"
});

clearTimeout(showMessage.timeout);

showMessage.timeout = setTimeout(() => {
  messageBox.hidden = true;
}, 8000);

}

function hideMessage() {
messageBox.hidden = true;
}

function setLoading(isLoading) {
saveProductButton.disabled = isLoading;

saveProductButton.textContent = isLoading
  ? "Saving..."
  : "Save Product";

}

function withTimeout(promise, label, milliseconds = 15000) {
return Promise.race([
promise,
new Promise((_, reject) => {
setTimeout(() => {
reject(
new Error(
"${label} timed out. Check your internet connection and try again."
)
);
}, milliseconds);
})
]);
}

/* =====================================================
AUTHENTICATION AND ADMIN VERIFICATION
===================================================== */

async function verifyAdmin() {
adminStatus.textContent = "Checking login session...";

try {
  const {
    data: { session },
    error: sessionError
  } = await withTimeout(
    supabase.auth.getSession(),
    "Login session check"
  );

  if (sessionError) {
    throw sessionError;
  }

  if (!session) {
    adminStatus.textContent = "Login required";

    window.location.replace("auth.html");
    return false;
  }

  currentUser = session.user;

  adminStatus.textContent =
    "Checking administrator permissions...";

  const { data, error } = await withTimeout(
    supabase.rpc("is_shop_admin"),
    "Administrator verification"
  );

  if (error) {
    throw error;
  }

  if (data !== true) {
    adminStatus.textContent = "Access denied";

    document.querySelector(".admin-container").innerHTML = `
      <section class="dashboard-section">
        <h2>Access Denied</h2>

        <p style="color:#a4a5ad;margin-top:12px;">
          Your account is not registered as a Pumeka administrator.
        </p>

        <a href="/" style="
          display:inline-block;
          margin-top:20px;
          color:#dfff00;
        ">
          Return to Store
        </a>
      </section>
    `;

    return false;
  }

  adminStatus.textContent = "Administrator verified";

  return true;

} catch (error) {
  adminStatus.textContent = "Verification failed";

  showMessage(
    "Could not verify administrator access: " +
    getErrorMessage(error),
    "error"
  );

  return false;
}

}

/* =====================================================
LOAD PRODUCTS
===================================================== */

async function loadProducts() {
productsLoading.hidden = false;
productsEmpty.hidden = true;
productsList.innerHTML = "";

try {
  const { data, error } = await withTimeout(
    supabase
      .from("products")
      .select("*")
      .order("created_at", { ascending: false }),
    "Product loading"
  );

  if (error) {
    throw error;
  }

  products = data || [];

  const { data: costData, error: costError } =
    await withTimeout(
      supabase
        .from("product_supplier_costs")
        .select("product_id, wholesale_price"),
      "Supplier cost loading"
    );

  if (costError) {
    throw costError;
  }

  supplierCosts = {};

  (costData || []).forEach((item) => {
    supplierCosts[item.product_id] = item.wholesale_price;
  });

  updateStatistics();
  renderProducts();

} catch (error) {
  showMessage(
    "Could not load dashboard data: " + getErrorMessage(error),
    "error"
  );

} finally {
  productsLoading.hidden = true;
}

}

/* =====================================================
DASHBOARD STATISTICS
===================================================== */

function updateStatistics() {
totalProducts.textContent = products.length;

publishedProducts.textContent = products.filter(
  product => product.status === "published"
).length;

draftProducts.textContent = products.filter(
  product => product.status === "draft"
).length;

lowStockProducts.textContent = products.filter(
  product =>
    product.status === "published" &&
    Number(product.stock_quantity) <= LOW_STOCK_LIMIT
).length;

}

/* =====================================================
DISPLAY PRODUCTS
===================================================== */

function renderProducts() {
const search = productSearch.value.trim().toLowerCase();
const status = statusFilter.value;

const filtered = products.filter((product) => {
  const matchesSearch =
    String(product.name || "").toLowerCase().includes(search) ||
    String(product.category || "").toLowerCase().includes(search);

  const matchesStatus =
    status === "all" || product.status === status;

  return matchesSearch && matchesStatus;
});

productsList.innerHTML = "";

if (filtered.length === 0) {
  productsEmpty.hidden = false;
  return;
}

productsEmpty.hidden = true;

filtered.forEach((product) => {
  const row = document.createElement("article");

  row.className = "product-row";

  const wholesale = supplierCosts[product.id];

  const margin =
    wholesale !== undefined && wholesale !== null
      ? Number(product.price) - Number(wholesale)
      : null;

  const image = product.image_url
    ? `<img
        src="${escapeHTML(product.image_url)}"
        alt="${escapeHTML(product.name)}"
        loading="lazy"
      >`
    : `<div style="
        width:65px;
        height:65px;
        border-radius:8px;
        background:#22232a;
        display:grid;
        place-items:center;
        color:#dfff00;
        font-size:20px;
      ">P</div>`;

  row.innerHTML = `
    ${image}

    <div class="product-info">

      <h3>${escapeHTML(product.name)}</h3>

      <p>
        ${escapeHTML(product.category)}
        · ${formatMoney(product.price)}
      </p>

      <p>
        Stock: ${Number(product.stock_quantity || 0)}
      </p>

      <p>
        Supplier:
        ${
          wholesale === undefined || wholesale === null
            ? "Not set"
            : formatMoney(wholesale)
        }
      </p>

      <p>
        ${
          margin === null
            ? "Margin: Not available"
            : `Margin: ${formatMoney(margin)}`
        }
      </p>

      <span class="product-status ${escapeHTML(product.status)}">
        ${escapeHTML(product.status)}
      </span>

    </div>

    <div class="product-actions">

      <button
        type="button"
        class="edit-button"
        data-action="edit"
      >
        Edit
      </button>

      <button
        type="button"
        class="delete-button"
        data-action="delete"
      >
        Delete
      </button>

    </div>
  `;

  row.querySelector('[data-action="edit"]')
    .addEventListener("click", () => openEditor(product));

  row.querySelector('[data-action="delete"]')
    .addEventListener("click", () => deleteProduct(product));

  productsList.appendChild(row);
});

}

/* =====================================================
PRODUCT EDITOR
===================================================== */

function openEditor(product = null) {
hideMessage();

productForm.reset();

selectedImageFile = null;
currentImageUrl = product?.image_url || null;

el("productId").value = product?.id || "";

el("editorTitle").textContent = product
  ? "Edit Product"
  : "Add New Product";

el("productName").value = product?.name || "";

el("productCategory").value = product?.category || "";

el("productDescription").value =
  product?.description || "";

el("retailPrice").value = product?.price ?? "";

el("wholesalePrice").value =
  product ? supplierCosts[product.id] ?? "" : "";

el("stockQuantity").value =
  product?.stock_quantity ?? 0;

el("productStatus").value =
  product?.status || "draft";

el("productFeatured").checked =
  product?.featured || false;

productImage.value = "";

if (currentImageUrl) {
  imagePreview.src = currentImageUrl;
  imagePreview.hidden = false;
  imagePreviewText.textContent = "Current product image";
} else {
  imagePreview.removeAttribute("src");
  imagePreview.hidden = true;
  imagePreviewText.textContent = "No image selected.";
}

productEditor.hidden = false;

productEditor.scrollIntoView({
  behavior: "smooth",
  block: "start"
});

}

function closeEditor() {
productEditor.hidden = true;

productForm.reset();

selectedImageFile = null;
currentImageUrl = null;

imagePreview.removeAttribute("src");
imagePreview.hidden = true;

imagePreviewText.textContent = "No image selected.";

}

/* =====================================================
IMAGE PREVIEW
===================================================== */

productImage.addEventListener("change", () => {
const file = productImage.files[0];

if (!file) {
  selectedImageFile = null;
  return;
}

if (!file.type.startsWith("image/")) {
  showMessage("Please select a valid image.", "error");

  productImage.value = "";
  selectedImageFile = null;

  return;
}

if (file.size > MAX_IMAGE_SIZE) {
  showMessage(
    "Your image is too large. Maximum size is 5MB.",
    "error"
  );

  productImage.value = "";
  selectedImageFile = null;

  return;
}

selectedImageFile = file;

const previewUrl = URL.createObjectURL(file);

imagePreview.src = previewUrl;
imagePreview.hidden = false;

imagePreviewText.textContent = file.name;

});

/* =====================================================
UPLOAD PRODUCT IMAGE
===================================================== */

async function uploadProductImage(file) {
const safeName = file.name
.toLowerCase()
.replace(/[^a-z0-9.-]/g, "-");

const filePath =
  `products/${crypto.randomUUID()}-${safeName}`;

const { error } = await supabase.storage
  .from("product-images")
  .upload(filePath, file, {
    upsert: false,
    contentType: file.type
  });

if (error) {
  throw error;
}

const { data } = supabase.storage
  .from("product-images")
  .getPublicUrl(filePath);

return data.publicUrl;

}

/* =====================================================
SAVE PRODUCT
===================================================== */

productForm.addEventListener("submit", async (event) => {
event.preventDefault();

hideMessage();

const name = el("productName").value.trim();

const category = el("productCategory").value;

const description =
  el("productDescription").value.trim();

const retailPrice =
  Number(el("retailPrice").value);

const wholesaleInput =
  el("wholesalePrice").value.trim();

const stockQuantity =
  Number(el("stockQuantity").value);

const status = el("productStatus").value;

const featured =
  el("productFeatured").checked;

if (!name || !category) {
  showMessage(
    "Please enter the product name and category.",
    "error"
  );
  return;
}

if (!Number.isFinite(retailPrice) || retailPrice < 0) {
  showMessage("Enter a valid retail price.", "error");
  return;
}

if (!Number.isInteger(stockQuantity) || stockQuantity < 0) {
  showMessage("Enter a valid stock quantity.", "error");
  return;
}

let wholesalePrice = null;

if (wholesaleInput !== "") {
  wholesalePrice = Number(wholesaleInput);

  if (
    !Number.isFinite(wholesalePrice) ||
    wholesalePrice < 0
  ) {
    showMessage("Enter a valid wholesale price.", "error");
    return;
  }
}

if (!["draft", "published", "archived"].includes(status)) {
  showMessage("Invalid product status.", "error");
  return;
}

setLoading(true);

try {
  let imageUrl = currentImageUrl;

  if (selectedImageFile) {
    imageUrl = await uploadProductImage(selectedImageFile);
  }

  const productId = el("productId").value;

  const productData = {
    name,
    slug: createSlug(name),
    category,
    description: description || null,
    price: retailPrice,
    stock_quantity: stockQuantity,
    status,
    featured,
    image_url: imageUrl,
    updated_at: new Date().toISOString()
  };

  let savedProduct;
  let productError;

  if (productId) {
    const result = await supabase
      .from("products")
      .update(productData)
      .eq("id", productId)
      .select()
      .single();

    savedProduct = result.data;
    productError = result.error;

  } else {
    const result = await supabase
      .from("products")
      .insert(productData)
      .select()
      .single();

    savedProduct = result.data;
    productError = result.error;
  }

  if (productError) {
    throw productError;
  }

  /* Save supplier costs separately */

  if (wholesalePrice === null) {
    const { error } = await supabase
      .from("product_supplier_costs")
      .delete()
      .eq("product_id", savedProduct.id);

    if (error) {
      showMessage(
        "Product saved, but supplier cost could not be cleared: " +
        getErrorMessage(error),
        "error"
      );

      await loadProducts();
      return;
    }

  } else {
    const { error } = await supabase
      .from("product_supplier_costs")
      .upsert({
        product_id: savedProduct.id,
        wholesale_price: wholesalePrice,
        updated_at: new Date().toISOString()
      });

    if (error) {
      showMessage(
        "Product saved, but supplier cost could not be saved: " +
        getErrorMessage(error),
        "error"
      );

      await loadProducts();
      return;
    }
  }

  closeEditor();

  showMessage(
    productId
      ? "Product updated successfully."
      : "Product added successfully."
  );

  await loadProducts();

} catch (error) {
  showMessage(
    "Could not save product: " + getErrorMessage(error),
    "error"
  );

} finally {
  setLoading(false);
}

});

/* =====================================================
DELETE PRODUCT
===================================================== */

async function deleteProduct(product) {
const confirmed = confirm(
"Delete "${product.name}" permanently?\n\n" +
"Its supplier cost record will also be deleted."
);

if (!confirmed) return;

try {
  const { error } = await supabase
    .from("products")
    .delete()
    .eq("id", product.id);

  if (error) {
    throw error;
  }

  showMessage("Product deleted successfully.");

  await loadProducts();

} catch (error) {
  showMessage(
    "Could not delete product: " + getErrorMessage(error),
    "error"
  );
}

}

/* =====================================================
EVENT LISTENERS
===================================================== */

addProductButton.addEventListener("click", () => {
openEditor();
});

closeEditorButton.addEventListener("click", closeEditor);

cancelEditorButton.addEventListener("click", closeEditor);

productSearch.addEventListener("input", renderProducts);

statusFilter.addEventListener("change", renderProducts);

el("logoutButton").addEventListener("click", async () => {
const confirmed = confirm("Are you sure you want to log out?");

if (!confirmed) return;

try {
  const { error } = await supabase.auth.signOut();

  if (error) {
    throw error;
  }

  window.location.replace("auth.html");

} catch (error) {
  showMessage(
    "Logout failed: " + getErrorMessage(error),
    "error"
  );
}

});

/* =====================================================
START DASHBOARD
===================================================== */

async function startDashboard() {
try {
const authorized = await verifyAdmin();

  if (!authorized) return;

  await loadProducts();

} catch (error) {
  adminStatus.textContent = "Dashboard error";

  showMessage(
    getErrorMessage(error),
    "error"
  );
}

}

startDashboard();

})();
