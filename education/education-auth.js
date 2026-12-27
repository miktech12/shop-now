import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ======================================
// HELPERS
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

function showMessage(element, message, type = "error") {
    if (!element) return;

    element.textContent = message;
    element.className = "auth-message " + type;
}

function isSubscriptionCurrentlyActive(subscription) {
    if (subscription.status !== "active") return false;

    const now = Date.now();

    if (
        subscription.starts_at &&
        new Date(subscription.starts_at).getTime() > now
    ) return false;

    if (
        subscription.ends_at &&
        new Date(subscription.ends_at).getTime() <= now
    ) return false;

    return true;
}

// ======================================
// REGISTRATION
// ======================================

const registerForm = document.getElementById("registerForm");

if (registerForm) {
    registerForm.addEventListener("submit", async event => {
        event.preventDefault();

        const button = registerForm.querySelector(
            "button[type='submit']"
        );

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
                throw new Error(
                    "Password must contain at least 8 characters."
                );
            }

            button.disabled = true;
            button.textContent = "Creating account...";

            showMessage(message, "");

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

            if (error) {
                throw new Error(error.message || "Registration failed.");
            }

            if (!data?.success) {
                throw new Error(
                    data?.error || "Could not create your account."
                );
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
            showMessage(message, error.message);

        } finally {
            if (button) {
                button.disabled = false;
                button.textContent = "Create Account";
            }
        }
    });
}

// ======================================
// LOGIN
// ======================================

const loginForm = document.getElementById("loginForm");

