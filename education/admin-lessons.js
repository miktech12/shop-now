import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// DOM
const adminMessage = document.getElementById("adminMessage");
const lessonCategorySelect = document.getElementById("lessonCategorySelect");
const lessonCourseSelect = document.getElementById("lessonCourseSelect");
const lessonsListSection = document.getElementById("lessonsListSection");
const lessonsCountLabel = document.getElementById("lessonsCountLabel");
const lessonsTable = document.getElementById("lessonsTable");
const lessonFormSection = document.getElementById("lessonFormSection");
const lessonFormHeading = document.getElementById("lessonFormHeading");
const lessonForm = document.getElementById("lessonForm");
const lessonFormMessage = document.getElementById("lessonFormMessage");
const lessonIdInput = document.getElementById("lessonIdInput");
const lessonTitleInput = document.getElementById("lessonTitleInput");
const lessonSlugInput = document.getElementById("lessonSlugInput");
const lessonSubtitleInput = document.getElementById("lessonSubtitleInput");
const lessonYearInput = document.getElementById("lessonYearInput");
const lessonSemesterInput = document.getElementById("lessonSemesterInput");
const lessonUnitInput = document.getElementById("lessonUnitInput");
const lessonTopicInput = document.getElementById("lessonTopicInput");
const lessonOrderInput = document.getElementById("lessonOrderInput");
const lessonPublishedInput = document.getElementById("lessonPublishedInput");
const lessonContentInput = document.getElementById("lessonContentInput");
const lessonSaveButton = document.getElementById("lessonSaveButton");
const lessonCancelButton = document.getElementById("lessonCancelButton");
const newLessonButton = document.getElementById("newLessonButton");
const logoutButton = document.getElementById("logoutButton");

// State
let currentCourseId = null;
let currentCourseCode = "";
let currentLessons = [];
let editingLessonId = null;
let allCourses = [];
let currentStructure = [];

// Helpers
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function showMessage(text, type = "") {
  if (!adminMessage) return;
  adminMessage.textContent = text;
  adminMessage.className = "admin-message " + type;
}

function showFormMessage(text, type = "") {
  if (!lessonFormMessage) return;
  lessonFormMessage.textContent = text;
  lessonFormMessage.className = "admin-message " + type;
}

function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

// ---------------------------------------------------------------------------
// Cascade helpers — populate and pre-select year / semester / unit dropdowns
// ---------------------------------------------------------------------------

// Set a <select> value; if it doesn't exist in the options, add a "stale"
// option so the value is preserved and visible to the admin.
function setSelectValue(select, value) {
  if (!select) return;

  if (!value) {
    select.selectedIndex = 0;
    return;
  }

  const exists = Array.from(select.options).some(opt => opt.value === value);

  if (exists) {
    select.value = value;
    return;
  }

  const opt = document.createElement("option");
  opt.value = value;
  opt.textContent = `${value} (not in structure)`;
  select.appendChild(opt);
  select.value = value;
  select.disabled = false;
}

function populateYearOptions() {
  const select = lessonYearInput;
  if (!select) return;

  const years = [];
  currentStructure.forEach(row => {
    if (row.academic_year && !years.includes(row.academic_year)) {
      years.push(row.academic_year);
    }
  });

  if (years.length === 0) {
    select.innerHTML = '<option value="">-- No structure configured --</option>';
    select.disabled = true;
    return;
  }

  select.innerHTML =
    '<option value="">-- Select year --</option>' +
    years.map(y => `<option value="${escapeHTML(y)}">${escapeHTML(y)}</option>`).join("");
  select.disabled = false;
}

function populateSemesterOptions(year) {
  const select = lessonSemesterInput;
  if (!select) return;

  if (!year) {
    select.innerHTML = '<option value="">-- Select a year first --</option>';
    select.disabled = true;
    return;
  }

  const semesters = [];
  currentStructure.forEach(row => {
    if (row.academic_year === year && row.semester && !semesters.includes(row.semester)) {
      semesters.push(row.semester);
    }
  });

  if (semesters.length === 0) {
    select.innerHTML = '<option value="">-- No semesters in this year --</option>';
    select.disabled = true;
    return;
  }

  select.innerHTML =
    '<option value="">-- Select semester --</option>' +
    semesters.map(s => `<option value="${escapeHTML(s)}">${escapeHTML(s)}</option>`).join("");
  select.disabled = false;
}

