import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";

const SUPABASE_ANON_KEY =
"sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const message = document.getElementById("adminMessage");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");

let processingPayment = false;

function escapeHTML(value) {
return String(value ?? "").replace(/[&<>"']/g, character => ({
"&": "&",
"<": "<",
">": ">",
'"': """,
"'": "'"
})[character]);
}

function formatUGX(amount) {
return "UGX " + Number(amount || 0).toLocaleString("en-UG");
}

function formatDate(date) {
if (!date) return "--";

const parsedDate = new Date(date);

if (Number.isNaN(parsedDate.getTime())) return "--";

return parsedDate.toLocaleDateString("en-UG", {
day: "numeric",
month: "short",
year: "numeric"
});
}

function showMessage(text, type = "") {
if (!message) return;

message.textContent = text;
message.className = "admin-message " + type;
}

async function getServerError(error) {
try {
if (error?.context instanceof Response) {
const result = await error.context.clone().json();

  if (result.error) return result.error;
}

} catch (readError) {
console.error(readError);
}

return error?.message || "Something went wrong.";
}

function renderPayments(payments) {
const table = document.getElementById("paymentsTable");

if (!table) return;

if (!payments.length) {
table.innerHTML = "<tr> <td colspan="5">No payment records yet.</td> </tr>";
return;
}

table.innerHTML = payments.slice(0, 30).map(payment => {
const pending = payment.status === "pending";

return `
  <tr>
    <td>${formatUGX(payment.amount_ugx)}</td>

    <td>${escapeHTML(payment.payment_provider)}</td>

    <td>${escapeHTML(payment.transaction_reference || "Not provided")}</td>

    <td>${escapeHTML(payment.status)}</td>

    <td>
      ${
        pending
          ? `
            <button
              type="button"
              class="payment-approve"
              data-payment-id="${escapeHTML(payment.id)}"
              data-action="approve"
            >
              Approve
            </button>

            <button
              type="button"
              class="payment-reject"
              data-payment-id="${escapeHTML(payment.id)}"
              data-action="reject"
            >
              Reject
            </button>
          `
          : "Processed"
      }
    </td>
  </tr>
`;

}).join("");
}

async function loadAdminDashboard() {
if (!refreshButton) return;

try {
refreshButton.disabled = true;
refreshButton.textContent = "Loading...";

showMessage("Verifying administrator access...");

const {
  data: sessionData,
  error: sessionError
} = await supabase.auth.getSession();

if (sessionError || !sessionData.session) {
  window.location.href = "/education/login.html";
  return;
}

const { data, error } = await supabase.functions.invoke(
  "admin-dashboard",
  { method: "POST" }
);

if (error) {
  throw new Error(await getServerError(error));
}

if (!data || !data.success) {
  throw new Error(data?.error || "Administrator access denied.");
}

const students = data.students || [];
const subscriptions = data.subscriptions || [];
const payments = data.payments || [];

document.getElementById("totalStudents").textContent =
  students.length;

document.getElementById("totalSubscriptions").textContent =
  subscriptions.length;

document.getElementById("activeSubscriptions").textContent =
  subscriptions.filter(item => item.status === "active").length;

document.getElementById("pendingPayments").textContent =
  payments.filter(item => item.status === "pending").length;

const studentsTable = document.getElementById("studentsTable");

if (studentsTable) {
  studentsTable.innerHTML = students.length
    ? students.slice(0, 10).map(student => `
        <tr>
          <td>${escapeHTML(student.full_name)}</td>
          <td>${escapeHTML(student.phone)}</td>
          <td>${formatDate(student.created_at)}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="3">No students registered yet.</td></tr>`;
}

renderPayments(payments);

const subscriptionsTable =
  document.getElementById("subscriptionsTable");

if (subscriptionsTable) {
  subscriptionsTable.innerHTML = subscriptions.length
    ? subscriptions.slice(0, 10).map(subscription => `
        <tr>
          <td>${escapeHTML(subscription.student_id)}</td>
          <td>${escapeHTML(subscription.course_id)}</td>
          <td>${escapeHTML(subscription.plan_id)}</td>
          <td>${escapeHTML(subscription.status)}</td>
        </tr>
      `).join("")
    : `<tr><td colspan="4">No subscriptions yet.</td></tr>`;
}

showMessage(
  "Administrator access verified. Dashboard data loaded successfully.",
  "success"
);

} catch (error) {
console.error("Admin dashboard error:", error);
showMessage(error.message, "error");

} finally {
refreshButton.disabled = false;
refreshButton.textContent = "Refresh Data";
}
}

async function processPayment(paymentId, action) {
if (processingPayment) return;

const actionText = action === "approve" ? "approve" : "reject";

const confirmed = window.confirm(
"Are you sure you want to ${actionText} this payment?"
);

if (!confirmed) return;

processingPayment = true;

try {
showMessage("Processing payment...");

const { data, error } = await supabase.functions.invoke(
  "admin-process-payment",
  {
    method: "POST",
    body: {
      payment_id: paymentId,
      action
    }
  }
);

if (error) {
  throw new Error(await getServerError(error));
}

if (!data?.success) {
  throw new Error(data?.error || "Payment processing failed.");
}

showMessage(data.message || "Payment processed successfully.", "success");

await loadAdminDashboard();

} catch (error) {
console.error("Payment processing error:", error);
showMessage(error.message, "error");

} finally {
processingPayment = false;
}
}

// Handle payment buttons
document.addEventListener("click", event => {
const button = event.target.closest("[data-payment-id][data-action]");

if (!button) return;

const paymentId = button.dataset.paymentId;
const action = button.dataset.action;

if (paymentId && ["approve", "reject"].includes(action)) {
processPayment(paymentId, action);
}
});

refreshButton?.addEventListener("click", loadAdminDashboard);

logoutButton?.addEventListener("click", async () => {
logoutButton.disabled = true;
logoutButton.textContent = "Logging out...";

await supabase.auth.signOut();

window.location.href = "/education/login.html";
});

loadAdminDashboard();
