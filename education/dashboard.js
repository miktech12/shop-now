/* ============================================================
   PUMEKA EDUCATION — STUDENT DASHBOARD
   Preserves all existing functionality from education-auth.js
   (subscriptions, course catalogue, payment, learning library)
   and adds the new premium chrome (sidebar, topbar, stats,
   analytics empty states).

   Uses the same Supabase project and anon key as education-auth.js.
   Does NOT touch login/register — those stay in education-auth.js
   and are still used by /education/login.html.
   ============================================================ */

import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* ============================================================
   HELPERS
   ============================================================ */

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatUGX(amount) {
  return "UGX " + Number(amount).toLocaleString("en-UG");
}

function formatDate(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d)) return "";
  return d.toLocaleDateString("en-UG", { day: "numeric", month: "short", year: "numeric" });
}

function showMessage(element, message, type = "error") {
  if (!element) return;
  element.textContent = message;
  element.className = "auth-message " + type;
}

function isSubscriptionCurrentlyActive(subscription) {
  if (subscription.status !== "active") return false;
  const now = Date.now();
  if (subscription.starts_at && new Date(subscription.starts_at).getTime() > now) return false;
  if (subscription.ends_at && new Date(subscription.ends_at).getTime() <= now) return false;
  return true;
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (isNaN(target)) return null;
  const now = new Date();
  const diff = target.setHours(0,0,0,0) - now.setHours(0,0,0,0);
  return Math.round(diff / 86400000);
}

function normalizeStatus(subscription) {
  let status = subscription.status || "pending";
  if (status === "active" && subscription.ends_at && new Date(subscription.ends_at).getTime() <= Date.now()) {
    status = "expired";
  }
  if (status === "active" && subscription.starts_at && new Date(subscription.starts_at).getTime() > Date.now()) {
    status = "pending";
  }
  return status;
}

function statusMeta(status) {
  switch (status) {
    case "active":   return { label: "Active", cls: "badge-active" };
    case "expired":  return { label: "Expired", cls: "badge-expired" };
    case "pending":  return { label: "Pending", cls: "badge-pending" };
    default:         return { label: "Pending", cls: "badge-pending" };
  }
}

function getResourceTypeLabel(type) {
  const labels = {
    notes: "Notes",
    past_paper: "Past Paper",
    revision: "Revision",
    practical_guide: "Practical Guide",
    reference: "Reference",
    quiz: "Quiz",
    other: "Other"
  };
  return labels[type] || "Learning Material";
}

