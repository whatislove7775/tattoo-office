(function (global) {
  'use strict';

  var EDGE = 8;
  var MAX_OVERLAP = .16;
  var DRAG_SLOP = 5;

  function Drift(container) {
    var events = new AbortController();
    var reducedMotion = global.matchMedia('(prefers-reduced-motion: reduce)');
    var items = Array.from(container.querySelectorAll('.polaroid-slot'), function (slot) {
      var angle = Math.random() * Math.PI * 2;
      var speed = 34 + Math.random() * 22;
      return {
        slot: slot,
        card: slot.querySelector('.polaroid'),
        speed: speed,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        turn: (Math.random() - .5) * .30,
        phase: angle
      };
    });

    var hovered = null;
    var focused = null;
    var drag = null;
    var frame = null;
    var lastFrame = null;
    var top = EDGE;
    var columnCount = 0;
    var ready = false;

    function draw(item) {
      if (item.x === item.drawnX && item.y === item.drawnY) return;
      item.drawnX = item.x;
      item.drawnY = item.y;
      item.slot.style.transform = 'translate3d(' + (item.x - item.homeX) + 'px,' + (item.y - item.homeY) + 'px,0)';
    }

    function measure() {
      if (reducedMotion.matches || !container.clientWidth || !container.clientHeight) return;
      var bounds = container.getBoundingClientRect();
      var layout = global.getComputedStyle(container);
      var columns = layout.gridTemplateColumns.split(' ').length;
      var reposition = !ready || (columns !== columnCount && !drag);
      columnCount = columns;
      top = Math.max(EDGE, parseFloat(layout.paddingTop) - 25);

      items.forEach(function (item) {
        var cell = item.slot.parentElement.getBoundingClientRect();
        item.w = item.slot.offsetWidth;
        item.h = item.slot.offsetHeight;
        item.homeX = cell.left - bounds.left + (cell.width - item.w) / 2;
        item.homeY = cell.top - bounds.top + (cell.height - item.h) / 2;
        item.maxX = Math.max(EDGE, container.clientWidth - item.w - EDGE);
        item.maxY = Math.max(top, container.clientHeight - item.h - EDGE);
        if (reposition) {
          item.x = item.homeX + (Math.random() - .5) * 20;
          item.y = item.homeY + (Math.random() - .5) * 56;
        }
        item.x = clamp(item.x, EDGE, item.maxX);
        item.y = clamp(item.y, top, item.maxY);
        item.drawnX = undefined;
      });

      ready = true;
      items.forEach(draw);
      start();
    }

    function fixed(item) {
      return item === hovered || item === focused || (drag && item === drag.item);
    }

    function advance(item, dt) {
      item.phase += dt * .64;
      var angle = (item.turn + Math.sin(item.phase) * .18) * dt;
      var sine = Math.sin(angle);
      var cosine = Math.cos(angle);
      var vx = item.vx * cosine - item.vy * sine;
      var vy = item.vx * sine + item.vy * cosine;
      var speed = Math.hypot(vx, vy);
      var scale = (speed + (item.speed - speed) * Math.min(1, dt * 1.4)) / Math.max(speed, 1);
      item.vx = vx * scale;
      item.vy = vy * scale;
      item.x += item.vx * dt;
      item.y += item.vy * dt;

      if (item.x < EDGE || item.x > item.maxX) {
        item.x = clamp(item.x, EDGE, item.maxX);
        item.vx = item.x === EDGE ? Math.abs(item.vx) : -Math.abs(item.vx);
      }
      if (item.y < top || item.y > item.maxY) {
        item.y = clamp(item.y, top, item.maxY);
        item.vy = item.y === top ? Math.abs(item.vy) : -Math.abs(item.vy);
      }
    }

    function separate(a, b, axis, depth) {
      var horizontal = axis === 'x';
      var size = horizontal ? 'w' : 'h';
      var minimum = horizontal ? EDGE : top;
      var maximum = horizontal ? 'maxX' : 'maxY';
      var velocity = horizontal ? 'vx' : 'vy';
      var first = a[axis] + a[size] / 2 <= b[axis] + b[size] / 2 ? a : b;
      var second = first === a ? b : a;
      var firstFixed = fixed(first);
      var secondFixed = fixed(second);
      var roomFirst = firstFixed ? 0 : first[axis] - minimum;
      var roomSecond = secondFixed ? 0 : second[maximum] - second[axis];
      var distance = Math.min(depth, 2.5);
      if (roomFirst + roomSecond < distance) return false;

      var pushFirst = Math.min(roomFirst, Math.max(distance / 2, distance - roomSecond));
      first[axis] -= pushFirst;
      second[axis] += distance - pushFirst;

      // Exchange velocity only on approach. Separating cards never bounce again.
      var firstVelocity = firstFixed ? 0 : first[velocity];
      var secondVelocity = secondFixed ? 0 : second[velocity];
      if (firstVelocity > secondVelocity) {
        if (firstFixed) {
          second[velocity] = Math.abs(second[velocity]);
        } else if (secondFixed) {
          first[velocity] = -Math.abs(first[velocity]);
        } else {
          var speed = first[velocity];
          first[velocity] = second[velocity];
          second[velocity] = speed;
        }
      }
      return true;
    }

    function handleContact(a, b) {
      var overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
      if (overlapX <= 0) return;
      var overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
      var allowance = MAX_OVERLAP * Math.min(a.w * a.h, b.w * b.h);
      if (overlapX * overlapY <= allowance) return;

      // Let the edges pass each other. Deflect only if the cards cover too much.
      var pushX = overlapX - allowance / overlapY;
      var pushY = overlapY - allowance / overlapX;
      if (pushX <= pushY) {
        if (!separate(a, b, 'x', pushX)) separate(a, b, 'y', pushY);
      } else if (!separate(a, b, 'y', pushY)) {
        separate(a, b, 'x', pushX);
      }
    }

    function step(now) {
      var dt = lastFrame === null ? 0 : Math.min(.032, (now - lastFrame) / 1000);
      lastFrame = now;
      if (dt > 0) {
        items.forEach(function (item) {
          if (!fixed(item)) advance(item, dt);
        });
        for (var pass = 0; pass < 2; pass++) {
          for (var i = 0; i < items.length; i++) {
            for (var j = i + 1; j < items.length; j++) {
              handleContact(items[i], items[j]);
            }
          }
        }
        items.forEach(draw);
      }
      frame = requestAnimationFrame(step);
    }

    function start() {
      if (frame !== null || !items.length || !ready || document.hidden || reducedMotion.matches) return;
      lastFrame = null;
      frame = requestAnimationFrame(step);
    }

    function pause() {
      if (frame === null) return;
      cancelAnimationFrame(frame);
      frame = null;
    }

    items.forEach(function (item) {
      var card = item.card;
      var options = { signal: events.signal };
      card.addEventListener('pointerenter', function (event) {
        if (event.pointerType !== 'touch') hovered = item;
      }, options);
      card.addEventListener('pointerleave', function () {
        if (hovered === item) hovered = null;
      }, options);
      card.addEventListener('focus', function () {
        if (card.matches(':focus-visible')) focused = item;
      }, options);
      card.addEventListener('blur', function () {
        if (focused === item) focused = null;
      }, options);

      card.addEventListener('pointerdown', function (event) {
        if (drag || event.pointerType === 'touch' || event.button !== 0 || reducedMotion.matches || !ready) return;
        drag = {
          item: item,
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          x: item.x,
          y: item.y,
          time: event.timeStamp,
          vx: 0,
          vy: 0,
          moved: false
        };
        card.classList.add('is-held');
        card.setPointerCapture(event.pointerId);
      }, options);
    });

    container.addEventListener('pointermove', function (event) {
      if (!drag || drag.pointerId !== event.pointerId) return;
      var dx = event.clientX - drag.startX;
      var dy = event.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_SLOP) return;

      var item = drag.item;
      var x = clamp(drag.x + dx, EDGE, item.maxX);
      var y = clamp(drag.y + dy, top, item.maxY);
      var elapsed = Math.max(.008, (event.timeStamp - drag.time) / 1000);
      drag.vx = (x - item.x) / elapsed;
      drag.vy = (y - item.y) / elapsed;
      drag.time = event.timeStamp;
      drag.moved = true;
      item.card.classList.add('is-dragging');
      item.x = x;
      item.y = y;
      draw(item);
    }, { signal: events.signal });

    function release(event) {
      if (!drag || drag.pointerId !== event.pointerId) return;
      var item = drag.item;
      var card = item.card;
      if (drag.moved && event.type === 'pointerup') {
        card.__dragged = true;
        setTimeout(function () { card.__dragged = false; }, 0);
        if (hovered === item) hovered = null;

        var speed = Math.hypot(drag.vx, drag.vy);
        if (speed > 8 && event.timeStamp - drag.time < 100) {
          var scale = Math.min(1, 175 / speed);
          item.vx = drag.vx * scale;
          item.vy = drag.vy * scale;
        }
      }
      drag = null;
      card.classList.remove('is-held', 'is-dragging');
    }

    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (name) {
      container.addEventListener(name, release, { signal: events.signal });
    });

    var observer = new ResizeObserver(measure);
    observer.observe(container);
    items.forEach(function (item) { observer.observe(item.slot); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) pause();
      else start();
    }, { signal: events.signal });
    reducedMotion.addEventListener('change', function () {
      if (!reducedMotion.matches) {
        measure();
        return;
      }
      pause();
      ready = false;
      if (drag) release({ pointerId: drag.pointerId });
      items.forEach(function (item) { item.slot.style.removeProperty('transform'); });
    }, { signal: events.signal });

    this.stop = function () {
      pause();
      observer.disconnect();
      events.abort();
      if (drag) release({ pointerId: drag.pointerId });
    };
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  global.Drift = Drift;
})(window);
