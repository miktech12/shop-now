
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// PHONE NUMBER FUNCTIONS

function normalizePhone(phone) {
  let mobile = phone.trim().replace(/[\s()-]/g, "");

  if (/^0[0-9]{9}$/.test(mobile)) {
    mobile = "+256" + mobile.slice(1);
  } else if (/^256[0-9]{9}$/.test(mobile)) {
    mobile = "+" + mobile;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(mobile)) {
    throw new Error("Enter a valid phone number.");
  }

  return mobile;
}

function phoneToEmail(phone) {
  return phone.replace("+", "") + "@students.pumeka.com";
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function formatUGX(amount) {
  return "UGX " + Number(amount).toLocaleString("en-UG");
}

// STUDENT REGISTRATION

const registerForm = document.getElementById("registerForm");

if (registerForm) {
  registerForm.addEventListener("submit", async event => {
    event.preventDefault();

    const button = registerForm.querySelector("button[type='submit']");
    const message = document.getElementById("authMessage");

    const fullName = document.getElementById("fullName").value.trim();
    const phoneInput = document.getElementById("phone").value;
    const password = document.getElementById("password").value;

    try {
      const phone = normalizePhone(phoneInput);

      if (fullName.length < 2) {
        throw new Error("Please enter your full name.");
      }

      if (password.length < 8) {
        throw new Error("Password must contain at least 8 characters.");
      }

      button.disabled = true;
      button.textContent = "Creating account...";
      message.textContent = "";

      const { data, error } = await supabase.functions.invoke(
        "register-student",
        {
          body: {
            full_name: fullName,
            phone,
            password
          }
        }
      );

      if (error) throw new Error(error.message || "Registration failed.");

      if (!data || !data.success) {
        throw new Error(data?.error || "Could not create your account.");
      }

      message.textContent = "Account created successfully. You can now log in.";
      message.className = "auth-message success";

      registerForm.reset();

      setTimeout(() => {
        window.location.href = "/education/login.html";
      }, 1800);

    } catch (error) {
      message.textContent = error.message;
      message.className = "auth-message error";

    } finally {
      button.disabled = false;
      button.textContent = "Create Account";
    }
  });
}

// STUDENT LOGIN

const loginForm = document.getElementById("loginForm");

if (loginForm) {
  loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const button = loginForm.querySelector("button[type='submit']");
    const message = document.getElementById("authMessage");

    const phoneInput = document.getElementById("phone").value;
    const password = document.getElementById("password").value;

    try {
      const phone = normalizePhone(phoneInput);
      const email = phoneToEmail(phone);

      button.disabled = true;
      button.textContent = "Logging in...";
      message.textContent = "";

      const { error } = await supabase.auth.signInWithPassword({
        email,
        password
      });

      if (error) {
        throw new Error("Incorrect phone number or password.");
      }

      window.location.href = "/education/dashboard.html";

    } catch (error) {
      message.textContent = error.message;
      message.className = "auth-message error";

      button.disabled = false;
      button.textContent = "Login";
    }
  });
}

// STUDENT DASHBOARD

async function loadDashboard() {
  const dashboardName = document.getElementById("studentName");

  if (!dashboardName) return;

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError || !sessionData.session) {
    window.location.href = "/education/login.html";
    return;
  }

  const user = sessionData.session.user;

  const { data: profile, error } = await supabase
    .from("student_profiles")
    .select("full_name, phone, created_at")
    .eq("id", user.id)
    .single();

  if (error || !profile) {
    dashboardName.textContent = "Student";
  } else {
    dashboardName.textContent = profile.full_name;

    const phoneElement = document.getElementById("studentPhone");

    if (phoneElement) {
      phoneElement.textContent = profile.phone;
    }
  }

  await loadMyCourses(user.id);
  await loadCourseCatalogue();
}

// MY COURSES

