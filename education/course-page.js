import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY =
  "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const FONT_SCALE_KEY = "pumeka_lesson_font_scale";
const IMAGE_BUCKET = "learning-materials";
const IMAGE_URL_EXPIRY = 60 * 60; // 1 hour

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

// STEP 3: completion tracking state
const currentLessonContext = {
  pageId: null,
  courseId: null,
  userId: null,
  completed: false,
  autoTriggered: false
};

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
  if (section === "loading" && loadingState) loadingState.hidden = false;
  else if (section === "locked" && lockedState) lockedState.hidden = false;
  else if (section === "error" && errorState) errorState.hidden = false;
  else if (section === "reader" && readerLayout) readerLayout.hidden = false;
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

function isValidLessonImagePath(path) {
  if (typeof path !== "string") return false;
  const cleanPath = path.trim();
  if (!cleanPath.startsWith("course-images/")) return false;
  if (cleanPath.includes("..")) return false;
  if (cleanPath.startsWith("/")) return false;
  if (cleanPath.includes("\\")) return false;
  return /^course-images\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9._-]+$/.test(cleanPath);
}

function sanitizeLessonHTML(rawHtml) {
  const parser = new DOMParser();
  const doc = parser.parseFromString(String(rawHtml || ""), "text/html");

  doc
    .querySelectorAll(
      "script, iframe, object, embed, form, input, button, textarea, select, style, link, meta, svg, math"
    )
    .forEach(el => el.remove());

  doc.querySelectorAll("*").forEach(el => {
    Array.from(el.attributes).forEach(attr => {
      const name = attr.name.toLowerCase();
      const value = String(attr.value || "").trim();
      if (name.startsWith("on") || name === "srcdoc" || name === "formaction") {
        el.removeAttribute(attr.name);
      }
      if (["href", "src", "xlink:href"].includes(name) &&
        /^\s*(javascript|vbscript|data):/i.test(value)) {
        el.removeAttribute(attr.name);
      }
    });
    el.removeAttribute("style");
  });

  doc.querySelectorAll("a[href]").forEach(link => {
    const href = link.getAttribute("href") || "";
    if (/^https?:\/\//i.test(href)) {
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    }
  });

  doc.querySelectorAll("figure[data-pumeka-image]").forEach(figure => {
    const path = figure.getAttribute("data-pumeka-image");
    if (!isValidLessonImagePath(path)) { figure.remove(); return; }
    const img = figure.querySelector("img");
    if (!img) { figure.remove(); return; }
    img.removeAttribute("src");
    img.removeAttribute("srcset");
    img.setAttribute("data-pumeka-image-src", path);
    img.setAttribute("loading", "lazy");
    img.setAttribute("decoding", "async");
    const alt = img.getAttribute("alt") || "";
    img.setAttribute("alt", alt.slice(0, 300));
    const widthValue = figure.getAttribute("data-image-width") ||
      figure.style.getPropertyValue("--image-width") || "";
    const allowedWidths = ["25%", "50%", "75%", "100%"];
    const width = allowedWidths.includes(widthValue.trim()) ? widthValue.trim() : "100%";
    const alignmentValue = figure.getAttribute("data-image-alignment") || "";
    const allowedAlignments = ["left", "center", "right"];
    const alignment = allowedAlignments.includes(alignmentValue) ? alignmentValue : "center";
    figure.className = `lesson-figure align-${alignment}`;
    figure.setAttribute("data-pumeka-image", path);
    figure.setAttribute("data-image-width", width);
    figure.setAttribute("data-image-alignment", alignment);
    const caption = figure.querySelector("figcaption");
    if (caption) caption.textContent = (caption.textContent || "").slice(0, 500);
  });

  doc.querySelectorAll("img").forEach(img => {
    if (!img.closest("figure[data-pumeka-image]")) img.remove();
  });

  doc.querySelectorAll("table").forEach(table => {
    const wrapper = doc.createElement("div");
    wrapper.className = "lesson-table-scroll";
    table.parentNode.insertBefore(wrapper, table);
    wrapper.appendChild(table);
  });

  return doc.body.innerHTML;
}