function formatFileSize(bytes) {
  const size = Number(bytes);
  if (!size || size <= 0) return "";
  if (size < 1024) return `${size} bytes`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

/* ============================================================
   STATE
   ============================================================ */

const state = {
  user: null,
  profile: null,
  subscriptions: [],
  availableCourses: [],
  availablePlans: [],
  librarySubscriptions: [],
  libraryResources: [],
  selectedLibraryCourse: null,
  selectedCourse: null,
  selectedPlan: null,
  stats: { activeCount: 0, resourceCount: 0, subStatusLabel: "No subscription", subStatusDetail: "Subscribe to a course.", memberSince: "—" }
};

/* ============================================================
   DOM REFS
   ============================================================ */

const el = {
  sidebar: document.getElementById("sidebar"),
  overlay: document.getElementById("drawerOverlay"),
  menuBtn: document.getElementById("menuBtn"),
  sidebarClose: document.getElementById("sidebarClose"),
  profileTrigger: document.getElementById("profileTrigger"),
  profileDropdown: document.getElementById("profileDropdown"),
  notifBtn: document.getElementById("notifBtn"),
  logoutButton: document.getElementById("logoutButton"),
  dropdownLogout: document.getElementById("dropdownLogout"),
  avatarInitials: document.getElementById("avatarInitials"),
  profileName: document.getElementById("profileName"),
  profileStatus: document.getElementById("profileStatus"),
  studentName: document.getElementById("studentName"),
  studentPhone: document.getElementById("studentPhone"),
  statsGrid: document.getElementById("statsGrid"),
  myCourses: document.getElementById("myCourses"),
  courseCatalogue: document.getElementById("courseCatalogue"),
  subscriptionSection: document.getElementById("subscriptionSection"),
  selectedCourseName: document.getElementById("selectedCourseName"),
  summaryCourse: document.getElementById("summaryCourse"),
  summaryPlan: document.getElementById("summaryPlan"),
  summaryPrice: document.getElementById("summaryPrice"),
  subscriptionContinue: document.getElementById("subscriptionContinue"),
  paymentSection: document.getElementById("paymentSection"),
  paymentAmount: document.getElementById("paymentAmount"),
  paymentForm: document.getElementById("paymentForm"),
  paymentProvider: document.getElementById("paymentProvider"),
  transactionReference: document.getElementById("transactionReference"),
  paymentMessage: document.getElementById("paymentMessage"),
  paymentSubmit: document.getElementById("paymentSubmit"),
  libraryCourse: document.getElementById("libraryCourse"),
  libraryResourceType: document.getElementById("libraryResourceType"),
  librarySearch: document.getElementById("librarySearch"),
  libraryYear: document.getElementById("libraryYear"),
  librarySemester: document.getElementById("librarySemester"),
  libraryUnit: document.getElementById("libraryUnit"),
  libraryResourceList: document.getElementById("libraryResourceList"),
  weeklyChart: document.getElementById("weeklyChart")
};

/* ============================================================
   BOOT
   ============================================================ */

document.addEventListener("DOMContentLoaded", init);

async function init() {
  bindUI();

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

  if (sessionError || !sessionData.session) {
    window.location.replace("/education/login.html");
    return;
  }

  state.user = sessionData.session.user;

  try {
    await loadProfile();
    await loadSubscriptions();
    await loadCourseCatalogue();
    await loadLibraryCourses();
    await loadStats();

    renderProfile();
    renderMyCourses();
    renderCatalogue();
    renderStats();
    renderWeeklyChart();
  } catch (error) {
    console.error("Dashboard init error:", error);
  }
}

/* ============================================================
   UI BINDINGS
   ============================================================ */

function bindUI() {
  el.menuBtn?.addEventListener("click", openDrawer);
  el.sidebarClose?.addEventListener("click", closeDrawer);
  el.overlay?.addEventListener("click", closeDrawer);

  el.profileTrigger?.addEventListener("click", e => {
    e.stopPropagation();
    toggleDropdown();
  });

  el.notifBtn?.addEventListener("click", () => {
    toast("You have no new notifications right now.");
  });

  el.logoutButton?.addEventListener("click", logout);
  el.dropdownLogout?.addEventListener("click", logout);

  document.addEventListener("click", () => {
    closeDropdown();
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      closeDrawer();
      closeDropdown();
    }
  });

  // Sidebar active state
  document.querySelectorAll(".nav-item[data-section]").forEach(item => {
    item.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach(n => n.classList.remove("active"));
      item.classList.add("active");
      closeDrawer();
    });
  });

  // Bottom nav active state
  document.querySelectorAll(".bottom-item").forEach(item => {
    item.addEventListener("click", () => {
      document.querySelectorAll(".bottom-item").forEach(n => n.classList.remove("active"));
      item.classList.add("active");
    });
  });

  // Plan selection
  document.querySelectorAll(".plan-option").forEach(button => {
    button.addEventListener("click", () => handlePlanClick(button));
  });

  // Continue to payment
  el.subscriptionContinue?.addEventListener("click", () => {
    if (!state.selectedCourse || !state.selectedPlan) return;
    openPaymentSection();
  });

  // Payment submit
  el.paymentForm?.addEventListener("submit", handlePaymentSubmit);

  // Library filters
  el.libraryCourse?.addEventListener("change", handleLibraryCourseChange);
  [el.libraryResourceType, el.libraryYear, el.librarySemester, el.libraryUnit].forEach(control => {
    control?.addEventListener("change", renderLibraryResources);
  });
  el.librarySearch?.addEventListener("input", renderLibraryResources);
}

function openDrawer() {
  el.sidebar?.classList.add("open");
  el.overlay?.classList.add("open");
  el.menuBtn?.setAttribute("aria-expanded", "true");
}

function closeDrawer() {
  el.sidebar?.classList.remove("open");
  el.overlay?.classList.remove("open");
  el.menuBtn?.setAttribute("aria-expanded", "false");
}

