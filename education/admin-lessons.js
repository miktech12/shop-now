import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const STORAGE_BUCKET = "learning-materials";
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;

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

// Image uploader DOM
const lessonImageFile = document.getElementById("lessonImageFile");
const lessonImageWidth = document.getElementById("lessonImageWidth");
const lessonImageAlignment = document.getElementById("lessonImageAlignment");
const lessonImageAlt = document.getElementById("lessonImageAlt");
const lessonImageCaption = document.getElementById("lessonImageCaption");
const lessonImagePreview = document.getElementById("lessonImagePreview");
const lessonImagePreviewContainer = document.getElementById("lessonImagePreviewContainer");
const insertLessonImageButton = document.getElementById("insertLessonImageButton");
const clearLessonImageButton = document.getElementById("clearLessonImageButton");
const imageUploadStatus = document.getElementById("imageUploadStatus");

// State
let currentCourseId = null;
let currentCourseCode = "";
let currentLessons = [];
let editingLessonId = null;
let allCourses = [];
let currentStructure = [];
let selectedImageFile = null;
let imagePreviewURL = null;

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

function showImageStatus(text, type = "") {
  if (!imageUploadStatus) return;
  imageUploadStatus.textContent = text;
  imageUploadStatus.style.color =
    type === "error" ? "#ff7777" :
    type === "success" ? "#dfff00" : "#bbbbbb";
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
// IMAGE UPLOADER
// ---------------------------------------------------------------------------

function clearImageSelection() {
  selectedImageFile = null;

  if (lessonImageFile) {
    lessonImageFile.value = "";
  }

  if (imagePreviewURL) {
    URL.revokeObjectURL(imagePreviewURL);
    imagePreviewURL = null;
  }

  if (lessonImagePreview) {
    lessonImagePreview.removeAttribute("src");
  }

  lessonImagePreviewContainer?.classList.remove("visible");

  if (lessonImageAlt) lessonImageAlt.value = "";
  if (lessonImageCaption) lessonImageCaption.value = "";

  showImageStatus("");
}

lessonImageFile?.addEventListener("change", () => {
  const file = lessonImageFile.files?.[0];

  if (!file) {
    clearImageSelection();
    return;
  }

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp"
  ];

  if (!allowedTypes.includes(file.type)) {
    clearImageSelection();
    showImageStatus("Choose a JPG, PNG or WEBP image.", "error");
    return;
  }

  if (file.size > MAX_IMAGE_SIZE) {
    clearImageSelection();
    showImageStatus("Image is too large. Maximum size is 10 MB.", "error");
    return;
  }

  if (imagePreviewURL) {
    URL.revokeObjectURL(imagePreviewURL);
  }

  selectedImageFile = file;
  imagePreviewURL = URL.createObjectURL(file);

  lessonImagePreview.src = imagePreviewURL;
  lessonImagePreview.alt = "Selected image preview";
  lessonImagePreviewContainer.classList.add("visible");

  if (!lessonImageAlt.value.trim()) {
    lessonImageAlt.value = file.name
      .replace(/\.[^.]+$/, "")
      .replace(/[-_]/g, " ");
  }

  showImageStatus(
    `${file.name} selected successfully.`
  );
});

function getImageExtension(file) {
  const extensions = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp"
  };

  return extensions[file.type];
}

function buildImageHTML(path, alt, caption, width, alignment) {
  const safePath = escapeHTML(path);
  const safeAlt = escapeHTML(alt);
  const safeCaption = escapeHTML(caption);

  const validWidths = ["25", "50", "75", "100"];
  const safeWidth = validWidths.includes(width) ? width : "75";

  const validAlignments = ["left", "center", "right"];
  const safeAlignment = validAlignments.includes(alignment)
    ? alignment
    : "center";

  return `
<figure class="lesson-figure align-${safeAlignment}" data-pumeka-image="${safePath}" style="--image-width:${safeWidth}%;">
  <img data-pumeka-image-src="${safePath}" alt="${safeAlt}" loading="lazy">
  ${safeCaption ? `<figcaption>${safeCaption}</figcaption>` : ""}
</figure>

`;
}

