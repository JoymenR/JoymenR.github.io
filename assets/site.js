// Hello in the 11 languages the voice agents speak.
// site-tools/fetch_fonts.py reads this list to subset the fonts: re-run it after changing a word.
const GREETINGS = [
  { lang: "en", name: "English", word: "Hello" },
  { lang: "hi", name: "Hindi", word: "नमस्ते" },
  { lang: "mr", name: "Marathi", word: "नमस्कार" },
  { lang: "bn", name: "Bengali", word: "নমস্কার" },
  { lang: "gu", name: "Gujarati", word: "નમસ્તે" },
  { lang: "pa", name: "Punjabi", word: "ਸਤ ਸ੍ਰੀ ਅਕਾਲ" },
  { lang: "or", name: "Odia", word: "ନମସ୍କାର" },
  { lang: "ta", name: "Tamil", word: "வணக்கம்" },
  { lang: "te", name: "Telugu", word: "నమస్కారం" },
  { lang: "kn", name: "Kannada", word: "ನಮಸ್ಕಾರ" },
  { lang: "ml", name: "Malayalam", word: "നമസ്കാരം" },
];

// The hero "speaks" each greeting: a waveform plays while the word wipes in,
// like speech turning into text. Language buttons replay any of them.
// (index.html sets the "js" class inline and holds the buttons, so nothing shifts on load.)
(() => {
  const stage = document.querySelector(".voice");
  const word = document.getElementById("voice-word");
  const canvas = document.getElementById("voice-wave");
  const toggle = document.querySelector(".voice-toggle");
  const buttons = [...document.querySelectorAll(".voice-langs button[data-lang]")];
  if (!stage || !word || !canvas || !toggle || !buttons.length) return;

  const ctx = canvas.getContext("2d");
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const SPEAK_MS = 1500;
  const HOLD_MS = 2300;
  const FADE_MS = 400;
  const BAR_STEP = 8; // CSS pixels per bar
  const LIT = "#f2a900"; // --marigold
  const DIM = "rgba(156, 168, 190, 0.3)"; // --muted
  const HEAD = "rgba(255, 255, 255, 0.7)";

  let index = Math.max(0, GREETINGS.findIndex((g) => g.lang === word.lang));
  let envelope = [];
  let phase = "hold";
  let phaseStart = 0;
  let frame = 0;
  let paused = false;
  let inView = true;
  let ready = false;

  // Pause control: the greetings cycle on their own, so they must be stoppable.
  // (CSS hides it under reduced motion, where nothing plays.)
  toggle.addEventListener("click", () => {
    paused = !paused;
    label();
    if (paused) stop();
    else start();
  });

  buttons.forEach((b) => {
    const i = GREETINGS.findIndex((g) => g.lang === b.dataset.lang);
    if (i >= 0) b.addEventListener("click", () => play(i));
  });

  function label() {
    toggle.textContent = paused ? "Play" : "Pause";
    toggle.setAttribute("aria-label", paused ? "Play the greetings" : "Pause the greetings");
  }

  // Deterministic pseudo-random numbers, so each word always gets the same waveform.
  function seeded(text) {
    let s = 2166136261;
    for (const ch of text) s = Math.imul(s ^ ch.codePointAt(0), 16777619) >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), s | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function syllables(text) {
    const letters = text.replace(/\s/g, "");
    const count = window.Intl && Intl.Segmenter
      ? [...new Intl.Segmenter("en", { granularity: "grapheme" }).segment(letters)].length
      : letters.length;
    return Math.max(2, Math.round(count * 0.7));
  }

  // One bump per syllable, soft at both ends.
  function shape(text, bars) {
    const rand = seeded(text);
    const beats = syllables(text);
    const out = [];
    for (let i = 0; i < bars; i++) {
      const x = bars > 1 ? i / (bars - 1) : 0;
      const bump = Math.sin(Math.PI * ((x * beats) % 1)) ** 0.7;
      const edge = Math.min(1, x * 7, (1 - x) * 7);
      out.push(Math.max(0.07, edge * (0.3 + 0.7 * bump) * (0.55 + 0.45 * rand())));
    }
    return out;
  }

  // Shrink the word only when it would overflow (long greetings on small phones).
  function fit() {
    word.style.fontSize = "";
    const room = word.parentElement.clientWidth;
    const need = word.getBoundingClientRect().width;
    if (need > room) word.style.fontSize = `${((room / need) * 0.98).toFixed(3)}em`;
  }

  function size() {
    const box = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(box.width * dpr);
    canvas.height = Math.round(box.height * dpr);
    envelope = shape(GREETINGS[index].word, Math.max(12, Math.floor(box.width / BAR_STEP)));
    fit();
  }

  // mode: "speak" (lively, with a playhead), "hold" (breathing) or "still".
  function draw(progress, now, energy, mode) {
    const w = canvas.width;
    const h = canvas.height;
    const n = envelope.length;
    const step = w / n;
    const bar = Math.max(2, step * 0.42);
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = "round";
    ctx.lineWidth = bar;
    for (let i = 0; i < n; i++) {
      const x = step * (i + 0.5);
      const played = (i + 0.5) / n <= progress;
      let amp = envelope[i] * energy;
      if (played && mode === "speak") amp *= 0.8 + 0.2 * Math.sin(now / 70 + i * 1.9);
      if (mode === "hold") amp *= 0.92 + 0.08 * Math.sin(now / 520 + i * 0.35);
      if (!played) amp *= 0.45;
      const half = Math.max(bar / 2, (amp * h * 0.92) / 2);
      ctx.strokeStyle = played ? LIT : DIM;
      ctx.beginPath();
      ctx.moveTo(x, h / 2 - half + bar / 2);
      ctx.lineTo(x, h / 2 + half - bar / 2);
      ctx.stroke();
    }
    if (mode === "speak" && progress < 1) {
      ctx.fillStyle = HEAD;
      ctx.fillRect(Math.round(progress * w), 0, Math.max(1, Math.round(window.devicePixelRatio || 1)), h);
    }
  }

  function reveal(p) {
    word.style.setProperty("--p", p.toFixed(3));
  }

  function show(i) {
    index = i;
    const g = GREETINGS[i];
    word.textContent = g.word;
    word.lang = g.lang;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === g.lang)));
    size();
  }

  function tick(now) {
    if (!phaseStart) phaseStart = now;
    const t = now - phaseStart;
    if (phase === "speak") {
      const p = Math.min(1, t / SPEAK_MS);
      reveal(p);
      draw(p, now, 1, "speak");
      if (p === 1) {
        phase = "hold";
        phaseStart = now;
      }
    } else if (phase === "hold") {
      if (paused) {
        draw(1, now, 1, "still");
        frame = 0;
        return;
      }
      draw(1, now, 1, "hold");
      if (t >= HOLD_MS) {
        phase = "fade";
        phaseStart = now;
      }
    } else {
      // Erase right to left with the same mask that wrote the word in. (Fading the
      // whole word's opacity would dim it below a readable contrast.)
      const p = Math.min(1, t / FADE_MS);
      reveal(1 - p);
      draw(1, now, 1 - p, "hold");
      if (p === 1) {
        show((index + 1) % GREETINGS.length);
        reveal(0);
        phase = "speak";
        phaseStart = now;
      }
    }
    frame = requestAnimationFrame(tick);
  }

  function run() {
    cancelAnimationFrame(frame);
    phaseStart = 0;
    frame = requestAnimationFrame(tick);
  }

  function start() {
    if (frame || !ready || paused || !inView || document.hidden || still.matches) return;
    run();
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (ready) draw(1, 0, 1, "still");
    reveal(1);
  }

  function play(i) {
    show(i);
    if (still.matches) {
      reveal(1);
      draw(1, 0, 1, "still");
      return;
    }
    reveal(0);
    phase = "speak";
    run();
  }

  label();
  show(index);
  draw(1, 0, 1, "still");

  // Start cycling once every greeting's font has loaded (so no word flashes in a fallback
  // font), or after 3 s whatever happens. A failed font request still counts as "done".
  const fonts = document.fonts && document.fonts.load
    ? Promise.all(GREETINGS.map((g) => document.fonts.load('600 64px Anek, "Anek Indic"', g.word))).catch(() => {})
    : Promise.resolve();

  function begin() {
    if (ready) return;
    ready = true;
    if (frame) {
      // A language was picked before this point: let its animation finish untouched.
      size();
      return;
    }
    show(index);
    draw(1, 0, 1, "still");
    phase = "hold";
    start();
  }

  fonts.then(() => {
    if (!ready) begin();
    else {
      // The fonts arrived after the 3 s fallback: re-measure the word in Anek.
      size();
      if (!frame) draw(1, 0, 1, "still");
    }
  });
  setTimeout(begin, 3000);

  // Watch the whole hero (word, waveform and buttons), not just the waveform, and act
  // on the latest change only.
  new IntersectionObserver((entries) => {
    inView = entries[entries.length - 1].isIntersecting;
    if (inView) start();
    else stop();
  }).observe(stage);

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });

  still.addEventListener("change", () => {
    label();
    if (still.matches) stop();
    else start();
  });

  let resizeTimer = 0;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      size();
      if (!frame) draw(1, 0, 1, "still");
    }, 120);
  });
})();

// Projects: the title row is a button that shows or hides the details below the tags.
// Closed panels are hidden by CSS only when the "js" class is set, so without script they all show.
for (const toggle of document.querySelectorAll(".proj-toggle")) {
  toggle.addEventListener("click", () => {
    const open = toggle.closest(".proj").classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
  });
}