function toggleDropdown() {
  if (!el.profileDropdown) return;
  const isOpen = !el.profileDropdown.hidden;
  el.profileDropdown.hidden = isOpen;
  el.profileTrigger?.setAttribute("aria-expanded", String(!isOpen));
}

function closeDropdown() {
  if (!el.profileDropdown) return;
  el.profileDropdown.hidden = true;
  el.profileTrigger?.setAttribute("aria-expanded", "false");
}

/* ============================================================
   PROFILE
   ============================================================ */

async function loadProfile() {
  const { data, error } = await supabase
    .from("student_profiles")
    .select("id, full_name, phone, created_at")
    .eq("id", state.user.id)
    .single();

  if (error) {
    console.error("Profile loading error:", error);
    state.profile = null;
    return;
  }

  state.profile = data;
}

function renderProfile() {
  const profile = state.profile || {};
  const fullName = profile.full_name || "Student";
  const phone = profile.phone || "Not set";

  if (el.studentName) el.studentName.textContent = fullName;
  if (el.studentPhone) el.studentPhone.textContent = phone;

  if (el.profileName) el.profileName.textContent = fullName;

  const initials = fullName.split(" ").filter(Boolean).map(w => w[0]).join("").slice(0, 2).toUpperCase();
  if (el.avatarInitials) el.avatarInitials.textContent = initials || "ST";

  if (el.profileStatus) {
    const activeSub = state.subscriptions.find(isSubscriptionCurrentlyActive);
    el.profileStatus.textContent = activeSub ? "Active learner" : "Student";
  }
}

/* ============================================================
   SUBSCRIPTIONS
   ============================================================ */

async function loadSubscriptions() {
  const { data, error } = await supabase
    .from("student_subscriptions")
    .select(`
      id,
      course_id,
      status,
      starts_at,
      ends_at,
      created_at,
      medical_courses(id, course_code, course_name),
      subscription_plans(plan_name, price_ugx, duration_days)
    `)
    .eq("student_id", state.user.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Subscriptions error:", error);
    state.subscriptions = [];
    return;
  }

  state.subscriptions = data || [];
}

function renderMyCourses() {
  if (!el.myCourses) return;

  if (!state.subscriptions.length) {
    el.myCourses.innerHTML = `
      <div class="empty-state">
        <strong>No subscribed courses yet</strong>
        <p>Choose a medical course below and select a subscription plan to get started.</p>
      </div>
    `;
    return;
  }

  el.myCourses.innerHTML = state.subscriptions.map(sub => {
    const course = sub.medical_courses || {};
    const plan = sub.subscription_plans || {};
    const status = normalizeStatus(sub);
    const meta = statusMeta(status);
    const expiry = sub.ends_at ? formatDate(sub.ends_at) : "";
    const remaining = daysUntil(sub.ends_at);

    const isActive = status === "active";

    const expiryText = expiry
      ? (isActive
          ? (remaining !== null && remaining >= 0 ? `${remaining} day${remaining === 1 ? "" : "s"} left` : "Expiring soon")
          : `Ended ${expiry}`)
      : "";

    const btn = isActive
      ? `<a class="btn btn-dark" href="/education/my-course.html?course=${encodeURIComponent(sub.course_id)}">Continue →</a>`
      : `<a class="btn btn-lime" href="#explore-courses">Renew</a>`;

    return `
      <article class="course-card">
        <div class="course-cover">
          <span class="course-cover-initial">${escapeHTML((course.course_name || "P")[0].toUpperCase())}</span>
        </div>
        <div class="course-body">
          <span class="course-cat">${escapeHTML(course.course_code || "Course")}</span>
          <h3 class="course-name">${escapeHTML(course.course_name || "Medical Course")}</h3>
          <div class="course-meta">
            <span class="badge ${meta.cls}">${meta.label}</span>
            ${plan.plan_name ? `<span>${escapeHTML(plan.plan_name)} plan</span>` : ""}
          </div>
          <div class="course-foot">
            <span class="course-expiry">${escapeHTML(expiryText)}</span>
            ${btn}
          </div>
        </div>
      </article>
    `;
  }).join("");
}

/* ============================================================
   COURSE CATALOGUE
   ============================================================ */

