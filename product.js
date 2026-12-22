/* =========================================
   PUMEKA PRODUCT PAGE
   Supabase Product Loading
   Shopping Cart
   Product Sharing
========================================= */

document.addEventListener("DOMContentLoaded", initializeProductPage);

let currentProduct = null;

const CART_STORAGE_KEY = "shopNowCart";

const elements = {
    image: document.getElementById("productImage"),
    placeholder: document.getElementById("imagePlaceholder"),
    name: document.getElementById("productName"),
    category: document.getElementById("productCategory"),
    price: document.getElementById("productPrice"),
    stock: document.getElementById("productStock"),
    description: document.getElementById("productDescription"),
    breadcrumb: document.getElementById("breadcrumbProduct"),
    quantity: document.getElementById("productQuantity"),
    decrease: document.getElementById("decreaseQuantity"),
    increase: document.getElementById("increaseQuantity"),
    addToCart: document.getElementById("addToCartButton"),
    orderNow: document.getElementById("orderNowButton"),
    share: document.getElementById("shareButton"),
    whatsapp: document.getElementById("whatsappShareButton"),
    copy: document.getElementById("copyLinkButton"),
    shareMessage: document.getElementById("shareMessage"),
    cartCount: document.getElementById("cartCount"),
    error: document.getElementById("productError")
};


/* =========================================
   INITIALIZATION
========================================= */

async function initializeProductPage() {

    const slug = new URLSearchParams(window.location.search).get("slug");

    if (!slug) {
        showProductError();
        return;
    }

    const supabase = window.shopNowSupabase;

    if (!supabase) {
        showProductError("Unable to connect to the shopping service. Please refresh the page.");
        return;
    }

    setupProductEvents();

    updateCartCount();

    await loadProduct(slug);
}


/* =========================================
   LOAD PRODUCT FROM SUPABASE
========================================= */

async function loadProduct(slug) {

    try {

        const { data, error } = await window.shopNowSupabase
            .from("products")
            .select(`
                id,
                name,
                slug,
                description,
                category,
                price,
                image_url,
                stock_quantity,
                status,
                featured
            `)
            .eq("slug", slug)
            .eq("status", "published")
            .maybeSingle();

        if (error) {
            console.error("Product loading error:", error);
            showProductError("We couldn't load this product. Please try again later.");
            return;
        }

        if (!data) {
            showProductError();
            return;
        }

        currentProduct = data;

        displayProduct(data);

    } catch (error) {

        console.error("Unexpected product error:", error);

        showProductError("Something went wrong while loading this product.");

    }

}


/* =========================================
   DISPLAY PRODUCT
========================================= */

function displayProduct(product) {

    document.title = `${product.name} | Pumeka Uganda`;

    elements.name.textContent = product.name;

    elements.category.textContent =
        (product.category || "PRODUCT").replace(/[-_]/g, " ").toUpperCase();

    elements.price.textContent = formatPrice(product.price);

    elements.description.textContent =
        product.description || "Contact us for more information about this product.";

    elements.breadcrumb.textContent = product.name;

    /* PRODUCT IMAGE */

    if (product.image_url) {

        elements.image.src = product.image_url;
        elements.image.alt = product.name;

        elements.image.onload = () => {
            elements.image.hidden = false;
            elements.placeholder.hidden = true;
        };

        elements.image.onerror = () => {
            elements.image.hidden = true;
            elements.placeholder.textContent = "Product image unavailable";
        };

    } else {

        elements.placeholder.textContent = "No product image available";

    }


    /* STOCK */

    const stock = Number(product.stock_quantity) || 0;

    if (stock > 0) {

        elements.stock.textContent = `In Stock (${stock} available)`;
        elements.stock.classList.remove("out-of-stock");

        elements.quantity.max = stock;
        elements.quantity.value = 1;

        elements.addToCart.disabled = false;
        elements.orderNow.disabled = false;

    } else {

        elements.stock.textContent = "Currently Out of Stock";
        elements.stock.classList.add("out-of-stock");

        elements.quantity.value = 0;
        elements.quantity.max = 0;

        elements.addToCart.disabled = true;
        elements.orderNow.disabled = true;

    }

}


