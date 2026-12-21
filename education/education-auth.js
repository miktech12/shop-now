
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);


// ======================================
// HELPER FUNCTIONS
// ======================================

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


function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[character]);
}


function formatUGX(amount) {
    return "UGX " + Number(amount).toLocaleString("en-UG");
}


function showMessage(messageElement, text, type = "error") {
    if (!messageElement) return;

    messageElement.textContent = text;
    messageElement.className = "auth-message " + type;
}


// ======================================
// STUDENT REGISTRATION
// ======================================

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

            showMessage(message, "");

            const { data, error } = await supabase.functions.invoke(
                "register-student",
                {
                    body: { full_name: fullName, phone, password }
                }
            );

            if (error) {
                throw new Error(error.message || "Registration failed.");
            }

            if (!data || !data.success) {
                throw new Error(data?.error || "Could not create your account.");
            }

            showMessage(
                message,
                "Account created successfully. You can now log in.",
                "success"
            );

            registerForm.reset();

            setTimeout(() => {
                window.location.href = "/education/login.html";
            }, 1800);

        } catch (error) {
            showMessage(message, error.message || "Registration failed.");

        } finally {
            if (button) {
                button.disabled = false;
                button.textContent = "Create Account";
            }
        }
    });
}


// ======================================
// STUDENT LOGIN
// ======================================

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

            if (!password) {
                throw new Error("Enter your password.");
            }

            button.disabled = true;
            button.textContent = "Logging in...";

            showMessage(message, "");

            const { data, error } = await supabase.functions.invoke(
                "login-student",
                {
                    body: { phone, password }
                }
            );

            if (error) {
                throw new Error(
                    data?.error ||
                    "Login failed. Check your phone number and password."
                );
            }

            if (
                !data ||
                !data.success ||
                !data.session?.access_token ||
                !data.session?.refresh_token
            ) {
                throw new Error(data?.error || "Invalid login response.");
            }

            const { error: sessionError } = await supabase.auth.setSession({
                access_token: data.session.access_token,
                refresh_token: data.session.refresh_token
            });

            if (sessionError) {
                throw new Error(
                    "Could not establish your login session. Please try again."
                );
            }

            showMessage(message, "Login successful. Redirecting...", "success");

            window.location.replace("/education/dashboard.html");

        } catch (error) {
            showMessage(message, error.message || "Login failed.");

            if (button) {
                button.disabled = false;
                button.textContent = "Login";
            }
        }
    });
}


// ======================================
// STUDENT DASHBOARD
// ======================================

async function loadDashboard() {
    const dashboardName = document.getElementById("studentName");

    if (!dashboardName) return;

    try {
        const {
            data: sessionData,
            error: sessionError
        } = await supabase.auth.getSession();

        if (sessionError || !sessionData.session) {
            window.location.replace("/education/login.html");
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
            console.error("Profile loading error:", error);
        } else {
            dashboardName.textContent = profile.full_name;

            const phoneElement = document.getElementById("studentPhone");

            if (phoneElement) {
                phoneElement.textContent = profile.phone;
            }
        }

        await loadMyCourses(user.id);
        await loadCourseCatalogue();
        await loadLibraryCourses(user.id);

    } catch (error) {
        console.error("Dashboard error:", error);
    }
}


