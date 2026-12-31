/* This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0. If a copy of the MPL was not distributed with this file, You can obtain one at https://mozilla.org/MPL/2.0/. */
// Liquid glass: clear panels that bend what is behind them near the edges.
//
// How it works: for every element marked data-glass we draw a "displacement map" (an image whose
// red and green channels say how far to shift each pixel) shaped like that element: still in the
// middle, bending strongly near the rounded edge, as if the edge were a thick curved lens. The
// map goes into an SVG filter (feDisplacementMap) and that filter is used as the element's
// backdrop-filter, so the page behind the panel is genuinely refracted.
//
// Only Chromium browsers can use an SVG filter as a backdrop-filter. Everywhere else the panel
// falls back to clear glass (light blur, boosted colour, glossy edges) from css/liquid-glass.css.
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  // Chrome, Edge, Opera, Brave, Arc on desktop and Android. iOS browsers all use WebKit (no support).
  var CAN_REFRACT = /Chrome\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
  if (CAN_REFRACT && !reduce) document.documentElement.classList.add('lg-refract');

  var NS = 'http://www.w3.org/2000/svg';
  var holder = null, counter = 0, items = new Map();

  function ensureHolder() {
    if (holder) return holder;
    holder = document.createElementNS(NS, 'svg');
    holder.setAttribute('width', '0'); holder.setAttribute('height', '0');
    holder.setAttribute('aria-hidden', 'true');
    holder.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    document.body.appendChild(holder);
    return holder;
  }

  // Signed distance from a point to a rounded rectangle (negative inside).
  function sdRoundRect(px, py, hw, hh, r) {
    var qx = Math.abs(px) - (hw - r), qy = Math.abs(py) - (hh - r);
    var ox = Math.max(qx, 0), oy = Math.max(qy, 0);
    return Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(qx, qy), 0) - r;
  }

  function makeMap(w, h, radius, bezel) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(w, h), d = img.data;
    var hw = w / 2, hh = h / 2, r = Math.min(radius, hw, hh);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var px = x + 0.5 - hw, py = y + 0.5 - hh;
        var sd = sdRoundRect(px, py, hw, hh, r);
        var depth = -sd;                       // distance in from the edge
        var i = (y * w + x) * 4, dx = 0, dy = 0;
        if (depth > 0 && depth < bezel) {
          // outward normal of the rounded rectangle at this point
          var qx = Math.abs(px) - (hw - r), qy = Math.abs(py) - (hh - r), nx, ny;
          if (qx > 0 && qy > 0) { var l = Math.sqrt(qx * qx + qy * qy) || 1; nx = Math.sign(px) * qx / l; ny = Math.sign(py) * qy / l; }
          else if (qx > qy) { nx = Math.sign(px); ny = 0; }
          else { nx = 0; ny = Math.sign(py); }
          var t = 1 - depth / bezel;           // 1 at the edge, 0 at the inner end of the bezel
          var m = t * t * t * (t * (t * 6 - 15) + 10); // smootherstep: strong at the rim, eases to 0
          dx = -nx * m; dy = -ny * m;          // sample from further INSIDE (the backdrop only exists inside)
        }
        d[i] = 128 + dx * 127; d[i + 1] = 128 + dy * 127; d[i + 2] = 128; d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  function build(el) {
    var rect = el.getBoundingClientRect();
    var w = Math.round(rect.width), h = Math.round(rect.height);
    var rec = items.get(el);
    if (w < 8 || h < 8) return;
    if (rec && rec.w === w && rec.h === h) return;
    var cs = getComputedStyle(el);
    var radius = parseFloat(cs.borderTopLeftRadius) || 0;
    var bezel = parseFloat(el.dataset.glassBezel) || Math.max(10, Math.min(radius * 0.9, Math.min(w, h) / 2 - 2, 34));
    var scale = parseFloat(el.dataset.glassScale) || Math.min(46, bezel * 1.5 + 8);
    var url = makeMap(w, h, radius, bezel);
    if (!rec) {
      rec = { id: 'lg-' + (++counter), w: 0, h: 0 };
      var f = document.createElementNS(NS, 'filter');
      f.setAttribute('id', rec.id);
      f.setAttribute('x', '0'); f.setAttribute('y', '0'); f.setAttribute('width', '100%'); f.setAttribute('height', '100%');
      f.setAttribute('color-interpolation-filters', 'sRGB');
      var fi = document.createElementNS(NS, 'feImage');
      fi.setAttribute('result', 'map'); fi.setAttribute('preserveAspectRatio', 'none');
      var fd = document.createElementNS(NS, 'feDisplacementMap');
      fd.setAttribute('in', 'SourceGraphic'); fd.setAttribute('in2', 'map');
      fd.setAttribute('xChannelSelector', 'R'); fd.setAttribute('yChannelSelector', 'G');
      f.appendChild(fi); f.appendChild(fd);
      ensureHolder().appendChild(f);
      rec.fi = fi; rec.fd = fd; rec.f = f;
      items.set(el, rec);
      el.style.setProperty('--lg-filter', 'url(#' + rec.id + ')');
    }
    rec.w = w; rec.h = h;
    rec.fi.setAttribute('x', '0'); rec.fi.setAttribute('y', '0');
    rec.fi.setAttribute('width', w); rec.fi.setAttribute('height', h);
    rec.fi.setAttribute('href', url);
    rec.fd.setAttribute('scale', scale);
  }

  var ro = null;
  function watch(el) {
    if (!CAN_REFRACT || reduce || el.__lg) return;
    el.__lg = true;
    if (!ro) ro = new ResizeObserver(function (entries) { entries.forEach(function (e) { build(e.target); }); });
    ro.observe(el);
    build(el);
  }
  function scan(root) {
    (root || document).querySelectorAll('[data-glass]').forEach(watch);
  }
  window.LiquidGlass = { attach: watch, scan: scan, refracts: CAN_REFRACT && !reduce };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { scan(); });
  else scan();
})();
