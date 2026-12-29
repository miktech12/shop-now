import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

const SUPABASE_URL = "https://lvcpgeicrulwciiydtia.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EPvtUTQN6dOtIWUj9fIzkQ_XbYDRo51";

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const catalogue = document.getElementById("courseCatalogue");
const searchInput = document.getElementById("courseSearch");

const UACE_LINK = "https://www.pumeka.com/education/uace/";

// Fixed UACE subjects shown instead of the UACE rows from the database
const uaceSubjects = [
  {
    course_name: "Sciences",
    description: "Advanced level resources, revision notes, past papers and examination preparation.",
    categoryCode: "uace",
    categoryName: "UACE (A-Level)",
    link: UACE_LINK
  },
  {
    course_name: "Arts",
    description: "Advanced level resources, revision notes, past papers and examination preparation.",
    categoryCode: "uace",
    categoryName: "UACE (A-Level)",
    link: UACE_LINK
  }
];

let allCourses = [];
let categoriesById = {};

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[c]);
}

function categoryLink(code) {
  const map = {
    medical: "/education/medical/",
    uce: "/education/uce/",
    uace: "/education/uace/"
  };
  return map[code] || "/education/";
}

function categoryName(code) {
  const map = {
    medical: "Medical & Allied Health",
    uce: "UCE (O-Level)",
    uace: "UACE (A-Level)"
  };
  return map[code] || "Course";
}

function displayCourses(search = "") {
  if (!catalogue) return;

  const query = search.trim().toLowerCase();

  const filtered = query
    ? allCourses.filter(course => {
        const text = [
          course.course_name,
          course.description || "",
          course.categoryCode,
          course.categoryName
        ].join(" ").toLowerCase();
        return text.includes(query);
      })
    : allCourses;

  catalogue.innerHTML = "";

  if (filtered.length === 0) {
    const empty = document.createElement("p");
    empty.className = "no-courses";
    empty.textContent = query
      ? `No courses found for "${search.trim()}". Try another search.`
      : "No courses available yet.";
    catalogue.appendChild(empty);
    return;
  }

  filtered.forEach(course => {
    const card = document.createElement("article");
    card.className = "course-card";

    const categoryBadge = document.createElement("span");
    categoryBadge.className = "course-category";
    categoryBadge.textContent = categoryName(course.categoryCode);

    const heading = document.createElement("h3");
    heading.textContent = course.course_name;

    const description = document.createElement("p");
    description.textContent = course.description || "";

    const link = document.createElement("a");
    link.href = course.link;
    link.className = "course-link";
    link.textContent = "Explore course →";

    card.append(categoryBadge, heading, description, link);
    catalogue.appendChild(card);
  });
}

async function init() {
  if (!catalogue) return;

  catalogue.innerHTML = '<p class="no-courses">Loading courses...</p>';

  const { data: categories, error: catError } = await supabase
    .from("education_categories")
    .select("id, code, name, display_order")
    .eq("is_available", true)
    .order("display_order");

  if (catError || !categories) {
    console.error("Categories load error:", catError);
    catalogue.innerHTML =
      '<p class="no-courses">Could not load courses. Please refresh.</p>';
    return;
  }

  categoriesById = {};
  categories.forEach(cat => {
    categoriesById[cat.id] = cat;
  });

  const { data: courses, error: coursesError } = await supabase
    .from("medical_courses")
    .select("id, course_code, course_name, description, category_id")
    .eq("is_available", true)
    .order("course_name");

  if (coursesError || !courses) {
    console.error("Courses load error:", coursesError);
    catalogue.innerHTML =
      '<p class="no-courses">Could not load courses. Please refresh.</p>';
    return;
  }

  // Keep Medical and UCE courses from the database; UACE rows are replaced by the fixed subjects
  const databaseCourses = courses
    .map(course => {
      const category = categoriesById[course.category_id] || {};
      const code = category.code || "";
      return {
        ...course,
        categoryCode: code,
        categoryName: category.name || "",
        link: categoryLink(code)
      };
    })
    .filter(course => course.categoryCode !== "uace");

  allCourses = [...databaseCourses, ...uaceSubjects];

  displayCourses();

  if (searchInput) {
    searchInput.addEventListener("input", event => {
      displayCourses(event.target.value);
    });
  }
}

init();
