import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY =
  "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Dashboard elements
const message = document.getElementById("adminMessage");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");
const paymentsTable = document.getElementById("paymentsTable");

// Prevent HTML injection
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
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

    // Display payments and verification actions
    if (paymentsTable) {
      if (payments.length === 0) {
        paymentsTable.innerHTML = `
          <tr>
            <td colspan="5">No payment records yet.</td>
          </tr>
        `;
      } else {
        paymentsTable.innerHTML = payments.slice(0, 10).map(payment => {
          const isPending = payment.status === "pending";

          const actions = isPending
            ? `
                <div class="payment-actions">
                  <button
                    type="button"
                    class="payment-action-btn approve"
                    data-payment-id="${escapeHTML(payment.id)}"
                    data-action="approve">
                    Approve
                  </button>

                  <button
                    type="button"
                    class="payment-action-btn reject"
                    data-payment-id="${escapeHTML(payment.id)}"
                    data-action="reject">
                    Reject
                  </button>
                </div>
              `
            : escapeHTML(payment.status);

          return `
            <tr>
              <td>${formatUGX(payment.amount_ugx)}</td>
              <td>${escapeHTML(payment.payment_provider)}</td>
              <td>${escapeHTML(payment.transaction_reference || "Not provided")}</td>
              <td>${escapeHTML(payment.status)}</td>
              <td>${actions}</td>
            </tr>
          `;
        }).join("");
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

// Process payment approval or rejection
async function processPayment(paymentId, action, button) {
  if (!paymentId || !["approve", "reject"].includes(action)) {
    return;
  }

  const confirmed = window.confirm(
    action === "approve"
      ? "Have you confirmed that this payment was received? Approve this payment?"
      : "Are you sure you want to reject this payment?"
  );

  if (!confirmed) return;

  try {
    button.disabled = true;
    button.textContent = "Processing...";

    showMessage(
      action === "approve"
        ? "Processing payment approval..."
        : "Processing payment rejection..."
    );

    const { data, error } = await supabase.functions.invoke(
      "admin-process-payment",
      {
        method: "POST",
        body: {
          payment_id: paymentId,
          action: action
        }
      }
    );

    if (error) {
      throw new Error(await getServerError(error));
    }

    if (!data || !data.success) {
      throw new Error(
        data?.error || "Payment processing failed."
      );
    }

    showMessage(
      data.message || "Payment processed successfully.",
      "success"
    );

    // Reload dashboard records
    await loadAdminDashboard();

  } catch (error) {
    console.error("Payment processing error:", error);

    showMessage(
      error.message || "Could not process this payment.",
      "error"
    );

    button.disabled = false;
    button.textContent =
      action === "approve" ? "Approve" : "Reject";
  }
}

// Handle payment buttons
paymentsTable?.addEventListener("click", event => {
  const button = event.target.closest("[data-payment-id]");

  if (!button || !paymentsTable.contains(button)) return;

  const paymentId = button.dataset.paymentId;
  const action = button.dataset.action;

  processPayment(paymentId, action, button);
});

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
