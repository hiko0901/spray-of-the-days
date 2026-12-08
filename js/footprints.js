// Footsteps of someone who is not there. Each delayed high note is a step: a sneaker print
// surfaces on the gym floor and the boards give under it (onStep starts a floor ripple there).
// The delay's echoes are the next steps, one delay time apart, each one fainter.
// The prints themselves are drawn by the floor shader (footprints() in shaders.js), so they
// ride the ripples, take the floor's light and dissolve with the gym.

const smooth = (v) => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };

export function createFootprints({ uniforms: u, delay, onStep, config: C }) {
  const list = [];
  const life = C.hold + C.fade;

  return {
    get active() { return list.reduce((n, s) => n + (s.age >= 0 ? 1 : 0), 0); },

    // a short walk starting at (x, z) along heading (rad); weight scales print size and thud
    walk(x, z, heading, weight) {
      const c = Math.cos(heading), s = Math.sin(heading);
      const first = Math.random() < 0.5 ? 1 : -1;
      for (let k = 0; k < C.steps; k++) {
        const side = k % 2 ? -first : first;
        const along = k * C.stride;
        list.push({
          x: x + c * along + s * side * C.gauge,
          z: z + s * along - c * side * C.gauge,
          c, s, side,
          size: C.size * weight,
          strength: Math.pow(C.feedback, k),
          weight,
          age: -k * delay,
        });
      }
      // keep the newest prints
      while (list.length > C.max * 2) list.shift();
    },

    clear() { list.length = 0; },

    update(dt) {
      for (const st of list) {
        const before = st.age;
        st.age += dt;
        if (before < 0 && st.age >= 0) onStep?.(st);
      }
      for (let i = list.length - 1; i >= 0; i--) if (list[i].age > life) list.splice(i, 1);

      const live = list.filter((st) => st.age >= 0).slice(-C.max);
      u.uFootCount.value = live.length;
      live.forEach((st, i) => {
        const fadeIn = smooth(st.age / C.fadeIn);
        const fadeOut = 1 - smooth((st.age - C.hold) / C.fade);
        u.uFoot.value[i].set(st.x, st.z, st.c, st.s);
        u.uFootK.value[i].set(st.side, C.opacity * st.strength * fadeIn * fadeOut, Math.exp(-st.age * 6) * st.strength, st.size);
      });
    },
  };
}