// ======================================
// MY COURSES
// ======================================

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
        container.innerHTML =
            "<p>Could not load your subscriptions. Please refresh.</p>";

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
        const courseName =
            subscription.medical_courses?.course_name || "Medical course";

        const planName =
            subscription.subscription_plans?.plan_name || "Subscription";

        let status = subscription.status || "pending";

        const now = Date.now();

        if (
            status === "active" &&
            (
                (subscription.starts_at &&
                    new Date(subscription.starts_at).getTime() > now) ||
                (subscription.ends_at &&
                    new Date(subscription.ends_at).getTime() <= now)
            )
        ) {
            status = "expired";
        }

        const expiry = subscription.ends_at
            ? new Date(subscription.ends_at).toLocaleDateString("en-UG")
            : "";

        return `
            <article class="subscription-item">
                <h3>${escapeHTML(courseName)}</h3>
                <p>Plan: ${escapeHTML(planName)}</p>
                <p>Status: ${escapeHTML(status.toUpperCase())}</p>

                ${expiry
                    ? `<p>Expiry date: ${escapeHTML(expiry)}</p>`
                    : ""
                }

                <span class="subscription-status">
                    ${
                        status === "active"
                            ? "Subscription active"
                            : status === "pending"
                                ? "Awaiting payment verification"
                                : status === "expired"
                                    ? "Subscription expired or not yet started"
                                    : "Access not yet activated"
                    }
                </span>
            </article>
        `;
    }).join("");
}


// ======================================
// COURSE CATALOGUE
// ======================================

let availableCourses = [];
let availablePlans = [];

let selectedCourse = null;
let selectedPlan = null;

