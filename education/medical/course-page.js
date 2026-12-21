import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY =
  "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const FONT_SCALE_KEY = "pumeka_lesson_font_scale";

// DOM references
const progressBar = document.getElementById("readingProgressBar");
const loadingState = document.getElementById("loadingState");
const lockedState = document.getElementById("lockedState");
const lockedTitle = document.getElementById("lockedTitle");
const lockedMessage = document.getElementById("lockedMessage");
const errorState = document.getElementById("errorState");
const errorMessage = document.getElementById("errorMessage");
const readerLayout = document.getElementById("lessonReaderLayout");

const lessonCourseLabel = document.getElementById("lessonCourseLabel");
const lessonReadTime = document.getElementById("lessonReadTime");
const lessonMeta = document.getElementById("lessonMeta");
const lessonTitle = document.getElementById("lessonTitle");
const lessonSubtitle = document.getElementById("lessonSubtitle");
const lessonContent = document.getElementById("lessonContent");

const inlineTocDetails = document.getElementById("inlineTocDetails");
const inlineTocList = document.getElementById("inlineTocList");
const sidebarTocCard = document.getElementById("sidebarTocCard");
const sidebarTocList = document.getElementById("sidebarTocList");
const lessonListEl = document.getElementById("lessonList");
const lessonSidebar = document.getElementById("lessonSidebar");

const prevLessonLink = document.getElementById("prevLessonLink");
const prevLessonTitle = document.getElementById("prevLessonTitle");
const nextLessonLink = document.getElementById("nextLessonLink");
const nextLessonTitle = document.getElementById("nextLessonTitle");

const fontDecreaseBtn = document.getElementById("fontDecreaseBtn");
const fontIncreaseBtn = document.getElementById("fontIncreaseBtn");
const printLessonBtn = document.getElementById("printLessonBtn");
const toggleMobileNavBtn = document.getElementById("toggleMobileNavBtn");
const logoutButton = document.getElementById("logoutButton");

// Utility: escape for text attributes
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function showOnlySection(section) {
  [loadingState, lockedState, errorState].forEach(el => {
    if (el) el.hidden = true;
  });
  if (readerLayout) readerLayout.hidden = true;

  if (section === "loading" && loadingState) {
    loadingState.hidden = false;
  } else if (section === "locked" && lockedState) {
    lockedState.hidden = false;
  } else if (section === "error" && errorState) {
    errorState.hidden = false;
  } else if (section === "reader" && readerLayout) {
    readerLayout.hidden = false;
  }
}

function showError(text) {
  if (errorMessage) errorMessage.textContent = text;
  showOnlySection("error");
}

function showLocked(courseName, reasonMessage) {
  if (lockedTitle) {
    lockedTitle.textContent = courseName
      ? `${courseName} — Subscription Required`
      : "Lesson Locked";
  }

  if (lockedMessage) {
    lockedMessage.textContent =
      reasonMessage ||
      "This lesson is only available to students with an active, non-expired subscription for this course.";
  }

  showOnlySection("locked");
}

// Sanitize HTML content before inserting into the page
function sanitizeLessonHTML(rawHtml) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(rawHtml || ""), "text/html");

  // Remove dangerous tags
  doc
    .querySelectorAll("script, iframe, object, embed, form, input, button, textarea, select, style, link, meta")
    .forEach(el => el.remove());

  // Remove inline event handlers and javascript: URLs
  doc.querySelectorAll("*").forEach(el => {
    Array.from(el.attributes).forEach(attr => {
      const name = attr.name.toLowerCase();
      const value = String(attr.value || "").trim().toLowerCase();

      if (name.startsWith("on")) {
        el.removeAttribute(attr.name);
      }

      if (
        (name === "href" || name === "src") &&
        value.startsWith("javascript:")
      ) {
        el.removeAttribute(attr.name);
      }
    });
  });

  // Make external links open safely in a new tab
  doc.querySelectorAll("a[href]").forEach(link => {
    const href = link.getAttribute("href") || "";
    if (/^https?:\/\//i.test(href)) {
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    }
  });

  // Wrap tables so they scroll horizontally on phones
  doc.querySelectorAll("table").forEach(table => {
    const wrapper = doc.createElement("div");
    wrapper.className = "lesson-table-scroll";
    table.parentNode.insertBefore(wrapper, table);
    wrapper.appendChild(table);
  });

  return doc.body.innerHTML;
}