if (loginForm) {
    loginForm.addEventListener("submit", async event => {
        event.preventDefault();

        const button = loginForm.querySelector(
            "button[type='submit']"
        );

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
                    body: {
                        phone,
                        password
                    }
                }
            );

            if (error) {
    console.error("LOGIN FUNCTION ERROR:", error);
    console.error("LOGIN RESPONSE DATA:", data);

    let details = error.message;

    try {
        if (error.context) {
            const response = await error.context.clone().json();

            console.error("SUPABASE ERROR RESPONSE:", response);

            details =
                response.error ||
                response.message ||
                JSON.stringify(response);
        }
    } catch (e) {
        console.error("Could not read error response:", e);
    }

    throw new Error(details || "Login failed. Please try again.");
            }

            if (
                !data?.success ||
                !data.session?.access_token ||
                !data.session?.refresh_token
            ) {
                throw new Error(data?.error || "Invalid login response.");
            }

            const { error: sessionError } =
                await supabase.auth.setSession({
                    access_token: data.session.access_token,
                    refresh_token: data.session.refresh_token
                });

            if (sessionError) {
                throw new Error(
                    "Could not establish your login session. Please try again."
                );
            }

            showMessage(
                message,
                "Login successful. Redirecting...",
                "success"
            );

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
// DASHBOARD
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

            const phoneElement =
                document.getElementById("studentPhone");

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
            course_id,
            status,
            starts_at,
            ends_at,
            medical_courses(id, course_code, course_name),
            subscription_plans(plan_name, price_ugx, duration_days)
        `)
        .eq("student_id", studentId)
        .order("created_at", { ascending: false });

    if (error) {
        container.innerHTML =
            "<p>Could not load your subscriptions. Please refresh.</p>";

        console.error(error);
        return;
    }

    if (!data?.length) {
        container.innerHTML = `
            <div class="subscription-item">
                <h3>No subscribed courses yet</h3>
                <p>Choose a medical course below to get started.</p>
            </div>
        `;
        return;
    }

    // Preload lessons for active subscriptions in one query.
    const activeCourseIds = [
        ...new Set(
            data
                .filter(isSubscriptionCurrentlyActive)
                .map(subscription => subscription.course_id)
                .filter(Boolean)
        )
    ];

    const lessonsByCourse = {};

    if (activeCourseIds.length > 0) {
        const { data: lessons, error: lessonsError } = await supabase
            .from("course_pages")
            .select("id, course_id, slug, title, unit, topic, display_order, created_at")
            .in("course_id", activeCourseIds)
            .eq("is_published", true)
            .order("display_order", { ascending: true })
            .order("created_at", { ascending: true });

        if (lessonsError) {
            console.error("Course lessons loading error:", lessonsError);
        } else {
            (lessons || []).forEach(lesson => {
                if (!lessonsByCourse[lesson.course_id]) {
                    lessonsByCourse[lesson.course_id] = [];
                }
                lessonsByCourse[lesson.course_id].push(lesson);
            });
        }
    }

    container.innerHTML = data.map(subscription => {
        const courseName =
            subscription.medical_courses?.course_name || "Medical course";

        const courseCode =
            subscription.medical_courses?.course_code || "";

        const planName =
            subscription.subscription_plans?.plan_name || "Subscription";

        let status = subscription.status || "pending";

        if (
            status === "active" &&
            subscription.ends_at &&
            new Date(subscription.ends_at).getTime() <= Date.now()
        ) {
            status = "expired";
        }

        if (
            status === "active" &&
            subscription.starts_at &&
            new Date(subscription.starts_at).getTime() > Date.now()
        ) {
            status = "pending";
        }

        const expiry = subscription.ends_at
            ? new Date(subscription.ends_at).toLocaleDateString("en-UG")
            : "";

        // Direct link into the year/semester/subject drill-down page
        // (only shown when the subscription is active).
        const browseMaterialsButton = status === "active"
            ? `<a class="browse-materials-link" href="/education/my-course.html?course=${encodeURIComponent(subscription.course_id)}">Browse Materials by Year &amp; Semester →</a>`
            : "";

        let lessonsSection = "";

        if (status === "active") {
            const lessons = lessonsByCourse[subscription.course_id] || [];

            if (lessons.length > 0) {
                lessonsSection = `
                    <div class="course-lessons">
                        <h4>Course Lessons</h4>
                        <ul class="course-lessons-list">
                            ${lessons.map(lesson => {
                                const lessonMeta = [lesson.unit, lesson.topic]
                                    .filter(Boolean)
                                    .map(item => escapeHTML(item))
                                    .join(" · ");

                                if (courseCode) {
                                    const lessonUrl =
                                        `/education/course-page.html?course=${encodeURIComponent(courseCode)}&slug=${encodeURIComponent(lesson.slug)}`;

                                    return `
                                        <li>
                                            <a class="course-lesson-link" href="${lessonUrl}">
                                                <span>${escapeHTML(lesson.title)}</span>
                                                ${lessonMeta ? `<small>${lessonMeta}</small>` : ""}
                                            </a>
                                        </li>
                                    `;
                                }

                                return `
                                    <li>
                                        <span class="course-lesson-link course-lesson-link-disabled">
                                            <span>${escapeHTML(lesson.title)}</span>
                                            ${lessonMeta ? `<small>${lessonMeta}</small>` : ""}
                                        </span>
                                    </li>
                                `;
                            }).join("")}
                        </ul>
                    </div>
                `;
            } else {
                lessonsSection = `
                    <div class="course-lessons">
                        <h4>Course Lessons</h4>
                        <p class="course-lessons-empty">No lessons published yet for this course.</p>
                    </div>
                `;
            }
        }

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
                            ? "Awaiting payment verification or start date"
                            : status === "expired"
                                ? "Subscription expired"
                                : "Access not yet activated"
                    }
                </span>

                ${browseMaterialsButton}

                ${lessonsSection}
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
    const catalogue =
        document.getElementById("courseCatalogue");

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

    if (!availableCourses.length) {
        catalogue.innerHTML =
            "<p>No courses are currently available.</p>";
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

    const section =
        document.getElementById("subscriptionSection");

    if (!section) return;

    section.hidden = false;

    document.getElementById(
        "selectedCourseName"
    ).textContent = course.course_name;

    document.getElementById(
        "summaryCourse"
    ).textContent = course.course_name;

    document.getElementById(
        "summaryPlan"
    ).textContent = "None";

    document.getElementById(
        "summaryPrice"
    ).textContent = "UGX 0";

    updatePlanButtons();

    section.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

// ======================================
// DISPLAY PLANS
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

// ======================================
// PLAN AND PAYMENT DISPLAY
// ======================================

function updatePlanButtons() {
    document.querySelectorAll(".plan-option").forEach(button => {
        button.classList.remove("selected");
    });

    hidePaymentSection();
    updateContinueButton();
}

function updateContinueButton() {
    const button =
        document.getElementById("subscriptionContinue");

    if (!button) return;

    if (selectedCourse && selectedPlan) {
        button.disabled = false;
        button.textContent = "Continue to Payment";
    } else {
        button.disabled = true;
        button.textContent = "Select a plan to continue";
    }
}

function hidePaymentSection() {
    const section =
        document.getElementById("paymentSection");

    if (section) section.hidden = true;

    const form = document.getElementById("paymentForm");

    if (form) form.reset();

    const message = document.getElementById("paymentMessage");

    if (message) {
        message.textContent = "";
        message.className = "auth-message";
    }
}

function openPaymentSection() {
    if (!selectedCourse || !selectedPlan) return;

    const section =
        document.getElementById("paymentSection");

    if (!section) return;

    const amount =
        document.getElementById("paymentAmount");

    if (amount) {
        amount.textContent = formatUGX(selectedPlan.price_ugx);
    }

    section.hidden = false;

    section.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

// ======================================
// PLAN SELECTION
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

        document.getElementById(
            "summaryCourse"
        ).textContent = selectedCourse.course_name;

        document.getElementById(
            "summaryPlan"
        ).textContent = plan.plan_name;

        document.getElementById(
            "summaryPrice"
        ).textContent = formatUGX(plan.price_ugx);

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
// PAYMENT SUBMISSION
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

            if (!data?.success) {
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
                await loadLibraryCourses(sessionData.session.user.id);
            }

        } catch (error) {
            showMessage(
                paymentMessage,
                error.message || "Could not submit payment."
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

let librarySubscriptions = [];
let libraryResources = [];
let selectedLibraryCourse = null;

const libraryCourse =
    document.getElementById("libraryCourse");

const libraryResourceType =
    document.getElementById("libraryResourceType");

const librarySearch =
    document.getElementById("librarySearch");

const libraryYear =
    document.getElementById("libraryYear");

const librarySemester =
    document.getElementById("librarySemester");

const libraryUnit =
    document.getElementById("libraryUnit");

const libraryResourceList =
    document.getElementById("libraryResourceList");

// ======================================
// LOAD ACTIVE SUBSCRIBED COURSES
// ======================================

async function loadLibraryCourses(studentId) {
    if (!libraryCourse || !libraryResourceList) return;

    libraryResourceList.innerHTML =
        `<p class="library-loading">Loading your learning library...</p>`;

    const { data, error } = await supabase
        .from("student_subscriptions")
        .select(`
            id,
            course_id,
            status,
            starts_at,
            ends_at,
            medical_courses(id, course_name)
        `)
        .eq("student_id", studentId)
        .eq("status", "active");

    if (error) {
        libraryResourceList.innerHTML =
            `<p class="library-message">Could not load your subscribed courses.</p>`;

        console.error("Library subscription error:", error);
        return;
    }

    librarySubscriptions = (data || []).filter(
        isSubscriptionCurrentlyActive
    );

    const courseMap = new Map();

    librarySubscriptions.forEach(subscription => {
        const course = subscription.medical_courses;

        if (course?.id) {
            courseMap.set(course.id, course);
        }
    });

    const courses = Array.from(courseMap.values());

    if (!courses.length) {
        libraryCourse.innerHTML =
            `<option value="">No active subscriptions</option>`;

        libraryResourceList.innerHTML = `
            <div class="library-empty">
                <h3>Your learning library is waiting</h3>
                <p>
                    Subscribe to a medical course to access its
                    notes, past papers and revision materials.
                </p>
            </div>
        `;

        return;
    }

    libraryCourse.innerHTML = `
        <option value="">Select your course</option>
        ${courses.map(course => `
            <option value="${escapeHTML(course.id)}">
                ${escapeHTML(course.course_name)}
            </option>
        `).join("")}
    `;

    if (courses.length === 1) {
        libraryCourse.value = courses[0].id;
        await loadLibraryResources(courses[0].id);
    } else {
        libraryResourceList.innerHTML =
            `<p class="library-empty">Select a course to view its learning materials.</p>`;
    }
}

// ======================================
// RESET LIBRARY FILTERS
// ======================================

function resetLibraryFilters() {
    if (libraryResourceType) libraryResourceType.value = "";
    if (librarySearch) librarySearch.value = "";
    if (libraryYear) libraryYear.value = "";
    if (librarySemester) librarySemester.value = "";
    if (libraryUnit) libraryUnit.value = "";
}

// ======================================
// LOAD COURSE RESOURCES
// ======================================

async function loadLibraryResources(courseId) {
    if (!courseId || !libraryResourceList) return;

    selectedLibraryCourse = courseId;
    libraryResources = [];

    libraryResourceList.innerHTML =
        `<p class="library-loading">Loading learning materials...</p>`;

    const { data, error } = await supabase
        .from("learning_resources")
        .select(`
            id,
            course_id,
            title,
            description,
            resource_type,
            academic_year,
            semester,
            unit,
            topic,
            storage_path,
            file_size_bytes,
            mime_type,
            created_at
        `)
        .eq("course_id", courseId)
        .eq("is_published", true)
        .order("created_at", { ascending: false });

    if (error) {
        libraryResourceList.innerHTML = `
            <p class="library-message">
                Could not load learning materials. Please try again.
            </p>
        `;

        console.error("Learning resources error:", error);
        return;
    }

    libraryResources = data || [];

    populateLibraryFilters();
    renderLibraryResources();
}

// ======================================
// POPULATE FILTERS
// ======================================

function populateLibraryFilters() {
    if (libraryYear) {
        const years = [
            ...new Set(
                libraryResources
                    .map(resource => resource.academic_year)
                    .filter(Boolean)
            )
        ].sort();

        libraryYear.innerHTML = `
            <option value="">All academic years</option>
            ${years.map(year => `
                <option value="${escapeHTML(year)}">
                    ${escapeHTML(year)}
                </option>
            `).join("")}
        `;
    }

    if (librarySemester) {
        const semesters = [
            ...new Set(
                libraryResources
                    .map(resource => resource.semester)
                    .filter(Boolean)
            )
        ].sort();

        librarySemester.innerHTML = `
            <option value="">All semesters</option>
            ${semesters.map(semester => `
                <option value="${escapeHTML(semester)}">
                    ${escapeHTML(semester)}
                </option>
            `).join("")}
        `;
    }

    if (libraryUnit) {
        const units = [
            ...new Set(
                libraryResources
                    .map(resource => resource.unit)
                    .filter(Boolean)
            )
        ].sort();

        libraryUnit.innerHTML = `
            <option value="">All units</option>
            ${units.map(unit => `
                <option value="${escapeHTML(unit)}">
                    ${escapeHTML(unit)}
                </option>
            `).join("")}
        `;
    }
}

// ======================================
// FILTER RESOURCES
// ======================================

function getFilteredLibraryResources() {
    let filtered = [...libraryResources];

    const type = libraryResourceType?.value || "";
    const search = librarySearch?.value?.trim().toLowerCase() || "";
    const year = libraryYear?.value || "";
    const semester = librarySemester?.value || "";
    const unit = libraryUnit?.value || "";

    if (type) {
        filtered = filtered.filter(
            resource => resource.resource_type === type
        );
    }

    if (year) {
        filtered = filtered.filter(
            resource => String(resource.academic_year) === year
        );
    }

    if (semester) {
        filtered = filtered.filter(
            resource => String(resource.semester) === semester
        );
    }

    if (unit) {
        filtered = filtered.filter(
            resource => resource.unit === unit
        );
    }

    if (search) {
        filtered = filtered.filter(resource => {
            const text = [
                resource.title,
                resource.description,
                resource.topic,
                resource.unit,
                resource.academic_year,
                resource.semester
            ].join(" ").toLowerCase();

            return text.includes(search);
        });
    }

    return filtered;
}

// ======================================
// RESOURCE LABELS
// ======================================

function getResourceTypeLabel(type) {
    const labels = {
        notes: "Notes",
        past_paper: "Past Paper",
        revision: "Revision",
        practical_guide: "Practical Guide",
        reference: "Reference",
        quiz: "Quiz",
        other: "Other"
    };

    return labels[type] || "Learning Material";
}

function formatFileSize(bytes) {
    const size = Number(bytes);

    if (!size || size <= 0) return "";

    if (size < 1024) return `${size} bytes`;

    if (size < 1024 * 1024) {
        return `${(size / 1024).toFixed(1)} KB`;
    }

    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

// ======================================
// RENDER LIBRARY
// ======================================

function renderLibraryResources() {
    if (!libraryResourceList) return;

    const resources = getFilteredLibraryResources();

    if (!resources.length) {
        libraryResourceList.innerHTML = `
            <div class="library-empty">
                <h3>No materials found</h3>
                <p>
                    There are no resources matching your selection.
                    Try changing your filters or search.
                </p>
            </div>
        `;
        return;
    }

    libraryResourceList.innerHTML = resources.map(resource => {
        const typeLabel =
            getResourceTypeLabel(resource.resource_type);

        const metadata = [
            resource.academic_year,
            resource.semester,
            resource.unit,
            resource.topic
        ].filter(Boolean);

        const fileSize =
            formatFileSize(resource.file_size_bytes);

        return `
            <article class="library-resource">

                <div class="library-resource-type">
                    ${escapeHTML(typeLabel)}
                </div>

                <div class="library-resource-content">

                    <h3>${escapeHTML(resource.title)}</h3>

                    ${resource.description
                        ? `<p>${escapeHTML(resource.description)}</p>`
                        : ""
                    }

                    ${metadata.length
                        ? `
                            <div class="library-resource-meta">
                                ${metadata.map(item => `
                                    <span>${escapeHTML(item)}</span>
                                `).join("")}
                            </div>
                        `
                        : ""
                    }

                    ${fileSize
                        ? `<small>${escapeHTML(fileSize)}</small>`
                        : ""
                    }

                    <div class="library-resource-actions">

                        <button
                            type="button"
                            class="library-open-button"
                            data-resource-id="${escapeHTML(resource.id)}"
                            data-resource-action="open"
                        >
                            Open Resource
                        </button>

                        <button
                            type="button"
                            class="library-download-button"
                            data-resource-id="${escapeHTML(resource.id)}"
                            data-resource-action="download"
                        >
                            Download
                        </button>

                    </div>

                </div>
            </article>
        `;
    }).join("");

    libraryResourceList
        .querySelectorAll("[data-resource-action]")
        .forEach(button => {
            button.addEventListener("click", () => {
                handleResourceAction(button);
            });
        });
}

// ======================================
// SECURE RESOURCE ACCESS
// ======================================

async function handleResourceAction(button) {
    const resourceId = button.dataset.resourceId;
    const action = button.dataset.resourceAction;

    const resource = libraryResources.find(
        item => item.id === resourceId
    );

    if (!resource?.storage_path) {
        alert("This resource is currently unavailable.");
        return;
    }

    let newWindow = null;

    if (action === "open") {
        newWindow = window.open("about:blank", "_blank");

        if (!newWindow) {
            alert("Please allow pop-ups to open learning materials.");
            return;
        }

        newWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
                <title>Opening resource...</title>
                <meta name="viewport" content="width=device-width, initial-scale=1">
            </head>
            <body style="font-family:Arial;padding:30px;text-align:center;">
                <p>Opening your learning material...</p>
            </body>
            </html>
        `);

        newWindow.document.close();
    }

    const originalText = button.textContent;

    button.disabled = true;
    button.textContent =
        action === "download"
            ? "Preparing download..."
            : "Opening...";

    try {
        const { data, error } = await supabase.storage
            .from("learning-materials")
            .createSignedUrl(
                resource.storage_path,
                300,
                action === "download"
                    ? { download: true }
                    : {}
            );

        if (error || !data?.signedUrl) {
            throw new Error(
                error?.message || "Could not create a secure resource link."
            );
        }

        if (action === "open") {
            newWindow.location.href = data.signedUrl;
        } else {
            const link = document.createElement("a");

            link.href = data.signedUrl;
            link.target = "_blank";
            link.rel = "noopener noreferrer";

            document.body.appendChild(link);
            link.click();
            link.remove();
        }

    } catch (error) {
        console.error("Resource access error:", error);

        if (newWindow && !newWindow.closed) {
            newWindow.close();
        }

        alert(
            error.message ||
            "Could not open this resource. Please try again."
        );

    } finally {
        button.disabled = false;
        button.textContent = originalText;
    }
}

// ======================================
// LIBRARY COURSE SELECTION
// ======================================

if (libraryCourse) {
    libraryCourse.addEventListener("change", async () => {
        const courseId = libraryCourse.value;

        resetLibraryFilters();

        if (!courseId) {
            selectedLibraryCourse = null;
            libraryResources = [];

            if (libraryResourceList) {
                libraryResourceList.innerHTML =
                    `<p class="library-empty">Select a course to view its materials.</p>`;
            }

            return;
        }

        await loadLibraryResources(courseId);
    });
}

// ======================================
// LIBRARY FILTER EVENTS
// ======================================

[
    libraryResourceType,
    libraryYear,
    librarySemester,
    libraryUnit
].forEach(control => {
    if (control) {
        control.addEventListener("change", renderLibraryResources);
    }
});

if (librarySearch) {
    librarySearch.addEventListener(
        "input",
        renderLibraryResources
    );
}

// ======================================
// LOGOUT
// ======================================

const logoutButton =
    document.getElementById("logoutButton");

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
