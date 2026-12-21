import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";

const SUPABASE_ANON_KEY =
  "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const message = document.getElementById("adminMessage");
const refreshButton = document.getElementById("refreshButton");
const logoutButton = document.getElementById("logoutButton");
const paymentsTable = document.getElementById("paymentsTable");

// Escape HTML safely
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

function showResourceMessage(text, type = "") {
  const el = document.getElementById("resourceMessage");

  if (!el) return;

  el.textContent = text;
  el.className = "admin-message " + type;
}

// Read server error details
async function getServerError(error) {
  let serverMessage = "";
  let serverDetails = "";
  let serverDiagnostic = "";
  let receivedCourseId = "";

  try {
    if (error?.context instanceof Response) {
      const result = await error.context.clone().json();

      serverMessage = result.error || "";
      serverDiagnostic = result.diagnostic || "";
      receivedCourseId = result.receivedCourseId || "";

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
    serverDetails,
    serverDiagnostic,
    receivedCourseId
  });

  if (serverDiagnostic) {
    return serverMessage + " | Diagnostic: " + serverDiagnostic;
  }

  if (receivedCourseId) {
    return serverMessage + " | Received course ID: " + receivedCourseId;
  }

  if (serverDetails) {
    return serverMessage + " | Database details: " + serverDetails;
  }

  return serverMessage ||
    error?.message ||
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

    showMessage("Checking administrator access...");

    const {
      data: sessionData,
      error: sessionError
    } = await supabase.auth.getSession();

    if (sessionError) {
      throw sessionError;
    }

    if (!sessionData.session) {
      window.location.href = "/education/login.html";
      return;
    }

    const { data, error } = await supabase.functions.invoke(
      "admin-dashboard",
      {
        method: "POST"
      }
    );

    if (error) {
      throw new Error(await getServerError(error));
    }

    if (!data || !data.success) {
      const details = data?.details
        ? JSON.stringify(data.details)
        : "";

      throw new Error(
        (data?.error || "Administrator access denied.") +
        (details ? " | Details: " + details : "")
      );
    }

    const students = data.students || [];
    const subscriptions = data.subscriptions || [];
    const payments = data.payments || [];

    const totalStudents = document.getElementById("totalStudents");
    const totalSubscriptions = document.getElementById("totalSubscriptions");
    const activeSubscriptions = document.getElementById("activeSubscriptions");
    const pendingPayments = document.getElementById("pendingPayments");

    if (totalStudents) {
      totalStudents.textContent = students.length;
    }

    if (totalSubscriptions) {
      totalSubscriptions.textContent = subscriptions.length;
    }

    if (activeSubscriptions) {
      activeSubscriptions.textContent =
        subscriptions.filter(item => item.status === "active").length;
    }

    if (pendingPayments) {
      pendingPayments.textContent =
        payments.filter(item => item.status === "pending").length;
    }

    // Students table
    const studentsTable = document.getElementById("studentsTable");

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

    // Payments table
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

    // Subscriptions table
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
        subscriptionsTable.innerHTML = subscriptions.slice(0, 10).map(subscription => `
          <tr>
            <td>${escapeHTML(subscription.student_id)}</td>
            <td>${escapeHTML(subscription.course_id)}</td>
            <td>${escapeHTML(subscription.plan_id)}</td>
            <td>${escapeHTML(subscription.status)}</td>
          </tr>
        `).join("");
      }
    }

    // Load learning resources
    await loadLearningResourcesAdmin();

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

// Load courses and existing learning resources
async function loadLearningResourcesAdmin() {
  const courseSelect = document.getElementById("resourceCourse");
  const resourcesTable = document.getElementById("resourcesTable");

  // Load courses
  if (courseSelect) {
    courseSelect.disabled = true;

    courseSelect.innerHTML =
      '<option value="">Loading courses...</option>';

    const {
      data: courses,
      error: courseError
    } = await supabase
      .from("medical_courses")
      .select("id, course_name")
      .order("course_name");

    if (courseError) {
      console.error("Could not load courses:", courseError);

      courseSelect.innerHTML =
        '<option value="">Could not load courses</option>';

      showResourceMessage(
        "Could not load courses. Please refresh the dashboard.",
        "error"
      );

    } else {
      courseSelect.innerHTML =
        '<option value="">-- Choose course --</option>' +
        (courses || []).map(course => `
          <option value="${escapeHTML(course.id)}">
            ${escapeHTML(course.course_name)}
          </option>
        `).join("");

      courseSelect.disabled = false;
    }
  }

  // Load existing resources
  if (resourcesTable) {
    const {
      data: resources,
      error: resError
    } = await supabase
      .from("learning_resources")
      .select(`
        id,
        title,
        resource_type,
        is_published,
        created_at,
        medical_courses(course_name)
      `)
      .order("created_at", { ascending: false })
      .limit(20);

    if (resError) {
      console.error("Could not load resources:", resError);

      resourcesTable.innerHTML = `
        <tr>
          <td colspan="5">Could not load resources.</td>
        </tr>
      `;

    } else if (!resources || resources.length === 0) {
      resourcesTable.innerHTML = `
        <tr>
          <td colspan="5">No resources uploaded yet.</td>
        </tr>
      `;

    } else {
      resourcesTable.innerHTML = resources.map(resource => `
        <tr>
          <td>${escapeHTML(resource.title)}</td>
          <td>${escapeHTML(resource.medical_courses?.course_name || "--")}</td>
          <td>${escapeHTML(resource.resource_type)}</td>
          <td>${resource.is_published ? "Published" : "Draft"}</td>
          <td>${formatDate(resource.created_at)}</td>
        </tr>
      `).join("");
    }
  }
}