async function loadCourseCatalogue() {
    const catalogue = document.getElementById("courseCatalogue");

    if (!catalogue) return;

    const {
        data: courses,
        error: courseError
    } = await supabase
        .from("medical_courses")
        .select("id, course_code, course_name, description")
        .eq("is_available", true)
        .order("course_name");

    if (courseError) {
        catalogue.innerHTML =
            "<p>Could not load courses. Please refresh.</p>";

        console.error(courseError);
        return;
    }

    const {
        data: plans,
        error: planError
    } = await supabase
        .from("subscription_plans")
        .select("id, plan_code, plan_name, price_ugx, duration_days")
        .eq("is_available", true)
        .order("price_ugx");

    if (planError) {
        catalogue.innerHTML =
            "<p>Could not load subscription plans.</p>";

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
            <div class="dashboard-icon">
                ${String(index + 1).padStart(2, "0")}
            </div>

            <h3>${escapeHTML(course.course_name)}</h3>

            <p>
                ${escapeHTML(
                    course.description ||
                    "Access learning resources and revision materials."
                )}
            </p>

            <button
                type="button"
                class="course-select-button"
                data-course-id="${escapeHTML(course.id)}"
            >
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


// ======================================
// SELECT COURSE
// ======================================

function selectCourse(course) {
    selectedCourse = course;
    selectedPlan = null;

    const section = document.getElementById("subscriptionSection");

    if (!section) return;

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


// ======================================
// DISPLAY AVAILABLE PLANS
// ======================================

function renderPlans() {
    document.querySelectorAll(".plan-option").forEach(button => {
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

        const priceElement = button.querySelector("strong");
        const durationElement = button.querySelector("small");

        if (priceElement) {
            priceElement.textContent = formatUGX(plan.price_ugx);
        }

        if (durationElement) {
            durationElement.textContent =
                `${plan.duration_days} days of access`;
        }
    });
}


function updatePlanButtons() {
    document.querySelectorAll(".plan-option").forEach(button => {
        button.classList.remove("selected");
    });

    hidePaymentSection();
    updateContinueButton();
}


function updateContinueButton() {
    const continueButton =
        document.getElementById("subscriptionContinue");

    if (!continueButton) return;

    if (selectedCourse && selectedPlan) {
        continueButton.disabled = false;
        continueButton.textContent = "Continue to Payment";
    } else {
        continueButton.disabled = true;
        continueButton.textContent = "Select a plan to continue";
    }
}


function hidePaymentSection() {
    const paymentSection =
        document.getElementById("paymentSection");

    if (paymentSection) paymentSection.hidden = true;

    const paymentForm = document.getElementById("paymentForm");

    if (paymentForm) paymentForm.reset();

    const paymentMessage =
        document.getElementById("paymentMessage");

    if (paymentMessage) {
        paymentMessage.textContent = "";
        paymentMessage.className = "auth-message";
    }
}


function openPaymentSection() {
    if (!selectedCourse || !selectedPlan) return;

    const paymentSection =
        document.getElementById("paymentSection");

    if (!paymentSection) return;

    const paymentAmount =
        document.getElementById("paymentAmount");

    if (paymentAmount) {
        paymentAmount.textContent =
            formatUGX(selectedPlan.price_ugx);
    }

    paymentSection.hidden = false;

    paymentSection.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}


// ======================================
// SELECT SUBSCRIPTION PLAN
// ======================================

document.querySelectorAll(".plan-option").forEach(button => {
    button.addEventListener("click", () => {
        if (!selectedCourse) return;

        const plan = availablePlans.find(
            item => item.plan_code === button.dataset.plan
        );

        if (!plan) return;

        selectedPlan = plan;

        hidePaymentSection();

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

        updateContinueButton();
    });
});


// ======================================
// CONTINUE TO PAYMENT
// ======================================

const subscriptionContinue =
    document.getElementById("subscriptionContinue");

if (subscriptionContinue) {
    subscriptionContinue.addEventListener("click", () => {
        if (!selectedCourse || !selectedPlan) return;
        openPaymentSection();
    });
}


// ======================================
// SUBMIT PAYMENT REFERENCE
// ======================================

const paymentForm = document.getElementById("paymentForm");

if (paymentForm) {
    paymentForm.addEventListener("submit", async event => {
        event.preventDefault();

        const paymentMessage =
            document.getElementById("paymentMessage");

        const submitButton =
            document.getElementById("paymentSubmit");

        if (!selectedCourse || !selectedPlan) {
            showMessage(
                paymentMessage,
                "Please select a course and plan first."
            );
            return;
        }

        const provider =
            document.getElementById("paymentProvider").value;

        const reference =
            document.getElementById("transactionReference")
                .value.trim();

        if (!provider) {
            showMessage(
                paymentMessage,
                "Please select the network you used."
            );
            return;
        }

        if (!/^[A-Za-z0-9\-_]{4,64}$/.test(reference)) {
            showMessage(
                paymentMessage,
                "Transaction reference must be 4–64 letters, numbers, dashes or underscores."
            );
            return;
        }

        try {
            submitButton.disabled = true;
            submitButton.textContent = "Submitting...";

            showMessage(
                paymentMessage,
                "Submitting your payment details..."
            );

            const { data, error } =
                await supabase.functions.invoke(
                    "student-submit-payment",
                    {
                        body: {
                            course_id: selectedCourse.id,
                            plan_id: selectedPlan.id,
                            payment_provider: provider,
                            transaction_reference: reference
                        }
                    }
                );

            if (error) {
                throw new Error(
                    data?.error ||
                    error.message ||
                    "Payment submission failed."
                );
            }

            if (!data || !data.success) {
                throw new Error(
                    data?.error || "Payment submission failed."
                );
            }

            showMessage(
                paymentMessage,
                data.message ||
                "Payment submitted. Awaiting administrator verification.",
                "success"
            );

            paymentForm.reset();

            const { data: sessionData } =
                await supabase.auth.getSession();

            if (sessionData?.session) {
                await loadMyCourses(sessionData.session.user.id);
            }

        } catch (error) {
            showMessage(
                paymentMessage,
                error.message || "Could not submit payment. Please try again."
            );

        } finally {
            if (submitButton) {
                submitButton.disabled = false;
                submitButton.textContent =
                    "Submit Payment for Verification";
            }
        }
    });
}


// ======================================
// LEARNING LIBRARY
// ======================================

let libraryResources = [];
let libraryCourses = [];

const libraryElements = {
    course: document.getElementById("libraryCourse"),
    type: document.getElementById("libraryResourceType"),
    search: document.getElementById("librarySearch"),
    year: document.getElementById("libraryYear"),
    semester: document.getElementById("librarySemester"),
    unit: document.getElementById("libraryUnit"),
    list: document.getElementById("libraryResourceList")
};


function libraryMessage(message, className = "library-empty") {
    if (!libraryElements.list) return;

    libraryElements.list.innerHTML = `
        <div class="${className}">
            ${escapeHTML(message)}
        </div>
    `;
}


// Load courses the student is currently entitled to access.
async function loadLibraryCourses(studentId) {
    const courseSelect = libraryElements.course;

    if (!courseSelect || !libraryElements.list) return;

    courseSelect.innerHTML =
        '<option value="">Loading your courses...</option>';

    const { data, error } = await supabase
        .from("student_subscriptions")
        .select(`
            course_id,
            status,
            starts_at,
            ends_at,
            medical_courses(id, course_name)
        `)
        .eq("student_id", studentId)
        .eq("status", "active");

    if (error) {
        console.error("Library subscription error:", error);

        courseSelect.innerHTML =
            '<option value="">Could not load courses</option>';

        libraryMessage(
            "We could not check your course subscriptions. Please refresh.",
            "library-message"
        );

        return;
    }

    const now = Date.now();

    const validSubscriptions = (data || []).filter(subscription => {
        const start = subscription.starts_at
            ? new Date(subscription.starts_at).getTime()
            : null;

        const end = subscription.ends_at
            ? new Date(subscription.ends_at).getTime()
            : null;

        return (
            (!start || start <= now) &&
            (!end || end > now) &&
            subscription.medical_courses
        );
    });

    // Remove duplicate course entries.
    const uniqueCourses = new Map();

    validSubscriptions.forEach(subscription => {
        uniqueCourses.set(
            subscription.course_id,
            subscription.medical_courses
        );
    });

    libraryCourses = Array.from(uniqueCourses.entries()).map(
        ([id, course]) => ({
            id,
            course_name: course.course_name
        })
    );

    if (libraryCourses.length === 0) {
        courseSelect.innerHTML =
            '<option value="">No active subscriptions</option>';

        libraryMessage(
            "You do not currently have an active course subscription. Subscribe to a course to access its learning resources.",
            "library-subscription-prompt"
        );

        return;
    }

    courseSelect.innerHTML = `
        <option value="">Select your course</option>
        ${libraryCourses.map(course => `
            <option value="${escapeHTML(course.id)}">
                ${escapeHTML(course.course_name)}
            </option>
        `).join("")}
    `;

    // Automatically select the first entitled course.
    courseSelect.value = libraryCourses[0].id;

    await loadLibraryResources(libraryCourses[0].id);
}


// Load published resources for one subscribed course.
async function loadLibraryResources(courseId) {
    if (!courseId) {
        libraryResources = [];
        libraryMessage("Select a course to explore its learning resources.");
        return;
    }

    const allowedCourse = libraryCourses.find(
        course => course.id === courseId
    );

    if (!allowedCourse) {
        libraryMessage(
            "You do not have access to this course. Please subscribe first.",
            "library-subscription-prompt"
        );
        return;
    }

    libraryMessage("Loading learning resources...", "library-loading");

    const { data, error } = await supabase
        .from("learning_resources")
        .select(`
            id,
            course_id,
            academic_year,
            semester,
            unit,
            topic,
            resource_type,
            title,
            description,
            storage_path,
            file_size_bytes,
            mime_type,
            created_at
        `)
        .eq("course_id", courseId)
        .eq("is_published", true)
        .order("created_at", { ascending: false });

    if (error) {
        console.error("Learning resources error:", error);

        libraryResources = [];

        libraryMessage(
            "We could not load these resources. Check your subscription or try again.",
            "library-message"
        );

        return;
    }

    libraryResources = data || [];

    populateLibraryFilters();
    renderLibraryResources();
}


// ======================================
// LIBRARY FILTERS
// ======================================

function setFilterOptions(element, values, defaultLabel) {
    if (!element) return;

    const previousValue = element.value;

    const uniqueValues = [...new Set(
        values
            .filter(value => value !== null && value !== undefined && value !== "")
            .map(value => String(value))
    )].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true })
    );

    element.innerHTML = `
        <option value="">${escapeHTML(defaultLabel)}</option>
        ${uniqueValues.map(value => `
            <option value="${escapeHTML(value)}">
                ${escapeHTML(value)}
            </option>
        `).join("")}
    `;

    if (uniqueValues.includes(previousValue)) {
        element.value = previousValue;
    }
}


