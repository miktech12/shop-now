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

    if (subscription.starts_at &&
        new Date(subscription.starts_at).getTime() > now) {
        return false;
    }

    if (subscription.ends_at &&
        new Date(subscription.ends_at).getTime() <= now) {
        return false;
    }

    return true;
}

function getEffectiveStatus(subscription) {
    if (subscription.status === "active" && !isSubscriptionCurrentlyActive(subscription)) {
        if (subscription.ends_at &&
            new Date(subscription.ends_at).getTime() <= Date.now()) {
            return "expired";
        }
        return "pending";
    }
    return subscription.status || "pending";
}

// ======================================
// REGISTRATION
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

            if (button) {
                button.disabled = true;
                button.textContent = "Creating account...";
            }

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

            if (error) throw new Error(error.message || "Registration failed.");
            if (!data?.success) {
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

        const button = loginForm.querySelector("button[type='submit']");
        const message = document.getElementById("authMessage");
        const phoneInput = document.getElementById("phone").value;
        const password = document.getElementById("password").value;

        try {
            const phone = normalizePhone(phoneInput);
            if (!password) throw new Error("Enter your password.");

            if (button) {
                button.disabled = true;
                button.textContent = "Logging in...";
            }

            showMessage(message, "");

            const { data, error } = await supabase.functions.invoke(
                "login-student",
                { body: { phone, password } }
            );

            if (error) {
                console.error("LOGIN FUNCTION ERROR:", error);
                console.error("LOGIN RESPONSE DATA:", data);

                let details = error.message;

                try {
                    if (error.context) {
                        const response = await error.context.clone().json();
                        console.error("SUPABASE ERROR RESPONSE:", response);
                        details = response.error || response.message || JSON.stringify(response);
                    }
                } catch (readError) {
                    console.error("Could not read error response:", readError);
                }

                throw new Error(details || "Login failed. Please try again.");
            }

            if (!data?.success ||
                !data.session?.access_token ||
                !data.session?.refresh_token) {
                throw new Error(data?.error || "Invalid login response.");
            }

            const { error: sessionError } = await supabase.auth.setSession({
                access_token: data.session.access_token,
                refresh_token: data.session.refresh_token
            });

            if (sessionError) {
                throw new Error("Could not establish your login session. Please try again.");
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
// DASHBOARD
// ======================================

async function loadDashboard() {
    const dashboardName = document.getElementById("studentName");
    if (!dashboardName) return;

    try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();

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
            if (phoneElement) phoneElement.textContent = profile.phone;
        }

        await loadMyCourses(user.id);
        await loadCourseCatalogue();
        await loadLibraryCourses(user.id);

    } catch (error) {
        console.error("Dashboard error:", error);
    }
}

// ======================================
// MY SUBSCRIPTIONS (MEDICAL + UACE)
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
            uace_combinations(id, combination_code, combination_name, subjects),
            subscription_plans(plan_name, price_ugx, duration_days)
        `)
        .eq("student_id", studentId)
        .order("created_at", { ascending: false });

    if (error) {
        container.innerHTML = "<p>Could not load your subscriptions. Please refresh.</p>";
        console.error("Subscription loading error:", error);
        return;
    }

    if (!data?.length) {
        container.innerHTML = `
            <div class="subscription-item">
                <h3>No subscriptions yet</h3>
                <p>Choose a Medical course or UACE combination below to get started.</p>
            </div>
        `;
        return;
    }

    container.innerHTML = data.map(subscription => {
        const isUACE = Boolean(subscription.uace_combination_id);
        const target = isUACE
            ? subscription.uace_combinations
            : subscription.medical_courses;

        const targetName = isUACE
            ? (target?.combination_code || "UACE") + " — " +
              (target?.combination_name || "UACE Combination")
            : (target?.course_name || "Medical Course");

        const planName = subscription.subscription_plans?.plan_name || "Subscription";
        const status = getEffectiveStatus(subscription);
        const expiry = subscription.ends_at
            ? new Date(subscription.ends_at).toLocaleDateString("en-UG")
            : "";

        const subjects = isUACE && Array.isArray(target?.subjects)
            ? `<p>Subjects: ${target.subjects.map(escapeHTML).join(", ")}</p>`
            : "";

        return `
            <article class="subscription-item">
                <h3>${escapeHTML(targetName)}</h3>
                <p>${isUACE ? "UACE combination" : "Medical course"}</p>
                <p>Plan: ${escapeHTML(planName)}</p>
                <p>Status: ${escapeHTML(String(status).toUpperCase())}</p>
                ${subjects}
                ${expiry ? `<p>Expiry date: ${escapeHTML(expiry)}</p>` : ""}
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
            </article>
        `;
    }).join("");
}

// ======================================
// COURSE CATALOGUE DATA
// ======================================

let availableCategories = [];
let availableCourses = [];
let availablePlans = [];
let availableUACECombinations = [];

let selectedCategoryId = null;
let selectedCourse = null;
let selectedCombination = null;
let selectedPlan = null;
let selectedTargetType = "medical";
let activeCatalogueTab = "medical";

function getPlanCodeForSelection(button) {
    const duration = button.dataset.plan;

    if (selectedTargetType === "uace") {
        if (duration === "monthly") return "UACE_MONTHLY";
        if (duration === "yearly") return "UACE_YEARLY";
        return duration;
    }

    return duration;
}

// ======================================
// LOAD CATALOGUE
// ======================================

async function loadCourseCatalogue() {
    const catalogue = document.getElementById("courseCatalogue");
    const tabsContainer = document.getElementById("courseCategoryTabs");

    if (!catalogue) return;

    const [
        { data: categories, error: categoryError },
        { data: courses, error: courseError },
        { data: plans, error: planError },
        { data: combinations, error: combinationError }
    ] = await Promise.all([
        supabase
            .from("education_categories")
            .select("id, code, name, display_order")
            .eq("is_available", true)
            .order("display_order"),
        supabase
            .from("medical_courses")
            .select("id, course_code, course_name, description, category_id")
            .eq("is_available", true)
            .order("course_name"),
        supabase
            .from("subscription_plans")
            .select("id, plan_code, plan_name, price_ugx, duration_days")
            .eq("is_available", true)
            .order("price_ugx"),
        supabase
            .from("uace_combinations")
            .select("id, combination_code, combination_name, category, subjects, description, display_order")
            .eq("is_available", true)
            .order("display_order")
    ]);

    if (categoryError || courseError || planError || combinationError) {
        catalogue.innerHTML = "<p>Could not load the catalogue. Please refresh.</p>";
        console.error("Catalogue errors:", {
            categoryError, courseError, planError, combinationError
        });
        return;
    }

    availableCategories = categories || [];
    availableCourses = courses || [];
    availablePlans = plans || [];
    availableUACECombinations = combinations || [];

    if (availableCategories.length && !availableCategories.some(cat => cat.id === selectedCategoryId)) {
        selectedCategoryId = availableCategories[0].id;
    }

    injectCatalogueModeTabs();
    renderCategoryTabs(tabsContainer);
    renderPlans();
    renderActiveCatalogue();

    const params = new URLSearchParams(window.location.search);
    const preselectId = params.get("course");

    if (preselectId) {
        const course = availableCourses.find(item => item.id === preselectId);
        if (course) {
            activeCatalogueTab = "medical";
            selectedTargetType = "medical";
            selectedCombination = null;

            const courseCategory = availableCategories.find(cat => cat.id === course.category_id);
            if (courseCategory) selectedCategoryId = courseCategory.id;

            updateCatalogueModeTabs();
            renderCategoryTabs(tabsContainer);
            renderActiveCatalogue();
            selectCourse(course);
        }
    }
}

// ======================================
// MEDICAL / UACE CATALOGUE SWITCHER
// ======================================

function injectCatalogueModeTabs() {
    const catalogue = document.getElementById("courseCatalogue");
    if (!catalogue) return;

    let switcher = document.getElementById("catalogueModeTabs");

    if (!switcher) {
        switcher = document.createElement("div");
        switcher.id = "catalogueModeTabs";
        switcher.className = "catalogue-mode-tabs";
        switcher.style.cssText = "display:flex;gap:10px;flex-wrap:wrap;margin:0 0 18px;";

        const tabs = document.getElementById("courseCategoryTabs");
        if (tabs?.parentNode) {
            tabs.parentNode.insertBefore(switcher, tabs);
        } else {
            catalogue.parentNode.insertBefore(switcher, catalogue);
        }
    }

    switcher.innerHTML = `
        <button type="button" class="category-tab ${activeCatalogueTab === "medical" ? "active" : ""}" data-catalogue-mode="medical">
            Medical &amp; Allied Health
        </button>
        <button type="button" class="category-tab ${activeCatalogueTab === "uace" ? "active" : ""}" data-catalogue-mode="uace">
            UACE Combinations
        </button>
    `;

    switcher.querySelectorAll("[data-catalogue-mode]").forEach(button => {
        button.addEventListener("click", () => {
            activeCatalogueTab = button.dataset.catalogueMode;
            selectedTargetType = activeCatalogueTab;
            selectedCourse = null;
            selectedCombination = null;
            selectedPlan = null;

            const section = document.getElementById("subscriptionSection");
            if (section) section.hidden = true;

            updateCatalogueModeTabs();
            renderActiveCatalogue();
            renderPlans();
        });
    });

    updateCatalogueModeTabs();
}

function updateCatalogueModeTabs() {
    const switcher = document.getElementById("catalogueModeTabs");
    if (!switcher) return;

    switcher.querySelectorAll("[data-catalogue-mode]").forEach(button => {
        button.classList.toggle(
            "active",
            button.dataset.catalogueMode === activeCatalogueTab
        );
    });

    const categoryTabs = document.getElementById("courseCategoryTabs");
    if (categoryTabs) {
        categoryTabs.hidden = activeCatalogueTab !== "medical";
    }
}

function renderActiveCatalogue() {
    const catalogue = document.getElementById("courseCatalogue");
    const categoryTabs = document.getElementById("courseCategoryTabs");
    if (!catalogue) return;

    if (activeCatalogueTab === "uace") {
        if (categoryTabs) categoryTabs.hidden = true;
        renderUACECombinations(catalogue);
    } else {
        if (categoryTabs) categoryTabs.hidden = false;
        renderCatalogueForCategory(catalogue);
    }
}

// ======================================
// MEDICAL CATEGORY TABS AND COURSES
// ======================================

function renderCategoryTabs(container) {
    if (!container) return;

    container.innerHTML = availableCategories.map(cat => `
        <button
            type="button"
            class="category-tab ${cat.id === selectedCategoryId ? "active" : ""}"
            data-category-id="${escapeHTML(cat.id)}"
        >
            ${escapeHTML(cat.name)}
        </button>
    `).join("");

    container.querySelectorAll("[data-category-id]").forEach(button => {
        button.addEventListener("click", () => {
            selectedCategoryId = button.dataset.categoryId;

            container.querySelectorAll(".category-tab").forEach(tab => {
                tab.classList.toggle(
                    "active",
                    tab.dataset.categoryId === selectedCategoryId
                );
            });

            renderCatalogueForCategory(document.getElementById("courseCatalogue"));
        });
    });
}

function renderCatalogueForCategory(catalogue) {
    if (!catalogue) return;

    const filtered = availableCourses.filter(
        course => course.category_id === selectedCategoryId
    );

    if (!filtered.length) {
        catalogue.innerHTML = "<p>No courses in this category yet.</p>";
        return;
    }

    catalogue.innerHTML = filtered.map((course, index) => `
        <article class="dashboard-card" style="animation-delay:${index * 0.05}s">
            <div class="dashboard-icon">${String(index + 1).padStart(2, "0")}</div>
            <h3>${escapeHTML(course.course_name)}</h3>
            <p>${escapeHTML(course.description || "Access learning resources and revision materials.")}</p>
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
            const course = availableCourses.find(item => item.id === button.dataset.courseId);
            if (course) selectCourse(course);
        });
    });
}

