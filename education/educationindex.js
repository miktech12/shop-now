
const courses = [
  {
    name: "Clinical Medicine",
    category: "Medical & Allied Health",
    description: "Notes, past papers and revision materials for clinical medicine students.",
    link: "medical/"
  },
  {
    name: "Nursing",
    category: "Medical & Allied Health",
    description: "Study resources, nursing notes and examination preparation.",
    link: "medical/"
  },
  {
    name: "Pharmacy",
    category: "Medical & Allied Health",
    description: "Pharmacy learning resources, notes and past papers.",
    link: "medical/"
  },
  {
    name: "Medical Laboratory Technology",
    category: "Medical & Allied Health",
    description: "Laboratory science notes, practicals and revision materials.",
    link: "medical/"
  },
  {
    name: "UCE",
    category: "Secondary Education",
    description: "O-Level notes, past papers and examination revision.",
    link: "uce/"
  },
  {
    name: "UACE",
    category: "Secondary Education",
    description: "A-Level study materials, past papers and revision.",
    link: "uace/"
  }
];

const catalogue = document.getElementById("courseCatalogue");
const searchInput = document.getElementById("courseSearch");

function displayCourses(search = "") {
  if (!catalogue) return;

  const filtered = courses.filter(course =>
    `${course.name} ${course.category} ${course.description}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  catalogue.innerHTML = "";

  if (filtered.length === 0) {
    catalogue.innerHTML = `
      <p class="no-courses">No courses found. Try another search.</p>
    `;
    return;
  }

  filtered.forEach(course => {
    const card = document.createElement("article");
    card.className = "course-card";

    const heading = document.createElement("h3");
    heading.textContent = course.name;

    const category = document.createElement("span");
    category.className = "course-category";
    category.textContent = course.category;

    const description = document.createElement("p");
    description.textContent = course.description;

    const link = document.createElement("a");
    link.href = course.link;
    link.className = "course-link";
    link.textContent = "Explore course →";

    card.append(category, heading, description, link);
    catalogue.appendChild(card);
  });
}

if (searchInput) {
  searchInput.addEventListener("input", event => {
    displayCourses(event.target.value);
  });
}

displayCourses();

