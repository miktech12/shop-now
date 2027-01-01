import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const pageTitle = document.getElementById("pageTitle");
const pageSubtitle = document.getElementById("pageSubtitle");
const breadcrumb = document.getElementById("breadcrumb");
const pageMessage = document.getElementById("pageMessage");
const courseSelectionSection = document.getElementById("courseSelectionSection");
const courseList = document.getElementById("courseList");
const drillSection = document.getElementById("drillSection");
const drillContent = document.getElementById("drillContent");
const lockedSection = document.getElementById("lockedSection");
const lockedMessage = document.getElementById("lockedMessage");
const logoutButton = document.getElementById("logoutButton");

let activeSubscriptions = [];
let currentUser = null;

let state = {
  mode: null,
  courseId: null,
  course: null,
  combinationId: null,
  combination: null,
  uceClassId: null,
  uceClass: null,
  structure: [],
  resources: [],
  lessons: [],
  resourceById: new Map(),
  tree: null,
  selectedYear: null,
  selectedSemester: null,
  selectedUnit: null
};

// ======================================
// HELPERS
// ======================================

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatDate(date) {
  if (!date) return "";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleDateString("en-UG", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

function formatFileSize(bytes) {
  const size = Number(bytes);
  if (!size || size <= 0) return "";
  if (size < 1024) return `${size} bytes`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function plural(count, singular, pluralForm) {
  const word = count === 1 ? singular : (pluralForm || singular + "s");
  return `${count} ${word}`;
}

function getResourceTypeLabel(type) {
  const labels = {
    notes: "Notes",
    past_paper: "Past Paper",
    revision: "Revision",
    quiz: "Quiz",
    practical_guide: "Practical Guide",
    reference: "Reference",
    other: "Other"
  };
  return labels[type] || "Learning Material";
}

function isSubscriptionActive(subscription) {
  if (!subscription) return false;
  if (subscription.status !== "active") return false;
  const now = Date.now();
  if (subscription.starts_at && new Date(subscription.starts_at).getTime() > now) return false;
  if (subscription.ends_at && new Date(subscription.ends_at).getTime() <= now) return false;
  return true;
}

function showPageMessage(text, type = "") {
  if (!pageMessage) return;
  if (!text) {
    pageMessage.hidden = true;
    pageMessage.textContent = "";
    pageMessage.className = "auth-message";
    return;
  }
  pageMessage.hidden = false;
  pageMessage.textContent = text;
  pageMessage.className = "auth-message " + type;
}

// ======================================
// STEP 2: LESSON ACTIVITY LOGGING
// ======================================

/* Fire-and-forget log when a lesson is opened.
   The browser will complete the request even as navigation starts.
   If the request fails or is interrupted, the student can re-click —
   the unique constraint prevents duplicate rows per (lesson, day). */
async function logLessonActivity(pageId, title) {
  if (!currentUser?.id || !pageId) return;

  try {
    const today = new Date().toISOString().slice(0, 10);

    await supabase.from("study_activity").insert({
      student_id: currentUser.id,
      activity_date: today,
      activity_type: "lesson_open",
      page_id: pageId,
      course_id: state.courseId || null
    });

    console.log("[Pumeka] lesson activity logged:", pageId, title);
  } catch (e) {
    // Unique-constraint violation (already logged today) is fine.
    // Any other error is non-critical — just log it.
    console.warn("[Pumeka] lesson activity log error:", e);
  }
}

// ======================================
// TREE BUILDER
// ======================================

function buildTree(structureRows, resources, lessons) {
  const yearsMap = new Map();

  function ensureYear(name, order) {
    const key = name || "Uncategorised";
    if (!yearsMap.has(key)) {
      yearsMap.set(key, {
        name: key,
        order: Number.isFinite(order) ? order : Infinity,
        semesters: new Map()
      });
    } else {
      const year = yearsMap.get(key);
      if (Number.isFinite(order) && order < year.order) year.order = order;
    }
    return yearsMap.get(key);
  }

  function ensureSemester(year, name, order) {
    const key = name || "Uncategorised";
    if (!year.semesters.has(key)) {
      year.semesters.set(key, {
        name: key,
        order: Number.isFinite(order) ? order : Infinity,
        units: new Map()
      });
    } else {
      const semester = year.semesters.get(key);
      if (Number.isFinite(order) && order < semester.order) semester.order = order;
    }
    return year.semesters.get(key);
  }

  function ensureUnit(semester, name, order) {
    const key = name || "Uncategorised";
    if (!semester.units.has(key)) {
      semester.units.set(key, {
        name: key,
        order: Number.isFinite(order) ? order : Infinity,
        resources: [],
        lessons: []
      });
    } else {
      const unit = semester.units.get(key);
      if (Number.isFinite(order) && order < unit.order) unit.order = order;
    }
    return semester.units.get(key);
  }

  structureRows.forEach(row => {
    const year = ensureYear(row.academic_year, row.display_order);
    const semester = ensureSemester(year, row.semester, row.display_order);
    ensureUnit(semester, row.unit, row.display_order);
  });

  resources.forEach(resource => {
    const year = ensureYear(resource.academic_year, Infinity);
    const semester = ensureSemester(year, resource.semester, Infinity);
    const unit = ensureUnit(semester, resource.unit, Infinity);
    unit.resources.push(resource);
  });

  lessons.forEach(lesson => {
    const year = ensureYear(lesson.academic_year, Infinity);
    const semester = ensureSemester(year, lesson.semester, Infinity);
    const unit = ensureUnit(semester, lesson.unit, Infinity);
    unit.lessons.push(lesson);
  });

  function sortByOrderThenName(a, b) {
    if (a.order !== b.order) return a.order - b.order;
    return a.name.localeCompare(b.name, undefined, { numeric: true });
  }

  const years = Array.from(yearsMap.values())
    .sort(sortByOrderThenName)
    .map(year => ({
      name: year.name,
      order: year.order,
      semesters: Array.from(year.semesters.values())
        .sort(sortByOrderThenName)
        .map(semester => ({
          name: semester.name,
          order: semester.order,
          units: Array.from(semester.units.values())
            .sort(sortByOrderThenName)
            .map(unit => ({
              name: unit.name,
              order: unit.order,
              resources: unit.resources,
              lessons: unit.lessons
            }))
        }))
    }));

  return { years };
}

// ======================================
// SUBSCRIPTIONS
// ======================================

async function loadSubscriptions(studentId) {
  const { data, error } = await supabase
    .from("student_subscriptions")
    .select(`
      id, course_id, uace_combination_id, uce_class_id,
      status, starts_at, ends_at,
      medical_courses(id, course_code, course_name, description),
      uace_combinations(id, combination_code, combination_name, subjects, category),
      uce_classes(id, class_code, class_name)
    `)
    .eq("student_id", studentId)
    .eq("status", "active")
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Subscriptions load error:", error);
    showPageMessage("Could not load your subscriptions.", "error");
    return false;
  }

  activeSubscriptions = (data || []).filter(isSubscriptionActive);
  return true;
}

function getUniqueCourseSubscriptions() {
  const map = new Map();
  activeSubscriptions.forEach(s => {
    if (s.course_id && !map.has(s.course_id)) map.set(s.course_id, s);
  });
  return Array.from(map.values());
}

function getUniqueCombinationSubscriptions() {
  const map = new Map();
  activeSubscriptions.forEach(s => {
    if (s.uace_combination_id && !map.has(s.uace_combination_id)) {
      map.set(s.uace_combination_id, s);
    }
  });
  return Array.from(map.values());
}

function getUniqueClassSubscriptions() {
  const map = new Map();
  activeSubscriptions.forEach(s => {
    if (s.uce_class_id && !map.has(s.uce_class_id)) {
      map.set(s.uce_class_id, s);
    }
  });
  return Array.from(map.values());
}

function findCourseSubscription(param) {
  const value = String(param || "");
  return (
    activeSubscriptions.find(s => s.course_id === value) ||
    activeSubscriptions.find(s =>
      (s.medical_courses?.course_code || "").toLowerCase() === value.toLowerCase()
    )
  );
}

function findCombinationSubscription(param) {
  const value = String(param || "");
  return (
    activeSubscriptions.find(s => s.uace_combination_id === value) ||
    activeSubscriptions.find(s =>
      (s.uace_combinations?.combination_code || "").toLowerCase() === value.toLowerCase()
    )
  );
}

function findClassSubscription(param) {
  const value = String(param || "");
  return (
    activeSubscriptions.find(s => s.uce_class_id === value) ||
    activeSubscriptions.find(s =>
      (s.uce_classes?.class_code || "").toLowerCase() === value.toLowerCase()
    )
  );
}

// ======================================
// COURSE DATA
// ======================================

async function loadCourseData() {
  const courseId = state.courseId;
  state.structure = [];
  state.resources = [];
  state.lessons = [];
  state.resourceById = new Map();
  state.tree = null;
  if (!courseId) return;

  const [structureRes, resourcesRes, lessonsRes] = await Promise.all([
    supabase
      .from("curriculum_structure")
      .select("academic_year, semester, unit, topic, display_order")
      .eq("course_id", courseId)
      .eq("is_published", true)
      .order("display_order", { ascending: true }),
    supabase
      .from("learning_resources")
      .select(`
        id, course_id, title, description, resource_type,
        academic_year, semester, unit, topic,
        storage_path, file_size_bytes, mime_type, created_at
      `)
      .eq("course_id", courseId)
      .eq("is_published", true)
      .order("created_at", { ascending: false }),
    supabase
      .from("course_pages")
      .select(`
        id, slug, title, subtitle, academic_year, semester, unit, topic,
        display_order, created_at
      `)
      .eq("course_id", courseId)
      .eq("is_published", true)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: true })
  ]);

  if (structureRes.error) console.error("Structure error:", structureRes.error);
  if (resourcesRes.error) console.error("Resources error:", resourcesRes.error);
  if (lessonsRes.error) console.error("Lessons error:", lessonsRes.error);

  state.structure = structureRes.data || [];
  state.resources = resourcesRes.data || [];
  state.lessons = lessonsRes.data || [];
  state.resourceById = new Map(state.resources.map(r => [r.id, r]));
  state.tree = buildTree(state.structure, state.resources, state.lessons);

  if (structureRes.error || resourcesRes.error || lessonsRes.error) {
    showPageMessage("Some course materials could not be loaded. Please refresh.", "error");
  } else {
    showPageMessage("");
  }
}

