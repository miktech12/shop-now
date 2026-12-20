import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Convert Ugandan phone numbers into international format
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

// Create the internal email used by Supabase Auth
function phoneToEmail(phone) {
  return phone.replace("+", "") + "@students.pumeka.com";
}

// STUDENT REGISTRATION
const registerForm = document.getElementById("registerForm");

if (registerForm) {
  registerForm.addEventListener("submit", async (event) => {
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
            phone: phone,
            password: password
          }
        }
      );

      if (error) {
        throw new Error(error.message || "Registration failed.");
      }

      if (!data || !data.success) {
        throw new Error(data?.error || "Could not create your account.");
      }

      message.textContent =
        "Account created successfully. You can now log in.";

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
  loginForm.addEventListener("submit", async (event) => {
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
        email: email,
        password: password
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
    return;
  }

  dashboardName.textContent = profile.full_name;

  const phoneElement = document.getElementById("studentPhone");

  if (phoneElement) {
    phoneElement.textContent = profile.phone;
  }
}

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