// Apply saved font size
function applyFontScale(scale) {
  if (!lessonContent) return;
  lessonContent.classList.remove(
    "font-scale-large",
    "font-scale-xlarge"
  );

  if (scale === "large") {
    lessonContent.classList.add("font-scale-large");
  } else if (scale === "xlarge") {
    lessonContent.classList.add("font-scale-xlarge");
  }
}

function getFontScale() {
  const saved = localStorage.getItem(FONT_SCALE_KEY);
  if (saved === "large" || saved === "xlarge") return saved;
  return "normal";
}

function setFontScale(scale) {
  localStorage.setItem(FONT_SCALE_KEY, scale);
  applyFontScale(scale);
}

// Reading progress bar
function updateReadingProgress() {
  if (!progressBar) return;
  const doc = document.documentElement;
  const scrollTop = window.scrollY || doc.scrollTop || 0;
  const scrollHeight = doc.scrollHeight - doc.clientHeight;

  if (scrollHeight <= 0) {
    progressBar.style.width = "0%";
    return;
  }

  const pct = Math.min(100, Math.max(0, (scrollTop / scrollHeight) * 100));
  progressBar.style.width = pct + "%";
}

window.addEventListener("scroll", updateReadingProgress, { passive: true });
window.addEventListener("resize", updateReadingProgress);

// Build TOC from h2 / h3 headings
function buildTableOfContents() {
  if (!lessonContent) return [];

  const headings = Array.from(
    lessonContent.querySelectorAll("h2, h3")
  );

  const items = [];

  headings.forEach((heading, index) => {
    const id = `lesson-section-${index + 1}`;
    heading.id = id;

    const text = (heading.textContent || "").trim();
    if (!text) return;

    items.push({
      id,
      text,
      level: heading.tagName.toLowerCase() === "h2" ? 2 : 3
    });
  });

  if (items.length === 0) {
    if (inlineTocDetails) inlineTocDetails.hidden = true;
    if (sidebarTocCard) sidebarTocCard.hidden = true;
    return items;
  }

  const html = items
    .map(
      item =>
        `<li style="margin-left:${item.level === 3 ? "1rem" : "0"}">
          <a href="#${item.id}">${escapeHTML(item.text)}</a>
        </li>`
    )
    .join("");

  if (inlineTocList) inlineTocList.innerHTML = html;
  if (inlineTocDetails) inlineTocDetails.hidden = false;

  if (sidebarTocList) sidebarTocList.innerHTML = html;
  if (sidebarTocCard) sidebarTocCard.hidden = false;

  return items;
}

// Reading time estimate
function updateReadingMeta() {
  if (!lessonContent || !lessonReadTime) return;

  const text = (lessonContent.textContent || "").trim();
  const words = text ? text.split(/\s+/).length : 0;
  const minutes = Math.max(1, Math.ceil(words / 180));

  lessonReadTime.textContent = `${minutes} min read · ${words.toLocaleString("en-UG")} words`;
}

// Render course lessons list + previous/next buttons
function renderLessonNavigation(course, allPages, currentSlug) {
  const baseUrl = (slug) =>
    `/education/course-page.html?course=${encodeURIComponent(course.course_code)}&slug=${encodeURIComponent(slug)}`;

  // Sidebar list
  if (lessonListEl) {
    if (!allPages || allPages.length === 0) {
      lessonListEl.innerHTML = `<p class="lesson-sidebar-empty">No other lessons yet.</p>`;
    } else {
      lessonListEl.innerHTML = allPages
        .map(page => {
          const isCurrent = page.slug === currentSlug;
          const subBits = [];
          if (page.unit) subBits.push(page.unit);
          if (page.topic) subBits.push(page.topic);

          return `
            <a
              href="${baseUrl(page.slug)}"
              class="sidebar-lesson-item${isCurrent ? " current" : ""}"
            >
              <span class="lesson-item-title">${escapeHTML(page.title)}</span>
              ${
                subBits.length
                  ? `<span class="lesson-item-sub">${escapeHTML(subBits.join(" · "))}</span>`
                  : ""
              }
            </a>
          `;
        })
        .join("");
    }
  }

  // Prev / Next
  const currentIndex = allPages.findIndex(p => p.slug === currentSlug);

  if (currentIndex > 0) {
    const prev = allPages[currentIndex - 1];
    if (prevLessonLink && prevLessonTitle) {
      prevLessonLink.href = baseUrl(prev.slug);
      prevLessonTitle.textContent = prev.title;
      prevLessonLink.hidden = false;
    }
  } else if (prevLessonLink) {
    prevLessonLink.hidden = true;
  }

  if (currentIndex >= 0 && currentIndex < allPages.length - 1) {
    const next = allPages[currentIndex + 1];
    if (nextLessonLink && nextLessonTitle) {
      nextLessonLink.href = baseUrl(next.slug);
      nextLessonTitle.textContent = next.title;
      nextLessonLink.hidden = false;
    }
  } else if (nextLessonLink) {
    nextLessonLink.hidden = true;
  }
}

