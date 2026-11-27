// The brick lockup, shared by the reel and the feed ads.
// Sprites come from build/sprites (make_sprites.py); they all share one camera,
// so stacking them at the same size lines every letter up.
const LOCK = {
  // the part of the lockup that has bricks in it, as fractions of the lockup width
  visW: 0.808, visCX: 0.5035, visCY: 0.3256, visH: 0.5304,
  W1: ["base1", "w1k_0", "w1k_1", "w1k_2", "w1k_3", "w1k_4", "w1c_0", "w1c_1", "w1c_2", "w1c_3", "w1c_4"],
  W2: ["base2", "w2k_0", "w2k_1", "w2k_2", "w2k_3", "w2k_4", "w2k_5",
       "w2c_0", "w2c_1", "w2c_2", "w2c_3", "w2c_4", "w2c_5"],
};

function sprite(name) {
  const im = new Image();
  im.src = `../build/sprites/${name}.png`;
  im.className = "sp";
  im.dataset.name = name;
  return im;
}

// Build a lockup inside 'el'.  names1 / names2: the sprites each word may show.
function makeLockup(el, names1, names2) {
  el.classList.add("lockup");
  const img = {};
  for (const [cls, names] of [["w1", names1], ["w2", names2]]) {
    const w = document.createElement("div");
    w.className = "word " + cls;
    const sh = document.createElement("div");
    sh.className = "shadow";
    w.appendChild(sh);
    for (const n of names) { img[n] = sprite(n); w.appendChild(img[n]); }
    el.appendChild(w);
  }
  return {
    el, img,
    show(list) {                       // show exactly these sprites
      const on = new Set(list);
      for (const n in img) img[n].style.display = on.has(n) ? "block" : "none";
    },
    // place the lockup so its bricks are 'vis' px wide and centred on (cx, cy)
    place(vis, cx, cy) {
      const lw = vis / LOCK.visW;
      el.style.setProperty("--lw", lw + "px");
      el.style.left = (cx - LOCK.visCX * lw) + "px";
      el.style.top = (cy - LOCK.visCY * lw) + "px";
      return lw;
    },
    ready() { return Promise.all(Object.values(img).map((i) => i.decode().catch(() => {}))); },
  };
}

// the offer line is set in config.js; ads hide the slot when it is empty
function applyOffer() {
  const text = (window.OFFER || "").trim();
  for (const el of document.querySelectorAll(".offer")) {
    el.textContent = text;
    el.style.display = text ? "" : "none";
  }
}