// ======================================
// COMBINATION DATA (UACE)
// ======================================

async function loadCombinationData() {
  const combo = state.combination;
  state.structure = [];
  state.resources = [];
  state.lessons = [];
  state.resourceById = new Map();
  state.tree = null;

  if (!combo) return;

  const subjects = combo.subjects || [];

  const resourcesRes = await supabase
    .from("learning_resources")
    .select(`
      id, uace_combination_id, subject_name, title, description, resource_type,
      academic_year, semester, unit, topic,
      storage_path, file_size_bytes, mime_type, created_at
    `)
    .not("uace_combination_id", "is", null)
    .eq("is_published", true)
    .in("subject_name", subjects)
    .order("created_at", { ascending: false });

  if (resourcesRes.error) {
    console.error("UACE resources error:", resourcesRes.error);
    showPageMessage("Could not load UACE materials. Please refresh.", "error");
  }

  const resources = (resourcesRes.data || []).map(r => ({
    ...r,
    unit: r.unit || r.subject_name
  }));

  const years = ["Senior 5", "Senior 6"];
  const terms = ["Term 1", "Term 2", "Term 3"];
  const structureRows = [];
  let ord = 1;
  years.forEach(y => {
    terms.forEach(t => {
      subjects.forEach(s => {
        structureRows.push({
          academic_year: y,
          semester: t,
          unit: s,
          display_order: ord++
        });
      });
    });
  });

  state.structure = structureRows;
  state.resources = resources;
  state.lessons = [];
  state.resourceById = new Map(resources.map(r => [r.id, r]));
  state.tree = buildTree(structureRows, resources, []);

  if (!resourcesRes.error) showPageMessage("");
}

