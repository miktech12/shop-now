import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY =
  "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const statusTitle = document.getElementById("callbackTitle");
const messageEl = document.getElementById("authMessage");
const logoutLink = document.getElementById("logoutLink");

function showMessage(text, type = "error") {
  if (!messageEl) return;
  messageEl.textContent = text;
  messageEl.className = "auth-message " + type;
}

function getUrlError() {
  const url = new URL(window.location.href);
  const qpError =
    url.searchParams.get("error_description") ||
    url.searchParams.get("error");
  if (qpError) return qpError;

  const hash = window.location.hash.replace(/^#/, "");
  if (hash) {
    const params = new URLSearchParams(hash);
    const hashError =
      params.get("error_description") || params.get("error");
    if (hashError) return hashError;
  }
  return "";
}

async function waitForSession() {
  for (let i = 0; i < 10; i++) {
    const { data, error } = await supabase.auth.getSession();
    if (!error && data?.session) return data.session;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  return null;
}

async function run() {
  try {
    const urlError = getUrlError();
    if (urlError) {
      if (statusTitle) statusTitle.textContent = "Google sign-in failed";
      showMessage(
        decodeURIComponent(urlError.replace(/\+/g, " ")),
        "error"
      );
      return;
    }

    // Support PKCE flow if Supabase returned a ?code parameter
    const code = new URL(window.location.href).searchParams.get("code");
    if (code) {
      try {
        await supabase.auth.exchangeCodeForSession(code);
      } catch (exchangeErr) {
        console.warn("Code exchange attempt:", exchangeErr);
      }
    }

    const session = await waitForSession();

    if (!session) {
      if (statusTitle) statusTitle.textContent = "Google sign-in failed";
      showMessage(
        "Could not establish your Google session. Please try again.",
        "error"
      );
      return;
    }

    // Remove tokens from the URL/history
    window.history.replaceState({}, document.title, window.location.pathname);

    const user = session.user;

    const { data: profile, error: profileError } = await supabase
      .from("student_profiles")
      .select("id")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) {
      console.error("Profile check error:", profileError);
      if (statusTitle) statusTitle.textContent = "Could not verify account";
      showMessage(
        "Could not verify your student profile. Please try again.",
        "error"
      );
      return;
    }

    if (profile) {
      if (statusTitle) statusTitle.textContent = "Welcome back!";
      window.location.replace("/education/dashboard.html");
    } else {
      if (statusTitle) statusTitle.textContent = "Almost done...";
      window.location.replace("/education/complete-profile.html");
    }
  } catch (error) {
    console.error("Auth callback error:", error);
    if (statusTitle) statusTitle.textContent = "Google sign-in failed";
    showMessage(
      "Unexpected error during sign-in. Please try again.",
      "error"
    );
  }
}

logoutLink?.addEventListener("click", async event => {
  event.preventDefault();
  await supabase.auth.signOut();
  window.location.replace("/education/login.html");
});

run();