function populateUnitOptions(year, semester) {
  const select = lessonUnitInput;
  if (!select) return;

  if (!year) {
    select.innerHTML = '<option value="">-- Select a year first --</option>';
    select.disabled = true;
    return;
  }

  if (!semester) {
    select.innerHTML = '<option value="">-- Select a semester first --</option>';
    select.disabled = true;
    return;
  }

  const units = [];
  currentStructure.forEach(row => {
    if (
      row.academic_year === year &&
      row.semester === semester &&
      row.unit &&
      !units.includes(row.unit)
    ) {
      units.push(row.unit);
    }
  });

  if (units.length === 0) {
    select.innerHTML = '<option value="">-- No units in this semester --</option>';
    select.disabled = true;
    return;
  }

  select.innerHTML =
    '<option value="">-- Select unit --</option>' +
    units.map(u => `<option value="${escapeHTML(u)}">${escapeHTML(u)}</option>`).join("");
  select.disabled = false;
}

// Populate the three dropdowns with the given values pre-selected.
// Empty values mean "leave at first option".
function populateCascadeWithValues({ year, semester, unit }) {
  populateYearOptions();
  setSelectValue(lessonYearInput, year);

  populateSemesterOptions(lessonYearInput?.value || "");
  setSelectValue(lessonSemesterInput, semester);

  populateUnitOptions(
    lessonYearInput?.value || "",
    lessonSemesterInput?.value || ""
  );
  setSelectValue(lessonUnitInput, unit);
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

async function init() {
  try {
    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();

    if (sessionError || !sessionData.session) {
      window.location.replace("/education/login.html");
      return;
    }

    const { data: isAdmin, error: adminError } =
      await supabase.rpc("is_platform_admin");

    if (adminError) {
      console.error("Admin check error:", adminError);
      showMessage("Could not verify administrator access.", "error");
      return;
    }

    if (!isAdmin) {
      showMessage(
        "Administrator access required. Please log in with an administrator account.",
        "error"
      );
      return;
    }

    showMessage(
      "Administrator access verified. Choose a category and course to manage its lessons.",
      "success"
    );

    await loadCoursesAndCategories();
  } catch (error) {
    console.error("Lesson editor init error:", error);
    showMessage("Unexpected error while loading the editor.", "error");
  }
}

async function loadCoursesAndCategories() {
  // Load categories into #lessonCategorySelect
  if (lessonCategorySelect) {
    lessonCategorySelect.disabled = true;
    lessonCategorySelect.innerHTML = '<option value="">Loading categories...</option>';

    const { data: categories, error: catError } = await supabase
      .from("education_categories")
      .select("id, code, name, display_order")
      .eq("is_available", true)
      .order("display_order");

    if (catError) {
      console.error("Categories load error:", catError);
      lessonCategorySelect.innerHTML = '<option value="">Could not load categories</option>';
      showMessage("Could not load categories.", "error");
    } else {
      lessonCategorySelect.innerHTML =
        '<option value="">-- Choose category --</option>' +
        (categories || []).map(cat => `
          <option value="${escapeHTML(cat.id)}">${escapeHTML(cat.name)}</option>
        `).join("");
      lessonCategorySelect.disabled = false;
    }
  }

  // Load ALL courses into memory (filtered later by category)
  if (lessonCourseSelect) {
    lessonCourseSelect.innerHTML = '<option value="">-- Select a category first --</option>';
    lessonCourseSelect.disabled = true;
  }

  const { data: courses, error: courseError } = await supabase
    .from("medical_courses")
    .select("id, course_code, course_name, category_id")
    .order("course_name");

  if (courseError) {
    console.error("Courses load error:", courseError);
    allCourses = [];
    showMessage("Could not load courses.", "error");
    return;
  }

  allCourses = courses || [];
}

async function loadStructureForCourse(courseId) {
  const { data, error } = await supabase
    .from("curriculum_structure")
    .select("academic_year, semester, unit, topic, display_order")
    .eq("course_id", courseId)
    .eq("is_published", true)
    .order("display_order");

  if (error) {
    console.error("Structure load error:", error);
    currentStructure = [];
    return;
  }

  currentStructure = data || [];
}

async function loadLessons(courseId) {
  currentCourseId = courseId;
  lessonsListSection.hidden = false;
  lessonsTable.innerHTML =
    `<tr><td colspan="5">Loading lessons...</td></tr>`;
  lessonsCountLabel.textContent = "";

  const { data, error } = await supabase
    .from("course_pages")
    .select(
      "id, slug, title, subtitle, academic_year, semester, unit, topic, display_order, is_published, content_html, updated_at"
    )
    .eq("course_id", courseId)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    console.error("Lessons load error:", error);
    lessonsTable.innerHTML =
      `<tr><td colspan="5">Could not load lessons.</td></tr>`;
    return;
  }

  currentLessons = data || [];

  const n = currentLessons.length;
  lessonsCountLabel.textContent =
    `${n} lesson${n === 1 ? "" : "s"} in this course`;

  if (!n) {
    lessonsTable.innerHTML = `
      <tr>
        <td colspan="5">
          No lessons yet. Tap "+ Create New Lesson" to add the first one.
        </td>
      </tr>
    `;
    return;
  }

  lessonsTable.innerHTML = currentLessons.map(lesson => {
    const metaParts = [];
    if (lesson.unit) metaParts.push(lesson.unit);
    if (lesson.topic) metaParts.push(lesson.topic);

    const previewUrl = currentCourseCode
      ? `/education/course-page.html?course=${encodeURIComponent(currentCourseCode)}&slug=${encodeURIComponent(lesson.slug)}`
      : "";

    return `
      <tr>
        <td>${escapeHTML(lesson.display_order ?? 0)}</td>
        <td>
          <strong>${escapeHTML(lesson.title)}</strong><br>
          <small style="color:#888;">${escapeHTML(lesson.slug)}</small>
        </td>
        <td>${escapeHTML(metaParts.join(" · ")) || "—"}</td>
        <td>${lesson.is_published ? "Published" : "Draft"}</td>
        <td>
          <div class="payment-actions">
            <button
              type="button"
              class="payment-action-btn approve"
              data-edit-id="${escapeHTML(lesson.id)}"
            >Edit</button>
            <button
              type="button"
              class="payment-action-btn reject"
              data-delete-id="${escapeHTML(lesson.id)}"
            >Delete</button>
            ${previewUrl
              ? `<a class="preview-link" href="${previewUrl}" target="_blank" rel="noopener">Preview</a>`
              : ""
            }
          </div>
        </td>
      </tr>
    `;
  }).join("");

  lessonsTable.querySelectorAll("[data-edit-id]").forEach(btn => {
    btn.addEventListener("click", () => openEditForm(btn.dataset.editId));
  });

  lessonsTable.querySelectorAll("[data-delete-id]").forEach(btn => {
    btn.addEventListener("click", () => deleteLesson(btn.dataset.deleteId));
  });
}