// ======================================
// UACE COMBINATIONS CATALOGUE
// ======================================

function renderUACECombinations(catalogue) {
    if (!catalogue) return;

    if (!availableUACECombinations.length) {
        catalogue.innerHTML = "<p>No UACE combinations are currently available.</p>";
        return;
    }

    const categoryOrder = ["Science", "Arts", "Commercial & Mixed"];
    const grouped = categoryOrder
        .map(category => ({
            category,
            combinations: availableUACECombinations.filter(item => item.category === category)
        }))
        .filter(group => group.combinations.length);

    catalogue.innerHTML = grouped.map(group => `
        <section class="uace-combination-group" style="margin-bottom:26px;">
            <h2>${escapeHTML(group.category)}</h2>
            <div class="uace-combination-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;">
                ${group.combinations.map((combination, index) => `
                    <article class="dashboard-card" style="animation-delay:${index * 0.03}s">
                        <div class="dashboard-icon">${escapeHTML(combination.combination_code)}</div>
                        <h3>${escapeHTML(combination.combination_code)}</h3>
                        <p>${escapeHTML(combination.combination_name)}</p>
                        <p><strong>Subjects</strong></p>
                        <p>${(combination.subjects || []).map(escapeHTML).join(" • ")}</p>
                        <button
                            type="button"
                            class="course-select-button"
                            data-uace-combination-id="${escapeHTML(combination.id)}"
                        >
                            Subscribe to ${escapeHTML(combination.combination_code)}
                        </button>
                    </article>
                `).join("")}
            </div>
        </section>
    `).join("");

    catalogue.querySelectorAll("[data-uace-combination-id]").forEach(button => {
        button.addEventListener("click", () => {
            const combination = availableUACECombinations.find(
                item => item.id === button.dataset.uaceCombinationId
            );
            if (combination) selectUACECombination(combination);
        });
    });
}

