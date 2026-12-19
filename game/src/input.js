// Keyboard and mouse flight controls. Held keys feed the flight model
// every frame; one-shot keys (gear, flaps, camera, drop) are queued as
// actions the main loop drains, so nothing fires twice on key repeat.

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.actions = [];
    this.mouse = { x: 0, y: 0, down: false, active: false };
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      this.keys.add(k);
      if (k === ' ') { this.actions.push('drop'); e.preventDefault(); }
      if (k === 'g') this.actions.push('gear');
      if (k === 'f') this.actions.push('flaps');
      if (k === 'c') this.actions.push('camera');
      if (k === 'm') this.actions.push('mute');
      if (k === 'p' || k === 'escape') this.actions.push('pause');
      if (k === 'r') this.actions.push('restart');
      if (k === 'enter') this.actions.push('confirm');
      if (k >= '1' && k <= '3') this.actions.push('sortie' + k);
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab'].includes(k)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouse.y = ((e.clientY - r.top) / r.height) * 2 - 1;
      this.mouse.active = true;
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.mouse.down = true;
      this.actions.push('click');
      const r = canvas.getBoundingClientRect();
      this.clickAt = { x: (e.clientX - r.left) / r.width * 1280, y: (e.clientY - r.top) / r.height * 720 };
    });
    window.addEventListener('pointerup', () => { this.mouse.down = false; });
  }

  // Mouse steer only while the button is held, so the cursor can rest.
  read() {
    const k = this.keys;
    const mouseSteer = this.mouse.down && this.mouse.active;
    return {
      throttleUp: k.has('w') || k.has('shift'),
      throttleDown: k.has('s') || k.has('control'),
      pitchUp: k.has('arrowup') || (mouseSteer && this.mouse.y < -0.18),
      pitchDown: k.has('arrowdown') || (mouseSteer && this.mouse.y > 0.18),
      rollLeft: k.has('a') || k.has('arrowleft') || (mouseSteer && this.mouse.x < -0.22),
      rollRight: k.has('d') || k.has('arrowright') || (mouseSteer && this.mouse.x > 0.22),
      yawLeft: k.has('q'),
      yawRight: k.has('e'),
      brake: k.has('b') || k.has('x'),
    };
  }

  drain() {
    const out = this.actions;
    this.actions = [];
    return out;
  }
}