async function loadMyCourses(studentId) {
  const container = document.getElementById("myCourses");

  if (!container) return;

  const { data, error } = await supabase
    .from("student_subscriptions")
    .select(`
      id,
      status,
      starts_at,
      ends_at,
      medical_courses(course_name),
      subscription_plans(plan_name, price_ugx, duration_days)
    `)
    .eq("student_id", studentId)
    .order("created_at", { ascending: false });

  if (error) {
    container.innerHTML = "<p>Could not load your subscriptions. Please refresh.</p>";
    console.error("Subscription loading error:", error);
    return;
  }

  if (!data || data.length === 0) {
    container.innerHTML = `
      <div class="subscription-item">
        <h3>No subscribed courses yet</h3>
        <p>Choose a medical course below to get started.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = data.map(subscription => {
    const courseName = subscription.medical_courses?.course_name || "Medical course";
    const planName = subscription.subscription_plans?.plan_name || "Subscription";
    const status = subscription.status || "pending";

    let expiry = "";

    if (subscription.ends_at) {
      expiry = new Date(subscription.ends_at).toLocaleDateString("en-UG");
    }

    return `
      <article class="subscription-item">
        <h3>${escapeHTML(courseName)}</h3>
        <p>Plan: ${escapeHTML(planName)}</p>
        <p>Status: ${escapeHTML(status.toUpperCase())}</p>
        ${expiry ? `<p>Expiry date: ${escapeHTML(expiry)}</p>` : ""}
        <span class="subscription-status">
          ${status === "active" ? "Subscription active" : "Access not yet activated"}
        </span>
      </article>
    `;
  }).join("");
}

// COURSE CATALOGUE AND PLAN SELECTION

let availableCourses = [];
let availablePlans = [];
let selectedCourse = null;
let selectedPlan = null;

async function loadCourseCatalogue() {
  const catalogue = document.getElementById("courseCatalogue");

  if (!catalogue) return;

  const { data: courses, error: courseError } = await supabase
    .from("medical_courses")
    .select("id, course_code, course_name, description")
    .eq("is_available", true)
    .order("course_name");

  if (courseError) {
    catalogue.innerHTML = "<p>Could not load courses. Please refresh.</p>";
    console.error(courseError);
    return;
  }

  const { data: plans, error: planError } = await supabase
    .from("subscription_plans")
    .select("id, plan_code, plan_name, price_ugx, duration_days")
    .eq("is_available", true)
    .order("price_ugx");

  if (planError) {
    catalogue.innerHTML = "<p>Could not load subscription plans.</p>";
    console.error(planError);
    return;
  }

  availableCourses = courses || [];
  availablePlans = plans || [];

  if (availableCourses.length === 0) {
    catalogue.innerHTML = "<p>No courses are currently available.</p>";
    return;
  }

  catalogue.innerHTML = availableCourses.map((course, index) => `
    <article class="dashboard-card">
      <div class="dashboard-icon">${String(index + 1).padStart(2, "0")}</div>
      <h3>${escapeHTML(course.course_name)}</h3>
      <p>${escapeHTML(course.description || "Access learning resources and revision materials.")}</p>
      <button
        type="button"
        class="course-select-button"
        data-course-id="${escapeHTML(course.id)}">
        View Subscription
      </button>
    </article>
  `).join("");

  catalogue.querySelectorAll("[data-course-id]").forEach(button => {
    button.addEventListener("click", () => {
      const course = availableCourses.find(
        item => item.id === button.dataset.courseId
      );

      if (course) selectCourse(course);
    });
  });

  renderPlans();
}

// SELECT COURSE

function selectCourse(course) {
  selectedCourse = course;
  selectedPlan = null;

  const section = document.getElementById("subscriptionSection");

  section.hidden = false;

  document.getElementById("selectedCourseName").textContent =
    course.course_name;

  document.getElementById("summaryCourse").textContent =
    course.course_name;

  document.getElementById("summaryPlan").textContent = "None";
  document.getElementById("summaryPrice").textContent = "UGX 0";

  updatePlanButtons();

  section.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

// DISPLAY AVAILABLE PLANS

function renderPlans() {
  const planButtons = document.querySelectorAll(".plan-option");

  planButtons.forEach(button => {
    const plan = availablePlans.find(
      item => item.plan_code === button.dataset.plan
    );

    if (!plan) {
      button.disabled = true;
      button.style.display = "none";
      return;
    }

    button.style.display = "flex";
    button.disabled = false;

    button.querySelector("strong").textContent =
      formatUGX(plan.price_ugx);

    button.querySelector("small").textContent =
      `${plan.duration_days} days of access`;
  });
}

// SELECT SUBSCRIPTION PLAN

function updatePlanButtons() {
  document.querySelectorAll(".plan-option").forEach(button => {
    button.classList.remove("selected");
  });

  const continueButton = document.getElementById("subscriptionContinue");

  if (continueButton) {
    continueButton.disabled = true;
    continueButton.textContent = "Payment setup coming next";
  }
}

document.querySelectorAll(".plan-option").forEach(button => {
  button.addEventListener("click", () => {
    if (!selectedCourse) return;

    const plan = availablePlans.find(
      item => item.plan_code === button.dataset.plan
    );

    if (!plan) return;

    selectedPlan = plan;

    document.querySelectorAll(".plan-option").forEach(item => {
      item.classList.remove("selected");
    });

    button.classList.add("selected");

    document.getElementById("summaryCourse").textContent =
      selectedCourse.course_name;

    document.getElementById("summaryPlan").textContent =
      plan.plan_name;

    document.getElementById("summaryPrice").textContent =
      formatUGX(plan.price_ugx);
  });
});

// START DASHBOARD

loadDashboard();

// STUDENT LOGOUT

const logoutButton = document.getElementById("logoutButton");

if (logoutButton) {
  logoutButton.addEventListener("click", async () => {
    logoutButton.disabled = true;
    logoutButton.textContent = "Logging out...";

    await supabase.auth.signOut();

    window.location.href = "/education/login.html";
  });
}
