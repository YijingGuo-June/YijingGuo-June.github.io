// Obsidian Spatial Studio — scroll choreography, 360° spherical hero canvas,
// spotlight cards, and gallery figure lightbox.

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/* 1. Scroll-spy nav & top reading progress bar */
const navLinks = [...document.querySelectorAll(".page-nav a[href^='#']")];
const navTargets = navLinks
  .map((a) => [a, document.querySelector(a.getAttribute("href"))])
  .filter(([, el]) => el);
const toolbar = document.querySelector(".site-toolbar");
const progressBar = document.getElementById("scroll-progress");

function updateScroll() {
  const scrollY = window.scrollY;
  const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  if (progressBar) {
    progressBar.style.transform = `scaleX(${Math.min(1, Math.max(0, scrollY / maxScroll))})`;
  }

  const y = scrollY + window.innerHeight * 0.35;
  let current = null;
  for (const [a, el] of navTargets) {
    if (!el.hidden && el.offsetParent !== null && el.getBoundingClientRect().top + scrollY <= y) {
      current = a;
    }
  }
  for (const a of navLinks) {
    if (a === current) a.setAttribute("aria-current", "true");
    else a.removeAttribute("aria-current");
  }
  toolbar?.classList.toggle("is-scrolled", scrollY > 12);
}

window.addEventListener("scroll", updateScroll, { passive: true });
window.addEventListener("resize", updateScroll, { passive: true });
updateScroll();

/* 2. Scroll reveal choreography */
const revealEls = [...document.querySelectorAll(".reveal")];
if (reducedMotion.matches || !("IntersectionObserver" in window)) {
  revealEls.forEach((el) => el.classList.add("is-visible"));
} else {
  const revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.08, rootMargin: "0px 0px -40px 0px" }
  );
  revealEls.forEach((el) => revealObserver.observe(el));
}

/* 3. Spotlight hover tracking on Bento & feature cards */
for (const card of document.querySelectorAll(".spotlight-card")) {
  card.addEventListener(
    "pointermove",
    (e) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      card.style.setProperty("--my", `${e.clientY - rect.top}px`);
    },
    { passive: true }
  );
}

/* 4. Interactive Gallery Lightbox for Paper Figures */
const lightbox = document.getElementById("figure-lightbox");
const lightboxImg = document.getElementById("lightbox-img");
const lightboxCaption = document.getElementById("lightbox-caption");
const lightboxClose = document.getElementById("lightbox-close");

if (lightbox && lightboxImg) {
  for (const fig of document.querySelectorAll("[data-lightbox]")) {
    const plate = fig.querySelector(".figure-plate");
    const img = fig.querySelector("img");
    const cap = fig.querySelector("figcaption");
    if (!plate || !img) continue;
    plate.addEventListener("click", () => {
      lightboxImg.src = img.currentSrc || img.src;
      lightboxImg.alt = img.alt;
      if (lightboxCaption) lightboxCaption.textContent = cap?.textContent ?? "";
      lightbox.showModal();
    });
  }
  lightboxClose?.addEventListener("click", () => lightbox.close());
  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) lightbox.close();
  });
}

