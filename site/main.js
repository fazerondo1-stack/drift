/* Drift — landing page behavior */

const nav = document.getElementById('nav');
const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 12);
onScroll();
window.addEventListener('scroll', onScroll, { passive: true });

/* reveal on scroll ------------------------------------------------------- */

const reveals = document.querySelectorAll('[data-reveal]');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        const siblings = el.parentElement ? [...el.parentElement.children].filter((c) => c.hasAttribute('data-reveal')) : [];
        const delay = Math.max(0, siblings.indexOf(el)) * 70;
        setTimeout(() => el.classList.add('in'), delay);
        io.unobserve(el);
      });
    },
    { rootMargin: '0px 0px -12% 0px', threshold: 0.12 }
  );
  reveals.forEach((el) => io.observe(el));
} else {
  reveals.forEach((el) => el.classList.add('in'));
}

/* live clock ------------------------------------------------------------- */

const pad = (n) => String(n).padStart(2, '0');
function tickClock() {
  const d = new Date();
  const hh = pad(d.getHours());
  const mm = pad(d.getMinutes());
  const mer = d.getHours() >= 12 ? 'PM' : 'AM';
  const time = document.getElementById('demoTime');
  const merEl = document.getElementById('demoMer');
  if (time) time.textContent = `${hh}:${mm}`;
  if (merEl) merEl.textContent = mer;
  const railClock = document.querySelector('.di-clock b');
  const railMer = document.querySelector('.di-clock i');
  if (railClock) railClock.textContent = `${hh}:${mm}`;
  if (railMer) railMer.textContent = mer;
}
tickClock();
setInterval(tickClock, 1000);

/* the demo island -------------------------------------------------------- */

const demo = document.getElementById('demo');
const hint = document.querySelector('.desk-hint');
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

let phase = null;
let timer = 0;
let hovering = false;

function clearStep() {
  clearTimeout(timer);
}

function setOpen(open) {
  demo.classList.toggle('open', open);
  if (hint) hint.classList.toggle('is-hidden', open);
}

function stepIdle() {
  phase = 'idle';
  setOpen(false);
  timer = setTimeout(stepOpen, 1600);
}

function stepOpen() {
  phase = 'open';
  setOpen(true);
  timer = setTimeout(stepClose, 4200);
}

function stepClose() {
  phase = 'closing';
  setOpen(false);
  timer = setTimeout(stepIdle, 2000);
}

function cycle() {
  clearStep();
  if (hovering) return;
  stepOpen();
}

if (demo) {
  if (reduce.matches) {
    setOpen(true);
  } else {
    timer = setTimeout(stepOpen, 1200);

    demo.addEventListener('pointerenter', () => {
      hovering = true;
      clearStep();
      phase = 'hover';
      setOpen(true);
    });

    demo.addEventListener('pointerleave', () => {
      hovering = false;
      clearStep();
      timer = setTimeout(() => {
        if (hovering) return;
        if (reduce.matches) return;
        phase = 'closing';
        setOpen(false);
        timer = setTimeout(cycle, 900);
      }, 700);
    });

    reduce.addEventListener('change', (e) => {
      clearStep();
      if (e.matches) {
        setOpen(true);
      } else {
        stepIdle();
      }
    });
  }
}

/* only animate the demo while it is on screen ---------------------------- */

const desk = document.querySelector('.desk');
if (desk && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver(
    ([entry]) => {
      document.body.classList.toggle('demo-paused', !entry.isIntersecting);
    },
    { threshold: 0.15 }
  );
  io.observe(desk);
}