// Upload learning resource
const uploadResourceForm =
  document.getElementById("uploadResourceForm");

if (uploadResourceForm) {
  uploadResourceForm.addEventListener("submit", async event => {
    event.preventDefault();

    const submitButton =
      document.getElementById("uploadResourceButton");

    const courseSelect =
      document.getElementById("resourceCourse");

    const resourceType =
      document.getElementById("resourceType")?.value.trim() || "";

    const title =
      document.getElementById("resourceTitle")?.value.trim() || "";

    const description =
      document.getElementById("resourceDescription")?.value.trim() || "";

    const academicYear =
      document.getElementById("resourceYear")?.value.trim() || "";

    const semester =
      document.getElementById("resourceSemester")?.value.trim() || "";

    const unit =
      document.getElementById("resourceUnit")?.value.trim() || "";

    const topic =
      document.getElementById("resourceTopic")?.value.trim() || "";

    const fileInput =
      document.getElementById("resourceFile");

    const publishedCheckbox =
      document.getElementById("resourcePublished");

    const isPublished = publishedCheckbox?.checked ?? true;

    if (!courseSelect || !courseSelect.value) {
      showResourceMessage("Please select a course.", "error");
      return;
    }

    const courseId = courseSelect.value.trim();

    const selectedCourse =
      courseSelect.options[courseSelect.selectedIndex];

    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (!uuidPattern.test(courseId)) {
      console.error("Invalid selected course ID:", courseId);

      showResourceMessage(
        "The selected course has an invalid ID. Refresh the dashboard and try again.",
        "error"
      );

      return;
    }

    if (title.length < 2) {
      showResourceMessage("Enter a valid title.", "error");
      return;
    }

    if (!fileInput?.files || fileInput.files.length === 0) {
      showResourceMessage("Please choose a file to upload.", "error");
      return;
    }

    if (!resourceType) {
      showResourceMessage("Please select a resource type.", "error");
      return;
    }

    const file = fileInput.files[0];

    const formData = new FormData();

    formData.append("file", file);
    formData.append("course_id", courseId);
    formData.append("resource_type", resourceType);
    formData.append("title", title);
    formData.append("description", description);
    formData.append("academic_year", academicYear);
    formData.append("semester", semester);
    formData.append("unit", unit);
    formData.append("topic", topic);
    formData.append("is_published", isPublished ? "true" : "false");

    console.log("Uploading learning resource:", {
      courseName: selectedCourse?.textContent.trim(),
      courseId,
      resourceType,
      title,
      fileName: file.name,
      fileSize: file.size
    });

    try {
      if (submitButton) {
        submitButton.disabled = true;
        submitButton.textContent = "Uploading...";
      }

      showResourceMessage("Uploading resource...");

      const { data, error } = await supabase.functions.invoke(
        "admin-upload-resource",
        {
          method: "POST",
          body: formData
        }
      );

      if (error) {
        throw new Error(await getServerError(error));
      }

      if (!data || !data.success) {
        throw new Error(data?.error || "Resource upload failed.");
      }

      showResourceMessage(
        data.message || "Learning resource uploaded successfully.",
        "success"
      );

      uploadResourceForm.reset();

      if (publishedCheckbox) {
        publishedCheckbox.checked = true;
      }

      await loadLearningResourcesAdmin();

    } catch (error) {
      console.error("Resource upload error:", error);

      showResourceMessage(
        error.message || "Could not upload the resource.",
        "error"
      );

    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = "Upload Resource";
      }
    }
  });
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
          action
        }
      }
    );

    if (error) {
      throw new Error(await getServerError(error));
    }

    if (!data || !data.success) {
      throw new Error(data?.error || "Payment processing failed.");
    }

    showMessage(
      data.message || "Payment processed successfully.",
      "success"
    );

    await loadAdminDashboard();

  } catch (error) {
    console.error("Payment processing error:", error);

    showMessage(
      error.message || "Could not process this payment.",
      "error"
    );

    button.disabled = false;
    button.textContent = action === "approve" ? "Approve" : "Reject";
  }
}

// Payment button events
paymentsTable?.addEventListener("click", event => {
  const button = event.target.closest("[data-payment-id]");

  if (!button || !paymentsTable.contains(button)) return;

  processPayment(
    button.dataset.paymentId,
    button.dataset.action,
    button
  );
});

// Refresh dashboard
refreshButton?.addEventListener("click", loadAdminDashboard);

// Logout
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
