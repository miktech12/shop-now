/* =====================================================
PUMEKA SHOP — SHARED AUTHENTICATION
Initialises one Supabase client for the website.
===================================================== */

(() => {
"use strict";

const SUPABASE_URL =
"https://dawbweoeilojcrnbvnjz.supabase.co";

const SUPABASE_PUBLISHABLE_KEY =
"sb_publishable_OT_KESJmwBFXiDcd--lnxw_IO7Nzf61";

const STORAGE_KEY = "shopnow-auth";

/* Prevent duplicate client initialization */

if (window.shopNowSupabase) {
console.log("Pumeka Supabase client already initialized.");
return;
}

/* Check whether Supabase library has loaded */

if (
!window.supabase ||
typeof window.supabase.createClient !== "function"
) {
console.error("Supabase library has not loaded.");
return;
}

/* Shared authentication storage */

const storageAdapter = {
getItem(key) {
try {
return (
localStorage.getItem(key) ??
sessionStorage.getItem(key)
);
} catch (error) {
console.error("Authentication storage read failed:", error);
return null;
}
},

setItem(key, value) {
  try {
    const remember =
      localStorage.getItem("shopnow_remember") !== "false";

    if (remember) {
      localStorage.setItem(key, value);
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, value);
      localStorage.removeItem(key);
    }
  } catch (error) {
    console.error("Authentication storage write failed:", error);
  }
},

removeItem(key) {
  try {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  } catch (error) {
    console.error("Authentication storage removal failed:", error);
  }
}

};

/* Create shared Supabase client */

try {
window.shopNowSupabase = window.supabase.createClient(
SUPABASE_URL,
SUPABASE_PUBLISHABLE_KEY,
{
auth: {
storage: storageAdapter,
storageKey: STORAGE_KEY,
persistSession: true,
autoRefreshToken: true,
detectSessionInUrl: true
}
}
);

console.log("Pumeka Supabase authentication initialized.");

window.dispatchEvent(
  new CustomEvent("shopNowSupabaseReady")
);

} catch (error) {
console.error(
"Could not initialize Pumeka Supabase:",
error
);
}

})();
