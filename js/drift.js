/* CSS handles idle motion. JavaScript only moves a card during a mouse drag. */
(function (global) {
  'use strict';

  var DRAG_SLOP = 5;

  function Drift(container) {
    var events = new AbortController();
    var reducedMotion = global.matchMedia('(prefers-reduced-motion: reduce)');
    var drag = null;

    container.addEventListener('pointerdown', function (event) {
      if (drag || event.pointerType !== 'mouse' || event.button !== 0 || reducedMotion.matches) return;
      var card = event.target.closest('.polaroid');
      if (!card) return;

      var bounds = container.getBoundingClientRect();
      var start = card.getBoundingClientRect();
      drag = {
        card: card,
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        minX: bounds.left - start.left,
        maxX: bounds.right - start.right,
        minY: bounds.top - start.top,
        maxY: bounds.bottom - start.bottom,
        moved: false
      };
      card.classList.add('is-held');
      card.setPointerCapture(event.pointerId);
    }, { signal: events.signal });

    container.addEventListener('pointermove', function (event) {
      if (!drag || drag.pointerId !== event.pointerId) return;
      var dx = event.clientX - drag.x;
      var dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_SLOP) return;

      drag.moved = true;
      drag.card.classList.add('is-dragging');
      var x = Math.min(Math.max(dx, drag.minX), drag.maxX);
      var y = Math.min(Math.max(dy, drag.minY), drag.maxY);
      drag.card.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
    }, { signal: events.signal });

    function release(event) {
      if (!drag || drag.pointerId !== event.pointerId) return;
      var card = drag.card;
      if (drag.moved && event.type === 'pointerup') {
        card.__dragged = true;
        setTimeout(function () { card.__dragged = false; }, 0);
      }
      drag = null;
      card.classList.remove('is-held', 'is-dragging');
      card.style.removeProperty('transform');
    }

    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (name) {
      container.addEventListener(name, release, { signal: events.signal });
    });

    this.stop = function () {
      events.abort();
      if (drag) release({ pointerId: drag.pointerId });
    };
  }

  global.Drift = Drift;
})(window);