async function loadLessonImages() {
  if (!lessonContent) return;
  const figures = Array.from(lessonContent.querySelectorAll("figure[data-pumeka-image]"));
  if (!figures.length) return;

  await Promise.all(
    figures.map(async figure => {
      const path = figure.getAttribute("data-pumeka-image");
      const img = figure.querySelector("img");
      if (!img || !isValidLessonImagePath(path)) { figure.remove(); return; }
      img.alt = img.alt || "Lesson illustration";
      const { data, error } = await supabase.storage
        .from(IMAGE_BUCKET)
        .createSignedUrl(path, IMAGE_URL_EXPIRY);
      if (error || !data?.signedUrl) {
        console.error("Lesson image loading error:", error);
        img.remove();
        const caption = figure.querySelector("figcaption");
        if (caption) {
          caption.textContent = caption.textContent
            ? `${caption.textContent} (Image unavailable)`
            : "Image unavailable";
        } else {
          figure.remove();
        }
        return;
      }
      img.src = data.signedUrl;
      img.addEventListener("error", () => {
        console.error("Could not display lesson image:", path);
        img.remove();
      }, { once: true });
    })
  );
}

function applyLessonImageStyles() {
  if (!lessonContent) return;
  if (!document.getElementById("pumekaLessonImageStyles")) {
    const style = document.createElement("style");
    style.id = "pumekaLessonImageStyles";
    style.textContent = `
      #lessonContent .lesson-figure {
        display: flex; flex-direction: column; max-width: 100%;
        margin-top: 1.5rem; margin-bottom: 1.5rem; gap: 0.5rem;
      }
      #lessonContent .lesson-figure img {
        display: block; width: 100%; max-width: 100%; height: auto;
        object-fit: contain; border-radius: 10px;
      }
      #lessonContent .lesson-figure[data-image-width="25%"] { width: 25%; }
      #lessonContent .lesson-figure[data-image-width="50%"] { width: 50%; }
      #lessonContent .lesson-figure[data-image-width="75%"] { width: 75%; }
      #lessonContent .lesson-figure[data-image-width="100%"] { width: 100%; }
      #lessonContent .lesson-figure.align-left { margin-left: 0; margin-right: auto; }
      #lessonContent .lesson-figure.align-center { margin-left: auto; margin-right: auto; }
      #lessonContent .lesson-figure.align-right { margin-left: auto; margin-right: 0; }
      #lessonContent .lesson-figure figcaption {
        font-size: 0.9rem; opacity: 0.75; line-height: 1.5; text-align: inherit;
      }
      @media (max-width: 600px) {
        #lessonContent .lesson-figure[data-image-width="25%"],
        #lessonContent .lesson-figure[data-image-width="50%"],
        #lessonContent .lesson-figure[data-image-width="75%"] { width: 100%; }
      }
    `;
    document.head.appendChild(style);
  }
}

function applyFontScale(scale) {
  if (!lessonContent) return;
  lessonContent.classList.remove("font-scale-large", "font-scale-xlarge");
  if (scale === "large") lessonContent.classList.add("font-scale-large");
  else if (scale === "xlarge") lessonContent.classList.add("font-scale-xlarge");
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

  /* STEP 3: auto-complete when scrolled to 95%+ */
  if (
    pct >= 95 &&
    currentLessonContext.pageId &&
    !currentLessonContext.completed &&
    !currentLessonContext.autoTriggered
  ) {
    currentLessonContext.autoTriggered = true;
    markLessonComplete("auto-scroll");
  }
}

window.addEventListener("scroll", updateReadingProgress, { passive: true });
window.addEventListener("resize", updateReadingProgress);

function buildTableOfContents() {
  if (!lessonContent) return [];
  const headings = Array.from(lessonContent.querySelectorAll("h2, h3"));
  const items = [];

  headings.forEach((heading, index) => {
    const id = `lesson-section-${index + 1}`;
    heading.id = id;
    const text = (heading.textContent || "").trim();
    if (!text) return;
    items.push({ id, text, level: heading.tagName.toLowerCase() === "h2" ? 2 : 3 });
  });

  if (items.length === 0) {
    if (inlineTocDetails) inlineTocDetails.hidden = true;
    if (sidebarTocCard) sidebarTocCard.hidden = true;
    return items;
  }

  const html = items
    .map(item =>
      `<li style="margin-left:${item.level === 3 ? "1rem" : "0"}">
        <a href="#${item.id}">${escapeHTML(item.text)}</a>
      </li>`)
    .join("");

  if (inlineTocList) inlineTocList.innerHTML = html;
  if (inlineTocDetails) inlineTocDetails.hidden = false;
  if (sidebarTocList) sidebarTocList.innerHTML = html;
  if (sidebarTocCard) sidebarTocCard.hidden = false;
  return items;
}

