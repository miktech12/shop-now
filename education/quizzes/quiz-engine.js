/*
 * Pumeka Education quiz engine
 * Location: education/quizzes/quiz-engine.js
 *
 * Expected lesson markup (saved in course_pages.content_html):
 *
 * <div data-pumeka-quiz>
 *   <div class="pq-q" data-answer="1">
 *     <p class="pq-qtext">1. Question text?</p>
 *     <div class="pq-opts">
 *       <div class="pq-opt" data-index="0">A. First option</div>
 *       <div class="pq-opt" data-index="1">B. Second option</div>
 *     </div>
 *     <p class="pq-explain">Explanation shown after the student answers.</p>
 *   </div>
 * </div>
 *
 * data-answer is the correct option index: 0 = A, 1 = B, 2 = C, 3 = D.
 * Answers are marked as soon as a student chooses one. The answer key
 * stays inside the lesson content, which only subscribers can load.
 */

const STYLE_ID = "pumekaQuizStyles";

const QUIZ_CSS = `
[data-pumeka-quiz]{margin:1.5rem 0}
[data-pumeka-quiz] .pq-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:14px;padding:12px 14px;border:1px solid #343943;border-radius:12px;background:#191b20;color:#f4f5f6}
[data-pumeka-quiz] .pq-score{font-weight:800;color:#dfff00}
[data-pumeka-quiz] .pq-reset{border:1px solid #343943;border-radius:10px;padding:10px 14px;background:#292d35;color:#f4f5f6;font:inherit;font-weight:700;cursor:pointer}
[data-pumeka-quiz] .pq-q{margin:12px 0;padding:16px;border:1px solid #343943;border-radius:14px;background:#191b20;color:#f4f5f6}
[data-pumeka-quiz] .pq-qtext{margin:0 0 10px;font-weight:700}
[data-pumeka-quiz] .pq-opts{display:grid;gap:8px}
[data-pumeka-quiz] .pq-opt{padding:10px 12px;border:1px solid #373c46;border-radius:10px;background:#15171c;line-height:1.5;cursor:pointer}
[data-pumeka-quiz] .pq-opt:not(.pq-locked):hover{border-color:#dfff00}
[data-pumeka-quiz] .pq-opt:focus-visible{outline:3px solid #fff;outline-offset:2px}
[data-pumeka-quiz] .pq-locked{cursor:default}
[data-pumeka-quiz] .pq-correct{border-color:#54d68b;background:#14251d}
[data-pumeka-quiz] .pq-wrong{border-color:#ff7777;background:#2a191b}
[data-pumeka-quiz] .pq-explain{display:none;margin:12px 0 0;padding:11px 13px;border-left:3px solid #dfff00;border-radius:8px;background:#121419;color:#d7d9de}
[data-pumeka-quiz] .pq-explain.pq-show{display:block}
[data-pumeka-quiz] .pq-verdict{color:#dfff00}
`;

export function initQuizzes(root) {
  injectStyles();
  root.querySelectorAll("[data-pumeka-quiz]").forEach(setupQuiz);
}

function injectStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = QUIZ_CSS;
  document.head.appendChild(style);
}

function setupQuiz(container) {
  if (container.dataset.pqReady) return;
  container.dataset.pqReady = "1";

  const questions = Array.from(container.querySelectorAll(".pq-q"));

  const bar = document.createElement("div");
  bar.className = "pq-bar";
  bar.innerHTML =
    '<span class="pq-score"></span><button type="button" class="pq-reset">Reset quiz</button>';
  container.prepend(bar);

  questions.forEach(question => {
    question.querySelectorAll(".pq-opt").forEach(opt => {
      opt.tabIndex = 0;
      opt.setAttribute("role", "button");
    });
  });

  const updateScore = () => {
    const answered = questions.filter(q => q.dataset.pqDone).length;
    const correct = questions.filter(q => q.dataset.pqCorrect === "1").length;
    bar.querySelector(".pq-score").textContent =
      `Score: ${correct} of ${questions.length} correct (${answered} answered)`;
  };

  const choose = option => {
    const question = option.closest(".pq-q");
    if (!question || question.dataset.pqDone) return;
    answer(question, Number(option.dataset.index));
    updateScore();
  };

  container.addEventListener("click", event => {
    if (event.target.closest(".pq-reset")) {
      questions.forEach(resetQuestion);
      updateScore();
      return;
    }
    const option = event.target.closest(".pq-opt");
    if (option) choose(option);
  });

  container.addEventListener("keydown", event => {
    if (event.key !== "Enter" && event.key !== " ") return;
    const option = event.target.closest(".pq-opt");
    if (!option) return;
    event.preventDefault();
    choose(option);
  });

  updateScore();
}

function answer(question, chosen) {
  const correct = Number(question.dataset.answer);
  const isRight = chosen === correct;

  question.dataset.pqDone = "1";
  question.dataset.pqCorrect = isRight ? "1" : "0";

  question.querySelectorAll(".pq-opt").forEach(opt => {
    const index = Number(opt.dataset.index);
    opt.classList.add("pq-locked");
    if (index === correct) opt.classList.add("pq-correct");
    else if (index === chosen) opt.classList.add("pq-wrong");
  });

  let explain = question.querySelector(".pq-explain");
  if (!explain) {
    explain = document.createElement("p");
    explain.className = "pq-explain";
    question.appendChild(explain);
  }

  const verdict = document.createElement("strong");
  verdict.className = "pq-verdict";
  verdict.textContent = isRight
    ? "Correct. "
    : `Not quite. Correct answer: ${"ABCD"[correct] || ""}. `;
  explain.prepend(verdict);
  explain.classList.add("pq-show");
}

function resetQuestion(question) {
  delete question.dataset.pqDone;
  delete question.dataset.pqCorrect;
  question.querySelectorAll(".pq-opt").forEach(opt =>
    opt.classList.remove("pq-locked", "pq-correct", "pq-wrong")
  );
  question.querySelectorAll(".pq-verdict").forEach(v => v.remove());
  question.querySelectorAll(".pq-explain").forEach(e =>
    e.classList.remove("pq-show")
  );
}