function populateLibraryFilters() {
    setFilterOptions(
        libraryElements.year,
        libraryResources.map(resource => resource.academic_year),
        "All academic years"
    );

    setFilterOptions(
        libraryElements.semester,
        libraryResources.map(resource => resource.semester),
        "All semesters"
    );

    setFilterOptions(
        libraryElements.unit,
        libraryResources.map(resource => resource.unit),
        "All units"
    );
}


// ======================================
// DISPLAY RESOURCE TYPE
// ======================================

function resourceTypeName(type) {
    const names = {
        notes: "Study Notes",
        past_paper: "Past Paper",
        revision: "Revision",
        quiz: "Quiz",
        practical_guide: "Practical Guide",
        reference: "Reference",
        other: "Other"
    };

    return names[type] || "Learning Resource";
}


function formatFileSize(bytes) {
    const size = Number(bytes);

    if (!Number.isFinite(size) || size <= 0) return "";

    if (size < 1024) return `${size} B`;

    if (size < 1024 * 1024) {
        return `${(size / 1024).toFixed(1)} KB`;
    }

    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}


// ======================================
// RENDER LEARNING RESOURCES
// ======================================

function renderLibraryResources() {
    const list = libraryElements.list;

    if (!list) return;

    const selectedType = libraryElements.type?.value || "";
    const selectedYear = libraryElements.year?.value || "";
    const selectedSemester = libraryElements.semester?.value || "";
    const selectedUnit = libraryElements.unit?.value || "";
    const searchTerm = (
        libraryElements.search?.value || ""
    ).trim().toLowerCase();

    const filtered = libraryResources.filter(resource => {
        const matchesType =
            !selectedType || resource.resource_type === selectedType;

        const matchesYear =
            !selectedYear ||
            String(resource.academic_year ?? "") === selectedYear;

        const matchesSemester =
            !selectedSemester ||
            String(resource.semester ?? "") === selectedSemester;

        const matchesUnit =
            !selectedUnit ||
            String(resource.unit ?? "") === selectedUnit;

        const searchableText = [
            resource.title,
            resource.description,
            resource.topic,
            resource.unit,
            resource.academic_year,
            resource.semester,
            resource.resource_type
        ].join(" ").toLowerCase();

        const matchesSearch =
            !searchTerm || searchableText.includes(searchTerm);

        return (
            matchesType &&
            matchesYear &&
            matchesSemester &&
            matchesUnit &&
            matchesSearch
        );
    });

    if (filtered.length === 0) {
        libraryMessage(
            "No resources match your selection. Try changing your filters or search."
        );
        return;
    }

    list.innerHTML = filtered.map(resource => {
        const fileSize = formatFileSize(resource.file_size_bytes);

        const metadata = [
            resource.academic_year
                ? `Year ${resource.academic_year}`
                : "",
            resource.semester
                ? `Semester ${resource.semester}`
                : "",
            resource.unit || "",
            resource.topic || ""
        ].filter(Boolean);

        return `
            <article class="library-resource">

                <span class="library-resource-type">
                    ${escapeHTML(resourceTypeName(resource.resource_type))}
                </span>

                <h3>${escapeHTML(resource.title)}</h3>

                <p>
                    ${escapeHTML(
                        resource.description || "Learning resource"
                    )}
                </p>

                ${metadata.length ? `
                    <div class="library-resource-meta">
                        ${metadata.map(item => `
                            <span>${escapeHTML(item)}</span>
                        `).join("")}
                    </div>
                ` : ""}

                ${fileSize ? `
                    <div class="library-resource-meta">
                        <span>${escapeHTML(fileSize)}</span>
                    </div>
                ` : ""}

                <div class="library-resource-actions">

                    <button
                        type="button"
                        class="primary"
                        data-resource-view="${escapeHTML(resource.id)}"
                    >
                        Open
                    </button>

                    <button
                        type="button"
                        data-resource-download="${escapeHTML(resource.id)}"
                    >
                        Download
                    </button>

                </div>

            </article>
        `;
    }).join("");

    list.querySelectorAll("[data-resource-view]").forEach(button => {
        button.addEventListener("click", () => {
            openLibraryResource(
                button.dataset.resourceView,
                false,
                button
            );
        });
    });

    list.querySelectorAll("[data-resource-download]").forEach(button => {
        button.addEventListener("click", () => {
            openLibraryResource(
                button.dataset.resourceDownload,
                true,
                button
            );
        });
    });
}


