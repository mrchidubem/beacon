(function () {
  try {
    var saved = localStorage.getItem("beacon:theme");
    var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var mode = saved === "dark" || saved === "light" || saved === "system" ? saved : "light";
    var isDark = mode === "dark" || (mode === "system" && prefersDark);
    var root = document.documentElement;
    root.dataset.theme = isDark ? "dark" : "light";
    root.classList.toggle("theme-dark", isDark);
    root.classList.toggle("theme-light", !isDark);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", isDark ? "#0b0e14" : "#f7f7f5");
  } catch (_) {
    document.documentElement.dataset.theme = "light";
    document.documentElement.classList.add("theme-light");
  }
})();
