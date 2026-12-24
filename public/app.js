(function () {
  var roots = document.querySelectorAll('[data-carousel]');
  for (var r = 0; r < roots.length; r++) {
    (function (root) {
      var slides = root.querySelectorAll('.slide');
      if (slides.length < 2) return;
      var dotsWrap = root.querySelector('[data-dots]');
      var index = 0;
      var timer = null;
      var dots = [];
      for (var i = 0; i < slides.length; i++) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'dot';
        b.setAttribute('aria-label', 'اسلاید ' + (i + 1));
        b.dataset.go = String(i);
        dotsWrap.appendChild(b);
        dots.push(b);
      }
      function show(n) {
        index = (n + slides.length) % slides.length;
        for (var k = 0; k < slides.length; k++) {
          slides[k].classList.toggle('is-active', k === index);
          dots[k].classList.toggle('is-active', k === index);
        }
      }
      function stop() {
        if (timer) window.clearInterval(timer);
        timer = null;
      }
      function play() {
        stop();
        timer = window.setInterval(function () { show(index + 1); }, 6000);
      }
      dotsWrap.addEventListener('click', function (e) {
        var t = e.target.closest('.dot');
        if (!t) return;
        show(Number(t.dataset.go));
        play();
      });
      root.querySelector('[data-prev]').addEventListener('click', function () { show(index - 1); play(); });
      root.querySelector('[data-next]').addEventListener('click', function () { show(index + 1); play(); });
      root.addEventListener('mouseenter', stop);
      root.addEventListener('mouseleave', play);
      root.addEventListener('touchstart', stop, { passive: true });
      root.addEventListener('touchend', play, { passive: true });
      show(0);
      play();
    })(roots[r]);
  }
})();
