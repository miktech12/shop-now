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
            uace_combination_id,
            status,
            starts_at,
            ends_at,
            medical_courses(id, course_code, course_name),
            uace_combinations(id, combination_code, combination_name, subjects, category),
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
                <p>Choose a course below to get started.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = data.map(subscription => {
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

        const planName =
            subscription.subscription_plans?.plan_name || "Subscription";

        const statusLabel =
            status === "active"
                ? "Subscription active"
                : status === "pending"
                    ? "Awaiting payment verification or start date"
                    : status === "expired"
                        ? "Subscription expired"
                        : "Access not yet activated";

        // ---- UACE combination subscription ----
        if (subscription.uace_combination_id) {
            const combo = subscription.uace_combinations || {};
            const code = combo.combination_code || "UACE";
            const name = combo.combination_name || "Combination";
            const subjects = combo.subjects || [];

            const browseButton = status === "active"
                ? `
                    <button
                        type="button"
                        class="browse-materials-link"
                        data-open-uace-library="true"
                    >
                        <span class="browse-materials-text">
                            Browse UACE Materials
                        </span>
                        <span class="browse-materials-arrow" aria-hidden="true">→</span>
                    </button>
                `
                : "";

            return `
                <article class="subscription-item">
                    <h3>${escapeHTML(code)} – ${escapeHTML(name)}</h3>
                    <p>Plan: ${escapeHTML(planName)}</p>
                    <p>Status: ${escapeHTML(status.toUpperCase())}</p>

                    ${expiry
                        ? `<p>Expiry date: ${escapeHTML(expiry)}</p>`
                        : ""
                    }

                    <span class="subscription-status">
                        ${statusLabel}
                    </span>

                    ${subjects.length
                        ? `<p><strong>Subjects:</strong> ${escapeHTML(subjects.join(", "))}</p>`
                        : ""
                    }

                    ${browseButton}
                </article>
            `;
        }

        // ---- Medical course subscription ----
        const courseName =
            subscription.medical_courses?.course_name || "Course";

        const browseMaterialsButton = status === "active"
            ? `
                <a
                    class="browse-materials-link"
                    href="/education/my-course.html?course=${encodeURIComponent(subscription.course_id)}"
                >
                    <span class="browse-materials-text">
                        Browse Materials by Year &amp; Semester
                    </span>
                    <span class="browse-materials-arrow" aria-hidden="true">→</span>
                </a>
            `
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
                    ${statusLabel}
                </span>

                ${browseMaterialsButton}
            </article>
        `;
    }).join("");

    // Wire up the UACE "browse" buttons to jump to the library
    container.querySelectorAll("[data-open-uace-library]").forEach(button => {
        button.addEventListener("click", () => {
            const dropdown = document.getElementById("libraryCourse");
            if (!dropdown) return;

            const option = dropdown.querySelector('option[value="__uace__"]');
            if (!option) return;

            dropdown.value = "__uace__";
            dropdown.dispatchEvent(new Event("change"));
            dropdown.scrollIntoView({ behavior: "smooth", block: "center" });
        });
    });
}

// ======================================
// COURSE CATALOGUE
// ======================================

let availableCategories = [];
let availableCourses = [];
let availablePlans = [];
let availableCombinations = [];

let selectedCategoryId = null;
let selectedCourse = null;
let selectedCombination = null;
let selectedPlan = null;
let currentSelectionType = "course"; // "course" or "combination"

async function loadCourseCatalogue() {
    const catalogue =
        document.getElementById("courseCatalogue");

    const tabsContainer =
        document.getElementById("courseCategoryTabs");

    if (!catalogue) return;

    // Categories (required)
    const {
        data: categories,
        error: categoryError
    } = await supabase
        .from("education_categories")
        .select("id, code, name, display_order")
        .eq("is_available", true)
        .order("display_order");

    if (categoryError) {
        catalogue.innerHTML =
            "<p>Could not load categories. Please refresh.</p>";
        console.error(categoryError);
        return;
    }

    // Courses (medical + UCE)
    const {
        data: courses,
        error: courseError
    } = await supabase
        .from("medical_courses")
        .select("id, course_code, course_name, description, category_id")
        .eq("is_available", true)
        .order("course_name");

    if (courseError) console.error("Courses load error:", courseError);

    // Plans
    const {
        data: plans,
        error: planError
    } = await supabase
        .from("subscription_plans")
        .select("id, plan_code, plan_name, price_ugx, duration_days")
        .eq("is_available", true)
        .order("price_ugx");

    if (planError) console.error("Plans load error:", planError);

    // UACE combinations — independent. If it fails, Medical still loads.
    const {
        data: combos,
        error: combosError
    } = await supabase
        .from("uace_combinations")
        .select("id, combination_code, combination_name, subjects, category")
        .eq("is_available", true)
        .order("category")
        .order("combination_code");

    if (combosError) console.error("UACE combinations load error:", combosError);

    availableCategories = categories || [];
    availableCourses = courses || [];
    availablePlans = plans || [];
    availableCombinations = combos || [];

    if (!availableCategories.length) {
        catalogue.innerHTML =
            "<p>No categories are currently available.</p>";
        return;
    }

    if (
        !selectedCategoryId ||
        !availableCategories.some(cat => cat.id === selectedCategoryId)
    ) {
        selectedCategoryId = availableCategories[0].id;
    }

    renderCategoryTabs(tabsContainer);
    renderCatalogueForCategory(catalogue);
    renderPlans();

    // ---- Preselect from ?course=<uuid> (medical links) ----
    const params = new URLSearchParams(window.location.search);
    const preselectId = params.get("course");

    if (preselectId) {
        const course = availableCourses.find(
            item => item.id === preselectId
        );

        if (course) {
            const courseCategory = availableCategories.find(
                cat => cat.id === course.category_id
            );

            if (courseCategory && courseCategory.id !== selectedCategoryId) {
                selectedCategoryId = courseCategory.id;
                renderCategoryTabs(tabsContainer);
                renderCatalogueForCategory(catalogue);
            }

            selectCourse(course);
        }
    }
}

function renderCategoryTabs(container) {
    if (!container) return;

    container.innerHTML = availableCategories.map(cat => {
        const label = cat.code === "uace" ? "UACE Combinations" : cat.name;

        return `
            <button
                type="button"
                class="category-tab ${cat.id === selectedCategoryId ? "active" : ""}"
                data-category-id="${escapeHTML(cat.id)}"
            >
                ${escapeHTML(label)}
            </button>
        `;
    }).join("");

    container.querySelectorAll("[data-category-id]").forEach(button => {
        button.addEventListener("click", () => {
            selectedCategoryId = button.dataset.categoryId;

            container.querySelectorAll(".category-tab").forEach(tab => {
                tab.classList.toggle(
                    "active",
                    tab.dataset.categoryId === selectedCategoryId
                );
            });

            const catalogue = document.getElementById("courseCatalogue");
            if (catalogue) {
                renderCatalogueForCategory(catalogue);
            }
        });
    });
}

function renderCatalogueForCategory(catalogue) {
    if (!catalogue) return;

    const selectedCat = availableCategories.find(
        cat => cat.id === selectedCategoryId
    );
    const code = selectedCat?.code || "";

    if (code === "uace") {
        renderCombinationsForUace(catalogue);
        return;
    }

    // Medical / UCE — existing behaviour (unchanged)
    catalogue.style.display = "";

    const filtered = availableCourses.filter(
        course => course.category_id === selectedCategoryId
    );

    if (!filtered.length) {
        catalogue.innerHTML =
            "<p>No courses in this category yet.</p>";
        return;
    }

    catalogue.innerHTML = filtered.map((course, index) => `
        <article
            class="dashboard-card"
            style="animation-delay:${index * 0.05}s"
        >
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
}

function renderCombinationsForUace(catalogue) {
    if (!catalogue) return;

    if (!availableCombinations.length) {
        catalogue.style.display = "";
        catalogue.innerHTML =
            "<p>No UACE combinations are currently available.</p>";
        return;
    }

    // Inject combination-group styles once (no need to touch existing CSS files)
    if (!document.getElementById("uace-dashboard-style")) {
        const style = document.createElement("style");
        style.id = "uace-dashboard-style";
        style.textContent = `
            .combination-groups { display: block; }
            .combination-group { margin-bottom: 2rem; }
            .combination-group:last-child { margin-bottom: 0; }
            .combination-group-heading {
                font-size: 0.95rem;
                color: #dfff00;
                text-transform: uppercase;
                letter-spacing: 0.06em;
                margin: 0.5rem 0 0.85rem;
                font-weight: 800;
            }
            .combination-grid {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
                gap: 1rem;
            }
            button.browse-materials-link {
                font-family: inherit;
                cursor: pointer;
            }
        `;
        document.head.appendChild(style);
    }

    catalogue.style.display = "block";

    const groups = ["Science", "Arts", "Commercial & Mixed"];
    let html = '<div class="combination-groups">';

    groups.forEach(group => {
        const list = availableCombinations.filter(
            combo => combo.category === group
        );
        if (!list.length) return;

        html += `
            <div class="combination-group">
                <h3 class="combination-group-heading">${escapeHTML(group)}</h3>
                <div class="combination-grid">
                    ${list.map((combo, index) => `
                        <article
                            class="dashboard-card"
                            style="animation-delay:${index * 0.05}s"
                        >
                            <div class="dashboard-icon">
                                ${escapeHTML(combo.combination_code)}
                            </div>
                            <h3>${escapeHTML(combo.combination_name)}</h3>
                            <p>${escapeHTML((combo.subjects || []).join(" · "))}</p>
                            <button
                                type="button"
                                class="course-select-button"
                                data-combination-id="${escapeHTML(combo.id)}"
                            >
                                View Subscription
                            </button>
                        </article>
                    `).join("")}
                </div>
            </div>
        `;
    });

    html += "</div>";
    catalogue.innerHTML = html;

    catalogue.querySelectorAll("[data-combination-id]").forEach(button => {
        button.addEventListener("click", () => {
            const combo = availableCombinations.find(
                c => c.id === button.dataset.combinationId
            );
            if (combo) selectCombination(combo);
        });
    });
}

// ======================================
// SELECT MEDICAL COURSE
// ======================================

function selectCourse(course) {
    currentSelectionType = "course";
    selectedCourse = course;
    selectedCombination = null;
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
    renderPlans();

    section.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

// ======================================
// SELECT UACE COMBINATION
// ======================================

function selectCombination(combination) {
    currentSelectionType = "combination";
    selectedCombination = combination;
    selectedCourse = null;
    selectedPlan = null;

    const section =
        document.getElementById("subscriptionSection");

    if (!section) return;

    section.hidden = false;

    const label =
        `${combination.combination_code} – ${combination.combination_name}`;

    document.getElementById(
        "selectedCourseName"
    ).textContent = label;

    document.getElementById(
        "summaryCourse"
    ).textContent = label;

    document.getElementById(
        "summaryPlan"
    ).textContent = "None";

    document.getElementById(
        "summaryPrice"
    ).textContent = "UGX 0";

    updatePlanButtons();
    renderPlans();

    section.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });
}

