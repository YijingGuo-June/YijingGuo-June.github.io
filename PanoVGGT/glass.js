// Highlights the nav pill for the section currently in view.
const links = [...document.querySelectorAll(".page-nav a[href^='#']")];
const targets = links
  .map((a) => [a, document.querySelector(a.getAttribute("href"))])
  .filter(([, el]) => el);
const toolbar = document.querySelector(".site-toolbar");

function update() {
  const y = window.scrollY + window.innerHeight * 0.35;
  let current = null;
  for (const [a, el] of targets) {
    if (!el.hidden && el.offsetParent !== null && el.getBoundingClientRect().top + window.scrollY <= y) current = a;
  }
  for (const a of links) {
    if (a === current) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  }
  toolbar?.classList.toggle("is-scrolled", window.scrollY > 8);
}

window.addEventListener("scroll", update, { passive: true });
window.addEventListener("resize", update);
update();