// ======================================
// UCE CLASS DATA
// ======================================

async function loadUceClassData() {
  const classRow = state.uceClass;
  state.structure = [];
  state.resources = [];
  state.lessons = [];
  state.resourceById = new Map();
  state.tree = null;

  if (!classRow) return;

  const className = classRow.class_name;

  const [structureRes, resourcesRes] = await Promise.all([
    supabase
      .from("curriculum_structure")
      .select("academic_year, semester, unit, topic, display_order")
      .eq("academic_year", className)
      .eq("is_published", true)
      .order("display_order", { ascending: true }),
    supabase
      .from("learning_resources")
      .select(`
        id, course_id, title, description, resource_type,
        academic_year, semester, unit, topic,
        storage_path, file_size_bytes, mime_type, created_at
      `)
      .eq("academic_year", className)
      .eq("is_published", true)
      .order("created_at", { ascending: false })
  ]);

  if (structureRes.error) console.error("Structure error:", structureRes.error);
  if (resourcesRes.error) console.error("Resources error:", resourcesRes.error);

  state.structure = structureRes.data || [];
  state.resources = resourcesRes.data || [];
  state.resourceById = new Map(state.resources.map(r => [r.id, r]));
  state.tree = buildTree(state.structure, state.resources, []);

  if (structureRes.error || resourcesRes.error) {
    showPageMessage("Some class materials could not be loaded. Please refresh.", "error");
  } else {
    showPageMessage("");
  }
}

// ======================================
// NAVIGATION / URL
// ======================================

function updateURL() {
  const params = new URLSearchParams();
  if (state.mode === "combination" && state.combinationId) {
    params.set("combination", state.combinationId);
  } else if (state.mode === "uce_class" && state.uceClassId) {
    params.set("class", state.uceClassId);
  } else if (state.mode === "course" && state.courseId) {
    params.set("course", state.courseId);
  }
  if (state.mode !== "uce_class" && state.selectedYear) {
    params.set("year", state.selectedYear);
  }
  if (state.selectedSemester) params.set("semester", state.selectedSemester);
  if (state.selectedUnit) params.set("unit", state.selectedUnit);

  const query = params.toString();
  const url = window.location.pathname + (query ? "?" + query : "");
  window.history.pushState({}, "", url);
}

function resetState() {
  state = {
    mode: null, courseId: null, course: null,
    combinationId: null, combination: null,
    uceClassId: null, uceClass: null,
    structure: [], resources: [], lessons: [],
    resourceById: new Map(), tree: null,
    selectedYear: null, selectedSemester: null, selectedUnit: null
  };
}

async function selectCourse(courseId) {
  const subscription = findCourseSubscription(courseId);
  if (!subscription) return;

  state.mode = "course";
  state.courseId = subscription.course_id;
  state.course = subscription.medical_courses || {
    id: subscription.course_id, course_name: "Course", course_code: ""
  };
  state.combinationId = null;
  state.combination = null;
  state.uceClassId = null;
  state.uceClass = null;
  state.selectedYear = null;
  state.selectedSemester = null;
  state.selectedUnit = null;

  updateURL();
  courseSelectionSection.hidden = true;
  lockedSection.hidden = true;
  drillSection.hidden = false;

  updatePageHeading();
  renderBreadcrumb();

  drillContent.innerHTML = `<p class="mc-empty">Loading course materials...</p>`;
  await loadCourseData();
  render();
}

