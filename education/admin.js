import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";

const SUPABASE_ANON_KEY =
  "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);

// Dashboard elements
const message = document.getElementById("adminMessage");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");

// Prevent HTML injection
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

// Format Ugandan currency
function formatUGX(amount) {
  return "UGX " + Number(amount || 0).toLocaleString("en-UG");
}

// Format dates
function formatDate(date) {
  if (!date) return "--";

  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "--";
  }

  return parsedDate.toLocaleDateString("en-UG", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

// Update dashboard message
function showMessage(text, type = "") {
  if (!message) return;

  message.textContent = text;
  message.className = "admin-message " + type;
}

// Read detailed server errors
async function getServerError(error) {
  let serverMessage = "";
  let serverDetails = "";

  try {
    if (error?.context instanceof Response) {
      const response = error.context.clone();

      const result = await response.json();

      serverMessage = result.error || "";

      if (result.details) {
        serverDetails =
          typeof result.details === "string"
            ? result.details
            : JSON.stringify(result.details);
      }
    }
  } catch (readError) {
    console.error("Error reading server response:", readError);
  }

  console.error("Server error:", {
    message: error?.message,
    serverMessage,
    serverDetails
  });

  if (serverDetails) {
    return serverMessage + " | Database details: " + serverDetails;
  }

  return serverMessage || error?.message ||
    "Could not access administrator dashboard.";
}

// Load administrator dashboard
async function loadAdminDashboard() {
  if (!refreshButton) {
    console.error("Refresh button not found.");
    return;
  }

  try {
    refreshButton.disabled = true;
    refreshButton.textContent = "Loading...";

    showMessage("Verifying administrator access...");

    // Check login session
    const {
      data: sessionData,
      error: sessionError
    } = await supabase.auth.getSession();

    if (sessionError || !sessionData.session) {
      window.location.href = "/education/login.html";
      return;
    }

    // Call secure administrator Edge Function
    const {
      data,
      error
    } = await supabase.functions.invoke(
      "admin-dashboard",
      {
        method: "POST"
      }
    );

    // Handle server errors
    if (error) {
      const serverError = await getServerError(error);
      throw new Error(serverError);
    }

    // Handle unsuccessful responses
    if (!data || !data.success) {
      const details = data?.details
        ? JSON.stringify(data.details)
        : "";

      throw new Error(
        (data?.error || "Administrator access denied.") +
        (details ? " | Details: " + details : "")
      );
    }

    // Retrieve dashboard records
    const students = data.students || [];
    const subscriptions = data.subscriptions || [];
    const payments = data.payments || [];

    // Update statistics
    document.getElementById("totalStudents").textContent =
      students.length;

    document.getElementById("totalSubscriptions").textContent =
      subscriptions.length;

    document.getElementById("activeSubscriptions").textContent =
      subscriptions.filter(
        item => item.status === "active"
      ).length;

    document.getElementById("pendingPayments").textContent =
      payments.filter(
        item => item.status === "pending"
      ).length;

    // Display students
    const studentsTable =
      document.getElementById("studentsTable");

    if (studentsTable) {
      if (students.length === 0) {
        studentsTable.innerHTML = `
          <tr>
            <td colspan="3">No students registered yet.</td>
          </tr>
        `;
      } else {
        studentsTable.innerHTML = students.slice(0, 10).map(student => `
          <tr>
            <td>${escapeHTML(student.full_name)}</td>
            <td>${escapeHTML(student.phone)}</td>
            <td>${formatDate(student.created_at)}</td>
          </tr>
        `).join("");
      }
    }

    // Display payments
    const paymentsTable =
      document.getElementById("paymentsTable");

    if (paymentsTable) {
      if (payments.length === 0) {
        paymentsTable.innerHTML = `
          <tr>
            <td colspan="4">No payment records yet.</td>
          </tr>
        `;
      } else {
        paymentsTable.innerHTML = payments.slice(0, 10).map(payment => `
          <tr>
            <td>${formatUGX(payment.amount_ugx)}</td>
            <td>${escapeHTML(payment.payment_provider)}</td>
            <td>${escapeHTML(payment.transaction_reference || "Not provided")}</td>
            <td>${escapeHTML(payment.status)}</td>
          </tr>
        `).join("");
      }
    }

    // Display subscriptions
    const subscriptionsTable =
      document.getElementById("subscriptionsTable");

    if (subscriptionsTable) {
      if (subscriptions.length === 0) {
        subscriptionsTable.innerHTML = `
          <tr>
            <td colspan="4">No subscriptions yet.</td>
          </tr>
        `;
      } else {
        subscriptionsTable.innerHTML =
          subscriptions.slice(0, 10).map(subscription => `
            <tr>
              <td>${escapeHTML(subscription.student_id)}</td>
              <td>${escapeHTML(subscription.course_id)}</td>
              <td>${escapeHTML(subscription.plan_id)}</td>
              <td>${escapeHTML(subscription.status)}</td>
            </tr>
          `).join("");
      }
    }

    // Successful dashboard load
    showMessage(
      "Administrator access verified. Dashboard data loaded successfully.",
      "success"
    );

  } catch (error) {
    console.error("Admin dashboard error:", error);

    showMessage(
      error.message || "Something went wrong while loading the dashboard.",
      "error"
    );

  } finally {
    refreshButton.disabled = false;
    refreshButton.textContent = "Refresh Data";
  }
}

// Refresh dashboard
refreshButton?.addEventListener(
  "click",
  loadAdminDashboard
);

// Administrator logout
logoutButton?.addEventListener("click", async () => {
  logoutButton.disabled = true;
  logoutButton.textContent = "Logging out...";

  const { error } = await supabase.auth.signOut();

  if (error) {
    console.error("Logout error:", error);
  }

  window.location.href = "/education/login.html";
});

// Start dashboard
loadAdminDashboard();