/* 5. Interactive 360° Spherical Meridian & Point-Cloud Hero Canvas */
(function initHeroSphere() {
  const canvas = document.getElementById("hero-sphere");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let raf = 0;
  let visible = true;
  let targetTiltX = 0;
  let targetTiltY = 0;
  let tiltX = 0;
  let tiltY = 0;
  let angle = 0;

  // Depth-ramp inspired palette (matches PanoVGGT's radial depth colormap)
  const palette = ["#fff1b9", "#edb148", "#38e2c9", "#5294ff", "#7dd3fc"];

  // Deterministic pseudo-random 3D point cloud distributed on/around the 360° sphere
  const points = [];
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 210; i++) {
    const u = rand();
    const v = rand();
    const theta = u * Math.PI * 2;
    const phi = Math.acos(2 * v - 1);
    const radiusScale = 0.88 + rand() * 0.34;
    points.push({
      x: Math.sin(phi) * Math.cos(theta) * radiusScale,
      y: Math.cos(phi) * radiusScale,
      z: Math.sin(phi) * Math.sin(theta) * radiusScale,
      size: 1.0 + rand() * 1.9,
      color: palette[Math.floor(rand() * palette.length)],
      phase: rand() * Math.PI * 2,
    });
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (reducedMotion.matches) draw(0);
  }

  function rotatePoint(x, y, z, yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const x1 = x * cy - z * sy;
    const z1 = x * sy + z * cy;
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const y2 = y * cp - z1 * sp;
    const z2 = y * sp + z1 * cp;
    return [x1, y2, z2];
  }

  function project(x, y, z, cx, cy, r) {
    const fov = 2.8;
    const scale = fov / (fov - z);
    return [cx + x * r * scale, cy + y * r * scale, scale];
  }

  function draw(time) {
    ctx.clearRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.38;
    const r = Math.min(width * 0.36, height * 0.44, 340);

    tiltX += (targetTiltX - tiltX) * 0.045;
    tiltY += (targetTiltY - tiltY) * 0.045;

    const yaw = angle + tiltX * 0.42;
    const pitch = 0.24 + tiltY * 0.28;

    // Draw subtle equirectangular latitude rings (parallels)
    const latCount = 7;
    for (let i = 1; i < latCount; i++) {
      const phi = (i / latCount) * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      const isEquator = i === Math.floor(latCount / 2);

      ctx.beginPath();
      const steps = 72;
      for (let s = 0; s <= steps; s++) {
        const theta = (s / steps) * Math.PI * 2;
        const [rx, ry, rz] = rotatePoint(sinP * Math.cos(theta), cosP, sinP * Math.sin(theta), yaw, pitch);
        const [px, py] = project(rx, ry, rz, cx, cy, r);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = isEquator ? "rgba(56, 226, 201, 0.17)" : "rgba(138, 174, 220, 0.075)";
      ctx.lineWidth = isEquator ? 1.15 : 0.8;
      ctx.stroke();
    }

    // Draw longitude meridians
    const lonCount = 12;
    for (let j = 0; j < lonCount; j++) {
      const theta = (j / lonCount) * Math.PI * 2;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      ctx.beginPath();
      const steps = 48;
      for (let s = 0; s <= steps; s++) {
        const phi = (s / steps) * Math.PI;
        const sinP = Math.sin(phi);
        const cosP = Math.cos(phi);
        const [rx, ry, rz] = rotatePoint(sinP * cosT, cosP, sinP * sinT, yaw, pitch);
        const [px, py] = project(rx, ry, rz, cx, cy, r);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = j % 3 === 0 ? "rgba(82, 148, 255, 0.11)" : "rgba(138, 174, 220, 0.055)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Draw floating 3D reconstructed point-cloud particles
    for (const p of points) {
      const [rx, ry, rz] = rotatePoint(p.x, p.y, p.z, yaw * 1.05, pitch);
      const [px, py, scale] = project(rx, ry, rz, cx, cy, r);
      const depthAlpha = Math.max(0.08, Math.min(0.82, (rz + 1.15) * 0.42));
      const twinkle = 0.8 + 0.2 * Math.sin(time * 0.0018 + p.phase);
      ctx.globalAlpha = depthAlpha * twinkle;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py, p.size * scale * 0.82, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function loop(time) {
    if (!visible) {
      raf = 0;
      return;
    }
    angle += 0.0022;
    draw(time);
    raf = requestAnimationFrame(loop);
  }

  window.addEventListener(
    "pointermove",
    (e) => {
      targetTiltX = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      targetTiltY = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
    },
    { passive: true }
  );

  window.addEventListener("resize", resize, { passive: true });
  resize();

  if (!reducedMotion.matches) {
    if ("IntersectionObserver" in window) {
      const obs = new IntersectionObserver(
        (entries) => {
          visible = entries[0]?.isIntersecting ?? true;
          if (visible && !raf) raf = requestAnimationFrame(loop);
        },
        { threshold: 0.01 }
      );
      obs.observe(canvas);
    }
    raf = requestAnimationFrame(loop);
  }
})();