// ======================================
// SELECT MEDICAL COURSE OR UACE COMBINATION
// ======================================

function selectCourse(course) {
    selectedTargetType = "medical";
    activeCatalogueTab = "medical";
    selectedCourse = course;
    selectedCombination = null;
    selectedPlan = null;

    updateCatalogueModeTabs();

    const section = document.getElementById("subscriptionSection");
    if (!section) return;

    section.hidden = false;

    const title = document.getElementById("selectedCourseName");
    if (title) title.textContent = course.course_name;

    const summaryCourse = document.getElementById("summaryCourse");
    if (summaryCourse) summaryCourse.textContent = course.course_name;

    const summaryPlan = document.getElementById("summaryPlan");
    if (summaryPlan) summaryPlan.textContent = "None";

    const summaryPrice = document.getElementById("summaryPrice");
    if (summaryPrice) summaryPrice.textContent = "UGX 0";

    updatePlanButtons();

    section.scrollIntoView({ behavior: "smooth", block: "start" });
}

function selectUACECombination(combination) {
    selectedTargetType = "uace";
    activeCatalogueTab = "uace";
    selectedCourse = null;
    selectedCombination = combination;
    selectedPlan = null;

    updateCatalogueModeTabs();

    const section = document.getElementById("subscriptionSection");
    if (!section) return;

    section.hidden = false;

    const displayName = `${combination.combination_code} — ${combination.combination_name}`;
    const title = document.getElementById("selectedCourseName");
    if (title) title.textContent = displayName;

    const summaryCourse = document.getElementById("summaryCourse");
    if (summaryCourse) summaryCourse.textContent = displayName;

    const summaryPlan = document.getElementById("summaryPlan");
    if (summaryPlan) summaryPlan.textContent = "None";

    const summaryPrice = document.getElementById("summaryPrice");
    if (summaryPrice) summaryPrice.textContent = "UGX 0";

    updatePlanButtons();
    section.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ======================================
// DISPLAY PLANS
// ======================================

function renderPlans() {
    document.querySelectorAll(".plan-option").forEach(button => {
        const planCode = getPlanCodeForSelection(button);
        const plan = availablePlans.find(item => item.plan_code === planCode);

        if (!plan) {
            button.disabled = true;
            button.style.display = "none";
            return;
        }

        button.style.display = "flex";
        button.disabled = false;

        const priceElement = button.querySelector("strong");
        const durationElement = button.querySelector("small");

        if (priceElement) priceElement.textContent = formatUGX(plan.price_ugx);
        if (durationElement) {
            durationElement.textContent = `${plan.duration_days} days of access`;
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

    renderPlans();
    hidePaymentSection();
    updateContinueButton();
}

function updateContinueButton() {
    const button = document.getElementById("subscriptionContinue");
    if (!button) return;

    const hasTarget = selectedTargetType === "uace"
        ? Boolean(selectedCombination)
        : Boolean(selectedCourse);

    if (hasTarget && selectedPlan) {
        button.disabled = false;
        button.textContent = "Continue to Payment";
    } else {
        button.disabled = true;
        button.textContent = "Select a plan to continue";
    }
}

function hidePaymentSection() {
    const section = document.getElementById("paymentSection");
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
    const hasTarget = selectedTargetType === "uace"
        ? Boolean(selectedCombination)
        : Boolean(selectedCourse);

    if (!hasTarget || !selectedPlan) return;

    const section = document.getElementById("paymentSection");
    if (!section) return;

    const amount = document.getElementById("paymentAmount");
    if (amount) amount.textContent = formatUGX(selectedPlan.price_ugx);

    section.hidden = false;
    section.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ======================================
// PLAN SELECTION
// ======================================

document.querySelectorAll(".plan-option").forEach(button => {
    button.addEventListener("click", () => {
        const hasTarget = selectedTargetType === "uace"
            ? Boolean(selectedCombination)
            : Boolean(selectedCourse);

        if (!hasTarget) return;

        const planCode = getPlanCodeForSelection(button);
        const plan = availablePlans.find(item => item.plan_code === planCode);
        if (!plan) return;

        selectedPlan = plan;
        hidePaymentSection();

        document.querySelectorAll(".plan-option").forEach(item => {
            item.classList.remove("selected");
        });

        button.classList.add("selected");

        const summaryCourse = document.getElementById("summaryCourse");
        if (summaryCourse) {
            summaryCourse.textContent = selectedTargetType === "uace"
                ? `${selectedCombination.combination_code} — ${selectedCombination.combination_name}`
                : selectedCourse.course_name;
        }

        const summaryPlan = document.getElementById("summaryPlan");
        if (summaryPlan) summaryPlan.textContent = plan.plan_name;

        const summaryPrice = document.getElementById("summaryPrice");
        if (summaryPrice) summaryPrice.textContent = formatUGX(plan.price_ugx);

        updateContinueButton();
    });
});

// ======================================
// CONTINUE TO PAYMENT
// ======================================

const subscriptionContinue = document.getElementById("subscriptionContinue");

if (subscriptionContinue) {
    subscriptionContinue.addEventListener("click", () => {
        const hasTarget = selectedTargetType === "uace"
            ? Boolean(selectedCombination)
            : Boolean(selectedCourse);

        if (!hasTarget || !selectedPlan) return;
        openPaymentSection();
    });
}


// ======================================
// PAYMENT SUBMISSION (MEDICAL + UACE)
// ======================================

const paymentForm = document.getElementById("paymentForm");

if (paymentForm) {
    paymentForm.addEventListener("submit", async event => {
        event.preventDefault();

        const paymentMessage = document.getElementById("paymentMessage");
        const submitButton = document.getElementById("paymentSubmit");

        const hasTarget = selectedTargetType === "uace"
            ? Boolean(selectedCombination)
            : Boolean(selectedCourse);

        if (!hasTarget || !selectedPlan) {
            showMessage(paymentMessage, "Please select a course or UACE combination and a plan first.");
            return;
        }

        const provider = document.getElementById("paymentProvider")?.value;
        const reference = document.getElementById("transactionReference")?.value.trim();

        if (!provider) {
            showMessage(paymentMessage, "Please select the network you used.");
            return;
        }

        if (!/^[A-Za-z0-9\-_]{4,64}$/.test(reference || "")) {
            showMessage(
                paymentMessage,
                "Transaction reference must be 4–64 letters, numbers, dashes or underscores."
            );
            return;
        }

        try {
            if (submitButton) {
                submitButton.disabled = true;
                submitButton.textContent = "Submitting...";
            }

            showMessage(paymentMessage, "Submitting your payment details...");

            let data;
            let error;

            if (selectedTargetType === "uace") {
                ({ data, error } = await supabase.rpc(
                    "student_submit_uace_payment_v2",
                    {
                        p_combination_id: selectedCombination.id,
                        p_plan_id: selectedPlan.id,
                        p_payment_provider: provider,
                        p_transaction_reference: reference
                    }
                ));
            } else {
                ({ data, error } = await supabase.functions.invoke(
                    "student-submit-payment",
                    {
                        body: {
                            course_id: selectedCourse.id,
                            plan_id: selectedPlan.id,
                            payment_provider: provider,
                            transaction_reference: reference
                        }
                    }
                ));
            }

            if (error) {
                throw new Error(
                    data?.error ||
                    error.message ||
                    "Payment submission failed."
                );
            }

            if (!data?.success) {
                throw new Error(data?.error || data?.message || "Payment submission failed.");
            }

            showMessage(
                paymentMessage,
                data.message || "Payment submitted. Awaiting administrator verification.",
                "success"
            );

            paymentForm.reset();

            const { data: sessionData } = await supabase.auth.getSession();
            if (sessionData?.session) {
                await loadMyCourses(sessionData.session.user.id);
                await loadLibraryCourses(sessionData.session.user.id);
            }

        } catch (error) {
            console.error("Payment submission error:", error);
            showMessage(paymentMessage, error.message || "Could not submit payment.");
        } finally {
            if (submitButton) {
                submitButton.disabled = false;
                submitButton.textContent = "Submit Payment for Verification";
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

const libraryCourse = document.getElementById("libraryCourse");
const libraryResourceType = document.getElementById("libraryResourceType");
const librarySearch = document.getElementById("librarySearch");
const libraryYear = document.getElementById("libraryYear");
const librarySemester = document.getElementById("librarySemester");
const libraryUnit = document.getElementById("libraryUnit");
const libraryResourceList = document.getElementById("libraryResourceList");

// ======================================
// LOAD ACTIVE SUBSCRIPTIONS FOR LIBRARY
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

    librarySubscriptions = (data || []).filter(isSubscriptionCurrentlyActive);

    const courseMap = new Map();
    let hasActiveUACE = false;

    librarySubscriptions.forEach(subscription => {
        if (subscription.course_id && subscription.medical_courses?.id) {
            const course = subscription.medical_courses;
            courseMap.set(course.id, course);
        }

        if (subscription.uace_combination_id && subscription.uace_combinations?.id) {
            hasActiveUACE = true;
        }
    });

    const courses = Array.from(courseMap.values());

    const options = [
        `<option value="">Select a course or programme</option>`,
        ...courses.map(course => `
            <option value="medical:${escapeHTML(course.id)}">
                Medical: ${escapeHTML(course.course_name)}
            </option>
        `)
    ];

    if (hasActiveUACE) {
        options.push(`<option value="uace:all">UACE: All subscribed subjects</option>`);
    }

    libraryCourse.innerHTML = options.join("");

    if (!courses.length && !hasActiveUACE) {
        libraryCourse.innerHTML = `<option value="">No active subscriptions</option>`;
        libraryResourceList.innerHTML = `
            <div class="library-empty">
                <h3>Your learning library is waiting</h3>
                <p>
                    Subscribe to a Medical course or UACE combination to access
                    notes, past papers and revision materials.
                </p>
            </div>
        `;
        return;
    }

    if (courses.length === 1 && !hasActiveUACE) {
        libraryCourse.value = `medical:${courses[0].id}`;
        await loadLibraryResources(libraryCourse.value);
    } else if (!courses.length && hasActiveUACE) {
        libraryCourse.value = "uace:all";
        await loadLibraryResources("uace:all");
    } else {
        libraryResourceList.innerHTML =
            `<p class="library-empty">Select a course or programme to view its learning materials.</p>`;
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
// LOAD MEDICAL OR UACE RESOURCES
// ======================================

async function loadLibraryResources(selection) {
    if (!selection || !libraryResourceList) return;

    selectedLibraryCourse = selection;
    libraryResources = [];

    libraryResourceList.innerHTML =
        `<p class="library-loading">Loading learning materials...</p>`;

    let query = supabase
        .from("learning_resources")
        .select(`
            id,
            course_id,
            uace_combination_id,
            subject_name,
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
        .eq("is_published", true);

    if (selection.startsWith("medical:")) {
        const courseId = selection.slice("medical:".length);
        query = query.eq("course_id", courseId);
    } else if (selection === "uace:all") {
        // RLS checks that the logged-in student has an active subscription
        // to at least one combination containing the resource subject.
        query = query.is("course_id", null).not("uace_combination_id", "is", null);
    } else {
        return;
    }

    const { data, error } = await query.order("created_at", { ascending: false });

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
// POPULATE LIBRARY FILTERS
// ======================================

function populateLibraryFilters() {
    if (libraryYear) {
        const years = [...new Set(
            libraryResources.map(resource => resource.academic_year).filter(Boolean)
        )].sort();

        libraryYear.innerHTML = `
            <option value="">All academic years</option>
            ${years.map(year => `
                <option value="${escapeHTML(year)}">${escapeHTML(year)}</option>
            `).join("")}
        `;
    }

    if (librarySemester) {
        const semesters = [...new Set(
            libraryResources.map(resource => resource.semester).filter(Boolean)
        )].sort();

        librarySemester.innerHTML = `
            <option value="">All semesters</option>
            ${semesters.map(semester => `
                <option value="${escapeHTML(semester)}">${escapeHTML(semester)}</option>
            `).join("")}
        `;
    }

    if (libraryUnit) {
        const units = [...new Set(
            libraryResources.map(resource => resource.unit).filter(Boolean)
        )].sort();

        libraryUnit.innerHTML = `
            <option value="">All units</option>
            ${units.map(unit => `
                <option value="${escapeHTML(unit)}">${escapeHTML(unit)}</option>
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
        filtered = filtered.filter(resource =>
            resource.resource_type === type
        );
    }

    if (year) {
        filtered = filtered.filter(resource =>
            String(resource.academic_year) === year
        );
    }

    if (semester) {
        filtered = filtered.filter(resource =>
            String(resource.semester) === semester
        );
    }

    if (unit) {
        filtered = filtered.filter(resource =>
            resource.unit === unit
        );
    }

    if (search) {
        filtered = filtered.filter(resource => {
            const text = [
                resource.subject_name,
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

    if (size < 1024) {
        return `${size} bytes`;
    }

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
        const typeLabel = getResourceTypeLabel(resource.resource_type);

        const metadata = [
            resource.subject_name,
            resource.academic_year,
            resource.semester,
            resource.unit,
            resource.topic
        ].filter(Boolean);

        const fileSize = formatFileSize(resource.file_size_bytes);

        return `
            <article class="library-resource">
                <div class="library-resource-type">
                    ${escapeHTML(typeLabel)}
                </div>

                <div class="library-resource-content">
                    <h3>${escapeHTML(resource.title)}</h3>

                    ${resource.description ? `
                        <p>${escapeHTML(resource.description)}</p>
                    ` : ""}

                    ${metadata.length ? `
                        <div class="library-resource-meta">
                            ${metadata.map(item => `
                                <span>${escapeHTML(item)}</span>
                            `).join("")}
                        </div>
                    ` : ""}

                    ${fileSize ? `
                        <small>${escapeHTML(fileSize)}</small>
                    ` : ""}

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
    button.textContent = action === "download"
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
                error?.message ||
                "Could not create a secure resource link."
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
// LIBRARY SELECTION AND FILTER EVENTS
// ======================================

if (libraryCourse) {
    libraryCourse.addEventListener("change", async () => {
        const selection = libraryCourse.value;

        resetLibraryFilters();

        if (!selection) {
            selectedLibraryCourse = null;
            libraryResources = [];

            if (libraryResourceList) {
                libraryResourceList.innerHTML = `
                    <p class="library-empty">
                        Select a course or programme to view its materials.
                    </p>
                `;
            }

            return;
        }

        await loadLibraryResources(selection);
    });
}

[
    libraryResourceType,
    libraryYear,
    librarySemester,
    libraryUnit
].forEach(control => {
    if (control) {
        control.addEventListener(
            "change",
            renderLibraryResources
        );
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