async function uploadAndInsertLessonImage() {
  if (!selectedImageFile) {
    showImageStatus("Choose an image first.", "error");
    return;
  }

  if (!currentCourseId) {
    showImageStatus("Choose a course before uploading an image.", "error");
    return;
  }

  if (!lessonContentInput) {
    showImageStatus("Lesson editor could not be found.", "error");
    return;
  }

  const file = selectedImageFile;
  const extension = getImageExtension(file);

  if (!extension) {
    showImageStatus("Unsupported image format.", "error");
    return;
  }

  const width = lessonImageWidth.value;
  const alignment = lessonImageAlignment.value;
  const alt = lessonImageAlt.value.trim();
  const caption = lessonImageCaption.value.trim();

  const fileName = `${crypto.randomUUID()}.${extension}`;

  // Images are organised by course.
  const filePath = `course-images/${currentCourseId}/${fileName}`;

  insertLessonImageButton.disabled = true;
  insertLessonImageButton.textContent = "Uploading...";

  try {
    showImageStatus("Uploading image to secure storage...");

    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .upload(filePath, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type
      });

    if (error) {
      throw error;
    }

    const savedPath = data.path || filePath;

    const imageHTML = buildImageHTML(
      savedPath,
      alt,
      caption,
      width,
      alignment
    );

    // Insert at the exact current cursor position.
    const start = lessonContentInput.selectionStart;
    const end = lessonContentInput.selectionEnd;

    lessonContentInput.setRangeText(
      imageHTML,
      start,
      end,
      "end"
    );

    lessonContentInput.focus();

    const newCursorPosition = start + imageHTML.length;
    lessonContentInput.setSelectionRange(
      newCursorPosition,
      newCursorPosition
    );

    showImageStatus(
      "Image uploaded and inserted into your lesson. Remember to save the lesson.",
      "success"
    );

    clearImageSelection();

  } catch (error) {
    console.error("Image upload error:", error);

    showImageStatus(
      `Image upload failed: ${error.message || "Check your storage permissions."}`,
      "error"
    );

  } finally {
    insertLessonImageButton.disabled = false;
    insertLessonImageButton.textContent = "Upload & Insert Image";
  }
}

insertLessonImageButton?.addEventListener(
  "click",
  uploadAndInsertLessonImage
);

clearLessonImageButton?.addEventListener(
  "click",
  clearImageSelection
);

// ---------------------------------------------------------------------------
// Cascade helpers
// ---------------------------------------------------------------------------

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
    if (
      row.academic_year === year &&
      row.semester &&
      !semesters.includes(row.semester)
    ) {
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
// INIT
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

  if (lessonCourseSelect) {
    lessonCourseSelect.innerHTML =
      '<option value="">-- Select a category first --</option>';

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

// ---------------------------------------------------------------------------
// LESSONS
// ---------------------------------------------------------------------------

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

  populateCascadeWithValues({
    year: "",
    semester: "",
    unit: ""
  });

  clearImageSelection();
  showFormMessage("");

  lessonFormSection.hidden = false;

  lessonFormSection.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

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

  populateCascadeWithValues({
    year: lesson.academic_year || "",
    semester: lesson.semester || "",
    unit: lesson.unit || ""
  });

  clearImageSelection();
  showFormMessage("");

  lessonFormSection.hidden = false;

  lessonFormSection.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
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

    showMessage(
      `Could not delete lesson: ${error.message}`,
      "error"
    );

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

  if (!slug && title) {
    slug = slugify(title);
  }

  if (!slug) {
    showFormMessage(
      "Enter a slug or a title to generate one.",
      "error"
    );

    return;
  }

  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    showFormMessage(
      "Slug must contain only lowercase letters, numbers and hyphens.",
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
      result = await supabase
        .from("course_pages")
        .insert(payload);
    }

    if (result.error) {
      console.error("Save error:", result.error);

      showFormMessage(
        `Could not save lesson: ${result.error.message}`,
        "error"
      );

      return;
    }

    showFormMessage("Lesson saved.", "success");

    await loadLessons(currentCourseId);

    lessonFormSection.hidden = true;
    editingLessonId = null;

    clearImageSelection();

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
// EVENT HANDLERS
// ---------------------------------------------------------------------------

lessonCategorySelect?.addEventListener("change", () => {
  const categoryId = lessonCategorySelect.value;

  lessonsListSection.hidden = true;
  lessonFormSection.hidden = true;

  currentCourseId = null;
  currentCourseCode = "";
  currentStructure = [];
  editingLessonId = null;

  if (!categoryId) {
    lessonCourseSelect.innerHTML =
      '<option value="">-- Select a category first --</option>';

    lessonCourseSelect.disabled = true;
    return;
  }

  const filtered = allCourses.filter(
    c => c.category_id === categoryId
  );

  if (filtered.length === 0) {
    lessonCourseSelect.innerHTML =
      '<option value="">No courses in this category yet</option>';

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

lessonYearInput?.addEventListener("change", () => {
  populateSemesterOptions(lessonYearInput.value);

  lessonSemesterInput.selectedIndex = 0;

  populateUnitOptions(lessonYearInput.value, "");

  lessonUnitInput.selectedIndex = 0;
});

lessonSemesterInput?.addEventListener("change", () => {
  populateUnitOptions(
    lessonYearInput.value,
    lessonSemesterInput.value
  );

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

  clearImageSelection();
  showFormMessage("");
});

lessonForm?.addEventListener("submit", saveLesson);

lessonTitleInput?.addEventListener("blur", () => {
  if (
    !lessonSlugInput.value.trim() &&
    lessonTitleInput.value.trim()
  ) {
    lessonSlugInput.value = slugify(
      lessonTitleInput.value
    );
  }
});

logoutButton?.addEventListener("click", async () => {
  logoutButton.disabled = true;
  logoutButton.textContent = "Logging out...";

  await supabase.auth.signOut();

  window.location.replace("/education/login.html");
});

init();