function openNewForm() {
  editingLessonId = null;
  lessonIdInput.value = "";
  lessonFormHeading.textContent = "Create New Lesson";
  lessonForm.reset();
  lessonOrderInput.value = 0;
  lessonPublishedInput.checked = true;

  // Populate cascade with empty values (nothing pre-selected)
  populateCascadeWithValues({ year: "", semester: "", unit: "" });

  showFormMessage("");
  lessonFormSection.hidden = false;
  lessonFormSection.scrollIntoView({ behavior: "smooth", block: "start" });
  lessonTitleInput.focus();
}

function openEditForm(lessonId) {
  const lesson = currentLessons.find(l => l.id === lessonId);
  if (!lesson) return;

  editingLessonId = lessonId;
  lessonIdInput.value = lessonId;
  lessonFormHeading.textContent = "Edit Lesson";
  lessonTitleInput.value = lesson.title || "";
  lessonSlugInput.value = lesson.slug || "";
  lessonSubtitleInput.value = lesson.subtitle || "";
  lessonTopicInput.value = lesson.topic || "";
  lessonOrderInput.value = lesson.display_order ?? 0;
  lessonPublishedInput.checked = !!lesson.is_published;
  lessonContentInput.value = lesson.content_html || "";

  // Pre-select year / semester / unit from the lesson's current values
  populateCascadeWithValues({
    year: lesson.academic_year || "",
    semester: lesson.semester || "",
    unit: lesson.unit || ""
  });

  showFormMessage("");
  lessonFormSection.hidden = false;
  lessonFormSection.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function deleteLesson(lessonId) {
  const lesson = currentLessons.find(l => l.id === lessonId);
  if (!lesson) return;

  const ok = window.confirm(
    `Delete lesson "${lesson.title}"? This cannot be undone.`
  );
  if (!ok) return;

  const { error } = await supabase
    .from("course_pages")
    .delete()
    .eq("id", lessonId);

  if (error) {
    console.error("Delete error:", error);
    showMessage(`Could not delete lesson: ${error.message}`, "error");
    return;
  }

  showMessage("Lesson deleted.", "success");

  if (editingLessonId === lessonId) {
    lessonFormSection.hidden = true;
    editingLessonId = null;
  }

  await loadLessons(currentCourseId);
}

async function saveLesson(event) {
  event.preventDefault();
  showFormMessage("");

  const title = lessonTitleInput.value.trim();
  let slug = lessonSlugInput.value.trim().toLowerCase();

  if (!slug && title) slug = slugify(title);

  if (!slug) {
    showFormMessage("Enter a slug or a title to generate one.", "error");
    return;
  }

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    showFormMessage(
      "Slug must contain only lowercase letters, numbers and hyphens (no leading/trailing hyphen).",
      "error"
    );
    return;
  }

  const content = lessonContentInput.value.trim();
  if (!content) {
    showFormMessage("Lesson content is required.", "error");
    return;
  }

  const payload = {
    course_id: currentCourseId,
    slug,
    title,
    subtitle: lessonSubtitleInput.value.trim() || null,
    academic_year: lessonYearInput.value.trim() || null,
    semester: lessonSemesterInput.value.trim() || null,
    unit: lessonUnitInput.value.trim() || null,
    topic: lessonTopicInput.value.trim() || null,
    display_order: parseInt(lessonOrderInput.value || "0", 10) || 0,
    is_published: !!lessonPublishedInput.checked,
    content_html: content
  };

  try {
    lessonSaveButton.disabled = true;
    lessonSaveButton.textContent = "Saving...";

    let result;
    if (editingLessonId) {
      result = await supabase
        .from("course_pages")
        .update(payload)
        .eq("id", editingLessonId);
    } else {
      result = await supabase.from("course_pages").insert(payload);
    }

    if (result.error) {
      console.error("Save error:", result.error);
      showFormMessage(`Could not save lesson: ${result.error.message}`, "error");
      return;
    }

    showFormMessage("Lesson saved.", "success");
    await loadLessons(currentCourseId);
    lessonFormSection.hidden = true;
    editingLessonId = null;
  } catch (err) {
    console.error("Unexpected save error:", err);
    showFormMessage(
      `Unexpected error: ${err.message || "unknown"}`,
      "error"
    );
  } finally {
    lessonSaveButton.disabled = false;
    lessonSaveButton.textContent = "Save Lesson";
  }
}

