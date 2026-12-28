import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const container = document.getElementById("uaceCombinationList");
const searchInput = document.getElementById("combinationSearch");

if (container) {
  let allCombinations = [];
  let loaded = false;

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);
  }

  const GROUP_ORDER = ["Science", "Arts", "Commercial & Mixed"];

  function render(query = "") {
    if (!loaded) return;

    const q = query.trim().toLowerCase();

    const filtered = q
      ? allCombinations.filter(combo => {
          const text = [
            combo.combination_code,
            combo.combination_name,
            combo.category,
            (combo.subjects || []).join(" ")
          ]
            .join(" ")
            .toLowerCase();

          return text.includes(q);
        })
      : allCombinations;

    if (!filtered.length) {
      container.innerHTML = `<p class="category-empty">No combinations found${q ? ` for "${escapeHTML(query.trim())}"` : ""}.</p>`;
      return;
    }

    const known = new Set(GROUP_ORDER);
    const extra = [
      ...new Set(
        filtered
          .map(combo => combo.category)
          .filter(cat => cat && !known.has(cat))
      )
    ];

    const groups = [...GROUP_ORDER, ...extra];

    let html = "";

    groups.forEach(group => {
      const list = filtered.filter(combo => combo.category === group);
      if (!list.length) return;

      html += `
        <div class="combination-group">
          <h3 class="combination-group-title">
            ${escapeHTML(group)}
            <span class="combination-group-count">${list.length}</span>
          </h3>
          <div class="category-grid">
            ${list
              .map(
                combo => `
                  <a
                    class="category combination-card"
                    href="/education/dashboard.html?combination=${encodeURIComponent(combo.id)}"
                  >
                    <div class="combination-code">${escapeHTML(combo.combination_code)}</div>
                    <h3>${escapeHTML(combo.combination_name)}</h3>
                    <p class="combination-subjects">${escapeHTML((combo.subjects || []).join(" · "))}</p>
                    <span class="explore">Subscribe →</span>
                  </a>
                `
              )
              .join("")}
          </div>
        </div>
      `;
    });

    container.innerHTML = html;
  }

  async function init() {
    container.innerHTML = `<p class="category-loading">Loading UACE combinations...</p>`;

    const { data, error } = await supabase
      .from("uace_combinations")
      .select("id, combination_code, combination_name, subjects, category")
      .eq("is_available", true)
      .order("category")
      .order("combination_code");

    if (error) {
      console.error("UACE combinations load error:", error);
      container.innerHTML = `<p class="category-empty">Could not load UACE combinations. Please refresh.</p>`;
      return;
    }

    allCombinations = data || [];
    loaded = true;

    if (!allCombinations.length) {
      container.innerHTML = `<p class="category-empty">No UACE combinations are currently available.</p>`;
      return;
    }

    render();

    if (searchInput) {
      searchInput.addEventListener("input", event => {
        render(event.target.value);
      });
    }
  }

  init();
}
