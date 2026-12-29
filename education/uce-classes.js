import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const container = document.getElementById("uceClassList");

if (container) {
  let allClasses = [];

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);
  }

  function render() {
    if (!allClasses.length) {
      container.innerHTML = `<p class="category-empty">No UCE classes are currently available.</p>`;
      return;
    }

    container.innerHTML = `
      <div class="category-grid">
        ${allClasses.map(cls => `
          <a class="category" href="/education/dashboard.html?class=${encodeURIComponent(cls.id)}">
            <div class="combination-code">${escapeHTML(cls.class_code)}</div>
            <h3>${escapeHTML(cls.class_name)}</h3>
            <p>All ${escapeHTML(cls.class_name)} subjects — Notes, Past Papers, Revision materials.</p>
            <span class="explore">Subscribe →</span>
          </a>
        `).join("")}
      </div>
    `;
  }

  async function init() {
    container.innerHTML = `<p class="category-loading">Loading UCE classes...</p>`;

    const { data, error } = await supabase
      .from("uce_classes")
      .select("id, class_code, class_name, display_order")
      .eq("is_available", true)
      .order("display_order");

    if (error) {
      console.error("UCE classes load error:", error);
      container.innerHTML = `<p class="category-empty">Could not load UCE classes. Please refresh.</p>`;
      return;
    }

    allClasses = data || [];
    render();
  }

  init();
}
