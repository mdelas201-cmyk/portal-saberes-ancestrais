/* Portal Saberes Ancestrais — camada de interface do redesign.
   Não altera dados nem rotas: só apresentação (rolagem, animações, menu, vídeo do hero, mapa).
   As funções do portal (openTab, toggleMobileMenu, login, chat, editor) continuam no index.html e login.js. */
(function () {
  'use strict';

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }

  /* ---------- cabeçalho, progresso e parallax (um só frame de rolagem) ---------- */
  var header = $('#site-header');
  var progress = $('#scroll-progress');
  var ticking = false;

  function frame() {
    ticking = false;
    var y = window.scrollY || 0;
    if (header) header.classList.toggle('is-scrolled', y > 12);
    if (progress) {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      progress.style.transform = 'scaleX(' + (max > 0 ? Math.min(1, y / max) : 0) + ')';
    }
    if (reduce.matches) return;
    var vh = window.innerHeight;
    $$('[data-parallax]').forEach(function (el) {
      var host = el.parentElement;
      if (!host || !host.offsetParent) return;
      var r = host.getBoundingClientRect();
      if (r.bottom < -100 || r.top > vh + 100) return;
      var f = parseFloat(el.getAttribute('data-parallax')) || 0.1;
      var shift = -(r.top + r.height / 2 - vh / 2) * f;
      el.style.transform = 'translate3d(0,' + shift.toFixed(1) + 'px,0)';
    });
    $$('[data-parallax-bg]').forEach(function (el) {
      if (!el.offsetParent) return;
      var r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh) return;
      var amp = parseFloat(el.getAttribute('data-parallax-bg')) || 10;
      var rel = (r.top + r.height / 2 - vh / 2) / vh; // -1 .. 1
      el.style.setProperty('--py', Math.max(25, Math.min(75, 55 - rel * amp * 2)).toFixed(1) + '%');
    });
  }
  function onScroll() {
    if (!ticking) { ticking = true; window.requestAnimationFrame(frame); }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  frame();

  /* ---------- entrada das seções ao rolar ---------- */
  var reveals = $$('.reveal');
  if (!('IntersectionObserver' in window) || reduce.matches) {
    reveals.forEach(function (el) { el.classList.add('is-in', 'is-done'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var el = en.target;
        el.classList.add('is-in');
        setTimeout(function () { el.classList.add('is-done'); }, 1700);
        io.unobserve(el);
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    reveals.forEach(function (el) { io.observe(el); });
  }

  /* ---------- indicador lateral: seção atual ---------- */
  var railLinks = $$('#rail a');
  if (railLinks.length && 'IntersectionObserver' in window) {
    var ro = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        railLinks.forEach(function (a) {
          var on = a.getAttribute('data-rail') === en.target.id;
          a.classList.toggle('is-active', on);
          if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    railLinks.forEach(function (a) {
      var sec = document.getElementById(a.getAttribute('data-rail'));
      if (sec) ro.observe(sec);
    });
  }

  /* ---------- menu mobile: estado acessível e atalhos ---------- */
  var menu = $('#mobile-menu');
  var menuBtn = $('#mobile-menu-btn');
  if (menu && menuBtn) {
    var syncMenu = function () {
      var open = !menu.classList.contains('hidden');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menuBtn.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    };
    new MutationObserver(syncMenu).observe(menu, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !menu.classList.contains('hidden')) { menu.classList.add('hidden'); menuBtn.focus(); }
    });
    window.addEventListener('resize', function () { if (window.innerWidth >= 1024) menu.classList.add('hidden'); });
    syncMenu();
  }

  /* ---------- som ambiente ---------- */
  var audio = $('#audio-ambiente');
  $$('[data-audio-toggle]').forEach(function (b) {
    b.addEventListener('click', function () {
      var main = $('#btn-toggle-audio');
      if (main) main.click();
    });
  });
  if (audio) {
    audio.addEventListener('play', function () { if (window.atualizarEstadoBotaoAudio) window.atualizarEstadoBotaoAudio(true); });
    audio.addEventListener('pause', function () { if (window.atualizarEstadoBotaoAudio) window.atualizarEstadoBotaoAudio(false); });
  }
  // o vídeo do portal tem som próprio: pausa a ambientação enquanto ele toca
  var videoPortal = $('#video-portal-inicio');
  if (videoPortal && audio) {
    videoPortal.addEventListener('play', function () { if (!audio.paused) audio.pause(); });
  }

  /* ---------- vídeo de fundo do hero (só quando faz sentido) ---------- */
  var hv = $('#hero-video');
  function podeTocarHero() {
    var c = navigator.connection || {};
    if (reduce.matches || c.saveData) return false;
    if (/(^|-)2g|3g/.test(c.effectiveType || '')) return false;
    return window.innerWidth >= 720;
  }
  if (hv) {
    hv.addEventListener('playing', function () { hv.classList.add('is-playing'); });
    window.addEventListener('load', function () {
      setTimeout(function () {
        if (!podeTocarHero()) return;
        hv.src = hv.getAttribute('data-src');
        var p = hv.play();
        if (p && p.catch) p.catch(function () {});
      }, 700);
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        if (!hv.getAttribute('src')) return;
        if (es[0].isIntersecting) { var p = hv.play(); if (p && p.catch) p.catch(function () {}); } else hv.pause();
      }).observe(hv);
    }
  }

  /* ---------- profundidade nos cards (ponteiro fino) ---------- */
  if (!reduce.matches && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    $$('.portal').forEach(function (card) {
      var raf = 0;
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5;
        var py = (e.clientY - r.top) / r.height - 0.5;
        cancelAnimationFrame(raf);
        raf = requestAnimationFrame(function () {
          card.style.setProperty('--ry', (px * 7).toFixed(2) + 'deg');
          card.style.setProperty('--rx', (-py * 7).toFixed(2) + 'deg');
        });
      });
      card.addEventListener('pointerleave', function () {
        card.style.setProperty('--ry', '0deg');
        card.style.setProperty('--rx', '0deg');
      });
    });
  }

  /* ---------- mapa: use data-embed-src no #mapa-territorio ---------- */
  var mapa = $('#mapa-territorio');
  var embed = mapa && (mapa.getAttribute('data-embed-src') || '').trim();
  if (embed && /^https:\/\/(www\.)?google\.com\/maps\/embed/.test(embed)) {
    var f = document.createElement('iframe');
    f.src = embed;
    f.loading = 'lazy';
    f.title = 'Mapa da Comunidade Indígena Raposa I';
    f.referrerPolicy = 'no-referrer-when-downgrade';
    f.allowFullscreen = true;
    mapa.insertBefore(f, mapa.firstChild);
    mapa.classList.add('has-embed');
  }

  /* ---------- arara atravessando a tela (uma vez por sessão) ---------- */
  var ARARA =
    '<svg viewBox="0 0 260 140" xmlns="http://www.w3.org/2000/svg" role="presentation">' +
    '<defs><g id="arara-asa">' +
    '<path d="M104 68C94 44 92 18 92-16C112 8 134 40 130 66Z" fill="#1b4f9c"/>' +
    '<path d="M105 68C98 52 96 34 96 14C112 30 127 48 126 66Z" fill="#f2c230"/>' +
    '<path d="M106 68C102 58 100 48 100 40C112 48 123 58 123 66Z" fill="#d2341f"/>' +
    '</g></defs>' +
    '<g class="bob">' +
    '<use class="wing wing--far" href="#arara-asa" style="filter:brightness(.68)" transform="translate(-10 4)"/>' +
    '<path d="M86 66C60 70 30 84 4 108C34 98 62 92 94 82Z" fill="#d2341f"/>' +
    '<path d="M86 72C64 82 38 98 14 124C46 108 72 96 98 86Z" fill="#1b4f9c"/>' +
    '<path d="M86 70C70 74 52 82 36 94C58 88 76 84 94 78Z" fill="#f2c230" opacity=".9"/>' +
    '<path d="M84 62C96 50 128 48 146 58C158 65 158 77 146 83C130 93 100 93 84 80C77 74 77 68 84 62Z" fill="#d2341f"/>' +
    '<ellipse cx="128" cy="78" rx="26" ry="9" fill="#e8593b" opacity=".7"/>' +
    '<circle cx="158" cy="60" r="13" fill="#d2341f"/>' +
    '<ellipse cx="166" cy="61" rx="7" ry="6" fill="#f6efe0"/>' +
    '<circle cx="167" cy="58" r="2.2" fill="#1c1c1c"/>' +
    '<path d="M168 51C181 49 190 56 188 67C186 73 179 73 177 68C178 62 175 58 168 58Z" fill="#efe6d2"/>' +
    '<path d="M170 65C176 69 181 71 184 69C182 75 175 75 170 71Z" fill="#383838"/>' +
    '<use class="wing" href="#arara-asa"/>' +
    '</g></svg>';

  function arara() {
    if (reduce.matches) return;
    if (document.body.getAttribute('data-tab') !== 'inicio') return;
    var forcar = /[?&]arara\b/.test(window.location.search);
    try {
      if (!forcar && sessionStorage.getItem('arara-vista')) return;
      sessionStorage.setItem('arara-vista', '1');
    } catch (_) {}
    var el = document.createElement('div');
    el.className = 'macaw';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = ARARA;
    document.body.appendChild(el);
    el.addEventListener('animationend', function (e) {
      if (e.animationName === 'macaw-fly') el.remove();
    });
  }
  window.addEventListener('load', function () { setTimeout(arara, 1600); });
})();