// ======================================
// DISPLAY PLANS
// ======================================

function renderPlans() {
    const type = currentSelectionType === "combination"
        ? "combination"
        : "course";

    const codes = type === "combination"
        ? ["UACE_MONTHLY", "UACE_YEARLY"]
        : ["monthly", "yearly"];

    document.querySelectorAll(".plan-option").forEach((button, index) => {
        const code = codes[index];
        if (!code) return;

        button.dataset.plan = code;

        const plan = availablePlans.find(
            item => item.plan_code === code
        );

        if (!plan) {
            button.disabled = true;
            button.style.display = "none";
            return;
        }

        button.style.display = "flex";
        button.disabled = false;

        const nameElement = button.querySelector(".plan-name");
        if (nameElement) {
            nameElement.textContent = plan.plan_name;
        }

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

    const hasSelection = currentSelectionType === "combination"
        ? (selectedCombination && selectedPlan)
        : (selectedCourse && selectedPlan);

    if (hasSelection) {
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
    const hasSelection = currentSelectionType === "combination"
        ? (selectedCombination && selectedPlan)
        : (selectedCourse && selectedPlan);

    if (!hasSelection) return;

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
        if (!selectedCourse && !selectedCombination) return;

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

        const name = currentSelectionType === "combination"
            ? `${selectedCombination.combination_code} – ${selectedCombination.combination_name}`
            : selectedCourse.course_name;

        document.getElementById(
            "summaryCourse"
        ).textContent = name;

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

        const hasSelection = currentSelectionType === "combination"
            ? (selectedCombination && selectedPlan)
            : (selectedCourse && selectedPlan);

        if (!hasSelection) {
            showMessage(
                paymentMessage,
                "Please select a course or combination and a plan first."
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

            let data, error;

            if (currentSelectionType === "combination") {
                const result = await supabase.rpc(
                    "student_submit_uace_payment_v2",
                    {
                        p_combination_id: selectedCombination.id,
                        p_plan_id: selectedPlan.id,
                        p_payment_provider: provider,
                        p_transaction_reference: reference
                    }
                );

                data = result.data;
                error = result.error;
            } else {
                const result = await supabase.functions.invoke(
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

                data = result.data;
                error = result.error;
            }

            if (error) {
                throw new Error(
                    data?.error ||
                    data?.message ||
                    error.message ||
                    "Payment submission failed."
                );
            }

            if (!data?.success) {
                throw new Error(
                    data?.error ||
                    data?.message ||
                    "Payment submission failed."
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
// LOAD ACTIVE SUBSCRIBED COURSES (medical + UACE)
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
            uace_combination_id,
            status,
            starts_at,
            ends_at,
            medical_courses(id, course_name),
            uace_combinations(id, combination_code, combination_name, subjects)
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
    let hasUace = false;

    librarySubscriptions.forEach(subscription => {
        const course = subscription.medical_courses;

        if (subscription.course_id && course?.id) {
            courseMap.set(course.id, course);
        }

        if (subscription.uace_combination_id) {
            hasUace = true;
        }
    });

    const courses = Array.from(courseMap.values());
    const totalOptions = courses.length + (hasUace ? 1 : 0);

    if (totalOptions === 0) {
        libraryCourse.innerHTML =
            `<option value="">No active subscriptions</option>`;

        libraryResourceList.innerHTML = `
            <div class="library-empty">
                <h3>Your learning library is waiting</h3>
                <p>
                    Subscribe to a course to access its
                    notes, past papers and revision materials.
                </p>
            </div>
        `;

        return;
    }

    let optionsHTML = `<option value="">Select your course</option>`;

    optionsHTML += courses.map(course => `
        <option value="${escapeHTML(course.id)}">
            ${escapeHTML(course.course_name)}
        </option>
    `).join("");

    if (hasUace) {
        optionsHTML += `<option value="__uace__">UACE — All subscribed subjects</option>`;
    }

    libraryCourse.innerHTML = optionsHTML;

    if (totalOptions === 1) {
        if (hasUace && courses.length === 0) {
            libraryCourse.value = "__uace__";
            await loadLibraryResources("__uace__");
        } else if (courses.length === 1) {
            libraryCourse.value = courses[0].id;
            await loadLibraryResources(courses[0].id);
        }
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
// LOAD COURSE OR UACE RESOURCES
// ======================================

async function loadLibraryResources(courseOrSentinel) {
    if (!courseOrSentinel || !libraryResourceList) return;

    selectedLibraryCourse = courseOrSentinel;
    libraryResources = [];

    libraryResourceList.innerHTML =
        `<p class="library-loading">Loading learning materials...</p>`;

    const baseSelect = `
        id,
        course_id,
        title,
        description,
        resource_type,
        academic_year,
        semester,
        unit,
        topic,
        subject_name,
        uace_combination_id,
        storage_path,
        file_size_bytes,
        mime_type,
        created_at
    `;

    let query = supabase
        .from("learning_resources")
        .select(baseSelect)
        .eq("is_published", true)
        .order("created_at", { ascending: false });

    if (courseOrSentinel === "__uace__") {
        query = query.not("uace_combination_id", "is", null);
    } else {
        query = query.eq("course_id", courseOrSentinel);
    }

    const { data, error } = await query;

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
                resource.subject_name,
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
            resource.subject_name,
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
        const value = libraryCourse.value;

        resetLibraryFilters();

        if (!value) {
            selectedLibraryCourse = null;
            libraryResources = [];

            if (libraryResourceList) {
                libraryResourceList.innerHTML =
                    `<p class="library-empty">Select a course to view its materials.</p>`;
            }

            return;
        }

        await loadLibraryResources(value);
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
