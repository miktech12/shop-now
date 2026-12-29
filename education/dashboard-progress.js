import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const TIME_ZONE = "Africa/Kampala";
const STORAGE_BUCKET = "learning-materials";
const SIGNED_LINK_SECONDS = 300;
const HISTORY_DAYS = 365;

const streakCount = document.getElementById("streakCount");
const streakDays = document.getElementById("streakDays");
const examCountdown = document.getElementById("examCountdown");
const examName = document.getElementById("examName");
const continueEmpty = document.getElementById("continueEmpty");
const continueTitle = document.getElementById("continueTitle");
const continueMeta = document.getElementById("continueMeta");
const continueButton = document.getElementById("continueButton");
const libraryResourceList = document.getElementById("libraryResourceList");

let currentStudentId = null;
let lastResource = null;

// ======================================
// DATE HELPERS (Uganda time, YYYY-MM-DD)
// ======================================

function todayKey() {
  return new Date().toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

function shiftDay(dateKey, days) {
  const date = new Date(dateKey + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function daysBetween(fromKey, toKey) {
  const from = new Date(fromKey + "T00:00:00Z");
  const to = new Date(toKey + "T00:00:00Z");
  return Math.round((to - from) / 86400000);
}

function formatDate(dateKey) {
  return new Date(dateKey + "T00:00:00Z").toLocaleDateString("en-UG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  });
}

function isActiveNow(subscription) {
  const now = Date.now();
  if (subscription.starts_at && new Date(subscription.starts_at).getTime() > now) return false;
  if (subscription.ends_at && new Date(subscription.ends_at).getTime() <= now) return false;
  return true;
}

// ======================================
// STUDY STREAK
// ======================================

async function loadStudyDays(studentId) {
  const since = shiftDay(todayKey(), -HISTORY_DAYS);

  const { data, error } = await supabase
    .from("student_study_activity")
    .select("activity_date")
    .eq("student_id", studentId)
    .gte("activity_date", since);

  if (error) {
    console.error("Study activity load error:", error);
    return new Set();
  }

  return new Set((data || []).map(row => row.activity_date));
}

function calculateStreak(studiedDays, today) {
  // If today isn't studied yet, the streak still counts from yesterday
  let day = studiedDays.has(today) ? today : shiftDay(today, -1);
  let count = 0;

  while (studiedDays.has(day)) {
    count++;
    day = shiftDay(day, -1);
  }

  return count;
}

function renderStreak(studiedDays) {
  const today = todayKey();
  streakCount.textContent = String(calculateStreak(studiedDays, today));

  streakDays.innerHTML = "";

  for (let offset = 6; offset >= 0; offset--) {
    const key = shiftDay(today, -offset);
    const dot = document.createElement("span");
    dot.className = "streak-day";

    if (studiedDays.has(key)) dot.classList.add("done");
    if (offset === 0) dot.classList.add("today");

    streakDays.appendChild(dot);
  }
}

// ======================================
// CONTINUE LEARNING
// ======================================

async function loadContinue(studentId) {
  const { data, error } = await supabase
    .from("student_study_activity")
    .select(`
      opened_at,
      learning_resources(id, title, subject_name, unit, topic, storage_path)
    `)
    .eq("student_id", studentId)
    .order("opened_at", { ascending: false })
    .limit(1);

  if (error) {
    console.error("Continue load error:", error);
    return null;
  }

  const resource = data?.[0]?.learning_resources;
  return resource?.storage_path ? resource : null;
}

function renderContinue(resource) {
  lastResource = resource;

  if (!resource) {
    continueEmpty.hidden = false;
    continueTitle.hidden = true;
    continueMeta.hidden = true;
    continueButton.hidden = true;
    return;
  }

  continueTitle.textContent = resource.title;

  const details = [resource.subject_name, resource.unit, resource.topic]
    .filter(Boolean)
    .join(" · ");
  continueMeta.textContent = details || "Pick up where you stopped.";

  continueEmpty.hidden = true;
  continueTitle.hidden = false;
  continueMeta.hidden = false;
  continueButton.hidden = false;
}

continueButton.addEventListener("click", async () => {
  if (!lastResource) return;

  const resource = lastResource;

  // Open the window straight away so mobile browsers allow it
  const newWindow = window.open("about:blank", "_blank");
  if (!newWindow) {
    alert("Please allow pop-ups to open learning materials.");
    return;
  }

  const originalText = continueButton.textContent;
  continueButton.disabled = true;
  continueButton.textContent = "Opening...";

  try {
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKET)
      .createSignedUrl(resource.storage_path, SIGNED_LINK_SECONDS);

    if (error || !data?.signedUrl) {
      throw new Error(error?.message || "Could not create a secure link.");
    }

    newWindow.location.href = data.signedUrl;
    recordStudyActivity(resource.id);

  } catch (error) {
    console.error("Continue error:", error);
    newWindow.close();
    alert(error.message || "Could not open this resource. Please try again.");
  } finally {
    continueButton.disabled = false;
    continueButton.textContent = originalText;
  }
});

// ======================================
// EXAM COUNTDOWN
// ======================================

async function loadExamCountdown(studentId) {
  const { data: subscriptions, error: subError } = await supabase
    .from("student_subscriptions")
    .select("course_id, uace_combination_id, status, starts_at, ends_at")
    .eq("student_id", studentId)
    .eq("status", "active");

  if (subError) {
    console.error("Subscription load error:", subError);
    return { hasSubscription: false, exam: null };
  }

  const active = (subscriptions || []).filter(isActiveNow);
  if (!active.length) return { hasSubscription: false, exam: null };

  // Work out which exam categories this student belongs to
  const categoryCodes = new Set();

  if (active.some(sub => sub.uace_combination_id)) {
    categoryCodes.add("uace");
  }

  const courseIds = [...new Set(active.map(sub => sub.course_id).filter(Boolean))];

  if (courseIds.length) {
    const { data: courses } = await supabase
      .from("medical_courses")
      .select("id, category_id")
      .in("id", courseIds);

    const categoryIds = [...new Set((courses || []).map(course => course.category_id).filter(Boolean))];

    if (categoryIds.length) {
      const { data: categories } = await supabase
        .from("education_categories")
        .select("id, code")
        .in("id", categoryIds);

      (categories || []).forEach(category => categoryCodes.add(category.code));
    }
  }

  if (!categoryCodes.size) return { hasSubscription: true, exam: null };

  const { data: exams, error: examError } = await supabase
    .from("exam_dates")
    .select("exam_name, exam_date")
    .in("category_code", [...categoryCodes])
    .gte("exam_date", todayKey())
    .order("exam_date", { ascending: true })
    .limit(1);

  if (examError) {
    console.error("Exam dates load error:", examError);
    return { hasSubscription: true, exam: null };
  }

  return { hasSubscription: true, exam: exams?.[0] || null };
}

function renderExam({ hasSubscription, exam }) {
  if (!hasSubscription) {
    examCountdown.textContent = "--";
    examName.textContent = "Subscribe to see your exam date";
    return;
  }

  if (!exam) {
    examCountdown.textContent = "--";
    examName.textContent = "No upcoming exam date yet";
    return;
  }

  const days = daysBetween(todayKey(), exam.exam_date);

  if (days === 0) {
    examCountdown.textContent = "Today";
  } else if (days === 1) {
    examCountdown.textContent = "1 day";
  } else {
    examCountdown.textContent = `${days} days`;
  }

  examName.textContent = `${exam.exam_name} · ${formatDate(exam.exam_date)}`;
}

// ======================================
// RECORDING STUDY ACTIVITY
// ======================================

async function recordStudyActivity(resourceId) {
  if (!currentStudentId) {
    alert("Study activity not saved: the page has not loaded your login yet. Please reload the page.");
    return;
  }

  if (!resourceId) {
    alert("Study activity not saved: this resource has no ID.");
    return;
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

  if (sessionError || !sessionData?.session) {
    alert("Study activity not saved: this page lost your login session. Please reload the page.");
    return;
  }

  const { error } = await supabase
    .from("student_study_activity")
    .insert({ student_id: currentStudentId, resource_id: resourceId });

  if (error) {
    console.error("Could not record study activity:", error);
    alert(`Study activity not saved: ${error.message} (code ${error.code || "none"})`);
    return;
  }

  await refreshProgress();
}

// Listen for Open and Download clicks in the Learning Resources list
if (libraryResourceList) {
  libraryResourceList.addEventListener("click", event => {
    const button = event.target.closest("[data-resource-action]");
    if (!button) return;
    recordStudyActivity(button.dataset.resourceId);
  });
}

// ======================================
// START
// ======================================

async function refreshProgress() {
  if (!currentStudentId) return;

  const [studiedDays, resource, examInfo] = await Promise.all([
    loadStudyDays(currentStudentId),
    loadContinue(currentStudentId),
    loadExamCountdown(currentStudentId)
  ]);

  renderStreak(studiedDays);
  renderContinue(resource);
  renderExam(examInfo);
}

async function init() {
  const { data: sessionData } = await supabase.auth.getSession();
  const user = sessionData?.session?.user;

  // education-auth.js sends students without a session back to the login page
  if (!user) return;

  currentStudentId = user.id;
  await refreshProgress();
}

init();