async function selectCombination(combinationId) {
  const subscription = findCombinationSubscription(combinationId);
  if (!subscription) return;

  state.mode = "combination";
  state.combinationId = subscription.uace_combination_id;
  state.combination = subscription.uace_combinations || {
    id: subscription.uace_combination_id, combination_code: "UACE",
    combination_name: "Combination", subjects: []
  };
  state.courseId = null;
  state.course = null;
  state.uceClassId = null;
  state.uceClass = null;
  state.selectedYear = null;
  state.selectedSemester = null;
  state.selectedUnit = null;

  updateURL();
  courseSelectionSection.hidden = true;
  lockedSection.hidden = true;
  drillSection.hidden = false;

  updatePageHeading();
  renderBreadcrumb();

  drillContent.innerHTML = `<p class="mc-empty">Loading combination materials...</p>`;
  await loadCombinationData();
  render();
}

async function selectUceClass(classId) {
  const subscription = findClassSubscription(classId);
  if (!subscription) return;

  state.mode = "uce_class";
  state.uceClassId = subscription.uce_class_id;
  state.uceClass = subscription.uce_classes || {
    id: subscription.uce_class_id, class_code: "S1", class_name: "Senior 1"
  };
  state.courseId = null;
  state.course = null;
  state.combinationId = null;
  state.combination = null;
  state.selectedYear = null;
  state.selectedSemester = null;
  state.selectedUnit = null;

  updateURL();
  courseSelectionSection.hidden = true;
  lockedSection.hidden = true;
  drillSection.hidden = false;

  updatePageHeading();
  renderBreadcrumb();

  drillContent.innerHTML = `<p class="mc-empty">Loading class materials...</p>`;
  await loadUceClassData();

  state.selectedYear = state.uceClass?.class_name || null;
  render();
}

// ======================================
// RENDERING
// ======================================

function updatePageHeading() {
  if (state.mode === "combination" && state.combination) {
    pageTitle.textContent =
      `${state.combination.combination_code || "UACE"} – ${state.combination.combination_name || ""}`;
    pageSubtitle.textContent = "Browse materials by year, term and subject.";
  } else if (state.mode === "uce_class" && state.uceClass) {
    pageTitle.textContent = `UCE ${state.uceClass.class_name || "Class"}`;
    pageSubtitle.textContent = "Browse materials by term and subject.";
  } else if (state.mode === "course" && state.course) {
    pageTitle.textContent = state.course.course_name || "Course Materials";
    pageSubtitle.textContent = "Browse materials by academic year, semester and subject.";
  }
}

