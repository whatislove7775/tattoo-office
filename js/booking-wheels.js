const clockLabel = hour => `${String(hour).padStart(2, "0")}:00`;

export function availableBookingHour(slots, preferred) {
  const free = slots.filter(slot => slot.free.length);
  return free.find(slot => slot.hour === preferred)?.hour ??
    free.find(slot => slot.hour >= 9)?.hour ?? free[0]?.hour ?? null;
}

function hourOptions(slots) {
  return slots.filter(slot => slot.free.length).map(slot => [slot.hour, clockLabel(slot.hour)]);
}

function wheelRows(options, current) {
  return options.map(([value, label]) =>
    `<button type="button" data-value="${value}" aria-pressed="${value === current}" tabindex="${value === current ? 0 : -1}"><span>${label}</span></button>`).join("") ||
    '<span class="booking-wheel__empty">Нет мест</span>';
}

export function bookingWheelsHTML(slots, hour, duration) {
  return `<div class="booking-wheels" data-booking-wheels>
    <div class="booking-wheels__labels" aria-hidden="true"><span>Начало</span><span>Длительность</span></div>
    <div class="booking-wheels__drums">
      <div class="booking-wheel" role="group" aria-label="Время начала">${wheelRows(hourOptions(slots), availableBookingHour(slots, hour))}</div>
      <div class="booking-wheel" role="group" aria-label="Длительность сеанса">${wheelRows([3, 6, 12].map(value => [value, `${value} ч`]), duration)}</div>
    </div>
    <p class="booking-wheels__status" role="status" data-wheel-status></p>
  </div>`;
}

function mountWheel(wheel, onSelect) {
  let timer, frame;
  const rows = () => [...wheel.querySelectorAll("button")];
  const selected = () => wheel.querySelector('[aria-pressed="true"]');
  const listeners = new AbortController();
  const options = { signal: listeners.signal };

  function center(button) {
    if (!button?.offsetHeight) return;
    const target = button.offsetHeight * rows().indexOf(button);
    if (Math.abs(wheel.scrollTop - target) >= 1) wheel.scrollTop = target;
  }
  function setValue(value, restoreFocus = wheel.contains(document.activeElement)) {
    clearTimeout(timer);
    let active;
    for (const button of rows()) {
      const match = Number(button.dataset.value) === value;
      button.setAttribute("aria-pressed", String(match));
      button.tabIndex = match ? 0 : -1;
      if (match) active = button;
    }
    center(active);
    if (restoreFocus && active) active.focus({ preventScroll: true });
    queueCurve();
  }
  function choose(button, explicit = false) {
    if (!button?.offsetHeight) return;
    const changed = button !== selected();
    const value = Number(button.dataset.value);
    if (changed || explicit) {
      setValue(value);
      onSelect(value);
    }
  }
  function settle() {
    clearTimeout(timer);
    const buttons = rows(), height = buttons[0]?.offsetHeight;
    if (height) choose(buttons[Math.min(buttons.length - 1, Math.max(0, Math.round(wheel.scrollTop / height)))]);
  }
  function paintCurve() {
    frame = null;
    const buttons = rows(), height = buttons[0]?.offsetHeight;
    if (!height) return;
    const centerIndex = wheel.scrollTop / height;
    for (const [index, button] of buttons.entries()) {
      const distance = Math.min(2.4, Math.abs(index - centerIndex));
      button.style.setProperty("--wheel-curve", 1 - distance * distance * .035);
      button.style.setProperty("--wheel-opacity", 1 - distance * .10);
    }
  }
  function queueCurve() {
    if (frame == null) frame = requestAnimationFrame(paintCurve);
  }
  const nativeScrollEnd = "onscrollend" in wheel;
  wheel.addEventListener("scroll", () => {
    queueCurve();
    if (!nativeScrollEnd) {
      clearTimeout(timer);
      timer = setTimeout(settle, 190);
    }
  }, { ...options, passive: true });
  wheel.addEventListener("scrollend", settle, options);
  wheel.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (button && wheel.contains(button)) choose(button, true);
  }, options);
  wheel.addEventListener("keydown", event => {
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    const buttons = rows(), index = Math.max(0, buttons.indexOf(selected()));
    const to = { Home: 0, End: buttons.length - 1, ArrowUp: index - 1, ArrowDown: index + 1 }[event.key];
    event.preventDefault();
    choose(buttons[Math.max(0, Math.min(to, buttons.length - 1))], true);
  }, options);
  return {
    setValue,
    settle,
    align() { center(selected()); queueCurve(); },
    stop() { listeners.abort(); clearTimeout(timer); cancelAnimationFrame(frame); },
  };
}

export function mountBookingWheels(root, { onHour, onDuration }) {
  const [hours, durations] = root.querySelectorAll(".booking-wheel");
  const hourWheel = mountWheel(hours, onHour), durationWheel = mountWheel(durations, onDuration);
  const align = () => { hourWheel.align(); durationWheel.align(); };
  // The desktop list and mobile wheels can switch at the existing layout breakpoint.
  const observer = new ResizeObserver(align);
  observer.observe(hours);
  align();
  return {
    destroy() { observer.disconnect(); hourWheel.stop(); durationWheel.stop(); },
    setHour: hourWheel.setValue,
    setDuration: durationWheel.setValue,
    setSlots(slots, hour) {
      const restoreFocus = hours.contains(document.activeElement);
      hours.innerHTML = wheelRows(hourOptions(slots), hour);
      hourWheel.setValue(hour, restoreFocus);
    },
    settle() { durationWheel.settle(); hourWheel.settle(); },
  };
}