// ======================================
// SECURE FILE OPENING AND DOWNLOADING
// ======================================

async function openLibraryResource(resourceId, download, button) {
    const resource = libraryResources.find(
        item => item.id === resourceId
    );

    if (!resource || !resource.storage_path) {
        alert("This resource is currently unavailable.");
        return;
    }

    const courseIsAllowed = libraryCourses.some(
        course => course.id === resource.course_id
    );

    if (!courseIsAllowed) {
        alert("You need an active subscription to access this resource.");
        return;
    }

    const originalText = button.textContent;

    // Open a blank tab immediately for the Open action.
    // This helps avoid browser pop-up blocking while the signed URL loads.
    let newWindow = null;

    if (!download) {
        newWindow = window.open("about:blank", "_blank");

        if (newWindow) {
            newWindow.document.write(
                "<p style='font-family:Arial;padding:25px'>Opening your learning resource...</p>"
            );
        }
    }

    button.disabled = true;
    button.textContent = download ? "Preparing..." : "Opening...";

    try {
        // Short-lived link. Storage RLS must authorise access.
        const { data, error } = await supabase
            .storage
            .from("learning-materials")
            .createSignedUrl(
                resource.storage_path,
                300,
                download ? { download: true } : { download: false }
            );

        if (error || !data?.signedUrl) {
            throw new Error(
                error?.message || "Could not create a secure file link."
            );
        }

        if (download) {
            const link = document.createElement("a");

            link.href = data.signedUrl;
            link.download = "";
            link.rel = "noopener noreferrer";

            document.body.appendChild(link);
            link.click();
            link.remove();

        } else if (newWindow && !newWindow.closed) {
            newWindow.location.href = data.signedUrl;

        } else {
            // Fallback if the browser blocks a new tab.
            window.location.href = data.signedUrl;
        }

    } catch (error) {
        if (newWindow && !newWindow.closed) {
            newWindow.close();
        }

        console.error("Resource access error:", error);

        alert(
            "Could not open this resource. Your subscription may have expired, or the file may be unavailable. Please try again."
        );

    } finally {
        button.disabled = false;
        button.textContent = originalText;
    }
}


// ======================================
// LIBRARY FILTER EVENT LISTENERS
// ======================================

if (libraryElements.course) {
    libraryElements.course.addEventListener("change", async () => {
        const courseId = libraryElements.course.value;

        libraryResources = [];

        if (libraryElements.type) libraryElements.type.value = "";
        if (libraryElements.search) libraryElements.search.value = "";

        await loadLibraryResources(courseId);
    });
}


[
    libraryElements.type,
    libraryElements.year,
    libraryElements.semester,
    libraryElements.unit
].forEach(element => {
    if (element) {
        element.addEventListener("change", renderLibraryResources);
    }
});


if (libraryElements.search) {
    libraryElements.search.addEventListener(
        "input",
        renderLibraryResources
    );
}


// ======================================
// STUDENT LOGOUT
// ======================================

const logoutButton = document.getElementById("logoutButton");

if (logoutButton) {
    logoutButton.addEventListener("click", async () => {
        logoutButton.disabled = true;
        logoutButton.textContent = "Logging out...";

        await supabase.auth.signOut();

        window.location.replace("/education/login.html");
    });
}


// ======================================
// START DASHBOARD
// ======================================

loadDashboard();