function renderCourseSelection() {
  courseSelectionSection.hidden = false;
  drillSection.hidden = true;
  lockedSection.hidden = true;
  breadcrumb.hidden = true;

  pageTitle.textContent = "My Courses";
  pageSubtitle.textContent =
    "Choose a subscribed course, UACE combination or UCE class to browse materials.";

  showPageMessage("");

  const courseSubs = getUniqueCourseSubscriptions();
  const comboSubs = getUniqueCombinationSubscriptions();
  const classSubs = getUniqueClassSubscriptions();

  if (!courseSubs.length && !comboSubs.length && !classSubs.length) {
    courseList.innerHTML = `
      <div class="mc-empty">
        <h3>No active subscriptions</h3>
        <p>Subscribe to a course, UACE combination or UCE class from your dashboard to unlock learning materials.</p>
        <p><a href="/education/dashboard.html">Go to dashboard →</a></p>
      </div>
    `;
    return;
  }

  let html = "";

  if (courseSubs.length) {
    html += `
      <div class="mc-section">
        <h3 class="mc-section-title">Courses &amp; Subjects</h3>
        <div class="mc-grid">
          ${courseSubs.map(subscription => {
            const course = subscription.medical_courses || {};
            return `
              <button type="button" class="mc-card" data-course-id="${escapeHTML(subscription.course_id)}">
                <span class="mc-card-title">${escapeHTML(course.course_name || "Course")}</span>
                <span class="mc-card-meta">${escapeHTML(course.description || "Open course materials")}</span>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  if (classSubs.length) {
    html += `
      <div class="mc-section">
        <h3 class="mc-section-title">UCE Classes</h3>
        <div class="mc-grid">
          ${classSubs.map(subscription => {
            const cls = subscription.uce_classes || {};
            const className = cls.class_name || "Class";
            const classCode = cls.class_code || "";
            return `
              <button type="button" class="mc-card" data-class-id="${escapeHTML(subscription.uce_class_id)}">
                <span class="mc-card-title">${escapeHTML(className)}</span>
                <span class="mc-card-meta">UCE ${escapeHTML(classCode)} · All ${escapeHTML(className)} subjects</span>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  if (comboSubs.length) {
    html += `
      <div class="mc-section">
        <h3 class="mc-section-title">UACE Combinations</h3>
        <div class="mc-grid">
          ${comboSubs.map(subscription => {
            const combo = subscription.uace_combinations || {};
            return `
              <button type="button" class="mc-card" data-combination-id="${escapeHTML(subscription.uace_combination_id)}">
                <span class="mc-card-title">${escapeHTML(combo.combination_code || "UACE")} – ${escapeHTML(combo.combination_name || "Combination")}</span>
                <span class="mc-card-meta">${escapeHTML((combo.subjects || []).join(" · "))}</span>
              </button>
            `;
          }).join("")}
        </div>
      </div>
    `;
  }

  courseList.innerHTML = html;

  courseList.querySelectorAll("[data-course-id]").forEach(button => {
    button.addEventListener("click", () => selectCourse(button.dataset.courseId));
  });
  courseList.querySelectorAll("[data-class-id]").forEach(button => {
    button.addEventListener("click", () => selectUceClass(button.dataset.classId));
  });
  courseList.querySelectorAll("[data-combination-id]").forEach(button => {
    button.addEventListener("click", () => selectCombination(button.dataset.combinationId));
  });
}

function renderBreadcrumb() {
  if (!state.mode) {
    breadcrumb.hidden = true;
    return;
  }

  breadcrumb.hidden = false;
  const parts = [];

  parts.push(`<button type="button" class="mc-crumb" data-crumb="courses">My Courses</button>`);
  parts.push(`<span class="mc-crumb-sep">/</span>`);

  if (state.mode === "uce_class") {
    const rootName = state.uceClass?.class_name || "Class";

    if (state.selectedSemester) {
      parts.push(`<button type="button" class="mc-crumb" data-crumb="course">${escapeHTML(rootName)}</button>`);
      parts.push(`<span class="mc-crumb-sep">/</span>`);

      if (state.selectedUnit) {
        parts.push(`<button type="button" class="mc-crumb" data-crumb="semester">${escapeHTML(state.selectedSemester)}</button>`);
        parts.push(`<span class="mc-crumb-sep">/</span>`);
        parts.push(`<span class="mc-crumb-current">${escapeHTML(state.selectedUnit)}</span>`);
      } else {
        parts.push(`<span class="mc-crumb-current">${escapeHTML(state.selectedSemester)}</span>`);
      }
    } else {
      parts.push(`<span class="mc-crumb-current">${escapeHTML(rootName)}</span>`);
    }
  } else {
    const rootName = state.mode === "combination"
      ? `${state.combination?.combination_code || "UACE"}`
      : (state.course?.course_name || "Course");

    if (state.selectedYear) {
      parts.push(`<button type="button" class="mc-crumb" data-crumb="course">${escapeHTML(rootName)}</button>`);
      parts.push(`<span class="mc-crumb-sep">/</span>`);

      if (state.selectedSemester) {
        parts.push(`<button type="button" class="mc-crumb" data-crumb="year">${escapeHTML(state.selectedYear)}</button>`);
        parts.push(`<span class="mc-crumb-sep">/</span>`);

        if (state.selectedUnit) {
          parts.push(`<button type="button" class="mc-crumb" data-crumb="semester">${escapeHTML(state.selectedSemester)}</button>`);
          parts.push(`<span class="mc-crumb-sep">/</span>`);
          parts.push(`<span class="mc-crumb-current">${escapeHTML(state.selectedUnit)}</span>`);
        } else {
          parts.push(`<span class="mc-crumb-current">${escapeHTML(state.selectedSemester)}</span>`);
        }
      } else {
        parts.push(`<span class="mc-crumb-current">${escapeHTML(state.selectedYear)}</span>`);
      }
    } else {
      parts.push(`<span class="mc-crumb-current">${escapeHTML(rootName)}</span>`);
    }
  }

  breadcrumb.innerHTML = parts.join("");

  breadcrumb.querySelectorAll("[data-crumb]").forEach(button => {
    button.addEventListener("click", () => handleCrumb(button.dataset.crumb));
  });
}

function handleCrumb(level) {
  if (level === "courses") {
    resetState();
    updateURL();
    render();
    return;
  }

  if (state.mode === "uce_class") {
    if (level === "course") {
      state.selectedSemester = null;
      state.selectedUnit = null;
    }
    if (level === "semester") state.selectedUnit = null;
  } else {
    if (level === "course") {
      state.selectedYear = null;
      state.selectedSemester = null;
      state.selectedUnit = null;
    }
    if (level === "year") {
      state.selectedSemester = null;
      state.selectedUnit = null;
    }
    if (level === "semester") state.selectedUnit = null;
  }

  updateURL();
  render();
}

function render() {
  if (!state.mode) {
    renderCourseSelection();
    return;
  }

  courseSelectionSection.hidden = true;
  lockedSection.hidden = true;
  drillSection.hidden = false;

  updatePageHeading();
  renderBreadcrumb();

  if (!state.tree) {
    drillContent.innerHTML = `<p class="mc-empty">Loading course materials...</p>`;
    return;
  }

  if (state.mode === "uce_class" && !state.selectedYear && state.tree.years.length) {
    state.selectedYear = state.tree.years[0].name;
  }

  if (!state.selectedYear) { renderYearStep(); return; }

  const year = state.tree.years.find(item => item.name === state.selectedYear);
  if (!year) {
    state.selectedYear = null;
    state.selectedSemester = null;
    state.selectedUnit = null;
    if (state.mode === "uce_class" && state.tree.years.length) {
      state.selectedYear = state.tree.years[0].name;
    }
    renderYearStep();
    return;
  }

  if (!state.selectedSemester) { renderSemesterStep(year); return; }

  const semester = year.semesters.find(item => item.name === state.selectedSemester);
  if (!semester) {
    state.selectedSemester = null;
    state.selectedUnit = null;
    renderSemesterStep(year);
    return;
  }

  if (!state.selectedUnit) { renderUnitStep(year, semester); return; }

  const unit = semester.units.find(item => item.name === state.selectedUnit);
  if (!unit) {
    state.selectedUnit = null;
    renderUnitStep(year, semester);
    return;
  }

  renderMaterialsStep(year, semester, unit);
}

function renderYearStep() {
  const years = state.tree?.years || [];
  if (!years.length) {
    drillContent.innerHTML = `
      <div class="mc-empty">
        <h3>No materials yet</h3>
        <p>This course has no curriculum structure or uploaded materials yet.</p>
      </div>
    `;
    return;
  }

  drillContent.innerHTML = `
    <div class="mc-step-header">
      <h2>Select Academic Year</h2>
      <p>Choose a year to see its semesters/terms.</p>
    </div>
    <div class="mc-grid">
      ${years.map(year => {
        const semesterCount = year.semesters.length;
        const unitCount = year.semesters.reduce((t, s) => t + s.units.length, 0);
        const materialCount = year.semesters.reduce(
          (t, s) => t + s.units.reduce((sum, u) => sum + u.resources.length + u.lessons.length, 0), 0
        );
        return `
          <button type="button" class="mc-card" data-year="${escapeHTML(year.name)}">
            <span class="mc-card-title">${escapeHTML(year.name)}</span>
            <span class="mc-card-meta">${plural(semesterCount, "semester")} · ${plural(unitCount, "subject")} · ${plural(materialCount, "material")}</span>
          </button>
        `;
      }).join("")}
    </div>
  `;

  drillContent.querySelectorAll("[data-year]").forEach(button => {
    button.addEventListener("click", () => {
      state.selectedYear = button.dataset.year;
      state.selectedSemester = null;
      state.selectedUnit = null;
      updateURL();
      render();
    });
  });
}

function renderSemesterStep(year) {
  const semesters = year.semesters || [];
  if (!semesters.length) {
    drillContent.innerHTML = `
      <div class="mc-empty">
        <h3>No terms/semesters</h3>
        <p>No terms or semesters are defined for this year yet.</p>
      </div>
    `;
    return;
  }

  const isTerm = semesters[0].name.toLowerCase().startsWith("term");
  const label = isTerm ? "Term" : "Semester";

  drillContent.innerHTML = `
    <div class="mc-step-header">
      <h2>${escapeHTML(year.name)} — Select ${label}</h2>
      <p>Choose a ${label.toLowerCase()} to see its subjects.</p>
    </div>
    <div class="mc-grid">
      ${semesters.map(semester => {
        const unitCount = semester.units.length;
        const materialCount = semester.units.reduce((sum, u) => sum + u.resources.length + u.lessons.length, 0);
        return `
          <button type="button" class="mc-card" data-semester="${escapeHTML(semester.name)}">
            <span class="mc-card-title">${escapeHTML(semester.name)}</span>
            <span class="mc-card-meta">${plural(unitCount, "subject")} · ${plural(materialCount, "material")}</span>
          </button>
        `;
      }).join("")}
    </div>
  `;

  drillContent.querySelectorAll("[data-semester]").forEach(button => {
    button.addEventListener("click", () => {
      state.selectedSemester = button.dataset.semester;
      state.selectedUnit = null;
      updateURL();
      render();
    });
  });
}

function renderUnitStep(year, semester) {
  const units = semester.units || [];
  if (!units.length) {
    drillContent.innerHTML = `
      <div class="mc-empty">
        <h3>No subjects</h3>
        <p>No subjects are defined for this term/semester yet.</p>
      </div>
    `;
    return;
  }

  const unitLabel = (state.mode === "combination" || state.mode === "uce_class")
    ? "Subject" : "Subject/Unit";

  drillContent.innerHTML = `
    <div class="mc-step-header">
      <h2>${escapeHTML(year.name)} · ${escapeHTML(semester.name)}</h2>
      <p>Select a ${unitLabel.toLowerCase()} to view its materials.</p>
    </div>
    <div class="mc-grid">
      ${units.map(unit => {
        const total = unit.resources.length + unit.lessons.length;
        const notesCount = unit.resources.filter(r => r.resource_type === "notes").length;
        const pastCount = unit.resources.filter(r => r.resource_type === "past_paper").length;
        const chips = [];
        if (unit.lessons.length) chips.push(plural(unit.lessons.length, "lesson"));
        if (notesCount) chips.push(plural(notesCount, "note"));
        if (pastCount) chips.push(plural(pastCount, "past paper"));
        if (!chips.length) chips.push(total ? plural(total, "material") : "No materials yet");
        return `
          <button type="button" class="mc-card" data-unit="${escapeHTML(unit.name)}">
            <span class="mc-card-title">${escapeHTML(unit.name)}</span>
            <span class="mc-card-meta">${escapeHTML(chips.join(" · "))}</span>
          </button>
        `;
      }).join("")}
    </div>
  `;

  drillContent.querySelectorAll("[data-unit]").forEach(button => {
    button.addEventListener("click", () => {
      state.selectedUnit = button.dataset.unit;
      updateURL();
      render();
    });
  });
}

function renderLessonCard(lesson) {
  const courseCode = state.course?.course_code || "";
  const lessonUrl = courseCode
    ? `/education/course-page.html?course=${encodeURIComponent(courseCode)}&slug=${encodeURIComponent(lesson.slug)}`
    : "";
  const meta = [lesson.topic, formatDate(lesson.created_at)].filter(Boolean).join(" · ");
  return `
    <article class="mc-resource">
      <div class="mc-resource-head">
        <span class="mc-badge mc-badge-lesson">Lesson</span>
        <h4 class="mc-resource-title">${escapeHTML(lesson.title)}</h4>
      </div>
      ${lesson.subtitle ? `<p class="mc-resource-desc">${escapeHTML(lesson.subtitle)}</p>` : ""}
      ${meta ? `<p class="mc-resource-meta">${escapeHTML(meta)}</p>` : ""}
      <div class="mc-actions">
        ${lessonUrl
          ? `<a class="mc-btn mc-btn-primary"
                href="${lessonUrl}"
                data-lesson-id="${escapeHTML(lesson.id)}"
                data-lesson-title="${escapeHTML(lesson.title)}">
                Open Lesson →
              </a>`
          : `<span class="mc-btn mc-btn-secondary">Lesson link unavailable</span>`}
      </div>
    </article>
  `;
}

function renderResourceCard(resource) {
  const typeLabel = getResourceTypeLabel(resource.resource_type);
  const meta = [
    resource.subject_name,
    resource.topic,
    formatDate(resource.created_at),
    formatFileSize(resource.file_size_bytes)
  ].filter(Boolean).join(" · ");
  return `
    <article class="mc-resource">
      <div class="mc-resource-head">
        <span class="mc-badge">${escapeHTML(typeLabel)}</span>
        <h4 class="mc-resource-title">${escapeHTML(resource.title)}</h4>
      </div>
      ${resource.description ? `<p class="mc-resource-desc">${escapeHTML(resource.description)}</p>` : ""}
      ${meta ? `<p class="mc-resource-meta">${escapeHTML(meta)}</p>` : ""}
      <div class="mc-actions">
        <button type="button" class="mc-btn mc-btn-primary" data-resource-id="${escapeHTML(resource.id)}" data-resource-action="open">Open</button>
        <button type="button" class="mc-btn mc-btn-secondary" data-resource-id="${escapeHTML(resource.id)}" data-resource-action="download">Download</button>
      </div>
    </article>
  `;
}

const RESOURCE_SECTIONS = [
  { key: "notes", label: "Notes" },
  { key: "past_paper", label: "Past Papers" },
  { key: "revision", label: "Revision Materials" },
  { key: "quiz", label: "Quizzes" },
  { key: "practical_guide", label: "Practical Guides" },
  { key: "reference", label: "References" },
  { key: "other", label: "Other Resources" }
];

function groupResourcesByType(resources) {
  const knownKeys = new Set(RESOURCE_SECTIONS.map(s => s.key));
  const map = new Map(RESOURCE_SECTIONS.map(s => [s.key, []]));
  resources.forEach(resource => {
    let key = resource.resource_type || "other";
    if (!knownKeys.has(key)) key = "other";
    map.get(key).push(resource);
  });
  return RESOURCE_SECTIONS.map(section => ({ ...section, items: map.get(section.key) || [] }));
}

function renderMaterialsStep(year, semester, unit) {
  const sections = [];

  if (unit.lessons.length) {
    sections.push(`
      <section class="mc-section">
        <h3 class="mc-section-title">Lessons</h3>
        <div class="mc-resource-list">${unit.lessons.map(renderLessonCard).join("")}</div>
      </section>
    `);
  }

  groupResourcesByType(unit.resources).forEach(group => {
    if (!group.items.length) return;
    sections.push(`
      <section class="mc-section">
        <h3 class="mc-section-title">${escapeHTML(group.label)}</h3>
        <div class="mc-resource-list">${group.items.map(renderResourceCard).join("")}</div>
      </section>
    `);
  });

  if (!sections.length) {
    drillContent.innerHTML = `
      <div class="mc-step-header">
        <h2>${escapeHTML(unit.name)}</h2>
        <p>${escapeHTML(year.name)} · ${escapeHTML(semester.name)}</p>
      </div>
      <div class="mc-empty">
        <h3>No materials yet</h3>
        <p>No notes, past papers or lessons have been uploaded for this subject.</p>
      </div>
    `;
    return;
  }

  drillContent.innerHTML = `
    <div class="mc-step-header">
      <h2>${escapeHTML(unit.name)}</h2>
      <p>${escapeHTML(year.name)} · ${escapeHTML(semester.name)}</p>
    </div>
    ${sections.join("")}
  `;

  drillContent.querySelectorAll("[data-resource-action]").forEach(button => {
    button.addEventListener("click", () => handleResourceAction(button));
  });

  /* STEP 2: log activity when a lesson is opened. Fire-and-forget — the
     browser finishes the request during navigation. */
  drillContent.querySelectorAll("[data-lesson-id]").forEach(link => {
    link.addEventListener("click", () => {
      logLessonActivity(link.dataset.lessonId, link.dataset.lessonTitle);
    });
  });
}

// ======================================
// RESOURCE ACCESS
// ======================================

async function handleResourceAction(button) {
  const resourceId = button.dataset.resourceId;
  const action = button.dataset.resourceAction;
  const resource = state.resourceById.get(resourceId);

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
      <!DOCTYPE html><html><head><title>Opening resource...</title>
      <meta name="viewport" content="width=device-width, initial-scale=1"></head>
      <body style="font-family:Arial;padding:30px;text-align:center;">
      <p>Opening your learning material...</p></body></html>
    `);
    newWindow.document.close();
  }

  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = action === "download" ? "Preparing download..." : "Opening...";

  try {
    const { data, error } = await supabase.storage
      .from("learning-materials")
      .createSignedUrl(
        resource.storage_path,
        300,
        action === "download" ? { download: true } : {}
      );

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

// ======================================
// LOCKED STATE
// ======================================

function renderLocked() {
  courseSelectionSection.hidden = true;
  drillSection.hidden = true;
  lockedSection.hidden = false;
  breadcrumb.hidden = true;

  pageTitle.textContent = "Access denied";
  pageSubtitle.textContent = "You do not have an active subscription for this item.";

  lockedMessage.textContent =
    "You do not have an active subscription for this course, combination or class. Return to your dashboard to subscribe.";

  showPageMessage("");
}

// ======================================
// URL SYNC
// ======================================

async function syncFromURL() {
  const params = new URLSearchParams(window.location.search);
  const courseParam = params.get("course");
  const combinationParam = params.get("combination");
  const classParam = params.get("class");
  const yearParam = params.get("year");
  const semesterParam = params.get("semester");
  const unitParam = params.get("unit");

  if (!courseParam && !combinationParam && !classParam) {
    resetState();
    render();
    return;
  }

  if (combinationParam) {
    const subscription = findCombinationSubscription(combinationParam);
    if (!subscription) { resetState(); renderLocked(); return; }

    const combinationId = subscription.uace_combination_id;
    if (state.mode !== "combination" || state.combinationId !== combinationId) {
      state.mode = "combination";
      state.combinationId = combinationId;
      state.combination = subscription.uace_combinations || {
        id: combinationId, combination_code: "UACE",
        combination_name: "Combination", subjects: []
      };
      state.courseId = null;
      state.course = null;
      state.uceClassId = null;
      state.uceClass = null;
      state.selectedYear = null;
      state.selectedSemester = null;
      state.selectedUnit = null;
      await loadCombinationData();
    }

    state.selectedYear = yearParam || null;
    state.selectedSemester = semesterParam || null;
    state.selectedUnit = unitParam || null;
    render();
    return;
  }

  if (classParam) {
    const subscription = findClassSubscription(classParam);
    if (!subscription) { resetState(); renderLocked(); return; }

    const classId = subscription.uce_class_id;
    if (state.mode !== "uce_class" || state.uceClassId !== classId) {
      state.mode = "uce_class";
      state.uceClassId = classId;
      state.uceClass = subscription.uce_classes || {
        id: classId, class_code: "S1", class_name: "Senior 1"
      };
      state.courseId = null;
      state.course = null;
      state.combinationId = null;
      state.combination = null;
      state.selectedYear = null;
      state.selectedSemester = null;
      state.selectedUnit = null;
      await loadUceClassData();
    }

    state.selectedYear = state.uceClass?.class_name || null;
    state.selectedSemester = semesterParam || null;
    state.selectedUnit = unitParam || null;
    render();
    return;
  }

  const subscription = findCourseSubscription(courseParam);
  if (!subscription) { resetState(); renderLocked(); return; }

  const courseId = subscription.course_id;
  if (state.mode !== "course" || state.courseId !== courseId) {
    state.mode = "course";
    state.courseId = courseId;
    state.course = subscription.medical_courses || {
      id: courseId, course_name: "Course", course_code: ""
    };
    state.combinationId = null;
    state.combination = null;
    state.uceClassId = null;
    state.uceClass = null;
    state.selectedYear = null;
    state.selectedSemester = null;
    state.selectedUnit = null;
    await loadCourseData();
  }

  state.selectedYear = yearParam || null;
  state.selectedSemester = semesterParam || null;
  state.selectedUnit = unitParam || null;
  render();
}

// ======================================
// INIT
// ======================================

async function init() {
  try {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) {
      window.location.replace("/education/login.html");
      return;
    }

    currentUser = sessionData.session.user;
    const ok = await loadSubscriptions(currentUser.id);
    if (!ok) return;

    await syncFromURL();
  } catch (error) {
    console.error("Course materials init error:", error);
    showPageMessage("Unexpected error while loading course materials.", "error");
  }
}

window.addEventListener("popstate", () => {
  syncFromURL();
});

logoutButton?.addEventListener("click", async () => {
  logoutButton.disabled = true;
  logoutButton.textContent = "Logging out...";
  await supabase.auth.signOut();
  window.location.replace("/education/login.html");
});

init();