function updateReadingMeta() {
  if (!lessonContent || !lessonReadTime) return;
  const text = (lessonContent.textContent || "").trim();
  const words = text ? text.split(/\s+/).length : 0;
  const minutes = Math.max(1, Math.ceil(words / 180));
  lessonReadTime.textContent =
    `${minutes} min read · ${words.toLocaleString("en-UG")} words`;
}

function renderLessonNavigation(course, allPages, currentSlug) {
  const baseUrl = slug =>
    `/education/course-page.html?course=${encodeURIComponent(course.course_code)}&slug=${encodeURIComponent(slug)}`;

  if (lessonListEl) {
    if (!allPages || allPages.length === 0) {
      lessonListEl.innerHTML = `<p class="lesson-sidebar-empty">No other lessons yet.</p>`;
    } else {
      lessonListEl.innerHTML = allPages.map(page => {
        const isCurrent = page.slug === currentSlug;
        const subBits = [];
        if (page.unit) subBits.push(page.unit);
        if (page.topic) subBits.push(page.topic);
        return `
          <a href="${baseUrl(page.slug)}" class="sidebar-lesson-item${isCurrent ? " current" : ""}">
            <span class="lesson-item-title">${escapeHTML(page.title)}</span>
            ${subBits.length ? `<span class="lesson-item-sub">${escapeHTML(subBits.join(" · "))}</span>` : ""}
          </a>`;
      }).join("");
    }
  }

  const currentIndex = allPages.findIndex(page => page.slug === currentSlug);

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

/* ============================================================
   STEP 3: LESSON COMPLETION TRACKING
   ============================================================ */

function injectCompleteButtonStyles() {
  if (document.getElementById("pumekaCompleteBtnStyles")) return;
  const style = document.createElement("style");
  style.id = "pumekaCompleteBtnStyles";
  style.textContent = `
    #markCompleteBtn {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 100%;
      padding: 1rem 1.5rem;
      margin: 1.75rem 0 1rem;
      font-family: inherit;
      font-size: 1rem;
      font-weight: 600;
      letter-spacing: .01em;
      border: none;
      border-radius: 12px;
      cursor: pointer;
      background: #101114;
      color: #ffffff;
      transition: background .18s, transform .15s, box-shadow .18s;
    }
    #markCompleteBtn:hover:not(:disabled) {
      background: #191b20;
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba(16,17,20,.18);
    }
    #markCompleteBtn:active:not(:disabled) {
      transform: scale(.98);
    }
    #markCompleteBtn:disabled {
      cursor: default;
      opacity: 1;
    }
    #markCompleteBtn.lesson-complete-btn-done {
      background: #edf7e0;
      color: #3b6d1f;
    }
  `;
  document.head.appendChild(style);
}

function createCompleteButton() {
  if (document.getElementById("markCompleteBtn")) return;

  const article = document.getElementById("lessonArticle");
  if (!article) return;

  const bottomNav = article.querySelector(".lesson-bottom-nav");
  if (!bottomNav || !bottomNav.parentNode) return;

  const btn = document.createElement("button");
  btn.id = "markCompleteBtn";
  btn.type = "button";
  btn.textContent = "Mark as Complete";
  btn.addEventListener("click", () => markLessonComplete("manual"));

  bottomNav.parentNode.insertBefore(btn, bottomNav);
  updateCompleteButtonState();
}

function updateCompleteButtonState() {
  const btn = document.getElementById("markCompleteBtn");
  if (!btn) return;

  if (currentLessonContext.completed) {
    btn.textContent = "✓ Lesson Completed";
    btn.disabled = true;
    btn.classList.add("lesson-complete-btn-done");
  } else {
    btn.textContent = "Mark as Complete";
    btn.disabled = false;
    btn.classList.remove("lesson-complete-btn-done");
  }
}

async function checkExistingCompletion() {
  if (!currentLessonContext.userId || !currentLessonContext.pageId) return false;

  try {
    const { data, error } = await supabase
      .from("study_activity")
      .select("id")
      .eq("student_id", currentLessonContext.userId)
      .eq("page_id", currentLessonContext.pageId)
      .eq("activity_type", "lesson_complete")
      .limit(1);

    if (error) {
      console.warn("[Pumeka] completion check error:", error);
      return false;
    }
    return Array.isArray(data) && data.length > 0;
  } catch (e) {
    console.warn("[Pumeka] completion check exception:", e);
    return false;
  }
}

async function markLessonComplete(source) {
  if (currentLessonContext.completed) return;
  if (!currentLessonContext.userId || !currentLessonContext.pageId) return;

  try {
    const today = new Date().toISOString().slice(0, 10);

    const { error } = await supabase.from("study_activity").insert({
      student_id: currentLessonContext.userId,
      activity_date: today,
      activity_type: "lesson_complete",
      page_id: currentLessonContext.pageId,
      course_id: currentLessonContext.courseId
    });

    /* 23505 = unique_violation (already logged today) — that's fine, it IS complete */
    if (error && error.code !== "23505") {
      console.warn("[Pumeka] lesson complete insert error:", error);
      return;
    }

    currentLessonContext.completed = true;
    updateCompleteButtonState();
    console.log("[Pumeka] lesson marked complete:", currentLessonContext.pageId, "via", source);
  } catch (e) {
    console.warn("[Pumeka] lesson complete exception:", e);
  }
}

async function initCompletionTracking(page, course, user) {
  if (!page?.id || !course?.id || !user?.id) return;

  currentLessonContext.pageId = page.id;
  currentLessonContext.courseId = course.id;
  currentLessonContext.userId = user.id;
  currentLessonContext.completed = false;
  currentLessonContext.autoTriggered = false;

  injectCompleteButtonStyles();
  createCompleteButton();

  const alreadyDone = await checkExistingCompletion();
  if (alreadyDone) {
    currentLessonContext.completed = true;
    updateCompleteButtonState();
  }
}

/* ============================================================
   LOAD LESSON
   ============================================================ */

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

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

  if (sessionError || !sessionData.session) {
    window.location.replace("/education/login.html");
    return;
  }

  // 1. Find the course.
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
  if (!course) { showError("Course not found."); return; }

  // 2. Load requested lesson.
  const { data: page, error: pageError } = await supabase
    .from("course_pages")
    .select("id, title, subtitle, academic_year, semester, unit, topic, content_html, updated_at, is_published")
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

  // 3. Load published lessons for navigation.
  const { data: allPages, error: listError } = await supabase
    .from("course_pages")
    .select("id, slug, title, unit, topic, display_order, created_at")
    .eq("course_id", course.id)
    .eq("is_published", true)
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (listError) console.error("Lesson list error:", listError);
  const orderedPages = allPages || [];

  // 4. Render header and metadata.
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
        day: "numeric", month: "short", year: "numeric"
      })}`
    );
  }

  lessonMeta.innerHTML = metaParts
    .map(part => `<span>${escapeHTML(part)}</span>`)
    .join("");

  // 5. Sanitize and insert lesson HTML.
  lessonContent.innerHTML = sanitizeLessonHTML(page.content_html);

  // 6. Apply image styles and load private images.
  applyLessonImageStyles();
  await loadLessonImages();

  // 7. Enhance content.
  buildTableOfContents();
  updateReadingMeta();
  renderLessonNavigation(course, orderedPages, slug);

  document.title = `${page.title || "Lesson"} | ${course.course_name} | Pumeka Education`;

  showOnlySection("reader");
  updateReadingProgress();

  window.scrollTo({ top: 0, behavior: "instant" });

  // STEP 3: init completion tracking (renders button + checks existing)
  try {
    await initCompletionTracking(page, course, sessionData.session.user);
  } catch (e) {
    console.error("[Pumeka] initCompletionTracking error:", e);
  }

  // 8. Interactive quizzes.
  if (lessonContent.querySelector("[data-pumeka-quiz]")) {
    try {
      const { initQuizzes } = await import("/education/quizzes/quiz-engine.js");
      initQuizzes(lessonContent);
    } catch (quizError) {
      console.error("Quiz could not load:", quizError);
    }
  }
}

// Controls.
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

printLessonBtn?.addEventListener("click", () => { window.print(); });

toggleMobileNavBtn?.addEventListener("click", () => {
  if (!lessonSidebar) return;
  const isOpen = lessonSidebar.classList.toggle("sidebar-open");
  if (isOpen) lessonSidebar.scrollIntoView({ behavior: "smooth", block: "start" });
});

logoutButton?.addEventListener("click", async () => {
  logoutButton.disabled = true;
  logoutButton.textContent = "Logging out...";
  await supabase.auth.signOut();
  window.location.replace("/education/login.html");
});

loadLessonPage();