/* =========================================
   PRICE FORMATTING
========================================= */

function formatPrice(price) {

    return new Intl.NumberFormat("en-UG", {
        style: "currency",
        currency: "UGX",
        maximumFractionDigits: 0
    }).format(Number(price) || 0);

}


/* =========================================
   QUANTITY CONTROL
========================================= */

function setupProductEvents() {

    elements.increase.addEventListener("click", () => {

        if (!currentProduct) return;

        const current = Number(elements.quantity.value);
        const maximum = Number(currentProduct.stock_quantity);

        if (current < maximum) {
            elements.quantity.value = current + 1;
        }

    });


    elements.decrease.addEventListener("click", () => {

        const current = Number(elements.quantity.value);

        if (current > 1) {
            elements.quantity.value = current - 1;
        }

    });


    /* ADD TO CART */

    elements.addToCart.addEventListener("click", () => {

        if (!currentProduct) return;

        addProductToCart();

    });


    /* ORDER NOW */

    elements.orderNow.addEventListener("click", () => {

        if (!currentProduct) return;

        addProductToCart();

        window.location.href = "index.html#cart";

    });


    /* SHARE */

    elements.share.addEventListener("click", shareProduct);

    elements.whatsapp.addEventListener("click", shareOnWhatsApp);

    elements.copy.addEventListener("click", copyProductLink);

}


/* =========================================
   SHOPPING CART
========================================= */

function getCart() {

    try {

        const cart = JSON.parse(
            localStorage.getItem(CART_STORAGE_KEY) || "[]"
        );

        if (!Array.isArray(cart)) return [];

        return cart.filter(item =>
            item &&
            typeof item.name === "string" &&
            Number.isFinite(Number(item.price)) &&
            Number.isFinite(Number(item.quantity)) &&
            Number(item.quantity) > 0
        );

    } catch {

        return [];

    }

}


function saveCart(cart) {

    localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify(cart)
    );

    updateCartCount();

}


function addProductToCart() {

    if (!currentProduct) return;

    const quantity = Number(elements.quantity.value);

    const stock = Number(currentProduct.stock_quantity);

    if (!Number.isInteger(quantity) || quantity < 1 || quantity > stock) {

        showMessage("Please select a valid quantity.", "error");

        return;

    }

    let cart = getCart();

    const existingProduct = cart.find(item =>
        item.name === currentProduct.name
    );

    if (existingProduct) {

        const newQuantity = existingProduct.quantity + quantity;

        if (newQuantity > stock) {

            showMessage(
                `Only ${stock} units are currently available.`,
                "error"
            );

            return;

        }

        existingProduct.quantity = newQuantity;

    } else {

        cart.push({
            name: currentProduct.name,
            price: Number(currentProduct.price),
            quantity: quantity
        });

    }

    saveCart(cart);

    showMessage("Product added to your cart successfully.");

}


function updateCartCount() {

    const cart = getCart();

    const totalQuantity = cart.reduce(
        (total, item) => total + Number(item.quantity),
        0
    );

    elements.cartCount.textContent = totalQuantity;

}


/* =========================================
   PRODUCT LINK
========================================= */

function getProductLink() {

    return window.location.href;

}


/* =========================================
   NATIVE SHARE
========================================= */

async function shareProduct() {

    if (!currentProduct) return;

    const link = getProductLink();

    const shareData = {
        title: currentProduct.name,
        text: `${currentProduct.name} - ${formatPrice(currentProduct.price)} at Pumeka Uganda.`,
        url: link
    };

    try {

        if (navigator.share) {

            await navigator.share(shareData);

        } else {

            await copyProductLink();

        }

    } catch (error) {

        if (error.name !== "AbortError") {
            console.error("Sharing error:", error);
        }

    }

}


/* =========================================
   WHATSAPP SHARE
========================================= */

function shareOnWhatsApp() {

    if (!currentProduct) return;

    const message