async function loadLessonPage() {
  showOnlySection("loading");
  applyFontScale(getFontScale());

  const params = new URLSearchParams(window.location.search);
  const courseCode = (params.get("course") || "").trim();
  const slug = (params.get("slug") || "").trim();

  if (!courseCode || !slug) {
    showError("Invalid lesson link. Missing course or lesson identifier.");
    return;
  }

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError || !sessionData.session) {
    window.location.replace("/education/login.html");
    return;
  }

  // 1. Find the course (publicly viewable table)
  const { data: course, error: courseError } = await supabase
    .from("medical_courses")
    .select("id, course_code, course_name")
    .eq("course_code", courseCode)
    .maybeSingle();

  if (courseError) {
    console.error("Course lookup error:", courseError);
    showError("Could not verify the course. Please try again.");
    return;
  }

  if (!course) {
    showError("Course not found.");
    return;
  }

  // 2. Load requested lesson (RLS enforces active subscription)
  const { data: page, error: pageError } = await supabase
    .from("course_pages")
    .select(
      "id, title, subtitle, academic_year, semester, unit, topic, content_html, updated_at, is_published"
    )
    .eq("course_id", course.id)
    .eq("slug", slug)
    .maybeSingle();

  if (pageError) {
    console.error("Lesson load error:", pageError);
    showError("Could not load this lesson. Please try again.");
    return;
  }

  if (!page) {
    showLocked(
      course.course_name,
      `An active, non-expired subscription to ${course.course_name} is required to open this lesson.`
    );
    return;
  }

  // 3. Load all published lessons for this course (also RLS-protected)
  const { data: allPages, error: listError } = await supabase
    .from("course_pages")
    .select("id, slug, title, unit, topic, display_order, created_at")
    .eq("course_id", course.id)
    .eq("is_published", true)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (listError) {
    console.error("Lesson list error:", listError);
  }

  const orderedPages = allPages || [];

  // 4. Render header + metadata
  lessonCourseLabel.textContent = course.course_name.toUpperCase();
  lessonTitle.textContent = page.title || "Lesson";
  lessonSubtitle.textContent = page.subtitle || "";
  lessonSubtitle.hidden = !page.subtitle;

  const metaParts = [];
  if (page.academic_year) metaParts.push(page.academic_year);
  if (page.semester) metaParts.push(page.semester);
  if (page.unit) metaParts.push(`Unit: ${page.unit}`);
  if (page.topic) metaParts.push(`Topic: ${page.topic}`);
  if (page.updated_at) {
    metaParts.push(
      `Updated: ${new Date(page.updated_at).toLocaleDateString("en-UG", {
        day: "numeric",
        month: "short",
        year: "numeric"
      })}`
    );
  }

  lessonMeta.innerHTML = metaParts
    .map(part => `<span>${escapeHTML(part)}</span>`)
    .join("");

  // 5. Sanitize and insert HTML
  lessonContent.innerHTML = sanitizeLessonHTML(page.content_html);

  // 6. Enhance content: TOC, reading time, navigation
  buildTableOfContents();
  updateReadingMeta();
  renderLessonNavigation(course, orderedPages, slug);

  document.title = `${page.title || "Lesson"} | ${course.course_name} | Pumeka Education`;

  showOnlySection("reader");
  updateReadingProgress();
  window.scrollTo({ top: 0, behavior: "instant" });
}

// Controls
fontDecreaseBtn?.addEventListener("click", () => {
  const current = getFontScale();
  if (current === "xlarge") setFontScale("large");
  else setFontScale("normal");
});

fontIncreaseBtn?.addEventListener("click", () => {
  const current = getFontScale();
  if (current === "normal") setFontScale("large");
  else setFontScale("xlarge");
});

printLessonBtn?.addEventListener("click", () => {
  window.print();
});

toggleMobileNavBtn?.addEventListener("click", () => {
  if (!lessonSidebar) return;
  const isOpen = lessonSidebar.classList.toggle("sidebar-open");

  if (isOpen) {
    lessonSidebar.scrollIntoView({ behavior: "smooth", block: "start" });
  }
});

logoutButton?.addEventListener("click", async () => {
  logoutButton.disabled = true;
  logoutButton.textContent = "Logging out...";
  await supabase.auth.signOut();
  window.location.replace("/education/login.html");
});

loadLessonPage();
