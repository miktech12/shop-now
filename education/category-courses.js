import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const container = document.getElementById("categoryCourseList");
const searchInput = document.getElementById("categorySearch");

if (container) {
  const categoryCode = container.dataset.category || "";
  const cardStyle = container.dataset.style || "compact";

  let allCourses = [];
  let monthlyPlan = null;
  let yearlyPlan = null;

  function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[c]);
  }

  function formatUGX(amount) {
    return "UGX " + Number(amount || 0).toLocaleString("en-UG");
  }

  function getIcon(code) {
    const map = {
      "clinical_medicine": "🩺",
      "nursing": "👩‍⚕️",
      "pharmacy": "💊",
      "medical_laboratory": "🔬"
    };
    return map[code] || "📚";
  }

  function renderCompactCard(course) {
    const url =
      "/education/dashboard.html?course=" +
      encodeURIComponent(course.id);

    return `
      <a href="${url}" class="category">
        <h3>${escapeHTML(course.course_name)}</h3>
        <p>${escapeHTML(course.description || "")}</p>
        <span class="explore">Subscribe →</span>
      </a>
    `;
  }

  function renderSubscriptionCard(course) {
    const savings = monthlyPlan && yearlyPlan
      ? Math.max(0, monthlyPlan.price_ugx * 12 - yearlyPlan.price_ugx)
      : 0;

    const savingsLabel = savings >= 1000
      ? "Save " + Math.round(savings / 1000) + "K"
      : "";

    const monthlyHTML = monthlyPlan ? `
      <div class="plan-row">
        <div>
          <span class="plan-name">${escapeHTML(monthlyPlan.plan_name)}</span>
          <strong>${formatUGX(monthlyPlan.price_ugx)}</strong>
        </div>
        <span class="plan-duration">${monthlyPlan.duration_days} days</span>
      </div>
    ` : "";

    const yearlyHTML = yearlyPlan ? `
      <div class="plan-row yearly">
        <div>
          <span class="plan-name">${escapeHTML(yearlyPlan.plan_name)}</span>
          <strong>${formatUGX(yearlyPlan.price_ugx)}</strong>
        </div>
        ${savingsLabel ? `<span class="saving-badge">${savingsLabel}</span>` : ""}
      </div>
    ` : "";

    const url =
      "/education/dashboard.html?course=" +
      encodeURIComponent(course.id);

    return `
      <article class="subscription-card">
        <div class="subscription-icon">${getIcon(course.course_code)}</div>
        <span class="subscription-tag">MEDICAL COURSE</span>
        <h3>${escapeHTML(course.course_name)}</h3>
        <p class="subscription-description">
          ${escapeHTML(course.description || "")}
        </p>
        <div class="subscription-pricing">
          ${monthlyHTML}
          ${yearlyHTML}
        </div>
        <a href="${url}" class="btn primary subscription-action">
          Subscribe →
        </a>
        <span class="access-note">
          Access to ${escapeHTML(course.course_name)} resources only.
        </span>
      </article>
    `;
  }

  function renderComingSoonCard() {
    return `
      <article class="subscription-card coming-soon-card">
        <div class="subscription-icon">🏥</div>
        <span class="subscription-tag coming-tag">EXPANDING SOON</span>
        <h3>Other Allied Health Courses</h3>
        <p class="subscription-description">
          More healthcare training programmes and learning
          resources will be introduced as the platform expands.
        </p>
        <div class="coming-message">
          <strong>Coming Soon</strong>
          <span>More courses are on the way.</span>
        </div>
        <button class="btn subscription-action coming-button" disabled>
          Not Available Yet
        </button>
      </article>
    `;
  }

  function render(query = "") {
    const q = query.trim().toLowerCase();

    const filtered = q
      ? allCourses.filter(course => {
          const text = (course.course_name + " " + (course.description || "")).toLowerCase();
          return text.includes(q);
        })
      : allCourses;

    if (!filtered.length) {
      container.innerHTML =
        `<p class="category-empty">No courses match "${escapeHTML(query)}".</p>`;
      return;
    }

    const cards = filtered.map(course =>
      cardStyle === "subscription"
        ? renderSubscriptionCard(course)
        : renderCompactCard(course)
    ).join("");

    // Add the "coming soon" card on the medical page only when not filtering
    const extra =
      cardStyle === "subscription" && !q
        ? renderComingSoonCard()
        : "";

    container.innerHTML = cards + extra;
  }

  async function init() {
    container.innerHTML =
      `<p class="category-loading">Loading courses...</p>`;

    const { data: cat, error: catError } = await supabase
      .from("education_categories")
      .select("id, code, name")
      .eq("code", categoryCode)
      .single();

    if (catError || !cat) {
      console.error("Category load error:", catError);
      container.innerHTML =
        `<p class="category-empty">Could not load this category.</p>`;
      return;
    }

    const { data: courses, error: coursesError } = await supabase
      .from("medical_courses")
      .select("id, course_code, course_name, description")
      .eq("category_id", cat.id)
      .eq("is_available", true)
      .order("course_name");

    if (coursesError) {
      console.error("Courses load error:", coursesError);
      container.innerHTML =
        `<p class="category-empty">Could not load courses.</p>`;
      return;
    }

    allCourses = courses || [];

    if (cardStyle === "subscription") {
      const { data: plans } = await supabase
        .from("subscription_plans")
        .select("plan_code, plan_name, price_ugx, duration_days")
        .eq("is_available", true);

      if (plans) {
        monthlyPlan =
          plans.find(p => p.plan_code === "monthly") || null;
        yearlyPlan =
          plans.find(p => p.plan_code === "yearly") || null;
      }
    }

    render();
  }

  if (searchInput) {
    searchInput.addEventListener("input", event => {
      render(event.target.value);
    });
  }

  init();
}
