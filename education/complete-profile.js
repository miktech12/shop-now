import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY =
  "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const form = document.getElementById("completeProfileForm");
const messageEl = document.getElementById("authMessage");
const googleEmailEl = document.getElementById("googleEmail");
const submitButton = document.getElementById("completeProfileButton");
const logoutLink = document.getElementById("logoutLink");

function showMessage(text, type = "error") {
  if (!messageEl) return;
  messageEl.textContent = text;
  messageEl.className = "auth-message " + type;
}

async function getServerError(error) {
  let serverMessage = "";

  try {
    if (error?.context instanceof Response) {
      const res = error.context.clone();
      const result = await res.json();
      serverMessage = result.error || "";
    }
  } catch (readErr) {
    console.error("Error reading server response:", readErr);
  }

  return (
    serverMessage ||
    error?.message ||
    "Could not complete your profile."
  );
}

async function init() {
  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();

  if (sessionError || !sessionData.session) {
    window.location.replace("/education/login.html");
    return;
  }

  const user = sessionData.session.user;

  if (googleEmailEl) {
    googleEmailEl.textContent = user.email || "Unknown email";
  }

  // If the profile already exists, no need to stay on this page.
  const { data: existingProfile, error: existingError } = await supabase
    .from("student_profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();

  if (!existingError && existingProfile) {
    window.location.replace("/education/dashboard.html");
  }
}

form?.addEventListener("submit", async event => {
  event.preventDefault();

  const fullName = document.getElementById("fullName").value.trim();
  const phone = document.getElementById("phone").value.trim();
  const password = document.getElementById("password").value;
  const confirmPassword =
    document.getElementById("confirmPassword").value;

  if (fullName.length < 2) {
    showMessage("Please enter your full name.", "error");
    return;
  }

  if (!phone) {
    showMessage("Please enter your phone number.", "error");
    return;
  }

  if (password.length < 8) {
    showMessage(
      "Password must contain at least 8 characters.",
      "error"
    );
    return;
  }

  if (password !== confirmPassword) {
    showMessage("Passwords do not match.", "error");
    return;
  }

  try {
    submitButton.disabled = true;
    submitButton.textContent = "Saving...";
    showMessage("");

    const { data, error } = await supabase.functions.invoke(
      "complete-google-profile",
      {
        method: "POST",
        body: {
          full_name: fullName,
          phone,
          password
        }
      }
    );

    if (error) {
      throw new Error(await getServerError(error));
    }

    if (!data?.success) {
      throw new Error(
        data?.error || "Could not complete your profile."
      );
    }

    showMessage(
      "Account ready. Redirecting to your dashboard...",
      "success"
    );

    setTimeout(() => {
      window.location.replace("/education/dashboard.html");
    }, 1200);

  } catch (error) {
    console.error("Complete profile error:", error);
    showMessage(
      error.message || "Could not complete your profile.",
      "error"
    );

  } finally {
    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = "Save and Continue";
    }
  }
});

logoutLink?.addEventListener("click", async event => {
  event.preventDefault();
  await supabase.auth.signOut();
  window.location.replace("/education/login.html");
});

init();