async function loadCourseCatalogue() {
  if (!el.courseCatalogue) return;

  const [coursesRes, plansRes] = await Promise.all([
    supabase
      .from("medical_courses")
      .select("id, course_code, course_name, description")
      .eq("is_available", true)
      .order("course_name"),
    supabase
      .from("subscription_plans")
      .select("id, plan_code, plan_name, price_ugx, duration_days")
      .eq("is_available", true)
      .order("price_ugx")
  ]);

  if (coursesRes.error) {
    console.error("Catalogue error:", coursesRes.error);
    el.courseCatalogue.innerHTML = `
      <div class="empty-state"><strong>Could not load courses</strong><p>Please refresh the page.</p></div>`;
    return;
  }

  if (plansRes.error) {
    console.error("Plans error:", plansRes.error);
  }

  state.availableCourses = coursesRes.data || [];
  state.availablePlans = plansRes.data || [];

  renderCatalogue();
  renderPlans();
}

function renderCatalogue() {
  if (!el.courseCatalogue) return;

  if (!state.availableCourses.length) {
    el.courseCatalogue.innerHTML = `
      <div class="empty-state"><strong>No courses available</strong><p>Check back soon.</p></div>`;
    return;
  }

  el.courseCatalogue.innerHTML = state.availableCourses.map((course, index) => `
    <article class="course-card">
      <div class="course-cover">
        <span class="course-cover-initial">${escapeHTML((course.course_name || "P")[0].toUpperCase())}</span>
      </div>
      <div class="course-body">
        <span class="course-cat">${escapeHTML(course.course_code || "Course")}</span>
        <h3 class="course-name">${escapeHTML(course.course_name)}</h3>
        <p class="course-desc">${escapeHTML(course.description || "Access learning resources and revision materials.")}</p>
        <div class="course-foot">
          <span class="course-expiry"></span>
          <button type="button" class="btn btn-dark" data-course-id="${escapeHTML(course.id)}">
            View Subscription
          </button>
        </div>
      </div>
    </article>
  `).join("");

  el.courseCatalogue.querySelectorAll("[data-course-id]").forEach(button => {
    button.addEventListener("click", () => {
      const course = state.availableCourses.find(c => c.id === button.dataset.courseId);
      if (course) selectCourse(course);
    });
  });
}

/* ============================================================
   SELECT COURSE + PLANS
   ============================================================ */