// ---------------------------------------------------------------------------
// Event handlers
// ---------------------------------------------------------------------------

// Category change → filter courses
lessonCategorySelect?.addEventListener("change", () => {
  const categoryId = lessonCategorySelect.value;

  lessonsListSection.hidden = true;
  lessonFormSection.hidden = true;
  currentCourseId = null;
  currentCourseCode = "";
  currentStructure = [];
  editingLessonId = null;

  if (!categoryId) {
    lessonCourseSelect.innerHTML = '<option value="">-- Select a category first --</option>';
    lessonCourseSelect.disabled = true;
    return;
  }

  const filtered = allCourses.filter(c => c.category_id === categoryId);

  if (filtered.length === 0) {
    lessonCourseSelect.innerHTML = '<option value="">No courses in this category yet</option>';
    lessonCourseSelect.disabled = true;
    return;
  }

  lessonCourseSelect.innerHTML =
    '<option value="">-- Choose a course --</option>' +
    filtered.map(course => `
      <option
        value="${escapeHTML(course.id)}"
        data-course-code="${escapeHTML(course.course_code)}"
      >
        ${escapeHTML(course.course_name)}
      </option>
    `).join("");
  lessonCourseSelect.disabled = false;
});

// Course change → load lessons + structure sequentially (structure first)
lessonCourseSelect?.addEventListener("change", async () => {
  const option = lessonCourseSelect.selectedOptions[0];
  const courseId = lessonCourseSelect.value;

  lessonFormSection.hidden = true;
  editingLessonId = null;

  if (!courseId) {
    currentCourseId = null;
    currentCourseCode = "";
    lessonsListSection.hidden = true;
    currentStructure = [];
    return;
  }

  currentCourseCode = option?.dataset?.courseCode || "";
  currentStructure = [];

  await loadStructureForCourse(courseId);
  await loadLessons(courseId);
});

// Year change inside form → repopulate semester + reset unit
lessonYearInput?.addEventListener("change", () => {
  populateSemesterOptions(lessonYearInput.value);
  lessonSemesterInput.selectedIndex = 0;

  populateUnitOptions(lessonYearInput.value, "");
  lessonUnitInput.selectedIndex = 0;
});

// Semester change inside form → repopulate unit
lessonSemesterInput?.addEventListener("change", () => {
  populateUnitOptions(lessonYearInput.value, lessonSemesterInput.value);
  lessonUnitInput.selectedIndex = 0;
});

newLessonButton?.addEventListener("click", () => {
  if (!currentCourseId) {
    showMessage("Choose a course first.", "error");
    return;
  }
  openNewForm();
});

lessonCancelButton?.addEventListener("click", () => {
  lessonFormSection.hidden = true;
  editingLessonId = null;
  showFormMessage("");
});

lessonForm?.addEventListener("submit", saveLesson);

lessonTitleInput?.addEventListener("blur", () => {
  if (!lessonSlugInput.value.trim() && lessonTitleInput.value.trim()) {
    lessonSlugInput.value = slugify(lessonTitleInput.value);
  }
});

logoutButton?.addEventListener("click", async () => {
  logoutButton.disabled = true;
  logoutButton.textContent = "Logging out...";
  await supabase.auth.signOut();
  window.location.replace("/education/login.html");
});

init();