function selectCourse(course) {
  state.selectedCourse = course;
  state.selectedPlan = null;

  if (!el.subscriptionSection) return;

  el.subscriptionSection.hidden = false;
  if (el.selectedCourseName) el.selectedCourseName.textContent = course.course_name;
  if (el.summaryCourse) el.summaryCourse.textContent = course.course_name;
  if (el.summaryPlan) el.summaryPlan.textContent = "None";
  if (el.summaryPrice) el.summaryPrice.textContent = "UGX 0";

  document.querySelectorAll(".plan-option").forEach(b => b.classList.remove("selected"));
  hidePaymentSection();
  updateContinueButton();

  el.subscriptionSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderPlans() {
  document.querySelectorAll(".plan-option").forEach(button => {
    const plan = state.availablePlans.find(item => item.plan_code === button.dataset.plan);
    if (!plan) {
      button.disabled = true;
      button.style.display = "none";
      return;
    }
    button.style.display = "flex";
    button.disabled = false;

    const priceElement = button.querySelector("strong");
    const durationElement = button.querySelector("small");
    if (priceElement) priceElement.textContent = formatUGX(plan.price_ugx);
    if (durationElement) durationElement.textContent = `${plan.duration_days} days of access`;
  });
}

function handlePlanClick(button) {
  if (!state.selectedCourse) return;

  const plan = state.availablePlans.find(item => item.plan_code === button.dataset.plan);
  if (!plan) return;

  state.selectedPlan = plan;
  hidePaymentSection();

  document.querySelectorAll(".plan-option").forEach(b => b.classList.remove("selected"));
  button.classList.add("selected");

  if (el.summaryCourse) el.summaryCourse.textContent = state.selectedCourse.course_name;
  if (el.summaryPlan) el.summaryPlan.textContent = plan.plan_name;
  if (el.summaryPrice) el.summaryPrice.textContent = formatUGX(plan.price_ugx);

  updateContinueButton();
}

function updateContinueButton() {
  if (!el.subscriptionContinue) return;
  if (state.selectedCourse && state.selectedPlan) {
    el.subscriptionContinue.disabled = false;
    el.subscriptionContinue.textContent = "Continue to Payment";
  } else {
    el.subscriptionContinue.disabled = true;
    el.subscriptionContinue.textContent = "Select a plan to continue";
  }
}

function hidePaymentSection() {
  if (el.paymentSection) el.paymentSection.hidden = true;
  if (el.paymentForm) el.paymentForm.reset();
  if (el.paymentMessage) {
    el.paymentMessage.textContent = "";
    el.paymentMessage.className = "auth-message";
  }
}

function openPaymentSection() {
  if (!state.selectedCourse || !state.selectedPlan) return;
  if (!el.paymentSection) return;

  if (el.paymentAmount) el.paymentAmount.textContent = formatUGX(state.selectedPlan.price_ugx);
  el.paymentSection.hidden = false;
  el.paymentSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

/* ============================================================
   PAYMENT SUBMIT
   ============================================================ */

async function handlePaymentSubmit(event) {
  event.preventDefault();

  if (!state.selectedCourse || !state.selectedPlan) {
    showMessage(el.paymentMessage, "Please select a course and plan first.");
    return;
  }

  const provider = el.paymentProvider?.value;
  const reference = el.transactionReference?.value.trim();

  if (!provider) {
    showMessage(el.paymentMessage, "Please select the network you used.");
    return;
  }
  if (!/^[A-Za-z0-9\-_]{4,64}$/.test(reference)) {
    showMessage(el.paymentMessage, "Transaction reference must be 4–64 letters, numbers, dashes or underscores.");
    return;
  }

  try {
    if (el.paymentSubmit) {
      el.paymentSubmit.disabled = true;
      el.paymentSubmit.textContent = "Submitting...";
    }
    showMessage(el.paymentMessage, "Submitting your payment details...");

    const { data, error } = await supabase.functions.invoke("student-submit-payment", {
      body: {
        course_id: state.selectedCourse.id,
        plan_id: state.selectedPlan.id,
        payment_provider: provider,
        transaction_reference: reference
      }
    });

    if (error) throw new Error(data?.error || error.message || "Payment submission failed.");
    if (!data?.success) throw new Error(data?.error || "Payment submission failed.");

    showMessage(
      el.paymentMessage,
      data.message || "Payment submitted. Awaiting administrator verification.",
      "success"
    );

    el.paymentForm.reset();

    // Refresh subscriptions + library
    await loadSubscriptions();
    await loadLibraryCourses();
    await loadStats();
    renderMyCourses();
    renderProfile();
    renderStats();
  } catch (error) {
    showMessage(el.paymentMessage, error.message || "Could not submit payment.");
  } finally {
    if (el.paymentSubmit) {
      el.paymentSubmit.disabled = false;
      el.paymentSubmit.textContent = "Submit Payment for Verification";
    }
  }
}

/* ============================================================
   LEARNING LIBRARY
   ============================================================ */

async function loadLibraryCourses() {
  if (!el.libraryCourse || !el.libraryResourceList) return;

  el.libraryResourceList.innerHTML = `<p class="library-loading">Loading your learning library…</p>`;

  const { data, error } = await supabase
    .from("student_subscriptions")
    .select(`
      id, course_id, status, starts_at, ends_at,
      medical_courses(id, course_name)
    `)
    .eq("student_id", state.user.id)
    .eq("status", "active");

  if (error) {
    el.libraryResourceList.innerHTML = `<p class="library-message">Could not load your subscribed courses.</p>`;
    console.error("Library subscription error:", error);
    return;
  }

  state.librarySubscriptions = (data || []).filter(isSubscriptionCurrentlyActive);

  const courseMap = new Map();
  state.librarySubscriptions.forEach(sub => {
    const course = sub.medical_courses;
    if (course?.id) courseMap.set(course.id, course);
  });
  const courses = Array.from(courseMap.values());

  if (!courses.length) {
    el.libraryCourse.innerHTML = `<option value="">No active subscriptions</option>`;
    el.libraryResourceList.innerHTML = `
      <div class="library-empty">
        <h3>Your learning library is waiting</h3>
        <p>Subscribe to a medical course to access its notes, past papers and revision materials.</p>
      </div>`;
    return;
  }

  el.libraryCourse.innerHTML = `
    <option value="">Select your course</option>
    ${courses.map(course => `
      <option value="${escapeHTML(course.id)}">${escapeHTML(course.course_name)}</option>
    `).join("")}
  `;

  if (courses.length === 1) {
    el.libraryCourse.value = courses[0].id;
    await loadLibraryResources(courses[0].id);
  } else {
    el.libraryResourceList.innerHTML = `<p class="library-empty">Select a course to view its learning materials.</p>`;
  }
}

function resetLibraryFilters() {
  if (el.libraryResourceType) el.libraryResourceType.value = "";
  if (el.librarySearch) el.librarySearch.value = "";
  if (el.libraryYear) el.libraryYear.value = "";
  if (el.librarySemester) el.librarySemester.value = "";
  if (el.libraryUnit) el.libraryUnit.value = "";
}

async function handleLibraryCourseChange() {
  const courseId = el.libraryCourse?.value;
  resetLibraryFilters();

  if (!courseId) {
    state.selectedLibraryCourse = null;
    state.libraryResources = [];
    if (el.libraryResourceList) {
      el.libraryResourceList.innerHTML = `<p class="library-empty">Select a course to view its materials.</p>`;
    }
    return;
  }

  await loadLibraryResources(courseId);
}

async function loadLibraryResources(courseId) {
  if (!courseId || !el.libraryResourceList) return;

  state.selectedLibraryCourse = courseId;
  state.libraryResources = [];

  el.libraryResourceList.innerHTML = `<p class="library-loading">Loading learning materials…</p>`;

  const { data, error } = await supabase
    .from("learning_resources")
    .select(`
      id, course_id, title, description, resource_type,
      academic_year, semester, unit, topic,
      storage_path, file_size_bytes, mime_type, created_at
    `)
    .eq("course_id", courseId)
    .eq("is_published", true)
    .order("created_at", { ascending: false });

  if (error) {
    el.libraryResourceList.innerHTML = `<p class="library-message">Could not load learning materials. Please try again.</p>`;
    console.error("Learning resources error:", error);
    return;
  }

  state.libraryResources = data || [];
  populateLibraryFilters();
  renderLibraryResources();
}

function populateLibraryFilters() {
  if (el.libraryYear) {
    const years = [...new Set(state.libraryResources.map(r => r.academic_year).filter(Boolean))].sort();
    el.libraryYear.innerHTML = `<option value="">All academic years</option>` +
      years.map(y => `<option value="${escapeHTML(y)}">${escapeHTML(y)}</option>`).join("");
  }
  if (el.librarySemester) {
    const semesters = [...new Set(state.libraryResources.map(r => r.semester).filter(Boolean))].sort();
    el.librarySemester.innerHTML = `<option value="">All semesters</option>` +
      semesters.map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join("");
  }
  if (el.libraryUnit) {
    const units = [...new Set(state.libraryResources.map(r => r.unit).filter(Boolean))].sort();
    el.libraryUnit.innerHTML = `<option value="">All units</option>` +
      units.map(u => `<option value="${escapeHTML(u)}">${escapeHTML(u)}</option>`).join("");
  }
}

function getFilteredLibraryResources() {
  let filtered = [...state.libraryResources];

  const type = el.libraryResourceType?.value || "";
  const search = el.librarySearch?.value?.trim().toLowerCase() || "";
  const year = el.libraryYear?.value || "";
  const semester = el.librarySemester?.value || "";
  const unit = el.libraryUnit?.value || "";

  if (type) filtered = filtered.filter(r => r.resource_type === type);
  if (year) filtered = filtered.filter(r => String(r.academic_year) === year);
  if (semester) filtered = filtered.filter(r => String(r.semester) === semester);
  if (unit) filtered = filtered.filter(r => r.unit === unit);

  if (search) {
    filtered = filtered.filter(r => {
      const text = [r.title, r.description, r.topic, r.unit, r.academic_year, r.semester]
        .join(" ").toLowerCase();
      return text.includes(search);
    });
  }

  return filtered;
}

function renderLibraryResources() {
  if (!el.libraryResourceList) return;

  const resources = getFilteredLibraryResources();

  if (!resources.length) {
    el.libraryResourceList.innerHTML = `
      <div class="library-empty">
        <h3>No materials found</h3>
        <p>There are no resources matching your selection. Try changing your filters or search.</p>
      </div>`;
    return;
  }

  el.libraryResourceList.innerHTML = resources.map(resource => {
    const typeLabel = getResourceTypeLabel(resource.resource_type);
    const metadata = [resource.academic_year, resource.semester, resource.unit, resource.topic].filter(Boolean);
    const fileSize = formatFileSize(resource.file_size_bytes);

    return `
      <article class="library-resource">
        <div class="library-resource-type">${escapeHTML(typeLabel)}</div>
        <div class="library-resource-content">
          <h3>${escapeHTML(resource.title)}</h3>
          ${resource.description ? `<p>${escapeHTML(resource.description)}</p>` : ""}
          ${metadata.length ? `
            <div class="library-resource-meta">
              ${metadata.map(item => `<span>${escapeHTML(item)}</span>`).join("")}
            </div>
          ` : ""}
          ${fileSize ? `<small>${escapeHTML(fileSize)}</small>` : ""}
          <div class="library-resource-actions">
            <button type="button" class="library-open-button"
              data-resource-id="${escapeHTML(resource.id)}" data-resource-action="open">
              Open Resource
            </button>
            <button type="button" class="library-download-button"
              data-resource-id="${escapeHTML(resource.id)}" data-resource-action="download">
              Download
            </button>
          </div>
        </div>
      </article>
    `;
  }).join("");

  el.libraryResourceList.querySelectorAll("[data-resource-action]").forEach(button => {
    button.addEventListener("click", () => handleResourceAction(button));
  });
}

async function handleResourceAction(button) {
  const resourceId = button.dataset.resourceId;
  const action = button.dataset.resourceAction;

  const resource = state.libraryResources.find(item => item.id === resourceId);
  if (!resource?.storage_path) {
    alert("This resource is currently unavailable.");
    return;
  }

  let newWindow = null;
  if (action === "open") {
    newWindow = window.open("about:blank", "_blank");
    if (!newWindow) {
      alert("Please allow pop-ups to open learning materials.");
      return;
    }
    newWindow.document.write(`
      <!DOCTYPE html><html><head>
        <title>Opening resource...</title>
        <meta name="viewport" content="width=device-width, initial-scale=1">
      </head><body style="font-family:Arial;padding:30px;text-align:center;">
        <p>Opening your learning material...</p>
      </body></html>`);
    newWindow.document.close();
  }

  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = action === "download" ? "Preparing download..." : "Opening...";

  try {
    const { data, error } = await supabase.storage
      .from("learning-materials")
      .createSignedUrl(resource.storage_path, 300, action === "download" ? { download: true } : {});

    if (error || !data?.signedUrl) {
      throw new Error(error?.message || "Could not create a secure resource link.");
    }

    if (action === "open") {
      newWindow.location.href = data.signedUrl;
    } else {
      const link = document.createElement("a");
      link.href = data.signedUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      document.body.appendChild(link);
      link.click();
      link.remove();
    }
  } catch (error) {
    console.error("Resource access error:", error);
    if (newWindow && !newWindow.closed) newWindow.close();
    alert(error.message || "Could not open this resource. Please try again.");
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

/* ============================================================
   STATS
   ============================================================ */

async function loadStats() {
  const activeSubs = state.subscriptions.filter(isSubscriptionCurrentlyActive);
  const activeCount = activeSubs.length;

  let resourceCount = 0;
  if (activeSubs.length > 0) {
    const courseIds = activeSubs.map(s => s.course_id);
    const { count, error } = await supabase
      .from("learning_resources")
      .select("*", { count: "exact", head: true })
      .in("course_id", courseIds)
      .eq("is_published", true);
    if (!error) resourceCount = count || 0;
  }

  let subStatusLabel = "No subscription";
  let subStatusDetail = "Subscribe to a course to get started.";
  if (activeSubs.length > 0) {
    const latest = activeSubs[0];
    subStatusLabel = latest.subscription_plans?.plan_name || "Active";
    subStatusDetail = latest.ends_at
      ? `Active until ${formatDate(latest.ends_at)}`
      : "Active subscription";
  } else if (state.subscriptions.length > 0) {
    subStatusLabel = "Inactive";
    subStatusDetail = "Your previous subscriptions have expired.";
  }

  let memberSince = "—";
  if (state.profile?.created_at) {
    const d = new Date(state.profile.created_at);
    if (!isNaN(d)) {
      memberSince = d.toLocaleDateString("en-GB", { month: "short", year: "numeric" });
    }
  }

  state.stats = {
    activeCount,
    resourceCount,
    subStatusLabel,
    subStatusDetail,
    memberSince
  };
}

function renderStats() {
  if (!el.statsGrid) return;

  const s = state.stats;

  const cards = [
    {
      icon: "▤",
      value: s.activeCount > 0 ? s.activeCount : null,
      emptyText: "None",
      label: "My Courses",
      desc: "Subscribed and currently active."
    },
    {
      icon: "▣",
      value: s.resourceCount > 0 ? s.resourceCount : null,
      emptyText: "None",
      label: "Learning Resources",
      desc: "Available materials across your courses."
    },
    {
      icon: "◈",
      value: s.subStatusLabel,
      isText: true,
      label: "Subscription",
      desc: s.subStatusDetail
    },
    {
      icon: "◷",
      value: s.memberSince,
      isText: true,
      label: "Member Since",
      desc: "Your learning journey with Pumeka."
    }
  ];

  el.statsGrid.innerHTML = cards.map(c => `
    <article class="stat-card">
      <div class="stat-top">
        <span class="stat-icon" aria-hidden="true">${c.icon}</span>
      </div>
      <div class="stat-value ${c.isText ? "stat-value-text" : ""} ${c.value === null ? "empty" : ""}">
        ${c.value === null ? c.emptyText : escapeHTML(String(c.value))}
      </div>
      <div class="stat-label">${c.label}</div>
      <div class="stat-desc">${escapeHTML(c.desc)}</div>
    </article>
  `).join("");
}

/* ============================================================
   WEEKLY CHART — honest empty state (no data table exists)
   ============================================================ */

function renderWeeklyChart() {
  if (!el.weeklyChart || typeof Chart === "undefined") return;

  const ctx = el.weeklyChart.getContext("2d");

  if (el.weeklyChart._chart) el.weeklyChart._chart.destroy();

  el.weeklyChart._chart = new Chart(ctx, {
    type: "line",
    data: {
      labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
      datasets: [{
        label: "Minutes",
        data: [0, 0, 0, 0, 0, 0, 0],
        borderColor: "#101114",
        backgroundColor: "rgba(223,255,0,.20)",
        fill: true,
        tension: 0.4,
        pointRadius: 3,
        pointBackgroundColor: "#dfff00",
        pointBorderColor: "#101114",
        pointBorderWidth: 2,
        borderWidth: 2
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "#101114",
          titleFont: { family: "Plus Jakarta Sans", size: 12 },
          bodyFont: { family: "Plus Jakarta Sans", size: 12 },
          padding: 10,
          cornerRadius: 8,
          displayColors: false
        }
      },
      scales: {
        x: {
          grid: { display: false },
          ticks: { font: { family: "Plus Jakarta Sans", size: 11 }, color: "#8a909e" }
        },
        y: {
          beginAtZero: true,
          suggestedMax: 60,
          grid: { color: "#eceef2" },
          ticks: { font: { family: "Plus Jakarta Sans", size: 11 }, color: "#8a909e", maxTicksLimit: 5 }
        }
      }
    }
  });
}

/* ============================================================
   LOGOUT
   ============================================================ */

async function logout() {
  if (el.logoutButton) {
    el.logoutButton.disabled = true;
    el.logoutButton.textContent = "Logging out...";
  }
  await supabase.auth.signOut();
  window.location.replace("/education/login.html");
}

/* ============================================================
   TOAST
   ============================================================ */

let toastTimer;
function toast(message) {
  let node = document.querySelector(".toast");
  if (!node) {
    node = document.createElement("div");
    node.className = "toast";
    document.body.appendChild(node);
  }
  node.textContent = message;
  node.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove("show"), 2600);
}
